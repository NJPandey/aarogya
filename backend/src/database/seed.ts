import type { Db } from '../database/db';
import { addDays, nowIso, todayInClinic, withTransaction } from '../database/db';
import { hashPassword } from '../shared/auth';
import { ensureSystemRoles } from '../shared/roles';

const DEMO_PASSWORD = 'Aarogya@2026';

const CLINIC_ID = 'clinic-aarogya';

const USERS = {
  admin: 'usr-admin',
  ananya: 'usr-ananya',
  rohan: 'usr-rohan',
  sneha: 'usr-sneha',
  pooja: 'usr-pooja',
  lata: 'usr-lata',
  rakesh: 'usr-rakesh',
  imran: 'usr-imran',
  assistant: 'usr-assistant',
  patient: 'usr-sunita',
} as const;

function isoAt(date: string, time: string): string {
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}

interface SeedLab {
  testName: string;
  testCode?: string;
  priority?: 'routine' | 'urgent';
  clinicalNote?: string;
  status?: 'ordered' | 'sample_collected' | 'processing' | 'completed';
  resultValue?: string | null;
  resultUnit?: string | null;
  referenceRange?: string | null;
  resultFlag?: 'normal' | 'high' | 'low' | 'critical' | null;
  resultNotes?: string | null;
  orderedAt?: string;
  sampleCollectedAt?: string | null;
  processingAt?: string | null;
  completedAt?: string | null;
}

interface SeedDiagnosis {
  code: string;
  name: string;
  type?: 'primary' | 'secondary';
  notes?: string;
}

interface SeedMedicine {
  drugName: string;
  strength: string;
  form: string;
  dose: string;
  frequency: string;
  timing: string;
  durationDays: number;
  quantity: number;
  instructions?: string;
  position?: number;
}

interface SeedPlan {
  category: 'advice' | 'exercise' | 'food';
  text: string;
}

interface SeedVisitOptions {
  id: string;
  appointmentId?: string;
  patientId: string;
  doctorId: string;
  date: string;
  slot?: string;
  tokenNo?: number;
  type?: string;
  reason?: string;
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  historyNotes?: string;
  examinationNotes?: string;
  clinicalNotes?: string;
  vitals?: {
    temperatureC?: number | null;
    bpSystolic?: number | null;
    bpDiastolic?: number | null;
    pulse?: number | null;
    respRate?: number | null;
    spo2?: number | null;
    weightKg?: number | null;
    heightCm?: number | null;
  };
  diagnoses: SeedDiagnosis[];
  medicines?: SeedMedicine[];
  labs?: SeedLab[];
  planItems?: SeedPlan[];
  followUpDate?: string | null;
  referredTo?: string;
  finalizedAt?: string;
  dispensed?: boolean;
  dispensedAt?: string;
}

