import crypto from 'node:crypto';
import { config } from '../config/env.ts';
import { type AuthContext, revokeAllUserSessions } from '../middlewares/auth.ts';
import { adminRepository } from '../repositories/adminRepository.ts';
import { logAudit, withTransaction } from '../repositories/auditRepository.ts';
import { nowIso, parsePagination } from '../utils/dates.ts';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.ts';

function computeDateWindow(range: 'today' | '7d' | 'month'): { startDate: string; endDate: string } {
  const endDate = config.defaultFacilityDate;
  if (range === '7d') {
    const endMs = Date.parse(`${endDate}T00:00:00Z`);
    const startDate = new Date(endMs - 7 * 86_400_000).toISOString().slice(0, 10);
    return { startDate, endDate };
  }
  if (range === 'month') {
    return { startDate: `${endDate.slice(0, 7)}-01`, endDate };
  }
  return { startDate: endDate, endDate };
}

function computeBusiestWeekday(dates: Array<{ apt_date: string }>): string {
  if (dates.length === 0) return 'No bookings yet';
  const counts = new Map<string, number>();
  const formatter = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
  for (const row of dates) {
    const ms = Date.parse(`${row.apt_date}T00:00:00Z`);
    if (Number.isNaN(ms)) continue;
    const day = formatter.format(new Date(ms));
    counts.set(day, (counts.get(day) || 0) + 1);
  }
  let bestDay = 'No bookings yet';
  let bestCount = 0;
  for (const [day, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      bestDay = day;
      bestCount = cnt;
    }
  }
  return bestDay;
}

