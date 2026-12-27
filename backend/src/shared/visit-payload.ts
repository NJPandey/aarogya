import { randomUUID } from 'node:crypto';
import type { Db } from '../database/db';
import { nowIso } from '../database/db';
import { validationError } from './errors';
import { Validator } from './validation';

export interface NormalizedDraft {
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  historyNotes: string;
  examinationNotes: string;
  clinicalNotes: string;
  vitals: {
    temperatureC: number | null;
    bpSystolic: number | null;
    bpDiastolic: number | null;
    pulse: number | null;
    respRate: number | null;
    spo2: number | null;
    weightKg: number | null;
    heightCm: number | null;
  };
  diagnoses: Array<{ code: string; name: string; type: 'primary' | 'secondary'; notes: string }>;
  medicines: Array<{
    drugName: string;
    strength: string;
    form: string;
    dose: string;
    frequency: string;
    timing: string;
    durationDays: number;
    quantity: number;
    instructions: string;
  }>;
  labOrders: Array<{
    testName: string;
    testCode: string;
    priority: 'routine' | 'urgent';
    clinicalNote: string;
  }>;
  planItems: Array<{ category: 'advice' | 'exercise' | 'food'; text: string }>;
  followUpDate: string | null;
  referredTo: string;
}

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function parseDraftPayload(
  rawBody: unknown,
  visitDate: string,
  opts: { finalize?: boolean } = {},
): NormalizedDraft {
  const body = isObject(rawBody) ? rawBody : {};
  const v = new Validator();

  const chiefComplaint = v.str(body.chiefComplaint, 'chiefComplaint', {
    optional: true,
    max: 2000,
    defaultValue: '',
  });
  const duration = v.str(body.duration, 'duration', { optional: true, max: 100, defaultValue: '' });
  const severity = v.num(body.severity, 'severity', {
    optional: true,
    integer: true,
    min: 1,
    max: 10,
    defaultValue: null,
  });
  const historyNotes = v.str(body.historyNotes, 'historyNotes', {
    optional: true,
    max: 5000,
    defaultValue: '',
  });
  const examinationNotes = v.str(body.examinationNotes, 'examinationNotes', {
    optional: true,
    max: 5000,
    defaultValue: '',
  });
  const clinicalNotes = v.str(body.clinicalNotes, 'clinicalNotes', {
    optional: true,
    max: 5000,
    defaultValue: '',
  });

  const rawVitals = isObject(body.vitals) ? body.vitals : {};
  const vitals = {
    temperatureC: v.num(rawVitals.temperatureC, 'vitals.temperatureC', {
      optional: true,
      min: 30,
      max: 45,
      defaultValue: null,
    }),
    bpSystolic: v.num(rawVitals.bpSystolic, 'vitals.bpSystolic', {
      optional: true,
      integer: true,
      min: 50,
      max: 300,
      defaultValue: null,
    }),
    bpDiastolic: v.num(rawVitals.bpDiastolic, 'vitals.bpDiastolic', {
      optional: true,
      integer: true,
      min: 30,
      max: 200,
      defaultValue: null,
    }),
    pulse: v.num(rawVitals.pulse, 'vitals.pulse', {
      optional: true,
      integer: true,
      min: 20,
      max: 250,
      defaultValue: null,
    }),
    respRate: v.num(rawVitals.respRate, 'vitals.respRate', {
      optional: true,
      integer: true,
      min: 5,
      max: 80,
      defaultValue: null,
    }),
    spo2: v.num(rawVitals.spo2, 'vitals.spo2', {
      optional: true,
      integer: true,
      min: 50,
      max: 100,
      defaultValue: null,
    }),
    weightKg: v.num(rawVitals.weightKg, 'vitals.weightKg', {
      optional: true,
      min: 0.5,
      max: 400,
      defaultValue: null,
    }),
    heightCm: v.num(rawVitals.heightCm, 'vitals.heightCm', {
      optional: true,
      min: 20,
      max: 250,
      defaultValue: null,
    }),
  };
  // A draft can hold a half-entered BP pair while the clinician moves between
  // the two fields; finalization must never accept an incomplete pair.
  if (opts.finalize && (vitals.bpSystolic === null) !== (vitals.bpDiastolic === null)) {
    v.issue('vitals.bpDiastolic', 'Enter both systolic and diastolic blood pressure.');
  }

  const rawDiagnoses = body.diagnoses === undefined ? [] : v.array(body.diagnoses, 'diagnoses', { max: 20 });
  const diagnoses: NormalizedDraft['diagnoses'] = [];
  const seenCodes = new Set<string>();
  rawDiagnoses.forEach((item, i) => {
    if (!isObject(item)) {
      v.issue(`diagnoses[${i}]`, 'Each diagnosis must be an object.');
      return;
    }
    const code = v.str(item.code, `diagnoses[${i}].code`, { max: 20 }).toUpperCase();
    const name = v.str(item.name, `diagnoses[${i}].name`, { min: 2, max: 160 });
    const type = v.oneOf(item.type, `diagnoses[${i}].type`, ['primary', 'secondary'] as const, {
      optional: true,
      defaultValue: 'primary',
    }) ?? 'primary';
    const notes = v.str(item.notes, `diagnoses[${i}].notes`, {
      optional: true,
      max: 500,
      defaultValue: '',
    });
    if (code) {
      if (seenCodes.has(code)) v.issue(`diagnoses[${i}].code`, 'This diagnosis code is already in the list.');
      seenCodes.add(code);
      diagnoses.push({ code, name, type, notes });
    }
  });
  if (opts.finalize && diagnoses.length === 0) {
    v.issue('diagnoses', 'Add at least one diagnosis before finalizing.');
  }

  const rawMedicines = body.medicines === undefined ? [] : v.array(body.medicines, 'medicines', { max: 25 });
  const medicines: NormalizedDraft['medicines'] = [];
  rawMedicines.forEach((item, i) => {
    if (!isObject(item)) {
      v.issue(`medicines[${i}]`, 'Each medicine must be an object.');
      return;
    }
    // Drafts are allowed to contain an in-progress medicine row: clicking
    // "Add medicine" must not make autosave fail before the doctor can type.
    // Finalization requires every medicine line to be complete.
    const draftOptional = !opts.finalize;
    const drugName = v.str(item.drugName, `medicines[${i}].drugName`, {
      min: opts.finalize ? 2 : 0,
      max: 120,
      optional: draftOptional,
    });
    const strength = v.str(item.strength, `medicines[${i}].strength`, {
      min: opts.finalize ? 1 : 0,
      max: 60,
      optional: draftOptional,
    });
    const form = v.str(item.form, `medicines[${i}].form`, { optional: true, max: 30, defaultValue: 'Tablet' });
    const dose = v.str(item.dose, `medicines[${i}].dose`, {
      min: opts.finalize ? 1 : 0,
      max: 80,
      optional: draftOptional,
    });
    const frequency = v.str(item.frequency, `medicines[${i}].frequency`, {
      min: opts.finalize ? 1 : 0,
      max: 80,
      optional: draftOptional,
    });
    const timing = v.str(item.timing, `medicines[${i}].timing`, { optional: true, max: 40, defaultValue: '' });
    const durationDays = v.num(item.durationDays, `medicines[${i}].durationDays`, {
      integer: true,
      min: 1,
      max: 365,
    });
    const quantity = v.num(item.quantity, `medicines[${i}].quantity`, {
      integer: true,
      min: 1,
      max: 10000,
    });
    const instructions = v.str(item.instructions, `medicines[${i}].instructions`, {
      optional: true,
      max: 500,
      defaultValue: '',
    });
    medicines.push({
      drugName,
      strength,
      form: form || 'Tablet',
      dose,
      frequency,
      timing,
      durationDays: durationDays ?? 0,
      quantity: quantity ?? 0,
      instructions,
    });
  });

  const rawLabs = body.labOrders === undefined ? [] : v.array(body.labOrders, 'labOrders', { max: 20 });
  const labOrders: NormalizedDraft['labOrders'] = [];
  const seenTests = new Set<string>();
  rawLabs.forEach((item, i) => {
    if (!isObject(item)) {
      v.issue(`labOrders[${i}]`, 'Each lab order must be an object.');
      return;
    }
    const testName = v.str(item.testName, `labOrders[${i}].testName`, { min: 2, max: 120 });
    const testCode = v.str(item.testCode, `labOrders[${i}].testCode`, {
      optional: true,
      max: 30,
      defaultValue: '',
    });
    const priority = v.oneOf(item.priority, `labOrders[${i}].priority`, ['routine', 'urgent'] as const, {
      optional: true,
      defaultValue: 'routine',
    }) ?? 'routine';
    const clinicalNote = v.str(item.clinicalNote, `labOrders[${i}].clinicalNote`, {
      optional: true,
      max: 500,
      defaultValue: '',
    });
    if (testName) {
      const key = testName.toLowerCase();
      if (seenTests.has(key)) v.issue(`labOrders[${i}].testName`, 'This test is already on the order list.');
      seenTests.add(key);
      labOrders.push({ testName, testCode, priority, clinicalNote });
    }
  });

  const rawPlans = body.planItems === undefined ? [] : v.array(body.planItems, 'planItems', { max: 30 });
  const planItems: NormalizedDraft['planItems'] = [];
  rawPlans.forEach((item, i) => {
    if (!isObject(item)) {
      v.issue(`planItems[${i}]`, 'Each plan item must be an object.');
      return;
    }
    const category = v.oneOf(item.category, `planItems[${i}].category`, ['advice', 'exercise', 'food'] as const);
    const text = v.str(item.text, `planItems[${i}].text`, { min: 2, max: 500 });
    if (category) planItems.push({ category, text });
  });

  let followUpDate = v.date(body.followUpDate, 'followUpDate', { optional: true });
  if (followUpDate && followUpDate < visitDate) {
    v.issue('followUpDate', 'Follow-up date cannot be before the visit date.');
    followUpDate = null;
  }
  const referredTo = v.str(body.referredTo, 'referredTo', { optional: true, max: 200, defaultValue: '' });

  if (opts.finalize && chiefComplaint.length === 0) {
    v.issue('chiefComplaint', 'Add a chief complaint before finalizing.');
  }
  if (v.issues.length) throw validationError(v.issues);

  return {
    chiefComplaint,
    duration,
    severity,
    historyNotes,
    examinationNotes,
    clinicalNotes,
    vitals,
    diagnoses,
    medicines,
    labOrders,
    planItems,
    followUpDate,
    referredTo,
  };
}

