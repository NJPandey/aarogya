'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CircleCheck,
  ClipboardList,
  Clock,
  Dumbbell,
  FlaskConical,
  HeartPulse,
  LoaderCircle,
  Pill,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  TriangleAlert,
  Utensils,
  X,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import {
  addDaysISO,
  bmiLabel,
  followUpLabel,
  formatDate,
  formatTime,
  isoToTime,
  patientMeta,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import {
  COMMON_DIAGNOSES,
  FOLLOW_UP_PRESETS,
  FORM_OPTIONS,
  FREQUENCY_OPTIONS,
  PLAN_SUGGESTIONS,
  QUICK_MEDICINES,
  QUICK_TESTS,
  TIMING_OPTIONS,
} from '@/lib/catalog';
import type {
  DraftDiagnosis,
  DraftLabOrder,
  DraftMedicine,
  DraftPayload,
  DraftPlanItem,
  IntakeVitalsRecord,
  LabOrderInVisit,
  VisitFull,
  Vitals,
  VitalsWithBmi,
} from '@/lib/types';
import {
  Avatar,
  Badge,
  Banner,
  ErrorState,
  LoadingBlock,
  Modal,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';
import { PrescriptionSheet } from '@/components/prescription-sheet';
import { fillEmptyVitalsFromIntake } from '@/lib/vitals';

type VitalField = keyof Vitals;
type PlanCategory = 'advice' | 'exercise' | 'food';

interface FormDiagnosis extends DraftDiagnosis {
  _key: string;
}
interface FormMedicine extends DraftMedicine {
  _key: string;
}
interface FormLab extends DraftLabOrder {
  _key: string;
}
interface FormPlan extends DraftPlanItem {
  _key: string;
}

interface DraftForm {
  chiefComplaint: string;
  duration: string;
  severity: number | null;
  historyNotes: string;
  examinationNotes: string;
  clinicalNotes: string;
  vitals: Record<VitalField, string>;
  diagnoses: FormDiagnosis[];
  medicines: FormMedicine[];
  labOrders: FormLab[];
  planItems: FormPlan[];
  followUpDate: string;
  referredTo: string;
}

const VITAL_FIELDS: Array<{ field: VitalField; label: string; unit: string; step?: string }> = [
  { field: 'temperatureC', label: 'Temperature', unit: '°C', step: '0.1' },
  { field: 'bpSystolic', label: 'BP systolic', unit: 'mmHg' },
  { field: 'bpDiastolic', label: 'BP diastolic', unit: 'mmHg' },
  { field: 'pulse', label: 'Pulse', unit: '/min' },
  { field: 'respRate', label: 'Resp. rate', unit: '/min' },
  { field: 'spo2', label: 'SpO₂', unit: '%' },
  { field: 'weightKg', label: 'Weight', unit: 'kg', step: '0.1' },
  { field: 'heightCm', label: 'Height', unit: 'cm', step: '0.1' },
];

const VITAL_KEYS: VitalField[] = [
  'temperatureC',
  'bpSystolic',
  'bpDiastolic',
  'pulse',
  'respRate',
  'spo2',
  'weightKg',
  'heightCm',
];

const EMPTY_VITALS: Record<VitalField, string> = {
  temperatureC: '',
  bpSystolic: '',
  bpDiastolic: '',
  pulse: '',
  respRate: '',
  spo2: '',
  weightKg: '',
  heightCm: '',
};

function newKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `key-${Math.random().toString(36).slice(2)}`;
}

function emptyForm(): DraftForm {
  return {
    chiefComplaint: '',
    duration: '',
    severity: null,
    historyNotes: '',
    examinationNotes: '',
    clinicalNotes: '',
    vitals: { ...EMPTY_VITALS },
    diagnoses: [],
    medicines: [],
    labOrders: [],
    planItems: [],
    followUpDate: '',
    referredTo: '',
  };
}

function formFromVisit(visit: VisitFull): DraftForm {
  const vitals = { ...EMPTY_VITALS };
  for (const field of VITAL_KEYS) {
    const value = visit.vitals[field];
    vitals[field] = value === null || value === undefined ? '' : String(value);
  }
  return {
    chiefComplaint: visit.chiefComplaint ?? '',
    duration: visit.duration ?? '',
    severity: visit.severity ?? null,
    historyNotes: visit.historyNotes ?? '',
    examinationNotes: visit.examinationNotes ?? '',
    clinicalNotes: visit.clinicalNotes ?? '',
    vitals,
    diagnoses: visit.diagnoses.map((d) => ({
      _key: newKey(),
      code: d.code,
      name: d.name,
      type: d.type,
      notes: d.notes ?? '',
    })),
    medicines: visit.medicines.map((m) => ({
      _key: newKey(),
      drugName: m.drugName,
      strength: m.strength,
      form: m.form,
      dose: m.dose,
      frequency: m.frequency,
      timing: m.timing,
      durationDays: m.durationDays,
      quantity: m.quantity,
      instructions: m.instructions,
    })),
    labOrders: visit.labOrders.map((l) => ({
      _key: newKey(),
      testName: l.testName,
      testCode: l.testCode ?? '',
      priority: l.priority,
      clinicalNote: l.clinicalNote ?? '',
    })),
    planItems: visit.planItems.map((p) => ({
      _key: newKey(),
      category: p.category,
      text: p.text,
    })),
    followUpDate: visit.followUpDate ?? '',
    referredTo: visit.referredTo ?? '',
  };
}

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function vitalsFromForm(vitals: Record<VitalField, string>): Vitals {
  return {
    temperatureC: numberOrNull(vitals.temperatureC),
    bpSystolic: numberOrNull(vitals.bpSystolic),
    bpDiastolic: numberOrNull(vitals.bpDiastolic),
    pulse: numberOrNull(vitals.pulse),
    respRate: numberOrNull(vitals.respRate),
    spo2: numberOrNull(vitals.spo2),
    weightKg: numberOrNull(vitals.weightKg),
    heightCm: numberOrNull(vitals.heightCm),
  };
}

function toPayload(form: DraftForm): DraftPayload {
  return {
    chiefComplaint: form.chiefComplaint.trim(),
    duration: form.duration.trim(),
    severity: form.severity,
    historyNotes: form.historyNotes.trim(),
    examinationNotes: form.examinationNotes.trim(),
    clinicalNotes: form.clinicalNotes.trim(),
    vitals: vitalsFromForm(form.vitals),
    diagnoses: form.diagnoses.map(({ _key, ...diagnosis }) => ({
      ...diagnosis,
      code: diagnosis.code.trim().toUpperCase(),
      name: diagnosis.name.trim(),
      notes: diagnosis.notes.trim(),
    })),
    medicines: form.medicines.map(({ _key, ...medicine }) => ({
      ...medicine,
      drugName: medicine.drugName.trim(),
      strength: medicine.strength.trim(),
      dose: medicine.dose.trim(),
      frequency: medicine.frequency.trim(),
      timing: medicine.timing.trim(),
      instructions: medicine.instructions.trim(),
    })),
    labOrders: form.labOrders.map(({ _key, ...lab }) => ({
      ...lab,
      testName: lab.testName.trim(),
      testCode: lab.testCode.trim(),
      clinicalNote: lab.clinicalNote.trim(),
    })),
    planItems: form.planItems.map(({ _key, ...plan }) => ({
      ...plan,
      text: plan.text.trim(),
    })),
    followUpDate: form.followUpDate || null,
    referredTo: form.referredTo.trim(),
  };
}

function previewFromForm(visit: VisitFull, form: DraftForm): VisitFull {
  const vitals = vitalsFromForm(form.vitals);
  const withBmi: VitalsWithBmi = {
    ...vitals,
    bmi: bmiLabel(vitals.weightKg, vitals.heightCm),
  };
  const now = new Date().toISOString();
  return {
    ...visit,
    chiefComplaint: form.chiefComplaint,
    duration: form.duration,
    severity: form.severity,
    historyNotes: form.historyNotes,
    examinationNotes: form.examinationNotes,
    clinicalNotes: form.clinicalNotes,
    vitals: withBmi,
    diagnoses: form.diagnoses.map((d, index) => ({
      id: `preview-dx-${index}`,
      code: d.code.toUpperCase(),
      name: d.name,
      type: d.type,
      notes: d.notes,
    })),
    medicines: form.medicines.map((m, index) => ({
      id: `preview-med-${index}`,
      drugName: m.drugName,
      strength: m.strength,
      form: m.form,
      dose: m.dose,
      frequency: m.frequency,
      timing: m.timing,
      durationDays: m.durationDays,
      quantity: m.quantity,
      instructions: m.instructions,
    })),
    labOrders: form.labOrders.map((l, index): LabOrderInVisit => ({
      id: `preview-lab-${index}`,
      testName: l.testName,
      testCode: l.testCode,
      priority: l.priority,
      clinicalNote: l.clinicalNote,
      status: 'ordered',
      resultValue: null,
      resultUnit: null,
      referenceRange: null,
      resultFlag: null,
      resultNotes: null,
      orderedAt: now,
      sampleCollectedAt: null,
      processingAt: null,
      completedAt: null,
    })),
    planItems: form.planItems.map((p, index) => ({
      id: `preview-plan-${index}`,
      category: p.category,
      text: p.text,
    })),
    followUpDate: form.followUpDate || null,
    referredTo: form.referredTo,
  };
}

function doctorTitle(type: string): string {
  if (type === 'daycare') return 'Day care';
  if (type === 'followup') return 'Follow-up visit';
  return 'OPD consultation';
}

function FinalizedView({ visit }: { visit: VisitFull }) {
  const medicineCount = visit.medicines.length;
  const labCount = visit.labOrders.length;
  const handoff = [
    medicineCount > 0 ? `${medicineCount} medicine${medicineCount === 1 ? '' : 's'} sent to pharmacy` : null,
    labCount > 0 ? `${labCount} investigation${labCount === 1 ? '' : 's'} sent to the lab` : null,
    visit.appointment.appointmentType === 'daycare' ? 'Care floor notified' : null,
  ].filter(Boolean) as string[];
  return (
    <div className="page-stack">
      <div className="finalized-hero card">
        <div className="finalized-check">
          <CircleCheck size={30} strokeWidth={1.7} />
        </div>
        <div className="eyebrow">Consultation complete</div>
        <h1>
          Visit finalized <em className="title-accent">&amp; handed off.</em>
        </h1>
        <p>
          {visit.patient.fullName}’s record is locked and ready for the next visit.
          {handoff.length > 0 ? ` ${handoff.join(' · ')}.` : ' No pharmacy or lab handoff was needed.'}
        </p>
        <div className="finalized-actions">
          <Link href={`/prescriptions/${visit.id}`} className="btn btn-primary btn-lg">
            <Printer size={17} /> Print prescription
          </Link>
          <Link href="/doctor" className="btn btn-secondary btn-lg">
            Back to Today <ArrowRight size={16} />
          </Link>
          <Link href={`/patients/${visit.patient.id}`} className="btn btn-ghost btn-lg">
            Open patient timeline
          </Link>
        </div>
        <div className="finalized-meta">
          <span><Clock size={14} /> Finalized {visit.finalizedAt ? isoToTime(visit.finalizedAt) : 'just now'}</span>
          <span><Stethoscope size={14} /> {visit.doctorName}</span>
          <span><Badge tone="mint">Saved to history</Badge></span>
        </div>
      </div>
      <PrescriptionSheet visit={visit} />
    </div>
  );
}


export function ConsultClient({ appointmentId }: { appointmentId: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const startQuery = useQuery({
    queryKey: ['consult-start', appointmentId],
    queryFn: () =>
      api<{ visit: VisitFull }>(`/appointments/${appointmentId}/start-consult`, {
        method: 'POST',
        body: {},
      }),
    enabled: Boolean(appointmentId),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const intakeQuery = useQuery({
    queryKey: ['intake', 'appointment', appointmentId],
    queryFn: () => api<{ record: IntakeVitalsRecord | null }>(`/intake/appointment/${appointmentId}`),
    enabled: Boolean(appointmentId),
    retry: false,
  });
  const intake = intakeQuery.data?.record ?? null;

  const [visit, setVisit] = useState<VisitFull | null>(null);
  const [form, setForm] = useState<DraftForm>(emptyForm);
  const formRef = useRef<DraftForm>(form);
  const initRef = useRef<string | null>(null);
  const [finalized, setFinalized] = useState(false);
  const [dirty, setDirty] = useState(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [diagQuery, setDiagQuery] = useState('');
  const [diagOpen, setDiagOpen] = useState(false);
  const [testName, setTestName] = useState('');
  const [testPriority, setTestPriority] = useState<'routine' | 'urgent'>('routine');
  const [planInputs, setPlanInputs] = useState<Record<PlanCategory, string>>({
    advice: '',
    exercise: '',
    food: '',
  });
  const savingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const finalizingRef = useRef(false);

  useDocumentTitle(visit ? `${visit.patient.fullName} · Consultation` : 'Consultation');

  useEffect(() => {
    const result = startQuery.data;
    if (!result) return;
    const incoming = result.visit;
    if (initRef.current === incoming.id) return;
    initRef.current = incoming.id;
    const initialForm = formFromVisit(incoming);
    setVisit(incoming);
    setForm(initialForm);
    formRef.current = initialForm;
    setDirty(0);
    setSaveState('idle');
    setSavedAt(null);
    setSaveError(null);
    setFinalized(incoming.status === 'finalized');
  }, [startQuery.data]);

  const updateForm = useCallback((updater: (previous: DraftForm) => DraftForm) => {
    setForm((previous) => {
      const next = updater(previous);
      formRef.current = next;
      return next;
    });
    setDirty((value) => value + 1);
    setSaveState('saving');
    setSaveError(null);
  }, []);

  const visitId = visit?.id ?? null;

  const doSaveRef = useRef<(manual?: boolean) => Promise<void>>(async () => {});
  const doSave = useCallback(
    async (manual = false) => {
      if (!visitId || finalizingRef.current) return;
      if (savingRef.current) {
        pendingSaveRef.current = true;
        if (manual) toast('Saving your latest changes…', 'info');
        return;
      }
      savingRef.current = true;
      setSaveState('saving');
      setSaveError(null);
      try {
        await api(`/visits/${visitId}`, { method: 'PUT', body: toPayload(formRef.current) });
        setSavedAt(new Date().toISOString());
        setSaveState('saved');
        if (manual) toast('Draft saved', 'success');
      } catch (cause) {
        if (finalizingRef.current) return;
        setSaveState('error');
        setSaveError(errorMessage(cause));
        if (manual) toast(errorMessage(cause), 'error');
      } finally {
        savingRef.current = false;
        if (pendingSaveRef.current && !finalizingRef.current) {
          pendingSaveRef.current = false;
          window.setTimeout(() => void doSaveRef.current(false), 0);
        }
      }
    },
    [visitId, toast],
  );

  useEffect(() => {
    doSaveRef.current = doSave;
  }, [doSave]);

  useEffect(() => {
    if (!visitId || finalized || dirty === 0) return;
    const timer = window.setTimeout(() => void doSaveRef.current(false), 900);
    return () => window.clearTimeout(timer);
  }, [dirty, visitId, finalized]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!finalized) void doSaveRef.current(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finalized]);

  useEffect(() => {
    if (finalized) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (saveState === 'saving' || saveState === 'error') {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [saveState, finalized]);

  const finalizeMutation = useMutation({
    mutationFn: () =>
      api<{ visit: VisitFull }>(`/visits/${visitId}/finalize`, {
        method: 'POST',
        body: toPayload(formRef.current),
      }),
  });

  if (startQuery.isError) {
    return (
      <div className="page-stack">
        <Link href="/doctor" className="back-link">
          <ArrowLeft size={15} /> Today
        </Link>
        <ErrorState
          title="This consultation couldn’t be opened"
          message={errorMessage(startQuery.error)}
          onRetry={() => void startQuery.refetch()}
        />
        <div>
          <Link href="/doctor" className="btn btn-secondary">
            Back to Today
          </Link>
        </div>
      </div>
    );
  }

  if (!visit) {
    return (
      <div className="page-stack">
        <Link href="/doctor" className="back-link">
          <ArrowLeft size={15} /> Today
        </Link>
        <div className="card">
          <LoadingBlock label="Opening consultation & pulling the patient’s story…" />
        </div>
      </div>
    );
  }

  if (finalized) return <FinalizedView visit={visit} />;

  const previous = visit.previousVisit ?? null;
  const vitalsPayload = vitalsFromForm(form.vitals);
  const bmi = bmiLabel(vitalsPayload.weightKg, vitalsPayload.heightCm);
  const severeAllergy = visit.patient.allergies.find((allergy) => allergy.severity === 'severe');
  const diagnosisTerm = diagQuery.trim().toLowerCase();
  const diagSuggestions = COMMON_DIAGNOSES.filter(
    (diagnosis) =>
      !diagnosisTerm ||
      `${diagnosis.code} ${diagnosis.name}`.toLowerCase().includes(diagnosisTerm),
  ).slice(0, 7);
  const canAddCustom =
    diagQuery.trim().length > 1 &&
    !COMMON_DIAGNOSES.some(
      (diagnosis) =>
        diagnosis.name.toLowerCase() === diagnosisTerm ||
        diagnosis.code.toLowerCase() === diagnosisTerm,
    );

  const blockers: string[] = [];
  if (!form.chiefComplaint.trim()) blockers.push('Add the chief complaint.');
  if (form.diagnoses.length === 0) blockers.push('Add at least one diagnosis.');
  if (
    (form.vitals.bpSystolic.trim().length > 0) !== (form.vitals.bpDiastolic.trim().length > 0)
  ) {
    blockers.push('Enter both systolic and diastolic blood pressure.');
  }
  form.medicines.forEach((medicine, index) => {
    if (
      !medicine.drugName.trim() ||
      !medicine.strength.trim() ||
      !medicine.dose.trim() ||
      !medicine.frequency.trim() ||
      medicine.durationDays < 1 ||
      medicine.quantity < 1
    ) {
      blockers.push(`Complete medicine ${index + 1}: name, strength, dose, frequency, duration and quantity.`);
    }
  });
  if (form.followUpDate && form.followUpDate < visit.visitDate) {
    blockers.push('Follow-up cannot be before the visit date.');
  }

  const addDiagnosis = (code: string, name: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const cleanCode = (code.trim() || 'R69').toUpperCase();
    if (formRef.current.diagnoses.some((diagnosis) => diagnosis.code.toUpperCase() === cleanCode)) {
      toast('That diagnosis is already on the list.', 'info');
      setDiagQuery('');
      return;
    }
    updateForm((previousForm) => ({
      ...previousForm,
      diagnoses: [
        ...previousForm.diagnoses,
        {
          _key: newKey(),
          code: cleanCode,
          name: cleanName,
          type: previousForm.diagnoses.length === 0 ? 'primary' : 'secondary',
          notes: '',
        },
      ],
    }));
    setDiagQuery('');
    setDiagOpen(false);
  };

  const onDiagnosisKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setDiagOpen(false);
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (diagnosisTerm && diagSuggestions.length > 0) {
      addDiagnosis(diagSuggestions[0].code, diagSuggestions[0].name);
    } else if (canAddCustom) {
      addDiagnosis('R69', diagQuery.trim());
    }
  };

  const addMedicine = (template?: DraftMedicine) => {
    const base: DraftMedicine =
      template ?? {
        drugName: '',
        strength: '',
        form: 'Tablet',
        dose: '',
        frequency: '',
        timing: 'After food',
        durationDays: 5,
        quantity: 10,
        instructions: '',
      };
    updateForm((previousForm) => ({
      ...previousForm,
      medicines: [...previousForm.medicines, { ...base, _key: newKey() }],
    }));
  };

  const patchMedicine = (key: string, patch: Partial<DraftMedicine>) => {
    updateForm((previousForm) => ({
      ...previousForm,
      medicines: previousForm.medicines.map((medicine) =>
        medicine._key === key ? { ...medicine, ...patch } : medicine,
      ),
    }));
  };

  const removeMedicine = (key: string) => {
    updateForm((previousForm) => ({
      ...previousForm,
      medicines: previousForm.medicines.filter((medicine) => medicine._key !== key),
    }));
  };

  const copyPreviousMedicines = () => {
    if (!previous || previous.medicines.length === 0) return;
    updateForm((previousForm) => ({
      ...previousForm,
      medicines: previous.medicines.map((medicine) => ({
        _key: newKey(),
        drugName: medicine.drugName,
        strength: medicine.strength,
        form: medicine.form,
        dose: medicine.dose,
        frequency: medicine.frequency,
        timing: medicine.timing,
        durationDays: medicine.durationDays,
        quantity: medicine.quantity,
        instructions: medicine.instructions,
      })),
    }));
    toast('Previous medicines copied — review every line before finalizing.', 'info');
  };

  const copyPreviousLifestyle = () => {
    if (!previous || previous.planItems.length === 0) return;
    updateForm((previousForm) => ({
      ...previousForm,
      planItems: previous.planItems.map((item) => ({
        _key: newKey(),
        category: item.category,
        text: item.text,
      })),
    }));
    toast('Previous lifestyle plan copied — adjust it for today.', 'info');
  };

  const fillFromPreviousVitals = () => {
    if (!previous) return;
    let changed = false;
    const nextVitals = { ...formRef.current.vitals };
    for (const field of VITAL_KEYS) {
      const previousValue = previous.vitals[field];
      if (nextVitals[field] === '' && previousValue !== null && previousValue !== undefined) {
        nextVitals[field] = String(previousValue);
        changed = true;
      }
    }
    if (!changed) {
      toast('Your vitals are already filled — nothing was overwritten.', 'info');
      return;
    }
    updateForm((previousForm) => ({ ...previousForm, vitals: nextVitals }));
    toast('Empty vital fields filled from the last visit.', 'success');
  };

  const fillFromIntakeVitals = () => {
    if (!intake) return;
    const merged = fillEmptyVitalsFromIntake(formRef.current.vitals, intake);
    if (merged.changed === 0) {
      toast('No empty vitals to fill from reception — nothing was overwritten.', 'info');
      return;
    }
    updateForm((previousForm) => ({ ...previousForm, vitals: merged.vitals }));
    toast(
      `Filled ${merged.changed} empty vital${merged.changed === 1 ? '' : 's'} from reception intake.`,
      'success',
    );
  };

  const addLab = (nameArg?: string, codeArg?: string) => {
    const name = (nameArg ?? testName).trim();
    if (name.length < 2) {
      toast('Enter an investigation name first.', 'info');
      return;
    }
    if (formRef.current.labOrders.some((lab) => lab.testName.toLowerCase() === name.toLowerCase())) {
      toast('That investigation is already on the list.', 'info');
      setTestName('');
      return;
    }
    updateForm((previousForm) => ({
      ...previousForm,
      labOrders: [
        ...previousForm.labOrders,
        {
          _key: newKey(),
          testName: name,
          testCode: codeArg ?? '',
          priority: testPriority,
          clinicalNote: '',
        },
      ],
    }));
    setTestName('');
  };

  const addPlan = (category: PlanCategory, textArg?: string) => {
    const text = (textArg ?? planInputs[category]).trim();
    if (text.length < 2) return;
    if (
      formRef.current.planItems.some(
        (item) => item.category === category && item.text.toLowerCase() === text.toLowerCase(),
      )
    ) {
      toast('That plan item is already added.', 'info');
      return;
    }
    updateForm((previousForm) => ({
      ...previousForm,
      planItems: [...previousForm.planItems, { _key: newKey(), category, text }],
    }));
    if (!textArg) setPlanInputs((inputs) => ({ ...inputs, [category]: '' }));
  };

  const removePlan = (key: string) => {
    updateForm((previousForm) => ({
      ...previousForm,
      planItems: previousForm.planItems.filter((item) => item._key !== key),
    }));
  };

  const setField = <K extends keyof DraftForm>(field: K, value: DraftForm[K]) => {
    updateForm((previousForm) => ({ ...previousForm, [field]: value }));
  };

  const preview = previewFromForm(visit, form);

  const confirmFinalize = async () => {
    if (blockers.length > 0) return;
    setFinalizeError(null);
    finalizingRef.current = true;
    pendingSaveRef.current = false;
    try {
      const result = await finalizeMutation.mutateAsync();
      setVisit(result.visit);
      setFinalized(true);
      setReviewOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['patient', result.visit.patient.id] }),
      ]);
      toast('Visit finalized & handed off', 'success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (cause) {
      finalizingRef.current = false;
      setFinalizeError(errorMessage(cause));
    }
  };

  const intakeItems = intake
    ? [
        intake.bpSystolic !== null && intake.bpDiastolic !== null
          ? `BP ${intake.bpSystolic}/${intake.bpDiastolic} mmHg`
          : null,
        intake.pulse !== null ? `Pulse ${intake.pulse}/min` : null,
        intake.temperatureC !== null ? `Temp ${intake.temperatureC} °C` : null,
        intake.spo2 !== null ? `SpO₂ ${intake.spo2}%` : null,
        intake.weightKg !== null ? `Weight ${intake.weightKg} kg` : null,
        intake.heightCm !== null ? `Height ${intake.heightCm} cm` : null,
        intake.bmi !== null ? `BMI ${intake.bmi}` : null,
        intake.bloodSugarMgDl !== null ? `Sugar ${intake.bloodSugarMgDl} mg/dL` : null,
      ].filter(Boolean) as string[]
    : [];

  const planGroups: Array<{ category: PlanCategory; label: string; icon: typeof Sparkles; hint: string }> = [
    { category: 'advice', label: 'Advice', icon: Sparkles, hint: 'What should the patient remember?' },
    { category: 'exercise', label: 'Exercise', icon: Dumbbell, hint: 'Movement that fits their day.' },
    { category: 'food', label: 'Food plan', icon: Utensils, hint: 'Simple, local, doable guidance.' },
  ];

  return (
    <div className="page-stack consult-page">
      <div className="consult-topline">
        <Link href="/doctor" className="back-link">
          <ArrowLeft size={15} /> Today’s OPD
        </Link>
        <div className="consult-topline-right">
          {saveState === 'saving' && (
            <span className="save-status is-saving" role="status">
              <LoaderCircle size={14} className="spin" /> Saving…
            </span>
          )}
          {saveState === 'saved' && (
            <span className="save-status is-saved" role="status">
              <CircleCheck size={14} /> Saved{savedAt ? ` ${isoToTime(savedAt)}` : ''}
            </span>
          )}
          {saveState === 'error' && (
            <span className="save-status is-error" role="alert" title={saveError ?? undefined}>
              <TriangleAlert size={14} /> Couldn’t save
              <button type="button" className="save-retry" onClick={() => void doSave(true)}>
                Retry
              </button>
            </span>
          )}
          {saveState === 'idle' && <span className="save-status">Autosave on</span>}
        </div>
      </div>

      <section className="patient-banner card" aria-label="Patient in consultation">
        <div className="patient-banner-main">
          <Avatar name={visit.patient.fullName} size="xl" />
          <div className="patient-banner-copy">
            <div className="eyebrow">
              {doctorTitle(visit.appointment.appointmentType)} · Token {String(visit.appointment.tokenNo).padStart(2, '0')} · {formatTime(visit.appointment.slotTime)}
            </div>
            <h1 className="consult-patient-name">{visit.patient.fullName}</h1>
            <div className="patient-banner-meta">
              <span>{patientMeta(visit.patient.age, visit.patient.gender)}</span>
              <span className="dot-sep">·</span>
              <span className="mono">{visit.patient.code}</span>
              <span className="dot-sep">·</span>
              <span>{visit.patient.phone}</span>
              {visit.patient.bloodGroup && (
                <>
                  <span className="dot-sep">·</span>
                  <span className="blood-pill">{visit.patient.bloodGroup}</span>
                </>
              )}
            </div>
            <div className="patient-banner-flags">
              {severeAllergy && (
                <Badge tone="danger">
                  <TriangleAlert size={12} /> {severeAllergy.allergen} allergy
                </Badge>
              )}
              {visit.patient.allergies
                .filter((allergy) => allergy !== severeAllergy)
                .slice(0, 2)
                .map((allergy) => (
                  <Badge key={allergy.allergen} tone="rose">{allergy.allergen} allergy</Badge>
                ))}
              {visit.patient.conditions.slice(0, 2).map((condition) => (
                <Badge key={condition.name} tone="neutral">{condition.name}</Badge>
              ))}
            </div>
          </div>
        </div>
        <div className="patient-banner-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void doSave(true)}
            disabled={saveState === 'saving' || finalizeMutation.isPending}
          >
            <Save size={16} /> Save draft
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setFinalizeError(null);
              setReviewOpen(true);
            }}
          >
            Review &amp; finalize <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <nav className="step-nav" aria-label="Consultation sections">
        {[
          { id: 'section-history', label: 'History & vitals', icon: Activity },
          { id: 'section-assessment', label: 'Assessment', icon: Stethoscope },
          { id: 'section-orders', label: 'Investigations & medicines', icon: Pill },
          { id: 'section-plan', label: 'Plan & follow-up', icon: CalendarClock },
        ].map((step, index) => (
          <button
            key={step.id}
            type="button"
            className="step-link"
            onClick={() => document.getElementById(step.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span className="step-num">{String(index + 1).padStart(2, '0')}</span>
            <step.icon size={15} aria-hidden="true" />
            {step.label}
          </button>
        ))}
      </nav>

      <div className="consult-layout">
        <div className="consult-form">
          <section id="section-history" className="card consult-section">
            <div className="consult-section-head">
              <span className="section-index">01</span>
              <div>
                <div className="eyebrow">History &amp; vitals</div>
                <h2 className="card-title">What brings them in?</h2>
              </div>
            </div>

            <div className="form-grid cols-2">
              <label className="field span-2">
                <span className="field-label">Chief complaint</span>
                <textarea
                  className="textarea"
                  rows={2}
                  value={form.chiefComplaint}
                  onChange={(event) => setField('chiefComplaint', event.target.value)}
                  placeholder="In the patient’s own words — what brings them in today?"
                />
              </label>
              <label className="field">
                <span className="field-label">Duration</span>
                <input
                  className="input"
                  value={form.duration}
                  onChange={(event) => setField('duration', event.target.value)}
                  placeholder="e.g. 3 days, 2 weeks"
                />
              </label>
              <div className="field">
                <div className="severity-head">
                  <span className="field-label">Pain / symptom severity</span>
                  <span className={cx('severity-value', form.severity === null && 'is-empty')}>
                    {form.severity === null ? (
                      'Not scored'
                    ) : (
                      <>
                        {form.severity}<small>/10</small>
                      </>
                    )}
                  </span>
                </div>
                <input
                  type="range"
                  className="range"
                  min={0}
                  max={10}
                  step={1}
                  value={form.severity ?? 0}
                  aria-label="Pain or symptom severity from 0 to 10"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setField('severity', value === 0 ? null : value);
                  }}
                />
                <div className="range-labels" aria-hidden="true">
                  <span>Not scored</span>
                  <span>Mild</span>
                  <span>Moderate</span>
                  <span>Severe</span>
                </div>
              </div>
            </div>

            {intake && (
              <div
                aria-label="Reception intake vitals"
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: '14px 16px',
                  marginTop: 16,
                  background: 'var(--surface-muted, rgba(127, 127, 127, 0.06))',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <HeartPulse size={15} />
                  <strong style={{ fontSize: 13 }}>Reception intake</strong>
                  <span className="card-sub">
                    {intake.recordedByName ?? 'Front desk'} · {isoToTime(intake.recordedAt)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={fillFromIntakeVitals}
                  >
                    <ClipboardList size={14} /> Use reception vitals
                  </button>
                </div>
                {intakeItems.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                    {intakeItems.map((item) => <Badge key={item} tone="sky">{item}</Badge>)}
                  </div>
                )}
                {intake.notes && <p className="card-sub" style={{ marginTop: 9 }}>{intake.notes}</p>}
              </div>
            )}

            <div className="vitals-head">
              <div>
                <h3>Vitals</h3>
                <p>Leave anything you didn’t measure blank — nothing is assumed.</p>
              </div>
              <div className="vitals-head-right">
                {bmi !== null && <span className="bmi-pill">BMI {bmi}</span>}
                {previous && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={fillFromPreviousVitals}>
                    <Sparkles size={14} /> Use last vitals
                  </button>
                )}
              </div>
            </div>
            <div className="vitals-grid">
              {VITAL_FIELDS.map((vital) => (
                <label className="field vital-field" key={vital.field}>
                  <span className="field-label">{vital.label}</span>
                  <span className="input-unit-wrap">
                    <input
                      className="input"
                      type="number"
                      inputMode="decimal"
                      step={vital.step ?? '1'}
                      value={form.vitals[vital.field]}
                      onChange={(event) =>
                        updateForm((previousForm) => ({
                          ...previousForm,
                          vitals: { ...previousForm.vitals, [vital.field]: event.target.value },
                        }))
                      }
                      aria-label={`${vital.label} in ${vital.unit}`}
                      placeholder="—"
                    />
                    <span className="input-unit">{vital.unit}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="form-grid cols-2">
              <label className="field">
                <span className="field-label">History notes</span>
                <textarea
                  className="textarea"
                  rows={3}
                  value={form.historyNotes}
                  onChange={(event) => setField('historyNotes', event.target.value)}
                  placeholder="Relevant history, medicines, allergies, social context…"
                />
              </label>
              <label className="field">
                <span className="field-label">Examination notes</span>
                <textarea
                  className="textarea"
                  rows={3}
                  value={form.examinationNotes}
                  onChange={(event) => setField('examinationNotes', event.target.value)}
                  placeholder="General examination and system findings…"
                />
              </label>
            </div>
          </section>

          <section id="section-assessment" className="card consult-section">
            <div className="consult-section-head">
              <span className="section-index">02</span>
              <div>
                <div className="eyebrow">Assessment</div>
                <h2 className="card-title">What do you think is going on?</h2>
              </div>
            </div>

            <label className="field">
              <span className="field-label">Clinical notes / reasoning</span>
              <textarea
                className="textarea"
                rows={3}
                value={form.clinicalNotes}
                onChange={(event) => setField('clinicalNotes', event.target.value)}
                placeholder="Working diagnosis, differentials, reasoning and plan in a line or two…"
              />
            </label>

            <div className="field">
              <span className="field-label">Diagnoses</span>
              {form.diagnoses.length > 0 && (
                <ul className="diagnosis-list">
                  {form.diagnoses.map((diagnosis, index) => (
                    <li key={diagnosis._key} className="diagnosis-row">
                      <input
                        className="input diagnosis-code-input"
                        value={diagnosis.code}
                        aria-label={`Diagnosis ${index + 1} ICD-10 code`}
                        onChange={(event) =>
                          updateForm((previousForm) => ({
                            ...previousForm,
                            diagnoses: previousForm.diagnoses.map((item) =>
                              item._key === diagnosis._key
                                ? { ...item, code: event.target.value.toUpperCase() }
                                : item,
                            ),
                          }))
                        }
                      />
                      <span className="diagnosis-name">{diagnosis.name}</span>
                      <select
                        className="select diagnosis-type"
                        value={diagnosis.type}
                        aria-label={`Diagnosis ${index + 1} type`}
                        onChange={(event) =>
                          updateForm((previousForm) => ({
                            ...previousForm,
                            diagnoses: previousForm.diagnoses.map((item) =>
                              item._key === diagnosis._key
                                ? { ...item, type: event.target.value as 'primary' | 'secondary' }
                                : item,
                            ),
                          }))
                        }
                      >
                        <option value="primary">Primary</option>
                        <option value="secondary">Secondary</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        aria-label={`Remove diagnosis ${diagnosis.name}`}
                        onClick={() =>
                          updateForm((previousForm) => ({
                            ...previousForm,
                            diagnoses: previousForm.diagnoses.filter((item) => item._key !== diagnosis._key),
                          }))
                        }
                      >
                        <X size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div
                className="diagnosis-search-wrap"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDiagOpen(false);
                }}
                onFocus={() => setDiagOpen(true)}
              >
                <Search size={17} className="diagnosis-search-icon" aria-hidden="true" />
                <input
                  className="input diagnosis-search-input"
                  value={diagQuery}
                  onChange={(event) => {
                    setDiagQuery(event.target.value);
                    setDiagOpen(true);
                  }}
                  onKeyDown={onDiagnosisKeyDown}
                  placeholder="Search ICD-10 code or diagnosis — e.g. E11.9 or diabetes"
                  aria-label="Search diagnoses"
                  role="combobox"
                  aria-expanded={diagOpen}
                  aria-controls="diagnosis-suggestions"
                  autoComplete="off"
                />
                {diagOpen && (
                  <div id="diagnosis-suggestions" className="diagnosis-menu" role="listbox">
                    {diagSuggestions.length === 0 && !canAddCustom && (
                      <div className="diagnosis-menu-empty">Type a diagnosis name to add it as free text.</div>
                    )}
                    {diagSuggestions.map((diagnosis) => (
                      <button
                        key={diagnosis.code}
                        type="button"
                        className="diagnosis-option"
                        role="option"
                        aria-selected={false}
                        onClick={() => addDiagnosis(diagnosis.code, diagnosis.name)}
                      >
                        <code>{diagnosis.code}</code>
                        <span>{diagnosis.name}</span>
                        <Plus size={15} />
                      </button>
                    ))}
                    {canAddCustom && (
                      <button
                        type="button"
                        className="diagnosis-option diagnosis-option-custom"
                        role="option"
                        aria-selected={false}
                        onClick={() => addDiagnosis('R69', diagQuery.trim())}
                      >
                        <code>Free text</code>
                        <span>Add “{diagQuery.trim()}” as a diagnosis</span>
                        <Plus size={15} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <span className="field-hint">Pick from the list or type freely. The doctor’s assessment is never auto-filled.</span>
            </div>
          </section>

          <section id="section-orders" className="card consult-section">
            <div className="consult-section-head">
              <span className="section-index">03</span>
              <div>
                <div className="eyebrow">Investigations &amp; medicines</div>
                <h2 className="card-title">What will help, and what will you give?</h2>
              </div>
            </div>

            <div className="subsection">
              <div className="subsection-head">
                <div className="subsection-title">
                  <span className="subsection-icon tone-sky"><FlaskConical size={17} /></span>
                  <div>
                    <h3>Investigations</h3>
                    <p>Orders reach the lab only after you finalize.</p>
                  </div>
                </div>
                <Badge tone={form.labOrders.length > 0 ? 'sky' : 'neutral'}>{form.labOrders.length}</Badge>
              </div>
              <div className="quick-picks" aria-label="Quick test picks">
                {QUICK_TESTS.map((test) => (
                  <button
                    key={test.testName}
                    type="button"
                    className="pick-chip"
                    onClick={() => addLab(test.testName, test.testCode)}
                  >
                    <Plus size={13} /> {test.testName}
                  </button>
                ))}
              </div>
              <div className="inline-add-row">
                <input
                  className="input"
                  value={testName}
                  onChange={(event) => setTestName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addLab();
                    }
                  }}
                  placeholder="Add another investigation…"
                  aria-label="Custom investigation name"
                />
                <select
                  className="select inline-add-select"
                  value={testPriority}
                  onChange={(event) => setTestPriority(event.target.value as 'routine' | 'urgent')}
                  aria-label="New investigation priority"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                </select>
                <button type="button" className="btn btn-secondary" onClick={() => addLab()}>
                  <Plus size={15} /> Add test
                </button>
              </div>
              {form.labOrders.length > 0 && (
                <ul className="order-list">
                  {form.labOrders.map((lab) => (
                    <li key={lab._key} className="order-row">
                      <span className="order-row-icon tone-sky"><FlaskConical size={15} /></span>
                      <span className="order-row-name">{lab.testName}</span>
                      {lab.testCode && <code className="order-code">{lab.testCode}</code>}
                      <select
                        className="select select-sm"
                        value={lab.priority}
                        aria-label={`Priority for ${lab.testName}`}
                        onChange={(event) =>
                          updateForm((previousForm) => ({
                            ...previousForm,
                            labOrders: previousForm.labOrders.map((item) =>
                              item._key === lab._key
                                ? { ...item, priority: event.target.value as 'routine' | 'urgent' }
                                : item,
                            ),
                          }))
                        }
                      >
                        <option value="routine">Routine</option>
                        <option value="urgent">Urgent</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        aria-label={`Remove investigation ${lab.testName}`}
                        onClick={() =>
                          updateForm((previousForm) => ({
                            ...previousForm,
                            labOrders: previousForm.labOrders.filter((item) => item._key !== lab._key),
                          }))
                        }
                      >
                        <X size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="subsection">
              <div className="subsection-head">
                <div className="subsection-title">
                  <span className="subsection-icon tone-mint"><Pill size={17} /></span>
                  <div>
                    <h3>Medicines</h3>
                    <p>Every line is legible for the pharmacy — strength, dose, timing and quantity.</p>
                  </div>
                </div>
                <div className="subsection-actions">
                  {previous && previous.medicines.length > 0 && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={copyPreviousMedicines}>
                      Copy from last visit
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => addMedicine()}>
                    <Plus size={15} /> Add medicine
                  </button>
                </div>
              </div>
              <div className="quick-picks" aria-label="Quick medicine picks">
                {QUICK_MEDICINES.slice(0, 8).map((medicine) => (
                  <button
                    key={`${medicine.drugName}-${medicine.strength}`}
                    type="button"
                    className="pick-chip pick-chip-pill"
                    onClick={() => addMedicine(medicine)}
                  >
                    <Plus size={13} /> {medicine.drugName} {medicine.strength}
                  </button>
                ))}
              </div>
              {form.medicines.length === 0 && (
                <div className="inline-empty">
                  <Pill size={18} />
                  <span>No medicines yet. Use a quick pick or add a row — the pharmacy receives only what you finalize.</span>
                </div>
              )}
              <div className="medicine-list">
                {form.medicines.map((medicine, index) => (
                  <div className="medicine-editor" key={medicine._key}>
                    <div className="medicine-editor-head">
                      <span className="medicine-index">Medicine {String(index + 1).padStart(2, '0')}</span>
                      <strong>{medicine.drugName || 'Untitled medicine'}</strong>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost medicine-remove"
                        aria-label={`Remove medicine ${index + 1}`}
                        onClick={() => removeMedicine(medicine._key)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <div className="med-grid">
                      <label className="field m-name">
                        <span className="field-label">Drug name</span>
                        <input
                          className="input"
                          value={medicine.drugName}
                          aria-label={`Medicine ${index + 1} drug name`}
                          onChange={(event) => patchMedicine(medicine._key, { drugName: event.target.value })}
                          placeholder="e.g. Metformin"
                        />
                      </label>
                      <label className="field m-strength">
                        <span className="field-label">Strength</span>
                        <input
                          className="input"
                          value={medicine.strength}
                          aria-label={`Medicine ${index + 1} strength`}
                          onChange={(event) => patchMedicine(medicine._key, { strength: event.target.value })}
                          placeholder="500 mg"
                        />
                      </label>
                      <label className="field m-form">
                        <span className="field-label">Form</span>
                        <select
                          className="select"
                          value={medicine.form}
                          aria-label={`Medicine ${index + 1} form`}
                          onChange={(event) => patchMedicine(medicine._key, { form: event.target.value })}
                        >
                          {Array.from(new Set([medicine.form, ...FORM_OPTIONS])).map((form) => (
                            <option key={form} value={form}>{form}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field m-dose">
                        <span className="field-label">Dose</span>
                        <input
                          className="input"
                          value={medicine.dose}
                          aria-label={`Medicine ${index + 1} dose`}
                          onChange={(event) => patchMedicine(medicine._key, { dose: event.target.value })}
                          placeholder="1 tablet"
                        />
                      </label>
                      <label className="field m-frequency">
                        <span className="field-label">Frequency</span>
                        <select
                          className="select"
                          value={medicine.frequency}
                          aria-label={`Medicine ${index + 1} frequency`}
                          onChange={(event) => patchMedicine(medicine._key, { frequency: event.target.value })}
                        >
                          <option value="">Select</option>
                          {Array.from(new Set([medicine.frequency, ...FREQUENCY_OPTIONS].filter(Boolean))).map((frequency) => (
                            <option key={frequency} value={frequency}>{frequency}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field m-timing">
                        <span className="field-label">Timing</span>
                        <select
                          className="select"
                          value={medicine.timing}
                          aria-label={`Medicine ${index + 1} timing`}
                          onChange={(event) => patchMedicine(medicine._key, { timing: event.target.value })}
                        >
                          {TIMING_OPTIONS.map((timing) => (
                            <option key={timing.value} value={timing.value}>{timing.label}</option>
                          ))}
                          {medicine.timing && !TIMING_OPTIONS.some((t) => t.value === medicine.timing) && (
                            <option value={medicine.timing}>{medicine.timing}</option>
                          )}
                        </select>
                      </label>
                      <label className="field m-duration">
                        <span className="field-label">Days</span>
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={365}
                          value={medicine.durationDays || ''}
                          aria-label={`Medicine ${index + 1} duration in days`}
                          onChange={(event) =>
                            patchMedicine(medicine._key, { durationDays: Number(event.target.value) || 0 })
                          }
                        />
                      </label>
                      <label className="field m-qty">
                        <span className="field-label">Quantity</span>
                        <input
                          className="input"
                          type="number"
                          min={1}
                          value={medicine.quantity || ''}
                          aria-label={`Medicine ${index + 1} quantity`}
                          onChange={(event) =>
                            patchMedicine(medicine._key, { quantity: Number(event.target.value) || 0 })
                          }
                        />
                      </label>
                      <label className="field m-instructions">
                        <span className="field-label">Instructions <span className="optional">optional</span></span>
                        <input
                          className="input"
                          value={medicine.instructions}
                          aria-label={`Medicine ${index + 1} instructions`}
                          onChange={(event) => patchMedicine(medicine._key, { instructions: event.target.value })}
                          placeholder="e.g. Take with vitamin C; avoid tea within 1 hour."
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="section-plan" className="card consult-section">
            <div className="consult-section-head">
              <span className="section-index">04</span>
              <div>
                <div className="eyebrow">Plan &amp; follow-up</div>
                <h2 className="card-title">What happens after they leave?</h2>
              </div>
            </div>

            <div className="plan-columns">
              {planGroups.map((group) => {
                const items = form.planItems.filter((item) => item.category === group.category);
                return (
                  <div className="plan-card" key={group.category}>
                    <div className="plan-card-head">
                      <span className={cx('plan-icon', `tone-${group.category === 'advice' ? 'sun' : group.category === 'exercise' ? 'sky' : 'mint'}`)}>
                        <group.icon size={17} />
                      </span>
                      <div>
                        <h3>{group.label}</h3>
                        <p>{group.hint}</p>
                      </div>
                    </div>
                    {items.length > 0 && (
                      <ul className="plan-list">
                        {items.map((item) => (
                          <li key={item._key}>
                            <span>{item.text}</span>
                            <button
                              type="button"
                              className="btn btn-icon btn-ghost plan-remove"
                              aria-label={`Remove ${group.label.toLowerCase()} item: ${item.text}`}
                              onClick={() => removePlan(item._key)}
                            >
                              <X size={14} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="plan-add-row">
                      <input
                        className="input"
                        value={planInputs[group.category]}
                        aria-label={`Add ${group.label.toLowerCase()} item`}
                        placeholder={`Add ${group.label.toLowerCase()}…`}
                        onChange={(event) =>
                          setPlanInputs((inputs) => ({ ...inputs, [group.category]: event.target.value }))
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            addPlan(group.category);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => addPlan(group.category)}
                        aria-label={`Add ${group.label.toLowerCase()} item from input`}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <div className="plan-suggestions">
                      {PLAN_SUGGESTIONS[group.category].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="suggest-chip"
                          onClick={() => addPlan(group.category, suggestion)}
                        >
                          + {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="followup-block">
              <div className="form-grid cols-2">
                <label className="field">
                  <span className="field-label">Follow-up date</span>
                  <input
                    className="input"
                    type="date"
                    value={form.followUpDate}
                    min={visit.visitDate}
                    onChange={(event) => setField('followUpDate', event.target.value)}
                  />
                  <span className="field-hint">
                    {form.followUpDate ? followUpLabel(form.followUpDate, visit.visitDate) : 'Optional. Set a date and the follow-up shows on your Today view.'}
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">Refer to <span className="optional">optional</span></span>
                  <input
                    className="input"
                    value={form.referredTo}
                    onChange={(event) => setField('referredTo', event.target.value)}
                    placeholder="e.g. Cardiology, Dr. Rohan Deshmukh"
                  />
                </label>
              </div>
              <div className="followup-presets" aria-label="Follow-up presets">
                {FOLLOW_UP_PRESETS.map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    className={cx('pick-chip', form.followUpDate === addDaysISO(visit.visitDate, preset.days) && 'is-selected')}
                    onClick={() => setField('followUpDate', addDaysISO(visit.visitDate, preset.days))}
                  >
                    {preset.label}
                  </button>
                ))}
                {form.followUpDate && (
                  <button type="button" className="pick-chip pick-chip-clear" onClick={() => setField('followUpDate', '')}>
                    Clear
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="consult-rail" aria-label="Patient context and previous visit">
          {previous ? (
            <section className="card rail-card previous-card">
              <div className="rail-head">
                <div className="rail-title">
                  <span className="rail-icon tone-mint"><CalendarClock size={16} /></span>
                  <h3>Last visit</h3>
                </div>
                <span className="rail-date">{formatDate(previous.visitDate)}</span>
              </div>
              <p className="prev-complaint">{previous.chiefComplaint || 'No complaint recorded'}</p>
              <p className="prev-doctor">Seen by {previous.doctorName}</p>
              <div className="prev-block">
                <h4>Diagnoses</h4>
                <div className="prev-dx-list">
                  {previous.diagnoses.map((diagnosis) => (
                    <span key={diagnosis.id} className="prev-dx">
                      <code>{diagnosis.code}</code> {diagnosis.name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="prev-block">
                <h4>Medicines</h4>
                {previous.medicines.length === 0 ? (
                  <p className="rail-empty">No medicines on the last visit.</p>
                ) : (
                  <ul className="prev-med-list">
                    {previous.medicines.map((medicine) => (
                      <li key={medicine.id}>
                        <span>{medicine.drugName} <small>{medicine.strength}</small></span>
                        <small>{medicine.dose} · {medicine.frequency}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {previous.planItems.length > 0 && (
                <div className="prev-block">
                  <h4>Lifestyle plan</h4>
                  <ul className="prev-plan-list">
                    {previous.planItems.map((item) => (
                      <li key={item.id}>{item.text}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="prev-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={copyPreviousMedicines}
                  disabled={previous.medicines.length === 0}
                >
                  Copy medicines
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={copyPreviousLifestyle}
                  disabled={previous.planItems.length === 0}
                >
                  Copy lifestyle
                </button>
              </div>
            </section>
          ) : (
            <section className="card rail-card">
              <div className="rail-head">
                <div className="rail-title">
                  <span className="rail-icon tone-mint"><CalendarClock size={16} /></span>
                  <h3>First visit</h3>
                </div>
              </div>
              <p className="rail-empty">No previous finalized visit for this patient. Today becomes the first page of their story.</p>
            </section>
          )}

          <section className="card rail-card">
            <div className="rail-head">
              <div className="rail-title">
                <span className="rail-icon tone-rose"><HeartPulse size={16} /></span>
                <h3>Allergies &amp; problems</h3>
              </div>
            </div>
            {visit.patient.allergies.length === 0 && visit.patient.conditions.length === 0 ? (
              <p className="rail-empty">No allergies or long-standing conditions recorded.</p>
            ) : (
              <div className="context-tag-list">
                {visit.patient.allergies.map((allergy) => (
                  <span key={allergy.allergen} className={cx('context-tag', 'context-tag-allergy', allergy.severity === 'severe' && 'is-severe')}>
                    <TriangleAlert size={13} /> {allergy.allergen}
                    {allergy.reaction ? ` · ${allergy.reaction}` : ''}
                  </span>
                ))}
                {visit.patient.conditions.map((condition) => (
                  <span key={condition.name} className="context-tag">{condition.name}</span>
                ))}
              </div>
            )}
          </section>

          {previous && (
            <section className="card rail-card rail-tip">
              <div className="rail-title">
                <span className="rail-icon tone-sun"><Sparkles size={16} /></span>
                <h3>A quiet reminder</h3>
              </div>
              <p>
                Previous diagnoses and medicines are context, not a prescription. Review them for today —
                nothing is auto-copied.
              </p>
            </section>
          )}
        </aside>
      </div>

      <div className="consult-actionbar">
        <div className="consult-action-status">
          {saveState === 'error' ? (
            <span className="save-status is-error"><TriangleAlert size={14} /> Changes not saved</span>
          ) : dirty > 0 ? (
            <span className="save-status"><Clock size={14} /> Edits autosave after a pause</span>
          ) : (
            <span className="save-status"><ClipboardList size={14} /> Draft loaded — edit when ready</span>
          )}
        </div>
        <div className="consult-action-buttons">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void doSave(true)}
            disabled={saveState === 'saving' || finalizeMutation.isPending}
          >
            <Save size={16} /> Save draft
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setFinalizeError(null);
              setReviewOpen(true);
            }}
          >
            Review &amp; finalize <ArrowRight size={16} />
          </button>
        </div>
      </div>

      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        eyebrow="Before you sign off"
        title="Review & finalize this visit"
        size="xl"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReviewOpen(false)}>
              Back to edit
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={blockers.length > 0 || finalizeMutation.isPending}
              onClick={() => void confirmFinalize()}
            >
              {finalizeMutation.isPending ? (
                <>
                  <LoaderCircle size={16} className="spin" /> Finalizing…
                </>
              ) : (
                <>
                  <Check size={17} /> Finalize &amp; hand off
                </>
              )}
            </button>
          </>
        }
      >
        <div className="review-body">
          {blockers.length > 0 && (
            <Banner tone="warning" title="A few things need your attention first">
              <ul className="review-blockers">
                {blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </Banner>
          )}
          {finalizeError && (
            <Banner tone="danger" title="The visit could not be finalized">
              {finalizeError}
            </Banner>
          )}
          <Banner tone="info">
            Finalizing locks this record, completes the appointment and sends relevant handoffs to pharmacy, lab and day care.
          </Banner>
          <div className="review-sheet-wrap">
            <PrescriptionSheet visit={preview} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
