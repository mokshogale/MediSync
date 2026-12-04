import { db } from '../db.ts';

export const billingRepository = {
  listForPatientPortal(tenantId: string, patientId: string) {
    return db
      .prepare(
        `SELECT b.*, d.full_name as doctor_name,
                (SELECT receipt_number FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as receipt_number,
                (SELECT method FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as payment_method,
                (SELECT recorded_by_name FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as recorded_by_name
         FROM bills b
         JOIN doctors d ON d.id = b.doctor_id AND d.tenant_id = b.tenant_id
         WHERE b.tenant_id = ? AND b.patient_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(tenantId, patientId);
  },

  listScoped(tenantId: string, patientIdFilter: string | null) {
    let sql = `
      SELECT b.*, p.full_name as patient_name, p.patient_code, d.full_name as doctor_name,
             (SELECT receipt_number FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as receipt_number,
             (SELECT method FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as payment_method,
             (SELECT recorded_by_name FROM payments py WHERE py.bill_id = b.id AND py.tenant_id = b.tenant_id ORDER BY py.created_at DESC LIMIT 1) as recorded_by_name
      FROM bills b
      JOIN patients p ON p.id = b.patient_id AND p.tenant_id = b.tenant_id
      JOIN doctors d ON d.id = b.doctor_id AND d.tenant_id = b.tenant_id
      WHERE b.tenant_id = ?`;
    const params: string[] = [tenantId];

    if (patientIdFilter !== null) {
      sql += ` AND b.patient_id = ?`;
      params.push(patientIdFilter);
    }

    sql += ` ORDER BY CASE b.status WHEN 'UNPAID' THEN 0 WHEN 'PARTIALLY_PAID' THEN 1 ELSE 2 END, b.created_at DESC`;
    return db.prepare(sql).all(...params);
  },

  findById(tenantId: string, billId: string) {
    return db
      .prepare(`SELECT * FROM bills WHERE id = ? AND tenant_id = ?`)
      .get(billId, tenantId) as
      | {
          id: string;
          bill_number: string;
          patient_id: string;
          total_amount: number;
          paid_amount: number;
          balance_due: number;
          status: string;
        }
      | undefined;
  },

  findBillForReceipt(tenantId: string, billId: string) {
    return db
      .prepare(
        `SELECT b.*, p.full_name as patient_name, p.patient_code, d.full_name as doctor_name,
                t.name as facility_name, t.city as facility_city
         FROM bills b
         JOIN patients p ON p.id = b.patient_id AND p.tenant_id = b.tenant_id
         JOIN doctors d ON d.id = b.doctor_id AND d.tenant_id = b.tenant_id
         JOIN tenants t ON t.id = b.tenant_id
         WHERE b.id = ? AND b.tenant_id = ?`
      )
      .get(billId, tenantId) as
      | {
          id: string;
          bill_number: string;
          patient_id: string;
          line_items_json: string;
          total_amount: number;
          paid_amount: number;
          balance_due: number;
          patient_name: string;
          patient_code: string;
          doctor_name: string;
          facility_name: string;
          facility_city: string;
        }
      | undefined;
  },

  insertBill(params: {
    id: string;
    tenantId: string;
    billNumber: string;
    encounterId: string | null;
    appointmentId: string | null;
    patientId: string;
    doctorId: string;
    lineItemsJson: string;
    subtotal: number;
    adjustment: number;
    totalAmount: number;
    createdBy: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO bills (id, tenant_id, bill_number, encounter_id, appointment_id, patient_id, doctor_id, line_items_json, subtotal, adjustment, total_amount, paid_amount, balance_due, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'UNPAID', ?, ?, ?)`
    ).run(
      params.id,
      params.tenantId,
      params.billNumber,
      params.encounterId,
      params.appointmentId,
      params.patientId,
      params.doctorId,
      params.lineItemsJson,
      params.subtotal,
      params.adjustment,
      params.totalAmount,
      params.totalAmount,
      params.createdBy,
      params.now,
      params.now
    );
  },

  findPaymentByIdempotencyKey(tenantId: string, idempotencyKey: string) {
    return db
      .prepare(`SELECT receipt_number, amount, method, recorded_by_name FROM payments WHERE tenant_id = ? AND idempotency_key = ?`)
      .get(tenantId, idempotencyKey);
  },

  findLatestPaymentForBill(tenantId: string, billId: string) {
    return db
      .prepare(`SELECT * FROM payments WHERE bill_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(billId, tenantId) as
      | { receipt_number: string; method: string; reference_note: string; recorded_by_name: string; created_at: string }
      | undefined;
  },

  insertPaymentAndUpdateBill(params: {
    paymentId: string;
    tenantId: string;
    receiptNumber: string;
    billId: string;
    amount: number;
    method: string;
    referenceNote: string;
    recordedBy: string;
    recordedByName: string;
    idempotencyKey: string | null;
    newPaid: number;
    newBalance: number;
    newStatus: string;
    now: string;
  }): void {
    db.prepare(
      `INSERT INTO payments (id, tenant_id, receipt_number, bill_id, amount, method, reference_note, recorded_by, recorded_by_name, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.paymentId,
      params.tenantId,
      params.receiptNumber,
      params.billId,
      params.amount,
      params.method,
      params.referenceNote,
      params.recordedBy,
      params.recordedByName,
      params.idempotencyKey,
      params.now
    );

    db.prepare(
      `UPDATE bills SET paid_amount = ?, balance_due = ?, status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`
    ).run(params.newPaid, params.newBalance, params.newStatus, params.now, params.billId, params.tenantId);
  },

  voidBill(tenantId: string, billId: string, now: string): void {
    db.prepare(
      `UPDATE bills SET status = 'VOID', balance_due = 0, updated_at = ? WHERE id = ? AND tenant_id = ?`
    ).run(now, billId, tenantId);
  },
};