export function applyVisitPayload(db: Db, visitId: string, payload: NormalizedDraft): void {
  db.prepare(
    `UPDATE visits SET
       chief_complaint = ?, duration = ?, severity = ?, history_notes = ?, examination_notes = ?, clinical_notes = ?,
       temperature_c = ?, bp_systolic = ?, bp_diastolic = ?, pulse = ?, resp_rate = ?, spo2 = ?,
       weight_kg = ?, height_cm = ?, follow_up_date = ?, referred_to = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    payload.chiefComplaint,
    payload.duration,
    payload.severity,
    payload.historyNotes,
    payload.examinationNotes,
    payload.clinicalNotes,
    payload.vitals.temperatureC,
    payload.vitals.bpSystolic,
    payload.vitals.bpDiastolic,
    payload.vitals.pulse,
    payload.vitals.respRate,
    payload.vitals.spo2,
    payload.vitals.weightKg,
    payload.vitals.heightCm,
    payload.followUpDate,
    payload.referredTo,
    nowIso(),
    visitId,
  );

  db.prepare('DELETE FROM visit_diagnoses WHERE visit_id = ?').run(visitId);
  const insertDiagnosis = db.prepare(
    'INSERT INTO visit_diagnoses (id, visit_id, code, name, type, notes, position) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  payload.diagnoses.forEach((d, i) => {
    insertDiagnosis.run(randomUUID(), visitId, d.code, d.name, d.type, d.notes, i);
  });

  db.prepare('DELETE FROM prescription_items WHERE visit_id = ?').run(visitId);
  const insertMedicine = db.prepare(
    `INSERT INTO prescription_items
       (id, visit_id, drug_name, strength, form, dose, frequency, timing, duration_days, quantity, instructions, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  payload.medicines.forEach((m, i) => {
    insertMedicine.run(
      randomUUID(),
      visitId,
      m.drugName,
      m.strength,
      m.form,
      m.dose,
      m.frequency,
      m.timing,
      m.durationDays,
      m.quantity,
      m.instructions,
      i,
    );
  });

  db.prepare('DELETE FROM lab_orders WHERE visit_id = ?').run(visitId);
  const insertLab = db.prepare(
    `INSERT INTO lab_orders
       (id, clinic_id, visit_id, patient_id, doctor_id, test_name, test_code, priority, clinical_note, status, ordered_at)
     SELECT ?, v.clinic_id, v.id, v.patient_id, v.doctor_id, ?, ?, ?, ?, 'ordered', ?
     FROM visits v WHERE v.id = ?`,
  );
  const at = nowIso();
  payload.labOrders.forEach((l) => {
    insertLab.run(randomUUID(), l.testName, l.testCode || null, l.priority, l.clinicalNote, at, visitId);
  });

  db.prepare('DELETE FROM plan_items WHERE visit_id = ?').run(visitId);
  const insertPlan = db.prepare(
    'INSERT INTO plan_items (id, visit_id, category, text, position) VALUES (?, ?, ?, ?, ?)',
  );
  payload.planItems.forEach((p, i) => {
    insertPlan.run(randomUUID(), visitId, p.category, p.text, i);
  });
}