function seedVisit(db: Db, o: SeedVisitOptions): void {
  const finalizedAt = o.finalizedAt ?? isoAt(o.date, '10:25');
  if (!o.appointmentId) {
    const appointmentId = `apt-${o.id}`;
    db.prepare(
      `INSERT INTO appointments
         (id, clinic_id, patient_id, doctor_id, appointment_date, slot_time, appointment_type,
          token_no, status, reason, created_by, created_at, checked_in_at, started_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?)`,
    ).run(
      appointmentId,
      CLINIC_ID,
      o.patientId,
      o.doctorId,
      o.date,
      o.slot ?? '10:00',
      o.type ?? 'followup',
      o.tokenNo ?? 1,
      o.reason ?? o.chiefComplaint,
      USERS.pooja,
      isoAt(addDays(o.date, -1), '16:00'),
      isoAt(o.date, '09:55'),
      isoAt(o.date, '10:02'),
      finalizedAt,
    );
    o.appointmentId = appointmentId;
  }
  const v = {
    temperatureC: 36.8,
    bpSystolic: 124,
    bpDiastolic: 80,
    pulse: 76,
    respRate: 16,
    spo2: 98,
    weightKg: 65,
    heightCm: 165,
    ...(o.vitals ?? {}),
  };
  db.prepare(
    `INSERT INTO visits
       (id, clinic_id, appointment_id, patient_id, doctor_id, visit_date, status, chief_complaint, duration,
        severity, history_notes, examination_notes, clinical_notes, temperature_c, bp_systolic, bp_diastolic,
        pulse, resp_rate, spo2, weight_kg, height_cm, follow_up_date, referred_to, created_at, updated_at,
        finalized_at, finalized_by)
     VALUES (?, ?, ?, ?, ?, ?, 'finalized', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    o.id,
    CLINIC_ID,
    o.appointmentId,
    o.patientId,
    o.doctorId,
    o.date,
    o.chiefComplaint,
    o.duration,
    o.severity,
    o.historyNotes ?? '',
    o.examinationNotes ?? '',
    o.clinicalNotes ?? '',
    v.temperatureC,
    v.bpSystolic,
    v.bpDiastolic,
    v.pulse,
    v.respRate,
    v.spo2,
    v.weightKg,
    v.heightCm,
    o.followUpDate ?? null,
    o.referredTo ?? '',
    isoAt(o.date, '10:02'),
    finalizedAt,
    finalizedAt,
    o.doctorId,
  );

  const insertDx = db.prepare(
    'INSERT INTO visit_diagnoses (id, visit_id, code, name, type, notes, position) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  o.diagnoses.forEach((d, i) => {
    insertDx.run(
      `dx-${o.id}-${i + 1}`,
      o.id,
      d.code,
      d.name,
      d.type ?? 'primary',
      d.notes ?? '',
      i,
    );
  });

  const insertMed = db.prepare(
    `INSERT INTO prescription_items
       (id, visit_id, drug_name, strength, form, dose, frequency, timing, duration_days, quantity, instructions, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  (o.medicines ?? []).forEach((m, i) => {
    insertMed.run(
      `rxi-${o.id}-${i + 1}`,
      o.id,
      m.drugName,
      m.strength,
      m.form,
      m.dose,
      m.frequency,
      m.timing,
      m.durationDays,
      m.quantity,
      m.instructions ?? '',
      m.position ?? i,
    );
  });

  const insertLab = db.prepare(
    `INSERT INTO lab_orders
       (id, clinic_id, visit_id, patient_id, doctor_id, test_name, test_code, priority, clinical_note, status,
        result_value, result_unit, reference_range, result_flag, result_notes, performed_by, ordered_at,
        sample_collected_at, processing_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  (o.labs ?? []).forEach((l, i) => {
    const status = l.status ?? 'ordered';
    const orderedAt = l.orderedAt ?? isoAt(o.date, '10:25');
    const sampleCollectedAt =
      l.sampleCollectedAt ??
      (status === 'processing' || status === 'completed' ? isoAt(o.date, '11:15') : null);
    const processingAt =
      l.processingAt ?? (status === 'completed' ? isoAt(o.date, '11:40') : null);
    const completedAt =
      l.completedAt ?? (status === 'completed' ? isoAt(o.date, '16:30') : null);
    insertLab.run(
      `lab-${o.id}-${i + 1}`,
      CLINIC_ID,
      o.id,
      o.patientId,
      o.doctorId,
      l.testName,
      l.testCode ?? null,
      l.priority ?? 'routine',
      l.clinicalNote ?? '',
      status,
      l.resultValue ?? null,
      l.resultUnit ?? null,
      l.referenceRange ?? null,
      l.resultFlag ?? null,
      l.resultNotes ?? null,
      status === 'completed' ? USERS.imran : null,
      orderedAt,
      sampleCollectedAt,
      processingAt,
      completedAt,
    );
  });

  const insertPlan = db.prepare(
    'INSERT INTO plan_items (id, visit_id, category, text, position) VALUES (?, ?, ?, ?, ?)',
  );
  (o.planItems ?? []).forEach((p, i) => {
    insertPlan.run(`plan-${o.id}-${i + 1}`, o.id, p.category, p.text, i);
  });

  if (o.dispensed !== false && (o.medicines ?? []).length > 0) {
    db.prepare(
      `INSERT INTO pharmacy_dispenses (id, visit_id, clinic_id, dispensed_by, dispensed_at, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      `disp-${o.id}`,
      o.id,
      CLINIC_ID,
      USERS.rakesh,
      o.dispensedAt ?? isoAt(o.date, '11:05'),
      '',
    );
  }
}

export function seedDemo(db: Db): void {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM clinics').get() as { n: number };
  if (Number(existing.n) > 0) return;

  const today = todayInClinic();
  const now = nowIso();
  const demoHash = hashPassword(DEMO_PASSWORD);

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO clinics
         (id, name, city, address, phone, email, timezone, patient_prefix, next_patient_seq,
          plan_name, plan_price_inr, plan_renewal_date, plan_seats, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      CLINIC_ID,
      'Aarogya OPD & Day Care',
      'Jabalpur',
      '12, Civil Lines, Near Wright Town, Jabalpur, Madhya Pradesh 482002',
      '0761-4002200',
      'care@aarogya.health',
      'Asia/Kolkata',
      'A1',
      17,
      'Clinic Pro',
      5999,
      addDays(today, 24),
      15,
      now,
    );

    ensureSystemRoles(db, CLINIC_ID);

    const insertUser = db.prepare(
      `INSERT INTO users
         (id, clinic_id, full_name, email, password_hash, role, title, specialization, registration_no, phone, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    );
    const userRows: Array<[string, string, string, string, string | null, string | null, string | null, string, string]> = [
      [USERS.admin, 'Kabir Mehta', 'admin@aarogya.health', 'admin', 'Founder & Platform Admin', null, null, '9876500000', addDays(today, -420)],
      [USERS.ananya, 'Dr. Ananya Sharma', 'ananya@aarogya.health', 'doctor', 'General Physician', 'Internal Medicine', 'MPMC/2012/44121', '9876500001', addDays(today, -380)],
      [USERS.rohan, 'Dr. Rohan Deshmukh', 'rohan@aarogya.health', 'doctor', 'Consultant Cardiologist', 'Cardiology', 'MPMC/2009/38210', '9876500002', addDays(today, -300)],
      [USERS.sneha, 'Dr. Sneha Kulkarni', 'sneha@aarogya.health', 'doctor', 'Paediatrician', 'Paediatrics', 'MPMC/2015/50127', '9876500003', addDays(today, -240)],
      [USERS.pooja, 'Pooja Sahu', 'pooja@aarogya.health', 'receptionist', 'Front Desk Executive', null, null, '9876500004', addDays(today, -200)],
      [USERS.lata, 'Sister Lata Yadav', 'lata@aarogya.health', 'nurse', 'Day Care In-charge', 'Day Care', null, '9876500005', addDays(today, -195)],
      [USERS.rakesh, 'Rakesh Gupta', 'rakesh@aarogya.health', 'pharmacist', 'Pharmacist', 'Pharmacy', null, '9876500006', addDays(today, -190)],
      [USERS.imran, 'Imran Qureshi', 'imran@aarogya.health', 'lab', 'Lab Technologist', 'Diagnostics', null, '9876500007', addDays(today, -188)],
      [USERS.assistant, 'Meera Joshi', 'meera@aarogya.health', 'assistant', 'Doctor Assistant', null, null, '9876500008', addDays(today, -180)],
      [USERS.patient, 'Sunita Verma', 'sunita@aarogya.health', 'patient', null, null, null, '9826311001', addDays(today, -150)],
    ];
    for (const [id, name, email, role, title, spec, reg, phone, createdDate] of userRows) {
      insertUser.run(
        id,
        CLINIC_ID,
        name,
        email,
        demoHash,
        role,
        title,
        spec,
        reg,
        phone,
        isoAt(createdDate, '10:00'),
      );
    }

    const patientRows: Array<{
      id: string;
      name: string;
      dob: string;
      gender: string;
      blood: string;
      phone: string;
      area: string;
      emergency?: string;
      emergencyPhone?: string;
    }> = [
      { id: 'pat-01', name: 'Sunita Verma', dob: '1972-04-15', gender: 'female', blood: 'B+', phone: '9826311001', area: 'Wright Town', emergency: 'Rakesh Verma', emergencyPhone: '9826311091' },
      { id: 'pat-02', name: 'Arjun Patel', dob: '2018-08-09', gender: 'male', blood: 'O+', phone: '9826311002', area: 'Napier Town', emergency: 'Neha Patel', emergencyPhone: '9826311092' },
      { id: 'pat-03', name: 'Ramesh Tiwari', dob: '1964-01-22', gender: 'male', blood: 'A+', phone: '9826311003', area: 'Vijay Nagar', emergency: 'Shobha Tiwari', emergencyPhone: '9826311093' },
      { id: 'pat-04', name: 'Fatima Begum', dob: '1987-06-30', gender: 'female', blood: 'O+', phone: '9826311004', area: 'Adhartal', emergency: 'Imran Begum', emergencyPhone: '9826311094' },
      { id: 'pat-05', name: 'Mohan Lal', dob: '1959-11-05', gender: 'male', blood: 'B+', phone: '9826311005', area: 'Ranjhi', emergency: 'Suresh Lal', emergencyPhone: '9826311095' },
      { id: 'pat-06', name: 'Kavita Jain', dob: '1981-02-18', gender: 'female', blood: 'AB+', phone: '9826311006', area: 'Civil Lines', emergency: 'Anil Jain', emergencyPhone: '9826311096' },
      { id: 'pat-07', name: 'Devendra Singh', dob: '1968-09-27', gender: 'male', blood: 'O+', phone: '9826311007', area: 'Wright Town', emergency: 'Meena Singh', emergencyPhone: '9826311097' },
      { id: 'pat-08', name: 'Priya Nair', dob: '1997-03-12', gender: 'female', blood: 'A+', phone: '9826311008', area: 'Napier Town', emergency: 'Suresh Nair', emergencyPhone: '9826311098' },
      { id: 'pat-09', name: 'Vishal Kumar', dob: '1992-12-03', gender: 'male', blood: 'B+', phone: '9826311009', area: 'Vijay Nagar', emergency: 'Anita Kumar', emergencyPhone: '9826311099' },
      { id: 'pat-10', name: 'Shabana Parveen', dob: '1984-07-21', gender: 'female', blood: 'O+', phone: '9826311010', area: 'Adhartal', emergency: 'Salim Khan', emergencyPhone: '9826311080' },
      { id: 'pat-11', name: 'Harish Chaudhary', dob: '1975-05-14', gender: 'male', blood: 'A+', phone: '9826311011', area: 'Ranjhi', emergency: 'Ritu Chaudhary', emergencyPhone: '9826311081' },
      { id: 'pat-12', name: 'Meena Sahu', dob: '1990-10-08', gender: 'female', blood: 'AB+', phone: '9826311012', area: 'Civil Lines', emergency: 'Deepak Sahu', emergencyPhone: '9826311082' },
      { id: 'pat-13', name: 'Rahul Kushwaha', dob: '2001-01-19', gender: 'male', blood: 'B+', phone: '9826311013', area: 'Wright Town', emergency: 'Ramesh Kushwaha', emergencyPhone: '9826311083' },
      { id: 'pat-14', name: 'Nandini Rathore', dob: '1966-04-02', gender: 'female', blood: 'A+', phone: '9826311014', area: 'Napier Town', emergency: 'Vikram Rathore', emergencyPhone: '9826311084' },
      { id: 'pat-15', name: 'Imtiaz Ali', dob: '1978-08-25', gender: 'male', blood: 'O+', phone: '9826311015', area: 'Vijay Nagar', emergency: 'Shabnam Ali', emergencyPhone: '9826311085' },
      { id: 'pat-16', name: 'Chhaya Patel', dob: '1995-06-16', gender: 'female', blood: 'B+', phone: '9826311016', area: 'Adhartal', emergency: 'Kiran Patel', emergencyPhone: '9826311086' },
    ];
    const insertPatient = db.prepare(
      `INSERT INTO patients
         (id, clinic_id, code, full_name, phone, gender, date_of_birth, blood_group, address, city,
          emergency_contact_name, emergency_contact_phone, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    patientRows.forEach((p, i) => {
      const at = isoAt(addDays(today, -240 + i * 9), '10:00');
      insertPatient.run(
        p.id,
        CLINIC_ID,
        `A1-${String(i + 1).padStart(4, '0')}`,
        p.name,
        p.phone,
        p.gender,
        p.dob,
        p.blood,
        `${p.area}, Jabalpur`,
        'Jabalpur',
        p.emergency ?? null,
        p.emergencyPhone ?? null,
        USERS.pooja,
        at,
        at,
      );
    });
    db.prepare('UPDATE users SET patient_id = ? WHERE id = ?').run('pat-01', USERS.patient);
    db.prepare('UPDATE users SET manager_id = ? WHERE id = ?').run(USERS.ananya, USERS.assistant);

    const insertAllergy = db.prepare(
      'INSERT INTO patient_allergies (id, patient_id, allergen, reaction, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insertAllergy.run('alg-01', 'pat-01', 'Penicillin', 'Rash and facial swelling', 'severe', isoAt(addDays(today, -240), '10:00'));
    insertAllergy.run('alg-02', 'pat-02', 'Dust mites', 'Wheeze and sneezing', 'moderate', isoAt(addDays(today, -231), '10:00'));
    insertAllergy.run('alg-03', 'pat-16', 'Pollen', 'Sneezing and itchy eyes', 'mild', isoAt(addDays(today, -105), '10:00'));

    const insertCondition = db.prepare(
      'INSERT INTO patient_conditions (id, patient_id, name, since_year, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const conditions: Array<[string, string, number, string]> = [
      ['pat-01', 'Type 2 diabetes mellitus', 2016, 'On oral therapy'],
      ['pat-01', 'Hypertension', 2019, 'Lifestyle modification advised'],
      ['pat-02', 'Bronchial asthma', 2021, 'Intermittent symptoms'],
      ['pat-03', 'Hypertension', 2012, ''],
      ['pat-03', 'Ischemic heart disease', 2020, 'Stable angina'],
      ['pat-04', 'Iron deficiency anaemia', 2025, ''],
      ['pat-05', 'COPD', 2018, 'Ex-smoker'],
      ['pat-06', 'Hypothyroidism', 2017, ''],
      ['pat-07', 'Type 2 diabetes mellitus', 2015, ''],
      ['pat-07', 'Diabetic foot ulcer', 2026, ''],
      ['pat-08', 'Migraine', 2020, ''],
      ['pat-10', 'Knee osteoarthritis', 2023, ''],
      ['pat-11', 'Fatty liver disease', 2024, ''],
      ['pat-14', 'Osteoporosis', 2022, ''],
      ['pat-15', 'Hypertension', 2021, ''],
      ['pat-16', 'Allergic rhinitis', 2018, 'Seasonal'],
    ];
    conditions.forEach(([patientId, name, since, notes], i) => {
      insertCondition.run(`cond-${i + 1}`, patientId, name, since, notes || null, isoAt(addDays(today, -200), '10:00'));
    });

    const insertInventory = db.prepare(
      `INSERT INTO medicines
         (id, clinic_id, name, strength, form, unit, stock_qty, reorder_level, price_inr, batch_no, expiry_date, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const inventory: Array<[string, string, string, string, number, number, number]> = [
      ['Metformin', '500 mg', 'Tablet', 'tablet', 240, 40, 2.4],
      ['Glimepiride', '1 mg', 'Tablet', 'tablet', 120, 30, 3.1],
      ['Telmisartan', '40 mg', 'Tablet', 'tablet', 180, 30, 4.2],
      ['Amlodipine', '5 mg', 'Tablet', 'tablet', 150, 30, 2.8],
      ['Atorvastatin', '10 mg', 'Tablet', 'tablet', 160, 30, 5.6],
      ['Azithromycin', '500 mg', 'Tablet', 'tablet', 6, 10, 28],
      ['Paracetamol', '650 mg', 'Tablet', 'tablet', 300, 50, 1.6],
      ['Pantoprazole', '40 mg', 'Tablet', 'tablet', 140, 30, 4.5],
      ['Cetirizine', '10 mg', 'Tablet', 'tablet', 200, 40, 1.2],
      ['Amoxicillin', '500 mg', 'Capsule', 'capsule', 90, 25, 7.8],
      ['Ferrous Ascorbate + Folic Acid', '100 mg + 350 mcg', 'Tablet', 'tablet', 110, 25, 3.9],
      ['Calcium + Vitamin D3', '500 mg + 250 IU', 'Tablet', 'tablet', 130, 25, 5.2],
      ['ORS', '20.5 g', 'Sachet', 'sachet', 80, 20, 18],
      ['Montelukast', '10 mg', 'Tablet', 'tablet', 70, 20, 8.6],
      ['Levocetirizine', '5 mg', 'Tablet', 'tablet', 100, 25, 2.2],
    ];
    inventory.forEach(([name, strength, form, unit, stock, reorder, price], i) => {
      insertInventory.run(
        `med-${String(i + 1).padStart(2, '0')}`,
        CLINIC_ID,
        name,
        strength,
        form,
        unit,
        stock,
        reorder,
        price,
        `B${String(100 + i)}`,
        addDays(today, 300 + i * 25),
        now,
      );
    });

    const insertAppointment = db.prepare(
      `INSERT INTO appointments
         (id, clinic_id, patient_id, doctor_id, appointment_date, slot_time, appointment_type, token_no, status,
          reason, created_by, created_at, checked_in_at, started_at, completed_at, cancelled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const todayAppointments: Array<{
      id: string;
      patient: string;
      doctor: string;
      slot: string;
      type: string;
      token: number;
      status: string;
      reason: string;
      checkedIn?: string;
      started?: string;
      completed?: string;
    }> = [
      { id: 'apt-today-1', patient: 'pat-01', doctor: USERS.ananya, slot: '09:00', type: 'followup', token: 1, status: 'checked_in', reason: 'Diabetes follow-up with fatigue', checkedIn: '09:03' },
      { id: 'apt-today-2', patient: 'pat-02', doctor: USERS.ananya, slot: '09:15', type: 'followup', token: 2, status: 'checked_in', reason: 'Asthma review — night cough', checkedIn: '09:18' },
      { id: 'apt-today-3', patient: 'pat-03', doctor: USERS.ananya, slot: '09:30', type: 'followup', token: 3, status: 'booked', reason: 'Cardiac review — exertional chest discomfort' },
      { id: 'apt-today-4', patient: 'pat-04', doctor: USERS.ananya, slot: '10:00', type: 'opd', token: 4, status: 'completed', reason: 'Fatigue and breathlessness for 3 weeks', checkedIn: '09:55', started: '10:02', completed: '10:18' },
      { id: 'apt-today-5', patient: 'pat-05', doctor: USERS.ananya, slot: '10:30', type: 'followup', token: 5, status: 'booked', reason: 'COPD review — increased breathlessness' },
      { id: 'apt-today-6', patient: 'pat-06', doctor: USERS.ananya, slot: '11:00', type: 'followup', token: 6, status: 'booked', reason: 'Hypothyroid follow-up' },
      { id: 'apt-today-7', patient: 'pat-07', doctor: USERS.ananya, slot: '12:00', type: 'daycare', token: 7, status: 'checked_in', reason: 'Diabetic foot dressing & observation', checkedIn: '11:50' },
      { id: 'apt-rohan-1', patient: 'pat-15', doctor: USERS.rohan, slot: '09:30', type: 'followup', token: 1, status: 'booked', reason: 'Blood pressure review' },
      { id: 'apt-rohan-2', patient: 'pat-14', doctor: USERS.rohan, slot: '10:15', type: 'opd', token: 2, status: 'booked', reason: 'Palpitations evaluation' },
      { id: 'apt-sneha-1', patient: 'pat-02', doctor: USERS.sneha, slot: '10:30', type: 'opd', token: 1, status: 'booked', reason: 'Recurrent wheeze — second opinion' },
    ];
    todayAppointments.forEach((a) => {
      insertAppointment.run(
        a.id,
        CLINIC_ID,
        a.patient,
        a.doctor,
        today,
        a.slot,
        a.type,
        a.token,
        a.status,
        a.reason,
        USERS.pooja,
        isoAt(addDays(today, -1), '17:00'),
        a.checkedIn ? isoAt(today, a.checkedIn) : null,
        a.started ? isoAt(today, a.started) : null,
        a.completed ? isoAt(today, a.completed) : null,
        null,
      );
    });

    // Historical visits build the patient timeline and establish previous-visit context.
    seedVisit(db, {
      id: 'visit-sunita-1',
      patientId: 'pat-01',
      doctorId: USERS.ananya,
      date: addDays(today, -210),
      chiefComplaint: 'Diabetes review — home glucose readings',
      duration: '3 months',
      severity: 3,
      historyNotes: 'Known type 2 diabetes and hypertension; reports good adherence.',
      examinationNotes: 'No pedal edema. Feet healthy.',
      clinicalNotes: 'HbA1c above target; reinforce diet and exercise.',
      vitals: { temperatureC: 36.8, bpSystolic: 140, bpDiastolic: 88, pulse: 80, respRate: 16, spo2: 98, weightKg: 74, heightCm: 162 },
      diagnoses: [
        { code: 'E11.9', name: 'Type 2 diabetes mellitus without complications', type: 'primary' },
        { code: 'I10', name: 'Essential (primary) hypertension', type: 'secondary' },
      ],
      medicines: [
        { drugName: 'Metformin', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Twice daily', timing: 'After food', durationDays: 30, quantity: 60 },
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
      ],
      labs: [{ testName: 'HbA1c', testCode: '4548-4', status: 'completed', resultValue: '8.6', resultUnit: '%', referenceRange: '4.0–5.6', resultFlag: 'high', completedAt: isoAt(addDays(today, -210), '16:30') }],
      planItems: [
        { category: 'food', text: 'Avoid sugary drinks and refined flour; half the plate vegetables.' },
        { category: 'exercise', text: 'Walk 30 minutes daily, 5 days a week.' },
        { category: 'advice', text: 'Check fasting sugar twice a week.' },
      ],
      followUpDate: addDays(today, -180),
    });
    seedVisit(db, {
      id: 'visit-sunita-2',
      patientId: 'pat-01',
      doctorId: USERS.ananya,
      date: addDays(today, -120),
      chiefComplaint: 'Diabetes follow-up; reports better energy',
      duration: '3 months',
      severity: 2,
      historyNotes: 'Continues metformin and telmisartan. Occasional late meals.',
      examinationNotes: 'Weight stable. No pedal edema.',
      clinicalNotes: 'Improving glycaemic trend; continue lifestyle plan.',
      vitals: { temperatureC: 36.8, bpSystolic: 136, bpDiastolic: 84, pulse: 78, respRate: 16, spo2: 98, weightKg: 73, heightCm: 162 },
      diagnoses: [
        { code: 'E11.9', name: 'Type 2 diabetes mellitus without complications', type: 'primary' },
        { code: 'I10', name: 'Essential (primary) hypertension', type: 'secondary' },
      ],
      medicines: [
        { drugName: 'Metformin', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Twice daily', timing: 'After food', durationDays: 30, quantity: 60 },
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
        { drugName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      labs: [{ testName: 'HbA1c', testCode: '4548-4', status: 'completed', resultValue: '7.9', resultUnit: '%', referenceRange: '4.0–5.6', resultFlag: 'high', completedAt: isoAt(addDays(today, -120), '16:30') }],
      planItems: [
        { category: 'food', text: 'Low-sugar, low-salt home-cooked meals; avoid late dinners.' },
        { category: 'exercise', text: 'Brisk walk for 30 minutes, 5 days a week.' },
      ],
      followUpDate: addDays(today, -90),
    });
    seedVisit(db, {
      id: 'visit-sunita-3',
      patientId: 'pat-01',
      doctorId: USERS.ananya,
      date: addDays(today, -30),
      chiefComplaint: 'Routine diabetes review',
      duration: '1 month',
      severity: 2,
      historyNotes: 'No hypoglycaemic episodes. Home fasting readings 130–150 mg/dL.',
      examinationNotes: 'No pedal edema. Sensation intact.',
      clinicalNotes: 'HbA1c trending down. Continue current regimen; review today.',
      vitals: { temperatureC: 36.8, bpSystolic: 128, bpDiastolic: 82, pulse: 76, respRate: 16, spo2: 98, weightKg: 72, heightCm: 162 },
      diagnoses: [
        { code: 'E11.9', name: 'Type 2 diabetes mellitus without complications', type: 'primary' },
        { code: 'I10', name: 'Essential (primary) hypertension', type: 'secondary' },
      ],
      medicines: [
        { drugName: 'Metformin', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Twice daily', timing: 'After food', durationDays: 30, quantity: 60 },
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
        { drugName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      labs: [{ testName: 'HbA1c', testCode: '4548-4', status: 'completed', resultValue: '7.4', resultUnit: '%', referenceRange: '4.0–5.6', resultFlag: 'high', completedAt: isoAt(addDays(today, -30), '16:30') }],
      planItems: [
        { category: 'food', text: 'Continue low-sugar, low-salt meals; avoid sugary drinks.' },
        { category: 'exercise', text: 'Walk 30 minutes daily, 5 days a week.' },
        { category: 'advice', text: 'Check fasting sugar twice a week; review today for fatigue.' },
      ],
      followUpDate: today,
    });
    seedVisit(db, {
      id: 'visit-arjun-1',
      patientId: 'pat-02',
      doctorId: USERS.ananya,
      date: addDays(today, -150),
      chiefComplaint: 'Recurrent night-time cough and wheeze',
      duration: '2 weeks',
      severity: 4,
      historyNotes: 'Symptoms worse around dust and seasonal change.',
      examinationNotes: 'Mild expiratory wheeze; no retractions.',
      clinicalNotes: 'Consistent with bronchial asthma; inhaler technique demonstrated.',
      vitals: { temperatureC: 37, bpSystolic: 100, bpDiastolic: 64, pulse: 96, respRate: 20, spo2: 97, weightKg: 24, heightCm: 125 },
      diagnoses: [{ code: 'J45.9', name: 'Asthma, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Salbutamol inhaler', strength: '100 mcg', form: 'Inhaler', dose: '2 puffs', frequency: 'As needed', timing: '', durationDays: 30, quantity: 1, instructions: 'Use spacer; rinse mouth after use.' },
        { drugName: 'Montelukast', strength: '5 mg', form: 'Chewable tablet', dose: '1 tablet', frequency: 'At bedtime', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      planItems: [
        { category: 'advice', text: 'Avoid dust and smoke; wash bedding weekly.' },
      ],
      followUpDate: addDays(today, -129),
    });
    seedVisit(db, {
      id: 'visit-arjun-2',
      patientId: 'pat-02',
      doctorId: USERS.ananya,
      date: addDays(today, -40),
      chiefComplaint: 'Wheeze with seasonal cold',
      duration: '4 days',
      severity: 3,
      historyNotes: 'Using inhaler as needed. No hospital admission.',
      examinationNotes: 'No wheeze at rest. Chest clear.',
      clinicalNotes: 'Mild intermittent symptoms; continue preventer plan.',
      vitals: { temperatureC: 37.1, bpSystolic: 102, bpDiastolic: 66, pulse: 92, respRate: 20, spo2: 98, weightKg: 26, heightCm: 130 },
      diagnoses: [{ code: 'J45.9', name: 'Asthma, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Salbutamol inhaler', strength: '100 mcg', form: 'Inhaler', dose: '2 puffs', frequency: 'As needed', timing: '', durationDays: 30, quantity: 1 },
        { drugName: 'Montelukast', strength: '5 mg', form: 'Chewable tablet', dose: '1 tablet', frequency: 'At bedtime', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      planItems: [{ category: 'advice', text: 'Continue inhaler technique; avoid dust exposure.' }],
      followUpDate: addDays(today, -20),
    });
    seedVisit(db, {
      id: 'visit-ramesh-1',
      patientId: 'pat-03',
      doctorId: USERS.ananya,
      date: addDays(today, -90),
      chiefComplaint: 'Blood pressure review and chest tightness on walking',
      duration: '1 month',
      severity: 3,
      historyNotes: 'Known hypertension and ischemic heart disease.',
      examinationNotes: 'BP elevated. Heart sounds normal. No pedal edema.',
      clinicalNotes: 'Suboptimal BP and LDL control; reinforce adherence and diet.',
      vitals: { temperatureC: 36.8, bpSystolic: 152, bpDiastolic: 92, pulse: 82, respRate: 16, spo2: 97, weightKg: 78, heightCm: 170 },
      diagnoses: [
        { code: 'I10', name: 'Essential (primary) hypertension', type: 'primary' },
        { code: 'E78.5', name: 'Hyperlipidaemia, unspecified', type: 'secondary' },
      ],
      medicines: [
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
        { drugName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      labs: [
        { testName: 'Lipid Profile', status: 'completed', resultValue: 'LDL-C 152 mg/dL; TG 184 mg/dL', resultUnit: 'mg/dL', referenceRange: 'LDL-C <100 mg/dL', resultFlag: 'high', completedAt: isoAt(addDays(today, -90), '16:30') },
      ],
      planItems: [
        { category: 'food', text: 'Reduce salt and fried food; add seasonal vegetables and whole grains.' },
        { category: 'exercise', text: 'Walk 30 minutes at a comfortable pace, 5 days a week.' },
      ],
      followUpDate: addDays(today, -60),
    });
    seedVisit(db, {
      id: 'visit-ramesh-2',
      patientId: 'pat-03',
      doctorId: USERS.ananya,
      date: addDays(today, -6),
      chiefComplaint: 'Follow-up for hypertension; occasional exertional discomfort',
      duration: '2 weeks',
      severity: 3,
      historyNotes: 'No rest pain. Reports missing evening tablet occasionally.',
      examinationNotes: 'BP 146/88. Heart sounds normal. No pedal edema.',
      clinicalNotes: 'LDL improved but above target. Continue therapy and review lipid panel.',
      vitals: { temperatureC: 36.8, bpSystolic: 146, bpDiastolic: 88, pulse: 74, respRate: 16, spo2: 98, weightKg: 78, heightCm: 170 },
      diagnoses: [
        { code: 'I10', name: 'Essential (primary) hypertension', type: 'primary' },
        { code: 'E78.5', name: 'Hyperlipidaemia, unspecified', type: 'secondary' },
      ],
      medicines: [
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
        { drugName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      labs: [
        { testName: 'Lipid Profile', status: 'completed', resultValue: 'LDL-C 118 mg/dL; TG 156 mg/dL', resultUnit: 'mg/dL', referenceRange: 'LDL-C <100 mg/dL', resultFlag: 'high', resultNotes: 'Improved from previous report; continue statin.', completedAt: isoAt(addDays(today, -1), '16:30') },
        { testName: 'ECG', status: 'completed', resultValue: 'Sinus rhythm at 72 bpm; no acute ST–T changes', resultUnit: '', referenceRange: 'Normal sinus rhythm', resultFlag: 'normal', completedAt: isoAt(addDays(today, -1), '16:35') },
      ],
      planItems: [
        { category: 'food', text: 'Continue low-salt diet; avoid deep-fried snacks.' },
        { category: 'exercise', text: 'Walk 30 minutes daily; stop if chest discomfort occurs.' },
        { category: 'advice', text: 'Bring home BP readings to the next visit.' },
      ],
      followUpDate: today,
    });
    seedVisit(db, {
      id: 'visit-fatima-today',
      appointmentId: 'apt-today-4',
      patientId: 'pat-04',
      doctorId: USERS.ananya,
      date: today,
      chiefComplaint: 'Fatigue and breathlessness for 3 weeks',
      duration: '3 weeks',
      severity: 5,
      historyNotes: 'No bleeding. Diet mostly tea and roti; irregular meals.',
      examinationNotes: 'Mild pallor. No lymphadenopathy. No pedal edema.',
      clinicalNotes: 'Likely iron deficiency anaemia; evaluate with CBC and serum ferritin.',
      vitals: { temperatureC: 36.9, bpSystolic: 108, bpDiastolic: 68, pulse: 92, respRate: 18, spo2: 98, weightKg: 50, heightCm: 156 },
      diagnoses: [{ code: 'D50.9', name: 'Iron deficiency anaemia, unspecified', type: 'primary' }],
      medicines: [
        {
          drugName: 'Ferrous Ascorbate + Folic Acid',
          strength: '100 mg + 350 mcg',
          form: 'Tablet',
          dose: '1 tablet',
          frequency: 'Once daily',
          timing: 'After food',
          durationDays: 30,
          quantity: 30,
          instructions: 'Take with vitamin C; avoid tea or coffee within 1 hour.',
        },
      ],
      labs: [
        { testName: 'CBC', priority: 'routine', clinicalNote: 'Assess anaemia and cell indices' },
        { testName: 'Serum Ferritin', priority: 'routine', clinicalNote: 'Assess iron stores' },
      ],
      planItems: [
        { category: 'food', text: 'Include green leafy vegetables, jaggery, pulses and citrus fruit.' },
        { category: 'advice', text: 'Take iron after food; repeat CBC in 4 weeks.' },
      ],
      followUpDate: addDays(today, 14),
      finalizedAt: isoAt(today, '10:18'),
      dispensed: false,
    });
    seedVisit(db, {
      id: 'visit-mohan-1',
      patientId: 'pat-05',
      doctorId: USERS.ananya,
      date: addDays(today, -65),
      chiefComplaint: 'Breathlessness on exertion; cough with sputum',
      duration: '2 weeks',
      severity: 4,
      historyNotes: 'COPD; ex-smoker. Uses inhalers.',
      examinationNotes: 'Coarse crepitations at bases. No cyanosis.',
      clinicalNotes: 'Stable COPD; reinforce inhaler technique and smoking cessation.',
      vitals: { temperatureC: 36.7, bpSystolic: 138, bpDiastolic: 82, pulse: 88, respRate: 20, spo2: 94, weightKg: 54, heightCm: 168 },
      diagnoses: [{ code: 'J44.1', name: 'Chronic obstructive pulmonary disease with (acute) exacerbation', type: 'primary' }],
      medicines: [
        { drugName: 'Tiotropium inhaler', strength: '18 mcg', form: 'Inhaler', dose: '2 puffs', frequency: 'Once daily', timing: 'Morning', durationDays: 30, quantity: 1 },
        { drugName: 'Salbutamol inhaler', strength: '100 mcg', form: 'Inhaler', dose: '2 puffs', frequency: 'As needed', timing: '', durationDays: 30, quantity: 1 },
      ],
      planItems: [
        { category: 'advice', text: 'Avoid smoke and dust; continue breathing exercises.' },
        { category: 'exercise', text: 'Pursed-lip breathing for 10 minutes, twice daily.' },
      ],
      followUpDate: addDays(today, -35),
    });
    seedVisit(db, {
      id: 'visit-kavita-1',
      patientId: 'pat-06',
      doctorId: USERS.ananya,
      date: addDays(today, -75),
      chiefComplaint: 'Routine thyroid follow-up',
      duration: '3 months',
      severity: 1,
      historyNotes: 'No palpitations or weight change. Adherent to levothyroxine.',
      examinationNotes: 'No goitre. No tremor.',
      clinicalNotes: 'Biochemically euthyroid; continue same dose.',
      vitals: { temperatureC: 36.7, bpSystolic: 118, bpDiastolic: 76, pulse: 72, respRate: 16, spo2: 99, weightKg: 58, heightCm: 160 },
      diagnoses: [{ code: 'E03.9', name: 'Hypothyroidism, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Levothyroxine', strength: '50 mcg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Empty stomach', durationDays: 30, quantity: 30 },
      ],
      labs: [{ testName: 'Thyroid Profile (TSH)', status: 'completed', resultValue: 'TSH 2.6 µIU/mL', resultUnit: 'µIU/mL', referenceRange: '0.4–4.0', resultFlag: 'normal', completedAt: isoAt(addDays(today, -75), '16:30') }],
      planItems: [{ category: 'advice', text: 'Take levothyroxine on an empty stomach, 30–60 minutes before breakfast.' }],
      followUpDate: addDays(today, -30),
    });
    seedVisit(db, {
      id: 'visit-devendra-1',
      patientId: 'pat-07',
      doctorId: USERS.ananya,
      date: addDays(today, -3),
      chiefComplaint: 'Dressing review for diabetic foot ulcer',
      duration: '1 week',
      severity: 3,
      historyNotes: 'Type 2 diabetes for 11 years. Reports occasional missed tablets.',
      examinationNotes: 'Superficial ulcer over right great toe; no purulent discharge.',
      clinicalNotes: 'Continue dressings; check glycaemic and renal profile.',
      vitals: { temperatureC: 37, bpSystolic: 138, bpDiastolic: 82, pulse: 82, respRate: 16, spo2: 98, weightKg: 68, heightCm: 168 },
      diagnoses: [{ code: 'E11.5', name: 'Type 2 diabetes mellitus with foot ulcer', type: 'primary' }],
      medicines: [
        { drugName: 'Metformin', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Twice daily', timing: 'After food', durationDays: 30, quantity: 60 },
      ],
      labs: [
        { testName: 'HbA1c', testCode: '4548-4', priority: 'routine', clinicalNote: 'Assess glycaemic control', status: 'processing', sampleCollectedAt: isoAt(addDays(today, -2), '09:30'), processingAt: isoAt(addDays(today, -1), '16:00') },
        { testName: 'Serum Creatinine', priority: 'routine', clinicalNote: 'Baseline renal function', status: 'ordered' },
      ],
      planItems: [
        { category: 'advice', text: 'Daily saline dressing; offload the foot and inspect it every day.' },
        { category: 'food', text: 'Low-sugar, high-fibre meals; avoid barefoot walking.' },
      ],
      followUpDate: addDays(today, 11),
      finalizedAt: isoAt(addDays(today, -3), '10:30'),
    });
    seedVisit(db, {
      id: 'visit-priya-1',
      patientId: 'pat-08',
      doctorId: USERS.ananya,
      date: addDays(today, -7),
      chiefComplaint: 'Recurrent one-sided headache with nausea',
      duration: '2 days',
      severity: 6,
      historyNotes: 'Episodes triggered by skipped meals and screen time. No aura.',
      examinationNotes: 'Neurological examination normal. No neck stiffness.',
      clinicalNotes: 'Migraine without aura; trigger review and acute treatment plan.',
      vitals: { temperatureC: 36.8, bpSystolic: 118, bpDiastolic: 76, pulse: 74, respRate: 16, spo2: 99, weightKg: 55, heightCm: 163 },
      diagnoses: [{ code: 'G43.9', name: 'Migraine, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Paracetamol', strength: '650 mg', form: 'Tablet', dose: '1 tablet', frequency: 'As needed (max 3/day)', timing: 'After food', durationDays: 5, quantity: 10 },
        { drugName: 'Sumatriptan', strength: '50 mg', form: 'Tablet', dose: '1 tablet', frequency: 'At onset; may repeat after 2 hours', timing: 'After food', durationDays: 5, quantity: 5, instructions: 'Avoid if pregnant; return if headache is sudden or worst-ever.' },
      ],
      planItems: [
        { category: 'advice', text: 'Keep a headache diary; sleep and meal times regular.' },
        { category: 'food', text: 'Do not skip meals; limit late-evening caffeine.' },
      ],
      followUpDate: addDays(today, 2),
      finalizedAt: isoAt(addDays(today, -7), '11:00'),
    });
    seedVisit(db, {
      id: 'visit-vishal-1',
      patientId: 'pat-09',
      doctorId: USERS.ananya,
      date: addDays(today, -12),
      chiefComplaint: 'Loose stools and vomiting for 2 days',
      duration: '2 days',
      severity: 4,
      historyNotes: 'Ate outside food. No blood in stool.',
      examinationNotes: 'Mild dehydration; abdomen soft, non-tender.',
      clinicalNotes: 'Acute gastroenteritis; oral rehydration and review if symptoms persist.',
      vitals: { temperatureC: 37.4, bpSystolic: 112, bpDiastolic: 70, pulse: 92, respRate: 16, spo2: 98, weightKg: 62, heightCm: 172 },
      diagnoses: [{ code: 'A09.9', name: 'Gastroenteritis and colitis of unspecified origin', type: 'primary' }],
      medicines: [
        { drugName: 'ORS', strength: '20.5 g', form: 'Sachet', dose: '1 sachet', frequency: 'After each loose stool', timing: '', durationDays: 3, quantity: 6, instructions: 'Dissolve in 1 litre of clean water.' },
        { drugName: 'Pantoprazole', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before breakfast', durationDays: 5, quantity: 5 },
      ],
      planItems: [
        { category: 'food', text: 'Small, frequent bland meals; plenty of fluids.' },
        { category: 'advice', text: 'Return if unable to drink, high fever, or blood in stool.' },
      ],
      followUpDate: addDays(today, -5),
    });
    seedVisit(db, {
      id: 'visit-shabana-yest',
      patientId: 'pat-10',
      doctorId: USERS.ananya,
      date: addDays(today, -1),
      slot: '10:00',
      tokenNo: 1,
      chiefComplaint: 'Right knee pain while climbing stairs',
      duration: '3 months',
      severity: 5,
      historyNotes: 'Long-standing knee osteoarthritis; no recent fall.',
      examinationNotes: 'Crepitus in right knee; mild effusion. Gait antalgic.',
      clinicalNotes: 'Knee osteoarthritis; analgaesic advice and quadriceps strengthening.',
      vitals: { temperatureC: 36.8, bpSystolic: 126, bpDiastolic: 80, pulse: 76, respRate: 16, spo2: 99, weightKg: 68, heightCm: 158 },
      diagnoses: [{ code: 'M17.9', name: 'Osteoarthritis of knee, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Paracetamol', strength: '650 mg', form: 'Tablet', dose: '1 tablet', frequency: 'As needed (max 3/day)', timing: 'After food', durationDays: 10, quantity: 10 },
        { drugName: 'Calcium + Vitamin D3', strength: '500 mg + 250 IU', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'After food', durationDays: 30, quantity: 30 },
      ],
      planItems: [
        { category: 'exercise', text: 'Quadriceps strengthening; avoid deep squats.' },
        { category: 'food', text: 'Maintain a balanced diet and healthy weight.' },
      ],
      followUpDate: addDays(today, 12),
      finalizedAt: isoAt(addDays(today, -1), '10:30'),
      dispensedAt: isoAt(addDays(today, -1), '11:05'),
    });
    seedVisit(db, {
      id: 'visit-harish-1',
      patientId: 'pat-11',
      doctorId: USERS.ananya,
      date: addDays(today, -48),
      chiefComplaint: 'Abdominal fullness and fatigue',
      duration: '2 months',
      severity: 3,
      historyNotes: 'Sedentary routine; frequent fried snacks.',
      examinationNotes: 'Soft abdomen; no organomegaly.',
      clinicalNotes: 'Fatty liver on ultrasound; lifestyle intervention discussed.',
      vitals: { temperatureC: 36.8, bpSystolic: 128, bpDiastolic: 84, pulse: 80, respRate: 16, spo2: 98, weightKg: 84, heightCm: 172 },
      diagnoses: [{ code: 'K76.0', name: 'Fatty (change of) liver, not elsewhere classified', type: 'primary' }],
      medicines: [
        { drugName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 30, quantity: 30 },
      ],
      planItems: [
        { category: 'food', text: 'Reduce fried food, sugar and alcohol; more vegetables and whole grains.' },
        { category: 'exercise', text: 'Brisk walk for 30 minutes, 5 days a week.' },
      ],
      followUpDate: addDays(today, -28),
    });
    seedVisit(db, {
      id: 'visit-meena-yest',
      patientId: 'pat-12',
      doctorId: USERS.ananya,
      date: addDays(today, -1),
      slot: '11:00',
      tokenNo: 2,
      type: 'opd',
      chiefComplaint: 'Sore throat, body ache and fever for 2 days',
      duration: '2 days',
      severity: 5,
      historyNotes: 'No breathlessness. No known drug allergy.',
      examinationNotes: 'Congested throat; no exudate. Chest clear.',
      clinicalNotes: 'Acute upper respiratory infection; supportive care and safety-net advice.',
      vitals: { temperatureC: 38.1, bpSystolic: 110, bpDiastolic: 72, pulse: 92, respRate: 18, spo2: 97, weightKg: 58, heightCm: 160 },
      diagnoses: [{ code: 'J06.9', name: 'Acute upper respiratory infection, unspecified', type: 'primary' }],
      medicines: [
        { drugName: 'Paracetamol', strength: '650 mg', form: 'Tablet', dose: '1 tablet', frequency: 'As needed (max 3/day)', timing: 'After food', durationDays: 5, quantity: 10 },
        { drugName: 'Cetirizine', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 5, quantity: 5 },
      ],
      labs: [{ testName: 'CBC', priority: 'urgent', clinicalNote: 'Fever with sore throat; assess total and differential count' }],
      planItems: [
        { category: 'advice', text: 'Steam inhalation, warm fluids and rest. Return if breathless or fever persists beyond 3 days.' },
      ],
      followUpDate: addDays(today, 4),
      finalizedAt: isoAt(addDays(today, -1), '11:30'),
    });
    seedVisit(db, {
      id: 'visit-rahul-1',
      patientId: 'pat-13',
      doctorId: USERS.ananya,
      date: addDays(today, -2),
      type: 'opd',
      chiefComplaint: 'High fever, severe body ache and nausea',
      duration: '3 days',
      severity: 6,
      historyNotes: 'No bleeding, persistent vomiting or abdominal pain.',
      examinationNotes: 'Febrile, no rash. Tourniquet test negative. Hydration fair.',
      clinicalNotes: 'Febrile illness with suspected dengue; safety-net advice given.',
      vitals: { temperatureC: 38.4, bpSystolic: 108, bpDiastolic: 70, pulse: 102, respRate: 18, spo2: 98, weightKg: 64, heightCm: 175 },
      diagnoses: [{ code: 'A90', name: 'Dengue fever', type: 'primary' }],
      medicines: [
        { drugName: 'Paracetamol', strength: '650 mg', form: 'Tablet', dose: '1 tablet', frequency: 'As needed (max 3/day)', timing: 'After food', durationDays: 5, quantity: 10, instructions: 'Avoid NSAIDs such as ibuprofen.' },
      ],
      labs: [
        { testName: 'Dengue NS1 Antigen', status: 'completed', resultValue: 'Negative', resultUnit: '', referenceRange: 'Negative', resultFlag: 'normal', completedAt: isoAt(addDays(today, -1), '17:30') },
        { testName: 'CBC', status: 'completed', resultValue: 'Platelets 1.18 lakh/µL; WBC 4,800/µL', resultUnit: 'cells/µL', referenceRange: 'Platelets 1.5–4.1 lakh/µL', resultFlag: 'low', resultNotes: 'Mild thrombocytopenia; repeat in 48 hours.', completedAt: isoAt(addDays(today, -1), '17:35') },
      ],
      planItems: [
        { category: 'food', text: 'Frequent oral fluids — water, ORS, coconut water; avoid NSAIDs.' },
        { category: 'advice', text: 'Monitor warning signs; repeat CBC as advised.' },
      ],
      followUpDate: addDays(today, 1),
      finalizedAt: isoAt(addDays(today, -2), '12:10'),
    });
    seedVisit(db, {
      id: 'visit-nandini-1',
      patientId: 'pat-14',
      doctorId: USERS.ananya,
      date: addDays(today, -22),
      chiefComplaint: 'Lower back pain and stiffness',
      duration: '2 months',
      severity: 4,
      historyNotes: 'Postmenopausal. No fall or trauma.',
      examinationNotes: 'Mild thoracic kyphosis; no focal neurological deficit.',
      clinicalNotes: 'Osteoporosis; calcium, vitamin D and bone health counselling.',
      vitals: { temperatureC: 36.8, bpSystolic: 132, bpDiastolic: 80, pulse: 76, respRate: 16, spo2: 98, weightKg: 52, heightCm: 152 },
      diagnoses: [{ code: 'M81.0', name: 'Osteoporosis without pathological fracture', type: 'primary' }],
      medicines: [
        { drugName: 'Calcium + Vitamin D3', strength: '500 mg + 250 IU', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'After food', durationDays: 30, quantity: 30 },
      ],
      planItems: [
        { category: 'exercise', text: 'Gentle weight-bearing walking and balance exercises.' },
        { category: 'food', text: 'Calcium-rich foods: milk, curd, ragi and green leafy vegetables.' },
        { category: 'advice', text: 'Fall-proof the home; avoid lifting heavy weights.' },
      ],
      followUpDate: addDays(today, 8),
    });
    seedVisit(db, {
      id: 'visit-imtiaz-1',
      patientId: 'pat-15',
      doctorId: USERS.ananya,
      date: addDays(today, -16),
      chiefComplaint: 'Headache and high BP reading at home',
      duration: '1 week',
      severity: 3,
      historyNotes: 'Known hypertension. Salty diet; irregular exercise.',
      examinationNotes: 'BP 148/92. No focal neurological deficit.',
      clinicalNotes: 'Uncontrolled hypertension; reinforce adherence and lifestyle.',
      vitals: { temperatureC: 36.8, bpSystolic: 148, bpDiastolic: 92, pulse: 78, respRate: 16, spo2: 98, weightKg: 78, heightCm: 172 },
      diagnoses: [{ code: 'I10', name: 'Essential (primary) hypertension', type: 'primary' }],
      medicines: [
        { drugName: 'Telmisartan', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'Before food', durationDays: 30, quantity: 30 },
      ],
      planItems: [
        { category: 'food', text: 'Limit added salt; avoid pickles and packaged snacks.' },
        { category: 'exercise', text: 'Brisk walk for 30 minutes, 5 days a week.' },
      ],
      followUpDate: addDays(today, -2),
    });
    seedVisit(db, {
      id: 'visit-chhaya-1',
      patientId: 'pat-16',
      doctorId: USERS.ananya,
      date: addDays(today, -20),
      chiefComplaint: 'Sneezing, itchy eyes and runny nose',
      duration: '2 weeks',
      severity: 3,
      historyNotes: 'Seasonal symptoms, worse outdoors in the morning.',
      examinationNotes: 'Allergic salute; pale nasal mucosa. Chest clear.',
      clinicalNotes: 'Allergic rhinitis; antihistamine and allergen avoidance.',
      vitals: { temperatureC: 36.8, bpSystolic: 118, bpDiastolic: 76, pulse: 72, respRate: 16, spo2: 99, weightKg: 54, heightCm: 162 },
      diagnoses: [{ code: 'J30.1', name: 'Allergic rhinitis due to pollen', type: 'primary' }],
      medicines: [
        { drugName: 'Cetirizine', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once daily', timing: 'At bedtime', durationDays: 10, quantity: 10 },
      ],
      planItems: [
        { category: 'advice', text: 'Wear a mask outdoors; saline nasal rinse twice daily.' },
      ],
      followUpDate: addDays(today, -6),
    });

    // Yesterday's completed day-care session (synthetic historical record).
    db.prepare(
      `INSERT INTO appointments
         (id, clinic_id, patient_id, doctor_id, appointment_date, slot_time, appointment_type, token_no, status,
          reason, created_by, created_at, checked_in_at, started_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'daycare', 3, 'completed', ?, ?, ?, ?, ?, ?)`,
    ).run(
      'apt-yest-nandini-care',
      CLINIC_ID,
      'pat-14',
      USERS.ananya,
      addDays(today, -1),
      '14:00',
      'IV zoledronic acid infusion & observation',
      USERS.pooja,
      isoAt(addDays(today, -1), '09:00'),
      isoAt(addDays(today, -1), '13:50'),
      isoAt(addDays(today, -1), '14:05'),
      isoAt(addDays(today, -1), '15:40'),
    );
    db.prepare(
      `INSERT INTO daycare_sessions
         (id, clinic_id, appointment_id, patient_id, doctor_id, session_date, scheduled_time, planned_procedure, status,
          bp_systolic, bp_diastolic, pulse, temperature_c, spo2, weight_kg, notes, recorded_by, recorded_at,
          started_at, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', 124, 78, 74, 36.7, 98, 52, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'care-yest-1',
      CLINIC_ID,
      'apt-yest-nandini-care',
      'pat-14',
      USERS.ananya,
      addDays(today, -1),
      '14:00',
      'IV zoledronic acid infusion & observation',
      'Infusion completed without reaction. Advised oral fluids and to report fever or myalgia.',
      USERS.lata,
      isoAt(addDays(today, -1), '14:20'),
      isoAt(addDays(today, -1), '14:05'),
      isoAt(addDays(today, -1), '15:40'),
      isoAt(addDays(today, -1), '09:00'),
      isoAt(addDays(today, -1), '15:40'),
    );

    // Today's scheduled day-care session; the nurse will complete this during the demo.
    db.prepare(
      `INSERT INTO daycare_sessions
         (id, clinic_id, appointment_id, patient_id, doctor_id, session_date, scheduled_time, planned_procedure, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
    ).run(
      'care-today-1',
      CLINIC_ID,
      'apt-today-7',
      'pat-07',
      USERS.ananya,
      today,
      '12:00',
      'Diabetic foot dressing & observation',
      isoAt(today, '11:50'),
      isoAt(today, '11:50'),
    );

    const insertNotification = db.prepare(
      `INSERT INTO notifications (id, clinic_id, user_id, title, body, kind, link, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const notification = (
      id: string,
      userId: string,
      title: string,
      body: string,
      kind: string,
      link: string,
      isRead: 0 | 1,
      at: string,
    ) => {
      insertNotification.run(id, CLINIC_ID, userId, title, body, kind, link, isRead, at);
    };
    notification('notif-doc-1', USERS.ananya, 'Lab result ready · Rahul Kushwaha', 'Dengue NS1 Antigen and CBC are ready for review.', 'lab', '/patients/pat-13?tab=labs', 0, isoAt(today, '08:42'));
    notification('notif-doc-2', USERS.ananya, 'Lab result ready · Ramesh Tiwari', 'Lipid Profile and ECG are ready for review.', 'lab', '/patients/pat-03?tab=labs', 0, isoAt(today, '08:44'));
    notification('notif-doc-3', USERS.ananya, 'Lab result ready · Kavita Jain', 'Thyroid Profile (TSH) is ready for review.', 'lab', '/patients/pat-06?tab=labs', 1, isoAt(addDays(today, -30), '10:00'));
    notification('notif-pharm-1', USERS.rakesh, 'New prescription · Fatima Begum', 'Dr. Ananya Sharma finalized 1 medicine for Token 4.', 'pharmacy', '/pharmacy', 0, isoAt(today, '10:18'));
    notification('notif-pharm-2', USERS.rakesh, 'New prescription · Meena Sahu', 'Dr. Ananya Sharma finalized 2 medicines for Token 2.', 'pharmacy', '/pharmacy', 1, isoAt(addDays(today, -1), '11:30'));
    notification('notif-lab-1', USERS.imran, 'New lab order · Fatima Begum', '2 tests ordered by Dr. Ananya Sharma.', 'lab', '/lab', 0, isoAt(today, '10:18'));
    notification('notif-lab-2', USERS.imran, 'New lab order · Meena Sahu', '1 urgent test ordered by Dr. Ananya Sharma.', 'urgent', '/lab', 0, isoAt(addDays(today, -1), '11:30'));
    notification('notif-rec-1', USERS.pooja, 'Front desk · 3 patients checked in', 'Sunita Verma, Arjun Patel and Devendra Singh are ready for their visits.', 'appointment', '/reception', 0, isoAt(today, '09:20'));
    notification('notif-nurse-1', USERS.lata, 'New day-care booking · Devendra Singh', 'Dr. Ananya Sharma · today at 12:00. Diabetic foot dressing & observation.', 'care', '/nurse', 0, isoAt(today, '08:30'));
    notification('notif-nurse-2', USERS.lata, 'Day care completed · Nandini Rathore', 'IV infusion and observation completed without reaction.', 'care', '/nurse', 1, isoAt(addDays(today, -1), '15:45'));
    notification('notif-admin-1', USERS.admin, 'Clinic pulse is ready', '10 appointments today · 5 lab orders in progress. Open the overview for details.', 'info', '/admin', 0, isoAt(today, '08:00'));

    const insertAudit = db.prepare(
      `INSERT INTO audit_logs (id, clinic_id, actor_id, actor_role, action, entity_type, entity_id, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const actorRoleByUser: Record<string, string> = {
      [USERS.admin]: 'admin',
      [USERS.ananya]: 'doctor',
      [USERS.rohan]: 'doctor',
      [USERS.sneha]: 'doctor',
      [USERS.pooja]: 'receptionist',
      [USERS.lata]: 'nurse',
      [USERS.rakesh]: 'pharmacist',
      [USERS.imran]: 'lab',
    };
    const audit = (
      id: string,
      actorId: string,
      action: string,
      entityType: string,
      entityId: string,
      metadata: Record<string, unknown>,
      at: string,
    ) => {
      insertAudit.run(
        id,
        CLINIC_ID,
        actorId,
        actorRoleByUser[actorId] ?? null,
        action,
        entityType,
        entityId,
        JSON.stringify(metadata),
        at,
      );
    };
    // Seed only safe, structured audit metadata — never clinical text or secrets.
    audit('audit-seed-1', USERS.admin, 'user.created', 'user', USERS.sneha, { role: 'doctor', fullName: 'Dr. Sneha Kulkarni' }, isoAt(addDays(today, -30), '11:00'));
    audit('audit-seed-2', USERS.pooja, 'appointment.created', 'appointment', 'apt-today-7', { tokenNo: 7, type: 'daycare', checkIn: true }, isoAt(today, '08:30'));
    audit('audit-seed-3', USERS.imran, 'lab.result_released', 'lab_order', 'lab-visit-ramesh-2-1', { testName: 'Lipid Profile', flag: 'high' }, isoAt(today, '08:40'));
    audit('audit-seed-4', USERS.ananya, 'visit.finalized', 'visit', 'visit-fatima-today', { visitId: 'visit-fatima-today', diagnoses: 1, medicines: 1, labs: 2 }, isoAt(today, '10:18'));
    audit('audit-seed-5', USERS.rakesh, 'pharmacy.dispensed', 'visit', 'visit-shabana-yest', { visitId: 'visit-shabana-yest', itemCount: 2 }, isoAt(addDays(today, -1), '11:05'));

    // Receptionist-recorded pre-consult vitals (instantly visible to the
    // treating doctor) and a few historical payment receipts for the patient
    // portal. All values are synthetic.
    db.prepare(
      `INSERT INTO intake_vitals
         (id, clinic_id, appointment_id, patient_id, recorded_by, recorded_at, updated_at,
          weight_kg, height_cm, bp_systolic, bp_diastolic, pulse, temperature_c, spo2,
          blood_sugar_mg_dl, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'intake-today-1',
      CLINIC_ID,
      'apt-today-1',
      'pat-01',
      USERS.pooja,
      isoAt(today, '08:56'),
      isoAt(today, '08:56'),
      72,
      165,
      138,
      86,
      78,
      36.8,
      98,
      142,
      'Fasting sugar on arrival. Patient walked in comfortably.',
    );
    const insertReceipt = db.prepare(
      `INSERT INTO payment_receipts
         (id, clinic_id, patient_id, visit_id, receipt_no, amount_inr, category, method, notes,
          issued_by, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertReceipt.run('rcpt-seed-1', CLINIC_ID, 'pat-01', 'visit-sunita-3', 'R-00001', 700, 'consultation', 'upi', 'OPD consultation', USERS.pooja, isoAt(addDays(today, -24), '10:40'));
    insertReceipt.run('rcpt-seed-2', CLINIC_ID, 'pat-01', 'visit-sunita-3', 'R-00002', 450, 'lab', 'upi', 'HbA1c + CBC', USERS.pooja, isoAt(addDays(today, -24), '10:45'));
    insertReceipt.run('rcpt-seed-3', CLINIC_ID, 'pat-01', 'visit-sunita-3', 'R-00003', 180, 'pharmacy', 'cash', 'Medicines', USERS.pooja, isoAt(addDays(today, -24), '10:55'));
  });
}
