/** Role key — built-in or a custom role key returned by /access/roles. */
export type Role = string;

interface ClinicInfo {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  timezone: string;
  patientPrefix: string;
  planName: string;
  planPriceInr: number;
  planRenewalDate: string;
  planSeats: number;
}

export interface User {
  id: string;
  clinicId: string;
  fullName: string;
  email: string;
  role: Role;
  roleId: string;
  roleName: string;
  level: number;
  permissions: string[];
  homePath: string;
  managerId: string | null;
  patientId: string | null;
  title: string | null;
  specialization: string | null;
  registrationNo: string | null;
  phone: string | null;
  clinic: ClinicInfo;
}

export interface DemoRole {
  role: Role;
  label: string;
  description: string;
  icon: string;
}

export interface AuthConfig {
  demoMode: boolean;
  clinicName: string;
  tagline: string;
  demoRoles: DemoRole[];
}

export interface RoleDefinition {
  id: string;
  key: string;
  name: string;
  description: string;
  level: number;
  permissions: string[];
  homePath: string;
  isSystem: boolean;
  isActive: boolean;
  userCount: number;
  assignable: boolean;
  editable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PermissionDefinition {
  key: string;
  label: string;
  group: string;
  allowed: boolean;
  delegable: boolean;
}

export type Severity = 'mild' | 'moderate' | 'severe';

export interface Allergy {
  id?: string;
  allergen: string;
  reaction?: string;
  severity: Severity;
}

export interface Condition {
  id?: string;
  name: string;
  sinceYear?: number | null;
  notes?: string;
}

export interface PatientBase {
  id: string;
  clinicId: string;
  code: string;
  fullName: string;
  phone: string;
  gender: 'female' | 'male' | 'other';
  dateOfBirth: string;
  age: number;
  bloodGroup: string | null;
  address: string;
  city: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientListItem {
  id: string;
  code: string;
  fullName: string;
  phone: string;
  gender: 'female' | 'male' | 'other';
  dateOfBirth: string;
  age: number;
  bloodGroup: string | null;
  city: string;
  lastVisitDate: string | null;
  nextAppointmentDate: string | null;
  allergies?: Array<{ allergen: string; severity: string }>;
  conditions?: Array<{ name: string }>;
}

interface PatientStats {
  totalVisits: number;
  lastVisitDate: string | null;
  followUpDate: string | null;
  nextAppointmentDate: string | null;
}

export interface PatientDetail {
  patient: PatientBase & {
    clinicalAccess: boolean;
    allergies?: Allergy[];
    conditions?: Condition[];
    stats: PatientStats;
  };
  appointments?: Appointment[];
  visits?: VisitSummary[];
  labs?: LabOrder[];
  daycareSessions?: DaycareSession[];
}

export interface Vitals {
  temperatureC: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  pulse: number | null;
  respRate: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
}

export interface VitalsWithBmi extends Vitals {
  bmi: number | null;
}

interface Diagnosis {
  id: string;
  code: string;
  name: string;
  type: 'primary' | 'secondary';
  notes: string;
}

interface Medicine {
  id: string;
  drugName: string;
  strength: string;
  form: string;
  dose: string;
  frequency: string;
  timing: string;
  durationDays: number;
  quantity: number;
  instructions: string;
}

interface PlanItem {
  id: string;
  category: 'advice' | 'exercise' | 'food';
  text: string;
}

export type LabStatus = 'ordered' | 'sample_collected' | 'processing' | 'completed';
export type LabFlag = 'normal' | 'high' | 'low' | 'critical';

export interface LabOrder {
  id: string;
  testName: string;
  testCode: string;
  priority: 'routine' | 'urgent';
  clinicalNote: string;
  status: LabStatus;
  resultValue: string | null;
  resultUnit: string | null;
  referenceRange: string | null;
  resultFlag: LabFlag | null;
  resultNotes: string | null;
  orderedAt: string;
  sampleCollectedAt: string | null;
  processingAt: string | null;
  completedAt: string | null;
  waitingMinutes: number | null;
  turnaroundMinutes: number | null;
  visitId: string;
  patient: {
    id: string;
    code: string;
    fullName: string;
    age: number;
    gender: string;
    phone: string;
  };
  doctorName: string;
  appointment: { tokenNo: number; slotTime: string; visitDate: string; type: string };
  appointmentId: string;
}

export interface VisitSummary {
  id: string;
  appointmentId: string;
  visitDate: string;
  status: 'draft' | 'finalized';
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  examinationNotes: string;
  clinicalNotes: string;
  historyNotes: string;
  doctorName: string;
  doctorTitle: string | null;
  diagnoses: Diagnosis[];
  medicines: Medicine[];
  planItems: PlanItem[];
  vitals: VitalsWithBmi;
  followUpDate: string | null;
  referredTo: string;
  finalizedAt: string | null;
  appointment: VisitAppointment;
}

interface VisitAppointment {
  id: string;
  tokenNo: number;
  slotTime: string;
  appointmentType: string;
  status: string;
  reason: string;
  date: string;
}

interface PreviousVisit {
  id: string;
  visitDate: string;
  chiefComplaint: string;
  diagnoses: Diagnosis[];
  medicines: Medicine[];
  planItems: PlanItem[];
  vitals: VitalsWithBmi;
  followUpDate: string | null;
  doctorName: string;
  finalizedAt: string | null;
}

export interface VisitFull {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  doctorName: string;
  visitDate: string;
  status: 'draft' | 'finalized';
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  historyNotes: string;
  examinationNotes: string;
  clinicalNotes: string;
  vitals: VitalsWithBmi;
  diagnoses: Diagnosis[];
  medicines: Medicine[];
  labOrders: LabOrderInVisit[];
  planItems: PlanItem[];
  followUpDate: string | null;
  referredTo: string;
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
  finalizedBy: string | null;
  appointment: VisitAppointment;
  patient: PatientBase & { allergies: Allergy[]; conditions: Condition[] };
  clinic: { name: string; address: string; city: string; phone: string; email: string };
  doctor: {
    id: string;
    fullName: string;
    title: string | null;
    specialization: string | null;
    registrationNo: string | null;
  };
  previousVisit?: PreviousVisit | null;
}

export interface LabOrderInVisit {
  id: string;
  testName: string;
  testCode: string;
  priority: 'routine' | 'urgent';
  clinicalNote: string;
  status: LabStatus;
  resultValue: string | null;
  resultUnit: string | null;
  referenceRange: string | null;
  resultFlag: LabFlag | null;
  resultNotes: string | null;
  orderedAt: string;
  sampleCollectedAt: string | null;
  processingAt: string | null;
  completedAt: string | null;
}

export interface DraftDiagnosis {
  code: string;
  name: string;
  type: 'primary' | 'secondary';
  notes: string;
}

export interface DraftMedicine {
  drugName: string;
  strength: string;
  form: string;
  dose: string;
  frequency: string;
  timing: string;
  durationDays: number;
  quantity: number;
  instructions: string;
}

export interface DraftLabOrder {
  testName: string;
  testCode: string;
  priority: 'routine' | 'urgent';
  clinicalNote: string;
}

export interface DraftPlanItem {
  category: 'advice' | 'exercise' | 'food';
  text: string;
}

export interface DraftPayload {
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  historyNotes: string;
  examinationNotes: string;
  clinicalNotes: string;
  vitals: Vitals;
  diagnoses: DraftDiagnosis[];
  medicines: DraftMedicine[];
  labOrders: DraftLabOrder[];
  planItems: DraftPlanItem[];
  followUpDate: string | null;
  referredTo: string;
}

interface DoctorMini {
  id: string;
  fullName: string;
  title: string | null;
  specialization: string | null;
}

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  date: string;
  slot: string;
  type: 'opd' | 'followup' | 'daycare';
  tokenNo: number;
  status: 'booked' | 'checked_in' | 'in_consult' | 'completed' | 'cancelled';
  reason: string;
  createdAt: string;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  patient: PatientBase & {
    allergies?: Array<{ allergen: string; severity: string }>;
    conditions?: Array<{ name: string }>;
  };
  doctor: DoctorMini;
  visitId?: string;
}

export interface DoctorSummary extends DoctorMini {
  todayCount: number;
}

export interface ReceptionOverview {
  date: string;
  stats: {
    total: number;
    booked: number;
    checkedIn: number;
    inConsult: number;
    completed: number;
    cancelled: number;
  };
  appointments: Appointment[];
  doctors: DoctorSummary[];
}

interface FollowUp {
  patientId: string;
  patientName: string;
  age: number;
  gender: string;
  visitId: string;
  visitDate: string;
  followUpDate: string;
  chiefComplaint: string;
}

interface ReadyResult {
  orderId: string;
  patientId: string;
  patientName: string;
  testName: string;
  flag: LabFlag | null;
  completedAt: string | null;
  visitId: string;
}

interface RecentPatient {
  id: string;
  fullName: string;
  age: number;
  gender: string;
  code: string;
  lastVisitId: string;
  lastVisitDate: string;
  diagnosis: string;
}

export interface DoctorOverview {
  date: string;
  stats: {
    total: number;
    booked: number;
    checkedIn: number;
    inConsult: number;
    completed: number;
    resultsReady: number;
  };
  queue: Appointment[];
  followUps: FollowUp[];
  resultsReady: ReadyResult[];
  recentPatients: RecentPatient[];
}

export interface PharmacyRxItem extends Medicine {
  stock: number | null;
  tracked: boolean;
  sufficient: boolean;
}

export interface PharmacyRx {
  visitId: string;
  visitDate: string;
  finalizedAt: string | null;
  tokenNo: number;
  patient: { id: string; code: string; fullName: string; age: number; gender: string };
  doctorName: string;
  diagnoses: Array<{ code: string; name: string; type: string }>;
  status: 'pending' | 'dispensed';
  dispensedAt: string | null;
  dispensedByName: string | null;
  dispenseNotes: string;
  items: PharmacyRxItem[];
}

export interface InventoryItem {
  id: string;
  name: string;
  strength: string;
  form: string;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  priceInr: number;
  batchNo: string | null;
  expiryDate: string | null;
  updatedAt: string;
  lowStock: boolean;
}

interface DaycareClinical {
  visitId: string;
  finalized: boolean;
  diagnoses: Diagnosis[];
  medicines: Medicine[];
  planItems: PlanItem[];
  chiefComplaint: string;
  followUpDate: string | null;
}

export interface DaycareSession {
  id: string;
  appointmentId: string;
  sessionDate: string;
  scheduledTime: string;
  plannedProcedure: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  tokenNo: number | null;
  patient: { id: string; code: string; fullName: string; age: number; gender: string; phone: string };
  doctor: DoctorMini;
  vitals: {
    bpSystolic: number | null;
    bpDiastolic: number | null;
    pulse: number | null;
    temperatureC: number | null;
    spo2: number | null;
    weightKg: number | null;
  };
  notes: string;
  recordedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  clinical: DaycareClinical | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: 'info' | 'urgent' | 'lab' | 'pharmacy' | 'appointment' | 'care';
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
}

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  roleName: string;
  roleLevel: number;
  isPending: boolean;
  title: string | null;
  specialization: string | null;
  registrationNo: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  managerId: string | null;
  managerName: string | null;
  patientId: string | null;
  patientName: string | null;
  manageable?: boolean;
}

