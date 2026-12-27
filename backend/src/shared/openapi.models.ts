import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * OpenAPI-only DTOs. Runtime validation still lives in the shared Validator /
 * visit-payload parsers so the public contract and domain rules stay aligned.
 */

export class ApiErrorIssue {
  @ApiProperty({ example: 'email' })
  field!: string;

  @ApiProperty({ example: 'Enter a valid email address.' })
  message!: string;
}

export class ApiErrorBody {
  @ApiProperty({ example: 'VALIDATION_ERROR' })
  code!: string;

  @ApiProperty({ example: 'Please check the highlighted fields and try again.' })
  message!: string;

  @ApiPropertyOptional({ type: ApiErrorIssue, isArray: true })
  details?: ApiErrorIssue[];
}

export class ApiErrorResponse {
  @ApiProperty({ type: ApiErrorBody })
  error!: ApiErrorBody;
}

export class HealthResponse {
  @ApiProperty({ example: 'ok' })
  status!: string;

  @ApiProperty({ example: 'ok' })
  db!: string;

  @ApiProperty({ example: '2026-12-27T06:30:00.000Z' })
  time!: string;

  @ApiProperty({ example: 'aarogya-os' })
  service!: string;
}

export class LoginRequest {
  @ApiProperty({ example: 'ananya@aarogya.health' })
  email!: string;

  @ApiProperty({ example: 'Aarogya@2026', format: 'password' })
  password!: string;
}

export class SignupRequest {
  @ApiProperty({ example: 'Ananya Rao', minLength: 2, maxLength: 120 })
  fullName!: string;

  @ApiProperty({ example: 'ananya.rao@example.com' })
  email!: string;

  @ApiProperty({ example: '9876543210', description: '10-digit Indian mobile number.' })
  phone!: string;

  @ApiProperty({ example: 'StrongPass@1', format: 'password', minLength: 8 })
  password!: string;
}

export class DemoLoginRequest {
  @ApiProperty({
    enum: ['admin', 'doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'patient'],
    example: 'doctor',
  })
  role!: string;
}

export class PatientAllergyInput {
  @ApiProperty({ example: 'Penicillin' })
  allergen!: string;

  @ApiPropertyOptional({ example: 'Rash and facial swelling' })
  reaction?: string;

  @ApiPropertyOptional({ enum: ['mild', 'moderate', 'severe'], example: 'severe' })
  severity?: string;
}

export class PatientConditionInput {
  @ApiProperty({ example: 'Type 2 diabetes mellitus' })
  name!: string;

  @ApiPropertyOptional({ example: 2016 })
  sinceYear?: number;

  @ApiPropertyOptional({ example: 'On oral therapy' })
  notes?: string;
}

export class CreatePatientRequest {
  @ApiProperty({ example: 'Asha Patel', minLength: 2, maxLength: 120 })
  fullName!: string;

  @ApiProperty({ example: '9812345678', description: '10-digit Indian mobile number' })
  phone!: string;

  @ApiProperty({ enum: ['female', 'male', 'other'], example: 'female' })
  gender!: string;

  @ApiProperty({ format: 'date', example: '1992-04-10' })
  dateOfBirth!: string;

  @ApiPropertyOptional({ example: 'O+' })
  bloodGroup?: string;

  @ApiPropertyOptional({ example: 'Jabalpur' })
  city?: string;

  @ApiPropertyOptional({ example: '12, Civil Lines' })
  address?: string;

  @ApiPropertyOptional({ example: 'Ramesh Patel' })
  emergencyContactName?: string;

  @ApiPropertyOptional({ example: '9000000000' })
  emergencyContactPhone?: string;

  @ApiPropertyOptional({ type: PatientAllergyInput, isArray: true })
  allergies?: PatientAllergyInput[];

  @ApiPropertyOptional({ type: PatientConditionInput, isArray: true })
  conditions?: PatientConditionInput[];

  @ApiPropertyOptional({
    default: false,
    description: 'Register despite a duplicate mobile number (explicit reception override).',
  })
  force?: boolean;
}

export class BookAppointmentRequest {
  @ApiProperty({ example: 'pat-01' })
  patientId!: string;

  @ApiProperty({ example: 'usr-ananya' })
  doctorId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-27' })
  date!: string;

  @ApiProperty({ example: '15:00', description: '15-minute slot in HH:MM format' })
  slot!: string;

  @ApiPropertyOptional({ enum: ['opd', 'followup', 'daycare'], example: 'opd' })
  type?: string;

  @ApiPropertyOptional({ example: 'Fever and sore throat' })
  reason?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'For today only; immediately adds the patient to the doctor queue.',
  })
  checkIn?: boolean;
}

export class CancelAppointmentRequest {
  @ApiPropertyOptional({ example: 'Patient requested a later date' })
  reason?: string;
}

