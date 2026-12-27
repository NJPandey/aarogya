'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HeartPulse } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Appointment, IntakeVitalsRecord } from '@/lib/types';
import { Banner, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

type FieldKey =
  | 'weightKg'
  | 'heightCm'
  | 'bpSystolic'
  | 'bpDiastolic'
  | 'pulse'
  | 'temperatureC'
  | 'spo2'
  | 'bloodSugarMgDl'
  | 'notes';

const FIELDS: Array<{ field: Exclude<FieldKey, 'notes'>; label: string; unit: string; step?: string; placeholder: string }> = [
  { field: 'weightKg', label: 'Weight', unit: 'kg', step: '0.1', placeholder: '72' },
  { field: 'heightCm', label: 'Height', unit: 'cm', step: '0.1', placeholder: '165' },
  { field: 'bpSystolic', label: 'BP systolic', unit: 'mmHg', placeholder: '138' },
  { field: 'bpDiastolic', label: 'BP diastolic', unit: 'mmHg', placeholder: '86' },
  { field: 'pulse', label: 'Pulse', unit: '/min', placeholder: '78' },
  { field: 'temperatureC', label: 'Temperature', unit: '°C', step: '0.1', placeholder: '36.8' },
  { field: 'spo2', label: 'SpO₂', unit: '%', placeholder: '98' },
  { field: 'bloodSugarMgDl', label: 'Blood sugar', unit: 'mg/dL', step: '0.1', placeholder: '142' },
];

function fromRecord(record: IntakeVitalsRecord | null): Record<FieldKey, string> {
  const out = { notes: record?.notes ?? '' } as Record<FieldKey, string>;
  for (const { field } of FIELDS) {
    const value = record?.[field];
    out[field] = value === null || value === undefined ? '' : String(value);
  }
  return out;
}

export function IntakeVitalsModal({
  appointment,
  record,
  onClose,
}: {
  appointment: Appointment;
  record: IntakeVitalsRecord | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [values, setValues] = useState<Record<FieldKey, string>>(() => fromRecord(record));
  const [error, setError] = useState<string | null>(null);
  const formId = `intake-form-${appointment.id}`;

  const mutation = useMutation({
    mutationFn: () =>
      api<{ record: IntakeVitalsRecord }>(`/intake/appointment/${appointment.id}`, {
        method: 'PUT',
        body: {
          notes: values.notes.trim(),
          ...Object.fromEntries(
            FIELDS.map(({ field }) => [
              field,
              values[field].trim() === '' ? null : Number(values[field]),
            ]),
          ),
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['intake'] }),
        queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
      toast(`Vitals saved for ${appointment.patient.fullName} — doctor notified`, 'success');
      onClose();
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const hasOneBp = Boolean(values.bpSystolic.trim()) !== Boolean(values.bpDiastolic.trim());
    if (hasOneBp) {
      setError('Enter both systolic and diastolic blood pressure.');
      return;
    }
    if (!FIELDS.some(({ field }) => values[field].trim()) && !values.notes.trim()) {
      setError('Record at least one vital or a short note.');
      return;
    }
    mutation.mutate();
  };

  const weight = Number(values.weightKg);
  const height = Number(values.heightCm);
  const bmi = weight > 0 && height > 0 ? weight / ((height / 100) ** 2) : null;

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={`Reception intake · Token ${String(appointment.tokenNo).padStart(2, '0')}`}
      title={appointment.patient.fullName}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={mutation.isPending}>
            <HeartPulse size={16} /> {mutation.isPending ? 'Saving…' : record ? 'Update vitals' : 'Save vitals'}
          </button>
        </>
      }
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        {error && <Banner tone="danger" title="Vitals could not be saved">{error}</Banner>}
        <p className="card-sub">
          Record what you measured now. The doctor sees these vitals immediately in the consultation.
          Leave unknowns blank.
        </p>
        <div className="vitals-grid">
          {FIELDS.map((item) => (
            <label className="field vital-field" key={item.field}>
              <span className="field-label">{item.label}</span>
              <span className="input-unit-wrap">
                <input
                  className="input"
                  type="number"
                  inputMode="decimal"
                  step={item.step ?? '1'}
                  min={0}
                  value={values[item.field]}
                  placeholder={item.placeholder}
                  aria-label={`${item.label} in ${item.unit}`}
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((previous) => ({ ...previous, [item.field]: next }));
                  }}
                />
                <span className="input-unit">{item.unit}</span>
              </span>
            </label>
          ))}
        </div>
        {bmi !== null && Number.isFinite(bmi) && (
          <span className="bmi-pill">BMI {bmi.toFixed(1)}</span>
        )}
        <label className="field">
          <span className="field-label">Notes <span className="optional">optional</span></span>
          <textarea
            className="textarea"
            rows={2}
            value={values.notes}
            onChange={(event) => setValues((previous) => ({ ...previous, notes: event.target.value }))}
            placeholder="e.g. Fasting sample; patient walked in comfortably."
          />
        </label>
      </form>
    </Modal>
  );
}