export interface AuditRow {
  id: string;
  actorName: string;
  actorRole: Role | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOverview {
  clinic: {
    name: string;
    city: string;
    planName: string;
    planPriceInr: number;
    planRenewalDate: string;
    planSeats: number;
  };
  staff: {
    total: number;
    active: number;
    doctors: number;
    assistants: number;
    receptionists: number;
    nurses: number;
    pharmacists: number;
    lab: number;
    admins: number;
    other: number;
  };
  totalPatients: number;
  last7Days: {
    appointments: number;
    completedVisits: number;
    dispenses: number;
    labOrdersCompleted: number;
  };
  pendingLabOrders: number;
  appointmentsSeries: Array<{ date: string; count: number; completed: number }>;
  planUsage: { seatsUsed: number; seatsTotal: number; utilizationPct: number; renewalDate: string };
  recentAudit: AuditRow[];
}

export interface IntakeVitalsRecord {
  id: string;
  appointmentId: string;
  patientId: string;
  patientName: string | null;
  appointmentDate: string | null;
  slotTime: string | null;
  tokenNo: number | null;
  recordedById: string | null;
  recordedByName: string | null;
  recordedAt: string;
  updatedAt: string;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  pulse: number | null;
  temperatureC: number | null;
  spo2: number | null;
  bloodSugarMgDl: number | null;
  notes: string;
}

export interface PaymentReceipt {
  id: string;
  receiptNo: string;
  patientId: string;
  patientName: string;
  patientCode: string;
  visitId: string | null;
  amountInr: number;
  category: 'consultation' | 'lab' | 'pharmacy' | 'daycare' | 'procedure' | 'other';
  method: 'cash' | 'upi' | 'card' | 'bank' | 'other';
  notes: string;
  issuedById: string | null;
  issuedByName: string | null;
  issuedAt: string;
}

export interface PatientPortalOverview {
  patient: PatientBase & { allergies: Allergy[]; conditions: Condition[] };
  clinic: { name: string; city: string; phone: string; email: string; address: string };
  prescriptions: VisitFull[];
  labReports: LabOrder[];
  receipts: PaymentReceipt[];
  generatedAt: string;
}