export class VisitVitals {
  @ApiPropertyOptional({ nullable: true, example: 36.8, minimum: 30, maximum: 45 })
  temperatureC?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 130, minimum: 50, maximum: 300 })
  bpSystolic?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 84, minimum: 30, maximum: 200 })
  bpDiastolic?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 78, minimum: 20, maximum: 250 })
  pulse?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 16, minimum: 5, maximum: 80 })
  respRate?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 98, minimum: 50, maximum: 100 })
  spo2?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 72, minimum: 0.5, maximum: 400 })
  weightKg?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 165, minimum: 20, maximum: 250 })
  heightCm?: number | null;
}

export class VisitDiagnosisInput {
  @ApiProperty({ example: 'E11.9', maxLength: 20 })
  code!: string;

  @ApiProperty({ example: 'Type 2 diabetes mellitus without complications', maxLength: 160 })
  name!: string;

  @ApiPropertyOptional({ enum: ['primary', 'secondary'], example: 'primary' })
  type?: string;

  @ApiPropertyOptional({ example: '' })
  notes?: string;
}

export class VisitMedicineInput {
  @ApiProperty({ example: 'Metformin', maxLength: 120 })
  drugName!: string;

  @ApiPropertyOptional({ example: '500 mg' })
  strength?: string;

  @ApiPropertyOptional({ example: 'Tablet' })
  form?: string;

  @ApiPropertyOptional({ example: '1 tablet' })
  dose?: string;

  @ApiPropertyOptional({ example: 'Twice daily' })
  frequency?: string;

  @ApiPropertyOptional({ example: 'After food' })
  timing?: string;

  @ApiPropertyOptional({ example: 30, minimum: 1, maximum: 365 })
  durationDays?: number;

  @ApiPropertyOptional({ example: 60, minimum: 1, maximum: 10000 })
  quantity?: number;

  @ApiPropertyOptional({ example: 'Take with water.' })
  instructions?: string;
}

export class VisitLabOrderInput {
  @ApiProperty({ example: 'HbA1c' })
  testName!: string;

  @ApiPropertyOptional({ example: '4548-4' })
  testCode?: string;

  @ApiPropertyOptional({ enum: ['routine', 'urgent'], example: 'routine' })
  priority?: string;

  @ApiPropertyOptional({ example: 'Assess 3-month glycaemic control' })
  clinicalNote?: string;
}

export class VisitPlanItemInput {
  @ApiProperty({ enum: ['advice', 'exercise', 'food'], example: 'advice' })
  category!: string;

  @ApiProperty({ example: 'Return sooner if symptoms worsen.' })
  text!: string;
}

export class VisitDraftRequest {
  @ApiPropertyOptional({ example: 'Increased thirst and fatigue for 2 weeks' })
  chiefComplaint?: string;

  @ApiPropertyOptional({ example: '2 weeks' })
  duration?: string;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 10, example: 5 })
  severity?: number | null;

  @ApiPropertyOptional()
  historyNotes?: string;

  @ApiPropertyOptional()
  examinationNotes?: string;

  @ApiPropertyOptional()
  clinicalNotes?: string;

  @ApiPropertyOptional({ type: VisitVitals })
  vitals?: VisitVitals;

  @ApiPropertyOptional({ type: VisitDiagnosisInput, isArray: true })
  diagnoses?: VisitDiagnosisInput[];

  @ApiPropertyOptional({ type: VisitMedicineInput, isArray: true })
  medicines?: VisitMedicineInput[];

  @ApiPropertyOptional({ type: VisitLabOrderInput, isArray: true })
  labOrders?: VisitLabOrderInput[];

  @ApiPropertyOptional({ type: VisitPlanItemInput, isArray: true })
  planItems?: VisitPlanItemInput[];

  @ApiPropertyOptional({ format: 'date', nullable: true, example: '2027-01-10' })
  followUpDate?: string | null;

  @ApiPropertyOptional({ example: 'Cardiology, Dr. Rohan Deshmukh' })
  referredTo?: string;
}

export class LabResultUpdateRequest {
  @ApiPropertyOptional({ enum: ['collect', 'process', 'complete'], example: 'collect' })
  action?: string;

  @ApiPropertyOptional({ example: '7.8' })
  resultValue?: string;

  @ApiPropertyOptional({ example: '%' })
  resultUnit?: string;

  @ApiPropertyOptional({ example: '4.0–5.6' })
  referenceRange?: string;

  @ApiPropertyOptional({ enum: ['normal', 'high', 'low', 'critical'], example: 'high' })
  resultFlag?: string;

  @ApiPropertyOptional({ example: 'Above target; review therapy and adherence.' })
  resultNotes?: string;
}

export class CareUpdateRequest {
  @ApiPropertyOptional({ enum: ['in_progress', 'completed'], example: 'in_progress' })
  status?: string;

  @ApiPropertyOptional({ example: 138 })
  bpSystolic?: number;

  @ApiPropertyOptional({ example: 86 })
  bpDiastolic?: number;

  @ApiPropertyOptional({ example: 78 })
  pulse?: number;

  @ApiPropertyOptional({ example: 36.8 })
  temperatureC?: number;

