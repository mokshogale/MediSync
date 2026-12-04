import crypto from 'node:crypto';
import { formatRoleLabel } from '../constants/index.ts';
import { generateReceiptPdfBuffer } from '../integrations/pdf.ts';
import { type AuthContext } from '../middlewares/auth.ts';
import { logAudit, nextCounter, withTransaction } from '../repositories/auditRepository.ts';
import { authRepository } from '../repositories/authRepository.ts';
import { billingRepository } from '../repositories/billingRepository.ts';
import { doctorRepository } from '../repositories/doctorRepository.ts';
import { nowIso, parsePagination } from '../utils/dates.ts';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.ts';
import type { CleanBillLineItem } from '../validators/billingValidator.ts';

export const billingService = {
  listBills(auth: AuthContext, query: Record<string, unknown>) {
    const patientFilter = auth.role === 'PATIENT' ? auth.patientId || '__none__' : null;
    const { page, limit, offset } = parsePagination(query, 100, 200);
    const allItems = billingRepository.listScoped(auth.tenantId, patientFilter);
    return {
      items: allItems.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total: allItems.length,
        totalPages: Math.max(1, Math.ceil(allItems.length / limit)),
      },
    };
  },

  createBill(
    auth: AuthContext,
    input: {
      patientId: string;
      doctorId: string;
      encounterId: string | null;
      appointmentId: string | null;
      lineItems: CleanBillLineItem[];
      adjustment: number;
    },
    correlationId?: string
  ) {
    // Enforce tenant isolation on referenced patient and doctor
    const patient = authRepository.getPatientProfile(auth.tenantId, input.patientId);
    if (!patient) {
      throw new NotFoundError('Patient record not found in this facility.');
    }
    const doctor = doctorRepository.findById(auth.tenantId, input.doctorId);
    if (!doctor) {
      throw new NotFoundError('Doctor record not found in this facility.');
    }

    const subtotal = input.lineItems.reduce((acc, item) => acc + item.amount, 0);
    const totalAmount = Math.max(0, subtotal + input.adjustment);
    const now = nowIso();

    const { billId, billNumber } = withTransaction(() => {
      const seq = nextCounter(auth.tenantId, 'bill_num');
      const num = `BILL-2026-${String(seq).padStart(4, '0')}`;
      const id = `bill_${crypto.randomUUID()}`;
      billingRepository.insertBill({
        id,
        tenantId: auth.tenantId,
        billNumber: num,
        encounterId: input.encounterId,
        appointmentId: input.appointmentId,
        patientId: input.patientId,
        doctorId: input.doctorId,
        lineItemsJson: JSON.stringify(input.lineItems),
        subtotal,
        adjustment: input.adjustment,
        totalAmount,
        createdBy: auth.userId,
        now,
      });
      return { billId: id, billNumber: num };
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Billing',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'bill.issued',
      targetType: 'bill',
      targetId: billNumber,
      summary: `Issued ${billNumber} for ₹${totalAmount}`,
      outcome: 'SUCCESS',
    });

    return { id: billId, bill_number: billNumber, total_amount: totalAmount };
  },

  recordPayment(
    auth: AuthContext,
    billId: string,
    input: {
      method: string;
      referenceNote: string;
      idempotencyKey: string | null;
      amount?: number;
    },
    correlationId?: string
  ) {
    if (input.idempotencyKey) {
      const existingPay = billingRepository.findPaymentByIdempotencyKey(
        auth.tenantId,
        input.idempotencyKey
      );
      if (existingPay) {
        return { payment: existingPay, deduplicated: true };
      }
    }

    const bill = billingRepository.findById(auth.tenantId, billId);
    if (!bill) {
      throw new NotFoundError('Bill not found.');
    }
    if (bill.status === 'VOID') {
      throw new AppError('Cannot record payment for a voided bill.', 400, 'INVALID_STATUS');
    }

    const amount = input.amount !== undefined ? Math.round(input.amount) : bill.balance_due;
    if (!Number.isFinite(amount) || amount <= 0 || amount > bill.balance_due) {
      throw new ValidationError(
        `Payment amount must be greater than ₹0 and cannot exceed balance due (₹${bill.balance_due}).`
      );
    }

    const now = nowIso();
    const receiptNumber = withTransaction(() => {
      const seq = nextCounter(auth.tenantId, 'receipt_num');
      const rcp = `RCP-2026-${String(seq).padStart(4, '0')}`;
      const newPaid = bill.paid_amount + amount;
      const newBalance = Math.max(0, bill.total_amount - newPaid);
      const newStatus = newBalance === 0 ? 'PAID' : 'PARTIALLY_PAID';

      billingRepository.insertPaymentAndUpdateBill({
        paymentId: `pay_${crypto.randomUUID()}`,
        tenantId: auth.tenantId,
        receiptNumber: rcp,
        billId: bill.id,
        amount,
        method: input.method,
        referenceNote: input.referenceNote,
        recordedBy: auth.userId,
        recordedByName: auth.fullName,
        idempotencyKey: input.idempotencyKey,
        newPaid,
        newBalance,
        newStatus,
        now,
      });
      return rcp;
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Billing',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'payment.recorded_manual',
      targetType: 'bill',
      targetId: bill.bill_number,
      summary: `Recorded ₹${amount} (${input.method}) → Receipt ${receiptNumber}`,
      outcome: 'SUCCESS',
    });

    return {
      deduplicated: false,
      payment: {
        receipt_number: receiptNumber,
        amount,
        method: input.method,
        recorded_by_name: auth.fullName,
      },
    };
  },

  async renderReceiptPdf(auth: AuthContext, billId: string, correlationId?: string) {
    const bill = billingRepository.findBillForReceipt(auth.tenantId, billId);
    if (!bill) {
      throw new NotFoundError('Bill not found.');
    }
    if (auth.role === 'PATIENT' && bill.patient_id !== auth.patientId) {
      logAudit({
        tenantId: auth.tenantId,
        correlationId,
        category: 'Access control',
        actorUserId: auth.userId,
        actorName: `${auth.fullName} (Patient)`,
        actorRole: auth.role,
        action: 'permission.denied',
        targetType: 'bill',
        targetId: billId,
        summary: 'Blocked cross-patient billing receipt access attempt',
        outcome: 'DENIED',
      });
      throw new ForbiddenError('Access denied.');
    }

    const payment = billingRepository.findLatestPaymentForBill(auth.tenantId, bill.id);

    try {
      const buffer = await generateReceiptPdfBuffer({
        facilityName: bill.facility_name,
        facilityCity: bill.facility_city,
        receiptNumber: payment?.receipt_number || `PROFORMA-${bill.bill_number}`,
        billNumber: bill.bill_number,
        paidAt: payment?.created_at || nowIso(),
        patientName: bill.patient_name,
        patientCode: bill.patient_code,
        doctorName: bill.doctor_name,
        lineItems: JSON.parse(bill.line_items_json || '[]'),
        totalAmount: bill.total_amount,
        paidAmount: bill.paid_amount,
        balanceDue: bill.balance_due,
        paymentMethod: payment?.method || 'Pending payment',
        referenceNote: payment?.reference_note || '',
        recordedByName: payment?.recorded_by_name || auth.fullName,
      });

      return {
        filename: `${payment?.receipt_number || bill.bill_number}.pdf`,
        buffer,
      };
    } catch {
      throw new AppError('Could not generate receipt PDF. Please retry.', 500, 'PDF_ERROR');
    }
  },

  voidBill(auth: AuthContext, billId: string, reason: string, correlationId?: string) {
    const bill = billingRepository.findById(auth.tenantId, billId);
    if (!bill) {
      throw new NotFoundError('Bill not found.');
    }
    if (bill.status === 'VOID') {
      return { ok: true, idempotent: true };
    }

    billingRepository.voidBill(auth.tenantId, bill.id, nowIso());

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Billing',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (${formatRoleLabel(auth.role)})`,
      actorRole: auth.role,
      action: 'bill.voided',
      targetType: 'bill',
      targetId: bill.bill_number,
      summary: `Voided ${bill.bill_number}`,
      reason,
      outcome: 'SUCCESS',
    });

    return { ok: true };
  },
};