export const adminService = {
  getDashboard(tenantId: string, range: 'today' | '7d' | 'month') {
    const { startDate, endDate } = computeDateWindow(range);
    const aptStats = adminRepository.getAppointmentStats(tenantId, startDate, endDate);
    const rxReleased = adminRepository.countReleasedPrescriptions(tenantId);
    const billStats = adminRepository.getBillStats(tenantId, startDate, endDate);
    const doctors = adminRepository.getDoctorWorkload(tenantId, config.defaultFacilityDate);
    const slotConflicts = adminRepository.countSlotConflicts(tenantId);
    const exceptions = adminRepository.getRecentExceptions(tenantId, 4);
    const activeDoctorsCount = doctors.filter((d) => d.session_status !== 'ON_LEAVE').length;

    return {
      range,
      kpis: {
        totalAppointments: aptStats.total || 0,
        checkedInCount: aptStats.checked_in || 0,
        walkInsCount: aptStats.walk_ins || 0,
        completedVisits: aptStats.completed || 0,
        prescriptionsReleased: rxReleased || 0,
        recordedCollections: billStats.collected || 0,
        pendingCollections: billStats.pending || 0,
        pendingBillsCount: billStats.pending_count || 0,
        activeDoctors: activeDoctorsCount,
        totalDoctors: doctors.length,
        slotConflicts: slotConflicts || 0,
      },
      doctorWorkload: doctors,
      exceptions,
    };
  },

  listStaff(tenantId: string, query: Record<string, unknown>) {
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
    const roleFilter = typeof query.role === 'string' ? query.role.toUpperCase() : 'ALL';
    const { page, limit, offset } = parsePagination(query, 50, 100);

    const rows = adminRepository.listStaff(tenantId);
    const filtered = rows.filter((r) => {
      if (roleFilter !== 'ALL' && r.role !== roleFilter) return false;
      if (q) {
        const hay = `${r.full_name} ${r.email} ${r.role} ${r.department_name || ''} ${r.department_label || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return {
      items: filtered.slice(offset, offset + limit),
      counts: {
        all: rows.length,
        doctors: rows.filter((r) => r.role === 'DOCTOR').length,
        receptionists: rows.filter((r) => r.role === 'RECEPTIONIST').length,
      },
      pagination: {
        page,
        limit,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      },
    };
  },

  inviteStaff(
    auth: AuthContext,
    input: {
      fullName: string;
      email: string;
      role: 'DOCTOR' | 'RECEPTIONIST';
      departmentId: string;
      roomNumber: string;
      consultationFee: number;
    },
    correlationId?: string
  ) {
    const existing = adminRepository.findUserByEmail(auth.tenantId, input.email);
    if (existing) {
      throw new ConflictError('A staff account with this email already exists.', 'DUPLICATE_EMAIL');
    }

    const dept = adminRepository.findDepartmentById(auth.tenantId, input.departmentId);
    const userId = `usr_${crypto.randomUUID()}`;
    const doctorId = input.role === 'DOCTOR' ? `doc_${crypto.randomUUID()}` : null;
    const deptName = dept?.name || 'General Medicine';
    const deptLabel =
      input.role === 'DOCTOR' ? `${deptName} • ${input.roomNumber}` : 'Front Desk & Billing';

    withTransaction(() => {
      adminRepository.createStaffUser({
        userId,
        tenantId: auth.tenantId,
        email: input.email,
        fullName: input.fullName,
        role: input.role,
        deptLabel,
        doctorId,
        now: nowIso(),
        departmentId: dept?.id || input.departmentId,
        departmentName: deptName,
        roomNumber: input.roomNumber,
        consultationFee: input.consultationFee || dept?.base_fee || 500,
      });
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Access control',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (Admin)`,
      actorRole: auth.role,
      action: 'staff.invite',
      targetType: 'user',
      targetId: userId,
      summary: `Invited ${input.fullName} as ${input.role}`,
      outcome: 'SUCCESS',
    });

    return {
      id: userId,
      doctorId,
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      status: 'ACTIVE',
    };
  },

  updateStaff(
    auth: AuthContext,
    targetId: string,
    input: { status?: 'ACTIVE' | 'DEACTIVATED'; consultationFee?: number; roomNumber?: string },
    correlationId?: string
  ) {
    const target = adminRepository.findStaffById(auth.tenantId, targetId);
    if (!target) {
      throw new NotFoundError('Staff member not found.');
    }

    if (input.status) {
      if (target.id === auth.userId && input.status === 'DEACTIVATED') {
        throw new ValidationError('You cannot deactivate your own active admin session.');
      }

      withTransaction(() => {
        adminRepository.updateStaffStatus(auth.tenantId, targetId, target.doctor_id, input.status!);
        if (input.status === 'DEACTIVATED') {
          revokeAllUserSessions(targetId, auth.tenantId);
        }
      });

      logAudit({
        tenantId: auth.tenantId,
        correlationId,
        category: 'Access control',
        actorUserId: auth.userId,
        actorName: `${auth.fullName} (Admin)`,
        actorRole: auth.role,
        action: input.status === 'DEACTIVATED' ? 'staff.deactivate' : 'staff.reactivate',
        targetType: 'user',
        targetId,
        summary: `${target.full_name} • ${input.status === 'DEACTIVATED' ? 'Session revoked' : 'Account reactivated'}`,
        outcome: 'SUCCESS',
      });
    }

    if (target.doctor_id && (input.consultationFee !== undefined || input.roomNumber !== undefined)) {
      adminRepository.updateDoctorProfile(auth.tenantId, target.doctor_id, {
        consultationFee: input.consultationFee,
        roomNumber: input.roomNumber,
      });
    }
  },

  listDepartments(tenantId: string) {
    return {
      departments: adminRepository.listDepartments(tenantId),
      serviceFees: adminRepository.listServiceFees(tenantId),
    };
  },

  createDepartment(
    auth: AuthContext,
    input: { name: string; description: string; baseFee: number; slotDurationMin: number; bufferMin: number },
    correlationId?: string
  ) {
    const id = `dept_${crypto.randomUUID()}`;
    adminRepository.createDepartment({
      id,
      tenantId: auth.tenantId,
      name: input.name,
      description: input.description,
      baseFee: input.baseFee,
      slotDurationMin: input.slotDurationMin,
      bufferMin: input.bufferMin,
      now: nowIso(),
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Configuration',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (Admin)`,
      actorRole: auth.role,
      action: 'department.create',
      targetType: 'department',
      targetId: id,
      summary: `Added department ${input.name} (Base fee ₹${input.baseFee})`,
      outcome: 'SUCCESS',
    });

    return { id, name: input.name, baseFee: input.baseFee };
  },

  updateDepartment(
    auth: AuthContext,
    deptId: string,
    input: { baseFee: number; slotDurationMin: number; bufferMin: number },
    correlationId?: string
  ) {
    const existing = adminRepository.findDepartmentById(auth.tenantId, deptId);
    if (!existing) {
      throw new NotFoundError('Department not found.');
    }

    withTransaction(() => {
      adminRepository.updateDepartment({
        id: deptId,
        tenantId: auth.tenantId,
        baseFee: input.baseFee,
        slotDurationMin: input.slotDurationMin,
        bufferMin: input.bufferMin,
        now: nowIso(),
      });
    });

    logAudit({
      tenantId: auth.tenantId,
      correlationId,
      category: 'Configuration',
      actorUserId: auth.userId,
      actorName: `${auth.fullName} (Admin)`,
      actorRole: auth.role,
      action: 'department.fee_updated',
      targetType: 'department',
      targetId: deptId,
      summary: `${existing.name} fee updated ₹${existing.base_fee} → ₹${input.baseFee}`,
      outcome: 'SUCCESS',
    });
  },

  getReports(tenantId: string) {
    const revenueRow = adminRepository.getRevenueSummary(tenantId);
    const aptPerDoc = adminRepository.getAppointmentsPerDoctor(tenantId);
    const adoptionRow = adminRepository.getAdoptionSummary(tenantId);
    const aptDates = adminRepository.getAppointmentDates(tenantId);

    const adoptionRate =
      adoptionRow.total > 0 ? Math.round((adoptionRow.checked_in / adoptionRow.total) * 1000) / 10 : 0;
    const noShowPct =
      adoptionRow.total > 0 ? Math.round((adoptionRow.no_shows / adoptionRow.total) * 1000) / 10 : 0;

    return {
      monthlyRevenue: revenueRow.total_paid || 0,
      paidBillsCount: revenueRow.bill_count || 0,
      busiestDay: computeBusiestWeekday(aptDates),
      checkInAdoptionPct: adoptionRate,
      noShowPct,
      appointmentsPerDoctor: aptPerDoc,
      generatedAt: nowIso(),
      timezone: 'Asia/Kolkata (IST)',
    };
  },

  getAuditLogs(auth: AuthContext, query: Record<string, unknown>, correlationId?: string) {
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
    const category = typeof query.category === 'string' ? query.category : 'All';
    const { page, limit, offset } = parsePagination(query, 100, 200);

    const rows = adminRepository.listAuditLogs(auth.tenantId, 500);
    const filtered = rows.filter((r) => {
      if (category !== 'All' && category !== 'All categories' && r.category !== category) return false;
      if (q) {
        const hay = `${r.actor_name} ${r.action} ${r.target_id} ${r.summary} ${r.reason} ${r.correlation_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // PRD 18.1: Audit access itself must be audited (only on unfiltered view to avoid search-loop noise)
    if (!q && (category === 'All' || category === 'All categories') && page === 1) {
      logAudit({
        tenantId: auth.tenantId,
        correlationId,
        category: 'Data governance',
        actorUserId: auth.userId,
        actorName: `${auth.fullName} (Admin)`,
        actorRole: auth.role,
        action: 'audit.logs_viewed',
        targetType: 'audit_events',
        targetId: auth.tenantId,
        summary: `Inspected activity log (${filtered.length} events matched)`,
        outcome: 'SUCCESS',
      });
    }

    return {
      items: filtered.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
      },
    };
  },
};