  @ApiPropertyOptional({ example: 98 })
  spo2?: number;

  @ApiPropertyOptional({ example: 72 })
  weightKg?: number;

  @ApiPropertyOptional({ example: 'Dressing changed; foot looks clean.' })
  notes?: string;
}

export class DispenseRequest {
  @ApiPropertyOptional({ example: 'Dispensed with counselling.' })
  notes?: string;
}

export class RestockRequest {
  @ApiProperty({ example: 30, minimum: 1, maximum: 100000 })
  quantity!: number;
}

export class AdminCreateUserRequest {
  @ApiProperty({ example: 'Dr. Nisha Kulkarni' })
  fullName!: string;

  @ApiProperty({ example: 'nisha@aarogya.health' })
  email!: string;

  @ApiProperty({
    enum: ['doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'patient'],
    example: 'doctor',
    description: 'Built-in role key or a custom role key returned by GET /access/roles.',
  })
  role!: string;

  @ApiProperty({ example: 'StrongPass@2026', minLength: 8 })
  password!: string;

  @ApiPropertyOptional({ example: 'Duty Medical Officer' })
  title?: string;

  @ApiPropertyOptional({ example: 'General Medicine' })
  specialization?: string;

  @ApiPropertyOptional({ example: 'MPMC/2020/12345' })
  registrationNo?: string;

  @ApiPropertyOptional({ example: '9826311099' })
  phone?: string;

  @ApiPropertyOptional({
    example: 'pat-01',
    description: 'Required when role is patient: the patient record this portal account may view.',
  })
  patientId?: string;
}

export class AdminUpdateUserAccessRequest {
  @ApiProperty({ example: false, description: 'false pauses access and ends active sessions.' })
  isActive!: boolean;
}

export class UpdateAccessUserRequest {
  @ApiPropertyOptional({
    example: false,
    description: 'false pauses access and ends all sessions; true restores the account.',
  })
  isActive?: boolean;

  @ApiPropertyOptional({
    example: 'assistant',
    description: 'A role key from the clinic role catalogue; must be strictly below the actor.',
  })
  role?: string;

  @ApiPropertyOptional({
    example: 'pat-01',
    description: 'Required when assigning the patient portal role; links the account to one patient.',
  })
  patientId?: string | null;
}

export class CreateRoleRequest {
  @ApiProperty({ example: 'Phlebotomist', minLength: 2, maxLength: 80 })
  name!: string;

  @ApiPropertyOptional({ example: 'Collects samples and uploads lab reports for the clinic.' })
  description?: string;

  @ApiProperty({
    example: 30,
    minimum: 1,
    maximum: 99,
    description: 'Seniority rank. A manager can only create and assign roles below their own level.',
  })
  level!: number;

  @ApiProperty({
    type: String,
    isArray: true,
    example: ['patients.read', 'labs.read', 'labs.manage'],
    description: 'Capability keys from the permission catalogue (must be a subset of the actor’s grants).',
  })
  permissions!: string[];
}

export class UpdateRoleRequest {
  @ApiPropertyOptional({ example: 'Senior Phlebotomist' })
  name?: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional({ example: 35 })
  level?: number;

  @ApiPropertyOptional({ type: String, isArray: true, example: ['patients.read', 'labs.read'] })
  permissions?: string[];
}

export class IntakeVitalsRequest {
  @ApiPropertyOptional({ nullable: true, example: 72, minimum: 0.5, maximum: 400 })
  weightKg?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 165, minimum: 20, maximum: 250 })
  heightCm?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 138, minimum: 50, maximum: 300 })
  bpSystolic?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 86, minimum: 30, maximum: 200 })
  bpDiastolic?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 78, minimum: 20, maximum: 250 })
  pulse?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 36.8, minimum: 30, maximum: 45 })
  temperatureC?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 98, minimum: 50, maximum: 100 })
  spo2?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 142, minimum: 20, maximum: 800 })
  bloodSugarMgDl?: number | null;

  @ApiPropertyOptional({ example: 'Fasting sample on arrival.' })
  notes?: string;
}


export class CreateReceiptRequest {
  @ApiProperty({ example: 'pat-01' })
  patientId!: string;

  @ApiPropertyOptional({ example: 'visit-sunita-3' })
  visitId?: string;

  @ApiProperty({ example: 700, minimum: 1, maximum: 10000000 })
  amountInr!: number;

  @ApiProperty({
    enum: ['consultation', 'lab', 'pharmacy', 'daycare', 'procedure', 'other'],
    example: 'consultation',
  })
  category!: 'consultation' | 'lab' | 'pharmacy' | 'daycare' | 'procedure' | 'other';

  @ApiProperty({ enum: ['cash', 'upi', 'card', 'bank', 'other'], example: 'upi' })
  method!: 'cash' | 'upi' | 'card' | 'bank' | 'other';

  @ApiPropertyOptional({ example: 'OPD consultation' })
  notes?: string;
}
