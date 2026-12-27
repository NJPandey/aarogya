import { randomUUID } from 'node:crypto';
import {
  Db,
  ageFromDob,
  nowIso,
  round1,
  todayInClinic,
} from '../database/db';
import { AppError } from './errors';
import type { AuthContext, PublicUser, Role } from './types';
import { hasPermission, type Permission } from './permissions';

export interface AuditActor {
  clinicId: string;
  userId?: string | null;
  role?: string | null;
}

export function actorFrom(auth: AuthContext): AuditActor {
  return { clinicId: auth.user.clinicId, userId: auth.user.id, role: auth.user.role };
}

export function writeAudit(
  db: Db,
  actor: AuditActor,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {},
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, clinic_id, actor_id, actor_role, action, entity_type, entity_id, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    actor.clinicId,
    actor.userId ?? null,
    actor.role ?? null,
    action,
    entityType,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

interface NotificationInput {
  title: string;
  body: string;
  kind: 'info' | 'urgent' | 'lab' | 'pharmacy' | 'appointment' | 'care';
  link?: string | null;
}

export function notifyRole(
  db: Db,
  clinicId: string,
  role: Role,
  notification: NotificationInput,
): number {
  const users = db
    .prepare('SELECT id FROM users WHERE clinic_id = ? AND role = ? AND is_active = 1')
    .all(clinicId, role) as Array<{ id: string }>;
  const stmt = db.prepare(
    `INSERT INTO notifications (id, clinic_id, user_id, title, body, kind, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  );
  const at = nowIso();
  for (const user of users) {
    stmt.run(
      randomUUID(),
      clinicId,
      user.id,
      notification.title,
      notification.body,
      notification.kind,
      notification.link ?? null,
      at,
    );
  }
  return users.length;
}

/**
 * Deliver an in-app handoff to every active account whose role carries the
 * capability. This replaces hard-coded department role names so custom roles
 * (for example a phlebotomist with labs.manage) get the same notifications.
 */
export function notifyPermission(
  db: Db,
  clinicId: string,
  permission: Permission,
  notification: NotificationInput,
  options: { excludeUserId?: string } = {},
): number {
  const users = db
    .prepare(
      `SELECT u.id, r.permissions AS role_permissions
       FROM users u JOIN roles r ON r.clinic_id = u.clinic_id AND r.key = u.role
       WHERE u.clinic_id = ? AND u.is_active = 1`,
    )
    .all(clinicId) as Array<{ id: string; role_permissions: string | null }>;
  const stmt = db.prepare(
    `INSERT INTO notifications (id, clinic_id, user_id, title, body, kind, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  );
  const at = nowIso();
  let delivered = 0;
  for (const user of users) {
    if (user.id === options.excludeUserId) continue;
    let permissions: string[] = [];
    try {
      const parsed = JSON.parse(user.role_permissions ?? '[]');
      if (Array.isArray(parsed)) permissions = parsed.filter((value) => typeof value === 'string');
    } catch {
      permissions = [];
    }
    if (!hasPermission({ permissions }, permission)) continue;
    stmt.run(
      randomUUID(),
      clinicId,
      user.id,
      notification.title,
      notification.body,
      notification.kind,
      notification.link ?? null,
      at,
    );
    delivered += 1;
  }
  return delivered;
}

export function notifyUser(
  db: Db,
  clinicId: string,
  userId: string,
  notification: NotificationInput,
): void {
  db.prepare(
    `INSERT INTO notifications (id, clinic_id, user_id, title, body, kind, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    randomUUID(),
    clinicId,
    userId,
    notification.title,
    notification.body,
    notification.kind,
    notification.link ?? null,
    nowIso(),
  );
}

export function patientAllergies(db: Db, patientId: string): any[] {
  return (db
    .prepare(
      'SELECT id, allergen, reaction, severity FROM patient_allergies WHERE patient_id = ? ORDER BY rowid',
    )
    .all(patientId) as any[]).map((r) => ({
    id: r.id,
    allergen: r.allergen,
    reaction: r.reaction ?? '',
    severity: r.severity,
  }));
}

export function patientConditions(db: Db, patientId: string): any[] {
  return (db
    .prepare(
      'SELECT id, name, since_year, notes FROM patient_conditions WHERE patient_id = ? ORDER BY rowid',
    )
    .all(patientId) as any[]).map((r) => ({
    id: r.id,
    name: r.name,
    sinceYear: r.since_year ?? null,
    notes: r.notes ?? '',
  }));
}

export function mapPatientBase(row: any, asOf: string = todayInClinic()): any {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    code: row.code,
    fullName: row.full_name,
    phone: row.phone,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    age: ageFromDob(row.date_of_birth, asOf),
    bloodGroup: row.blood_group ?? null,
    address: row.address ?? '',
    city: row.city ?? '',
    emergencyContactName: row.emergency_contact_name ?? '',
    emergencyContactPhone: row.emergency_contact_phone ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listPatients(
  db: Db,
  clinicId: string,
  q: string | undefined,
  includeClinical: boolean,
): any[] {
  const term = (q ?? '').trim().slice(0, 100);
  const params: any[] = [todayInClinic(), clinicId];
  let sql = `
    SELECT p.*,
      (SELECT MAX(v.visit_date) FROM visits v WHERE v.patient_id = p.id AND v.status = 'finalized') AS last_visit_date,
      (SELECT MIN(a.appointment_date) FROM appointments a
        WHERE a.patient_id = p.id AND a.appointment_date >= ? AND a.status != 'cancelled') AS next_appointment_date
    FROM patients p
    WHERE p.clinic_id = ?`;
  if (term) {
    sql += ` AND (lower(p.full_name) LIKE lower(?) OR p.phone LIKE ? OR lower(p.code) LIKE lower(?))`;
    params.push(`%${term}%`, `%${term}%`, `%${term}%`);
  }
  sql += ` ORDER BY p.full_name COLLATE NOCASE ASC LIMIT 150`;
  const rows = db.prepare(sql).all(...params) as any[];
  return rows.map((row) => {
    const item: any = {
      id: row.id,
      code: row.code,
      fullName: row.full_name,
      phone: row.phone,
      gender: row.gender,
      dateOfBirth: row.date_of_birth,
      age: ageFromDob(row.date_of_birth),
      bloodGroup: row.blood_group ?? null,
      city: row.city ?? '',
      lastVisitDate: row.last_visit_date ?? null,
      nextAppointmentDate: row.next_appointment_date ?? null,
    };
    if (includeClinical) {
      item.allergies = patientAllergies(db, row.id).map((a) => ({
        allergen: a.allergen,
        severity: a.severity,
      }));
      item.conditions = patientConditions(db, row.id).map((c) => ({ name: c.name }));
    }
    return item;
  });
}

function mapDiagnosisRow(row: any): any {
  return { id: row.id, code: row.code, name: row.name, type: row.type, notes: row.notes ?? '' };
}

function mapMedicineRow(row: any): any {
  return {
    id: row.id,
    drugName: row.drug_name,
    strength: row.strength,
    form: row.form,
    dose: row.dose,
    frequency: row.frequency,
    timing: row.timing ?? '',
    durationDays: row.duration_days,
    quantity: row.quantity,
    instructions: row.instructions ?? '',
  };
}

function mapPlanRow(row: any): any {
  return { id: row.id, category: row.category, text: row.text };
}

function mapLabOrderForVisit(row: any): any {
  return {
    id: row.id,
    testName: row.test_name,
    testCode: row.test_code ?? '',
    priority: row.priority,
    clinicalNote: row.clinical_note ?? '',
    status: row.status,
    resultValue: row.result_value ?? null,
    resultUnit: row.result_unit ?? null,
    referenceRange: row.reference_range ?? null,
    resultFlag: row.result_flag ?? null,
    resultNotes: row.result_notes ?? null,
    orderedAt: row.ordered_at,
    sampleCollectedAt: row.sample_collected_at ?? null,
    processingAt: row.processing_at ?? null,
    completedAt: row.completed_at ?? null,
  };
}

function vitalsFromRow(row: any): any {
  const weight = row.weight_kg ?? null;
  const height = row.height_cm ?? null;
  const bmi =
    weight !== null && height !== null && height > 0 ? round1(weight / Math.pow(height / 100, 2)) : null;
  return {
    temperatureC: row.temperature_c ?? null,
    bpSystolic: row.bp_systolic ?? null,
    bpDiastolic: row.bp_diastolic ?? null,
    pulse: row.pulse ?? null,
    respRate: row.resp_rate ?? null,
    spo2: row.spo2 ?? null,
    weightKg: weight,
    heightCm: height,
    bmi,
  };
}

function previousVisitSummary(db: Db, patientId: string, excludeId: string): any | null {
  const row = db
    .prepare(
      `SELECT id FROM visits WHERE patient_id = ? AND id != ? AND status = 'finalized'
       ORDER BY visit_date DESC, finalized_at DESC, created_at DESC LIMIT 1`,
    )
    .get(patientId, excludeId) as { id: string } | undefined;
  if (!row) return null;
  const full = getVisitFull(db, row.id, { includePrevious: false });
  if (!full) return null;
  return {
    id: full.id,
    visitDate: full.visitDate,
    chiefComplaint: full.chiefComplaint,
    diagnoses: full.diagnoses,
    medicines: full.medicines,
    planItems: full.planItems,
    vitals: full.vitals,
    followUpDate: full.followUpDate,
    doctorName: full.doctorName,
    finalizedAt: full.finalizedAt,
  };
}

export function getVisitFull(
  db: Db,
  visitId: string,
  opts: { includePrevious?: boolean } = {},
): any | null {
  const row = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId) as any;
  if (!row) return null;
  const patientRow = db.prepare('SELECT * FROM patients WHERE id = ?').get(row.patient_id) as any;
  const doctor = db
    .prepare(
      'SELECT id, full_name, title, specialization, registration_no FROM users WHERE id = ?',
    )
    .get(row.doctor_id) as any;
  const clinic = db
    .prepare('SELECT name, address, city, phone, email, timezone FROM clinics WHERE id = ?')
    .get(row.clinic_id) as any;
  const appointment = db
    .prepare(
      'SELECT id, token_no, slot_time, appointment_type, status, reason, appointment_date FROM appointments WHERE id = ?',
    )
    .get(row.appointment_id) as any;
  const diagnoses = (db
    .prepare('SELECT * FROM visit_diagnoses WHERE visit_id = ? ORDER BY position, rowid')
    .all(visitId) as any[]).map(mapDiagnosisRow);
  const medicines = (db
    .prepare('SELECT * FROM prescription_items WHERE visit_id = ? ORDER BY position, rowid')
    .all(visitId) as any[]).map(mapMedicineRow);
  const labOrders = (db
    .prepare('SELECT * FROM lab_orders WHERE visit_id = ? ORDER BY rowid')
    .all(visitId) as any[]).map(mapLabOrderForVisit);
  const planItems = (db
    .prepare('SELECT * FROM plan_items WHERE visit_id = ? ORDER BY position, rowid')
    .all(visitId) as any[]).map(mapPlanRow);
  const patient = {
    ...mapPatientBase(patientRow),
    allergies: patientAllergies(db, patientRow.id),
    conditions: patientConditions(db, patientRow.id),
  };
  const visit: any = {
    id: row.id,
    appointmentId: row.appointment_id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    doctorName: doctor?.full_name ?? '',
    visitDate: row.visit_date,
    status: row.status,
    chiefComplaint: row.chief_complaint ?? '',
    duration: row.duration ?? '',
    severity: row.severity ?? null,
    historyNotes: row.history_notes ?? '',
    examinationNotes: row.examination_notes ?? '',
    clinicalNotes: row.clinical_notes ?? '',
    vitals: vitalsFromRow(row),
    diagnoses,
    medicines,
    labOrders,
    planItems,
    followUpDate: row.follow_up_date ?? null,
    referredTo: row.referred_to ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finalizedAt: row.finalized_at ?? null,
    finalizedBy: row.finalized_by ?? null,
    appointment: {
      id: appointment?.id,
      tokenNo: appointment?.token_no,
      slotTime: appointment?.slot_time,
      appointmentType: appointment?.appointment_type,
      status: appointment?.status,
      reason: appointment?.reason ?? '',
      date: appointment?.appointment_date,
    },
    patient,
    clinic: {
      name: clinic?.name ?? '',
      address: clinic?.address ?? '',
      city: clinic?.city ?? '',
      phone: clinic?.phone ?? '',
      email: clinic?.email ?? '',
    },
    doctor: {
      id: doctor?.id ?? row.doctor_id,
      fullName: doctor?.full_name ?? '',
      title: doctor?.title ?? null,
      specialization: doctor?.specialization ?? null,
      registrationNo: doctor?.registration_no ?? null,
    },
  };
  if (opts.includePrevious) {
    visit.previousVisit = previousVisitSummary(db, row.patient_id, row.id);
  }
  return visit;
}

function summarizeVisit(full: any): any {
  return {
    id: full.id,
    appointmentId: full.appointmentId,
    visitDate: full.visitDate,
    status: full.status,
    chiefComplaint: full.chiefComplaint,
    duration: full.duration,
    severity: full.severity,
    examinationNotes: full.examinationNotes,
    clinicalNotes: full.clinicalNotes,
    historyNotes: full.historyNotes,
    doctorName: full.doctorName,
    doctorTitle: full.doctor.title,
    diagnoses: full.diagnoses,
    medicines: full.medicines,
    planItems: full.planItems,
    vitals: full.vitals,
    followUpDate: full.followUpDate,
    referredTo: full.referredTo,
    finalizedAt: full.finalizedAt,
    appointment: full.appointment,
  };
}

export function getPatientDetail(db: Db, patientId: string, user: PublicUser): any {
  const row = db
    .prepare('SELECT * FROM patients WHERE id = ? AND clinic_id = ?')
    .get(patientId, user.clinicId) as any;
  if (!row) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
  const clinicalAccess = hasPermission(user, 'patients.clinical.read');
  const today = todayInClinic();
  const base = mapPatientBase(row, today);
  const patient: any = { ...base, clinicalAccess };
  if (clinicalAccess) {
    patient.allergies = patientAllergies(db, patientId);
    patient.conditions = patientConditions(db, patientId);
  }

  const appointmentRows = db
    .prepare(
      'SELECT * FROM appointments WHERE patient_id = ? AND clinic_id = ? ORDER BY appointment_date DESC, slot_time DESC LIMIT 60',
    )
    .all(patientId, user.clinicId) as any[];
  const appointments = appointmentRows.map((a) => mapAppointment(db, a, false));

  const stats: any = {
    totalVisits: 0,
    lastVisitDate: null,
    followUpDate: null,
    nextAppointmentDate: null,
  };
  const visitRows = db
    .prepare(
      `SELECT * FROM visits WHERE patient_id = ? AND clinic_id = ? ${clinicalAccess ? '' : "AND status = 'finalized'"}
       ORDER BY visit_date DESC, COALESCE(finalized_at, '') DESC, created_at DESC`,
    )
    .all(patientId, user.clinicId) as any[];
  stats.totalVisits = visitRows.filter((v) => v.status === 'finalized').length;
  stats.lastVisitDate = visitRows.find((v) => v.status === 'finalized')?.visit_date ?? null;
  stats.followUpDate =
    visitRows.find((v) => v.status === 'finalized' && v.follow_up_date)?.follow_up_date ?? null;
  const upcoming = appointmentRows
    .filter((a) => a.appointment_date >= today && a.status !== 'cancelled')
    .sort((a, b) =>
      a.appointment_date === b.appointment_date
        ? a.slot_time.localeCompare(b.slot_time)
        : a.appointment_date.localeCompare(b.appointment_date),
    );
  stats.nextAppointmentDate = upcoming[0]?.appointment_date ?? null;
  patient.stats = stats;

  const result: any = { patient };
  // Appointment history needs appointments.read, not just patients.read
  // (labs can see demographics without receiving the clinic schedule).
  if (hasPermission(user, 'appointments.read')) result.appointments = appointments;
  if (clinicalAccess) {
    result.visits = visitRows
      .filter((v) => (hasPermission(user, 'visits.write') ? true : v.status === 'finalized'))
      .map((v) => summarizeVisit(getVisitFull(db, v.id, { includePrevious: false })))
      .filter(Boolean);
    result.labs = listLabOrders(db, { clinicId: user.clinicId, patientId });
    result.daycareSessions = listDaycareSessions(db, {
      clinicId: user.clinicId,
      patientId,
      includeClinical: false,
    });
  }
  return result;
}

export function mapAppointment(db: Db, row: any, includeClinical = false): any {
  const patientRow = db.prepare('SELECT * FROM patients WHERE id = ?').get(row.patient_id) as any;
  const doctor = db
    .prepare('SELECT id, full_name, title, specialization FROM users WHERE id = ?')
    .get(row.doctor_id) as any;
  const visit = db.prepare('SELECT id FROM visits WHERE appointment_id = ?').get(row.id) as any;
  const patient: any = mapPatientBase(patientRow);
  if (includeClinical) {
    patient.allergies = patientAllergies(db, patientRow.id).map((a) => ({
      allergen: a.allergen,
      severity: a.severity,
    }));
    patient.conditions = patientConditions(db, patientRow.id).map((c) => ({ name: c.name }));
  }
  const out: any = {
    id: row.id,
    patientId: row.patient_id,
    doctorId: row.doctor_id,
    date: row.appointment_date,
    slot: row.slot_time,
    type: row.appointment_type,
    tokenNo: row.token_no,
    status: row.status,
    reason: row.reason ?? '',
    createdAt: row.created_at,
    checkedInAt: row.checked_in_at ?? null,
    startedAt: row.started_at ?? null,
    completedAt: row.completed_at ?? null,
    cancelledAt: row.cancelled_at ?? null,
    patient,
    doctor: {
      id: doctor?.id ?? row.doctor_id,
      fullName: doctor?.full_name ?? '',
      title: doctor?.title ?? null,
      specialization: doctor?.specialization ?? null,
    },
  };
  if (visit) out.visitId = visit.id;
  return out;
}

export interface LabOrderFilters {
  clinicId: string;
  orderId?: string;
  status?: string;
  patientId?: string;
  doctorId?: string;
  onlyReady?: boolean;
  limit?: number;
}

export function listLabOrders(db: Db, filters: LabOrderFilters, asOf: string = todayInClinic()): any[] {
  const where: string[] = ['lo.clinic_id = ?'];
  const params: any[] = [filters.clinicId];
  if (filters.patientId) {
    where.push('lo.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.orderId) {
    where.push('lo.id = ?');
    params.push(filters.orderId);
  }
  if (filters.doctorId) {
    where.push('lo.doctor_id = ?');
    params.push(filters.doctorId);
  }
  if (filters.status && filters.status !== 'all') {
    if (filters.status === 'active') {
      where.push("lo.status != 'completed'");
    } else {
      where.push('lo.status = ?');
      params.push(filters.status);
    }
  }
  if (filters.onlyReady) {
    where.push("lo.status = 'completed'");
  }
  const rows = db
    .prepare(
      `SELECT lo.*, p.full_name AS patient_full_name, p.code AS patient_code,
              p.date_of_birth AS patient_dob, p.gender AS patient_gender, p.phone AS patient_phone,
              u.full_name AS doctor_name, a.token_no AS token_no, a.slot_time AS slot_time,
              a.appointment_type AS appointment_type, v.visit_date AS visit_date,
              a.id AS appointment_id
       FROM lab_orders lo
       JOIN patients p ON p.id = lo.patient_id
       JOIN users u ON u.id = lo.doctor_id
       JOIN visits v ON v.id = lo.visit_id
       JOIN appointments a ON a.id = v.appointment_id
       WHERE ${where.join(' AND ')}
       LIMIT ?`,
    )
    .all(...params, Math.min(filters.limit ?? 300, 500)) as any[];
  const items = rows.map((r) => ({
    id: r.id,
    testName: r.test_name,
    testCode: r.test_code ?? '',
    priority: r.priority,
    clinicalNote: r.clinical_note ?? '',
    status: r.status,
    resultValue: r.result_value ?? null,
    resultUnit: r.result_unit ?? null,
    referenceRange: r.reference_range ?? null,
    resultFlag: r.result_flag ?? null,
    resultNotes: r.result_notes ?? null,
    orderedAt: r.ordered_at,
    sampleCollectedAt: r.sample_collected_at ?? null,
    processingAt: r.processing_at ?? null,
    completedAt: r.completed_at ?? null,
    waitingMinutes:
      r.status === 'completed' ? null : Math.max(0, Math.floor((Date.now() - Date.parse(r.ordered_at)) / 60000)),
    turnaroundMinutes: r.completed_at
      ? Math.max(0, Math.floor((Date.parse(r.completed_at) - Date.parse(r.ordered_at)) / 60000))
      : null,
    visitId: r.visit_id,
    patient: {
      id: r.patient_id,
      code: r.patient_code,
      fullName: r.patient_full_name,
      age: ageFromDob(r.patient_dob, asOf),
      gender: r.patient_gender,
      phone: r.patient_phone,
    },
    doctorName: r.doctor_name,
    appointment: {
      tokenNo: r.token_no,
      slotTime: r.slot_time,
      visitDate: r.visit_date,
      type: r.appointment_type,
    },
    appointmentId: r.appointment_id,
  }));
  const statusRank: Record<string, number> = {
    ordered: 0,
    sample_collected: 1,
    processing: 2,
    completed: 3,
  };
  items.sort((a, b) => {
    const ra = statusRank[a.status] ?? 9;
    const rb = statusRank[b.status] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.status === 'completed') {
      return String(b.completedAt ?? '').localeCompare(String(a.completedAt ?? ''));
    }
    if (a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
    return a.orderedAt.localeCompare(b.orderedAt);
  });
  return items;
}

export interface DaycareFilters {
  clinicId: string;
  date?: string;
  patientId?: string;
  includeClinical?: boolean;
}

export function listDaycareSessions(db: Db, filters: DaycareFilters): any[] {
  const where: string[] = ["ds.clinic_id = ?", "ds.status != 'cancelled'", "a.status != 'cancelled'"];
  const params: any[] = [filters.clinicId];
  if (filters.date) {
    where.push('ds.session_date = ?');
    params.push(filters.date);
  }
  if (filters.patientId) {
    where.push('ds.patient_id = ?');
    params.push(filters.patientId);
  }
  const rows = db
    .prepare(
      `SELECT ds.*, p.full_name AS patient_full_name, p.code AS patient_code, p.date_of_birth AS patient_dob,
              p.gender AS patient_gender, p.phone AS patient_phone, u.full_name AS doctor_name,
              u.title AS doctor_title, u.specialization AS doctor_specialization, a.token_no AS token_no,
              a.appointment_type AS appointment_type, v.id AS visit_id, v.status AS visit_status
       FROM daycare_sessions ds
       JOIN patients p ON p.id = ds.patient_id
       JOIN users u ON u.id = ds.doctor_id
       JOIN appointments a ON a.id = ds.appointment_id
       LEFT JOIN visits v ON v.appointment_id = ds.appointment_id
       WHERE ${where.join(' AND ')}
       ORDER BY ds.session_date DESC, ds.scheduled_time DESC
       LIMIT 120`,
    )
    .all(...params) as any[];
  return rows.map((r) => {
    let clinical: any = null;
    if (filters.includeClinical !== false && r.visit_id && r.visit_status === 'finalized') {
      const full = getVisitFull(db, r.visit_id, { includePrevious: false });
      if (full) {
        clinical = {
          visitId: full.id,
          finalized: true,
          diagnoses: full.diagnoses,
          medicines: full.medicines,
          planItems: full.planItems,
          chiefComplaint: full.chiefComplaint,
          followUpDate: full.followUpDate,
        };
      }
    }
    return {
      id: r.id,
      appointmentId: r.appointment_id,
      sessionDate: r.session_date,
      scheduledTime: r.scheduled_time,
      plannedProcedure: r.planned_procedure,
      status: r.status,
      tokenNo: r.token_no ?? null,
      patient: {
        id: r.patient_id,
        code: r.patient_code,
        fullName: r.patient_full_name,
        age: ageFromDob(r.patient_dob),
        gender: r.patient_gender,
        phone: r.patient_phone,
      },
      doctor: {
        id: r.doctor_id,
        fullName: r.doctor_name,
        title: r.doctor_title ?? null,
        specialization: r.doctor_specialization ?? null,
      },
      vitals: {
        bpSystolic: r.bp_systolic ?? null,
        bpDiastolic: r.bp_diastolic ?? null,
        pulse: r.pulse ?? null,
        temperatureC: r.temperature_c ?? null,
        spo2: r.spo2 ?? null,
        weightKg: r.weight_kg ?? null,
      },
      notes: r.notes ?? '',
      recordedAt: r.recorded_at ?? null,
      startedAt: r.started_at ?? null,
      completedAt: r.completed_at ?? null,
      clinical,
    };
  });
}

export function inventoryKey(name: string, strength: string, form: string): string {
  return `${name.trim().toLowerCase()}|${strength.trim().toLowerCase()}|${form.trim().toLowerCase()}`;
}

export function listInventory(db: Db, clinicId: string, q?: string): any[] {
  const term = (q ?? '').trim();
  const rows = term
    ? (db
        .prepare(
          `SELECT * FROM medicines WHERE clinic_id = ? AND (lower(name) LIKE lower(?) OR lower(strength) LIKE lower(?))
           ORDER BY name COLLATE NOCASE ASC`,
        )
        .all(clinicId, `%${term}%`, `%${term}%`) as any[])
    : (db
        .prepare('SELECT * FROM medicines WHERE clinic_id = ? ORDER BY name COLLATE NOCASE ASC')
        .all(clinicId) as any[]);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    strength: r.strength,
    form: r.form,
    unit: r.unit,
    stockQty: r.stock_qty,
    reorderLevel: r.reorder_level,
    priceInr: r.price_inr,
    batchNo: r.batch_no ?? null,
    expiryDate: r.expiry_date ?? null,
    updatedAt: r.updated_at,
    lowStock: r.stock_qty <= r.reorder_level,
  }));
}

export function listPharmacyPrescriptions(db: Db, clinicId: string): any[] {
  const visits = db
    .prepare(
      `SELECT v.id AS visit_id, v.visit_date, v.finalized_at, a.token_no,
              p.id AS patient_id, p.code AS patient_code, p.full_name AS patient_name, p.date_of_birth AS patient_dob,
              p.gender AS patient_gender, u.full_name AS doctor_name,
              d.dispensed_at, d.notes AS dispense_notes, du.full_name AS dispensed_by_name
       FROM visits v
       JOIN patients p ON p.id = v.patient_id
       JOIN users u ON u.id = v.doctor_id
       JOIN appointments a ON a.id = v.appointment_id
       LEFT JOIN pharmacy_dispenses d ON d.visit_id = v.id
       LEFT JOIN users du ON du.id = d.dispensed_by
       WHERE v.clinic_id = ? AND v.status = 'finalized'
         AND EXISTS (SELECT 1 FROM prescription_items pi WHERE pi.visit_id = v.id)
       ORDER BY (d.id IS NULL) DESC, COALESCE(d.dispensed_at, v.finalized_at) DESC`,
    )
    .all(clinicId) as any[];

  const invRows = db
    .prepare('SELECT name, strength, form, stock_qty FROM medicines WHERE clinic_id = ?')
    .all(clinicId) as any[];
  const stockByKey = new Map<string, number>();
  for (const m of invRows) stockByKey.set(inventoryKey(m.name, m.strength, m.form), m.stock_qty);

  return visits.map((v) => {
    const items = (db
      .prepare('SELECT * FROM prescription_items WHERE visit_id = ? ORDER BY position, rowid')
      .all(v.visit_id) as any[]).map((item) => {
      const key = inventoryKey(item.drug_name, item.strength, item.form);
      const stock = stockByKey.has(key) ? (stockByKey.get(key) as number) : null;
      return {
        ...mapMedicineRow(item),
        stock,
        tracked: stock !== null,
        sufficient: stock === null ? true : stock >= item.quantity,
      };
    });
    const diagnoses = (db
      .prepare(
        'SELECT code, name, type FROM visit_diagnoses WHERE visit_id = ? ORDER BY position, rowid',
      )
      .all(v.visit_id) as any[]).map((d) => ({ code: d.code, name: d.name, type: d.type }));
    return {
      visitId: v.visit_id,
      visitDate: v.visit_date,
      finalizedAt: v.finalized_at,
      tokenNo: v.token_no,
      patient: {
        id: v.patient_id,
        code: v.patient_code,
        fullName: v.patient_name,
        age: ageFromDob(v.patient_dob),
        gender: v.patient_gender,
      },
      doctorName: v.doctor_name,
      diagnoses,
      status: v.dispensed_at ? 'dispensed' : 'pending',
      dispensedAt: v.dispensed_at ?? null,
      dispensedByName: v.dispensed_by_name ?? null,
      dispenseNotes: v.dispense_notes ?? '',
      items,
    };
  });
}

