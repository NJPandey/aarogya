'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Plus, Trash2, UserPlus } from 'lucide-react';
import { ApiError, api, errorMessage } from '@/lib/api';
import { todayISO } from '@/lib/format';
import type { Allergy, Condition, PatientBase, Severity } from '@/lib/types';
import { Banner, Modal } from './ui';
import { useToast } from './toast';

type CreatedPatient = PatientBase & { allergies: Allergy[]; conditions: Condition[] };

interface AllergyRow {
  key: string;
  allergen: string;
  reaction: string;
  severity: Severity;
}

interface ConditionRow {
  key: string;
  name: string;
  sinceYear: string;
}

interface DuplicatePatient {
  id: string;
  code: string;
  fullName: string;
  phone: string;
  age: number;
}

export function RegisterPatientModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (patient: CreatedPatient) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const idPrefix = useId();
  const rowSeq = useRef(1);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [allergies, setAllergies] = useState<AllergyRow[]>([]);
  const [conditions, setConditions] = useState<ConditionRow[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicatePatient[]>([]);
  const [lastPayload, setLastPayload] = useState<Record<string, unknown> | null>(null);

  const nextKey = () => `row-${rowSeq.current++}`;

  const resetForm = () => {
    setFullName('');
    setPhone('');
    setGender('');
    setDateOfBirth('');
    setBloodGroup('');
    setCity('');
    setAddress('');
    setEmergencyName('');
    setEmergencyPhone('');
    setAllergies([]);
    setConditions([]);
    setShowMore(false);
    setError(null);
    setDuplicates([]);
    setLastPayload(null);
  };

  useEffect(() => {
    if (!open) resetForm();
    // Resetting when the dialog is closed keeps the next registration clean.
  }, [open]);

  const mutation = useMutation({
    mutationFn: (vars: { payload: Record<string, unknown>; force?: boolean }) =>
      api<{ patient: CreatedPatient }>('/patients', {
        method: 'POST',
        body: { ...vars.payload, ...(vars.force ? { force: true } : {}) },
      }),
  });

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const submit = async (force = false) => {
    setError(null);
    if (!force) setDuplicates([]);
    if (!fullName.trim() || !phone.trim() || !gender || !dateOfBirth) {
      setError('Name, phone, sex and date of birth are needed to register a patient.');
      return;
    }
    const payload =
      force && lastPayload
        ? lastPayload
        : {
            fullName: fullName.trim(),
            phone: phone.trim(),
            gender,
            dateOfBirth,
            bloodGroup: bloodGroup || undefined,
            city: city.trim() || undefined,
            address: address.trim() || undefined,
            emergencyContactName: emergencyName.trim() || undefined,
            emergencyContactPhone: emergencyPhone.trim() || undefined,
            allergies: allergies
              .filter((row) => row.allergen.trim().length >= 2)
              .map((row) => ({
                allergen: row.allergen.trim(),
                reaction: row.reaction.trim(),
                severity: row.severity,
              })),
            conditions: conditions
              .filter((row) => row.name.trim().length >= 2)
              .map((row) => ({
                name: row.name.trim(),
                sinceYear: row.sinceYear ? Number(row.sinceYear) : undefined,
              })),
          };
    try {
      const result = await mutation.mutateAsync({ payload, force });
      await queryClient.invalidateQueries({ queryKey: ['patients'] });
      toast(`Patient registered · ${result.patient.code}`, 'success');
      resetForm();
      onCreated(result.patient);
      onClose();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'DUPLICATE_PHONE') {
        const details = cause.details as { existing?: DuplicatePatient[] } | undefined;
        setDuplicates(details?.existing ?? []);
        setLastPayload(payload);
      } else {
        setError(errorMessage(cause));
      }
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(false);
  };

  const openExisting = (id: string) => {
    handleClose();
    router.push(`/patients/${id}`);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      eyebrow="Front desk"
      title="Register a new patient"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button
            type="submit"
            form={`${idPrefix}-form`}
            className="btn btn-primary"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? 'Registering…' : 'Register patient'}
            {!mutation.isPending && <UserPlus size={16} />}
          </button>
        </>
      }
    >
      <form id={`${idPrefix}-form`} className="form-stack" onSubmit={onSubmit} noValidate>
        {error && (
          <Banner tone="danger" title="We couldn’t register this patient">
            {error}
          </Banner>
        )}
        {duplicates.length > 0 && (
          <Banner tone="warning" title="This phone number is already registered">
            <p>Open the existing record instead of creating a duplicate, or register anyway if this is a different person.</p>
            <div className="duplicate-list">
              {duplicates.map((duplicate) => (
                <button
                  key={duplicate.id}
                  type="button"
                  className="duplicate-row"
                  onClick={() => openExisting(duplicate.id)}
                >
                  <span>
                    <strong>{duplicate.fullName}</strong> · {duplicate.code} · {duplicate.age} yrs
                  </span>
                  <span>Open record</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void submit(true)}
              disabled={mutation.isPending}
            >
              Register anyway
            </button>
          </Banner>
        )}

        <div className="form-grid cols-2">
          <label className="field span-2" htmlFor={`${idPrefix}-name`}>
            <span className="field-label">Full name</span>
            <input
              id={`${idPrefix}-name`}
              className="input"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="e.g. Asha Verma"
              autoComplete="off"
              autoFocus
              required
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}-phone`}>
            <span className="field-label">Mobile number</span>
            <input
              id={`${idPrefix}-phone`}
              className="input"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="10-digit Indian mobile"
              inputMode="numeric"
              required
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}-dob`}>
            <span className="field-label">Date of birth</span>
            <input
              id={`${idPrefix}-dob`}
              className="input"
              type="date"
              value={dateOfBirth}
              onChange={(event) => setDateOfBirth(event.target.value)}
              max={todayISO()}
              required
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}-gender`}>
            <span className="field-label">Sex</span>
            <select
              id={`${idPrefix}-gender`}
              className="select"
              value={gender}
              onChange={(event) => setGender(event.target.value)}
              required
            >
              <option value="">Select</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="field" htmlFor={`${idPrefix}-blood`}>
            <span className="field-label">Blood group <span className="optional">optional</span></span>
            <select
              id={`${idPrefix}-blood`}
              className="select"
              value={bloodGroup}
              onChange={(event) => setBloodGroup(event.target.value)}
            >
              <option value="">Not known</option>
              {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          className="expand-link"
          onClick={() => setShowMore((value) => !value)}
          aria-expanded={showMore}
        >
          {showMore ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {showMore ? 'Hide contact & clinical details' : 'Add contact & clinical details (optional)'}
        </button>

        {showMore && (
          <div className="form-stack form-more">
            <div className="form-grid cols-2">
              <label className="field" htmlFor={`${idPrefix}-city`}>
                <span className="field-label">City</span>
                <input
                  id={`${idPrefix}-city`}
                  className="input"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="e.g. Jabalpur"
                />
              </label>
              <label className="field" htmlFor={`${idPrefix}-address`}>
                <span className="field-label">Address</span>
                <input
                  id={`${idPrefix}-address`}
                  className="input"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="Locality, town"
                />
              </label>
              <label className="field" htmlFor={`${idPrefix}-emergency-name`}>
                <span className="field-label">Emergency contact</span>
                <input
                  id={`${idPrefix}-emergency-name`}
                  className="input"
                  value={emergencyName}
                  onChange={(event) => setEmergencyName(event.target.value)}
                  placeholder="Name"
                />
              </label>
              <label className="field" htmlFor={`${idPrefix}-emergency-phone`}>
                <span className="field-label">Emergency contact phone</span>
                <input
                  id={`${idPrefix}-emergency-phone`}
                  className="input"
                  value={emergencyPhone}
                  onChange={(event) => setEmergencyPhone(event.target.value)}
                  placeholder="10-digit mobile"
                  inputMode="numeric"
                />
              </label>
            </div>

            <div className="subhead-row">
              <div>
                <h3>Known allergies</h3>
                <p>Flags that should stay visible at every visit.</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setAllergies((current) => [
                    ...current,
                    { key: nextKey(), allergen: '', reaction: '', severity: 'moderate' },
                  ])
                }
              >
                <Plus size={14} /> Add allergy
              </button>
            </div>
            {allergies.map((row, index) => (
              <div key={row.key} className="mini-row-grid">
                <input
                  className="input"
                  aria-label={`Allergy ${index + 1}`}
                  placeholder="Allergen (e.g. Penicillin)"
                  value={row.allergen}
                  onChange={(event) =>
                    setAllergies((current) =>
                      current.map((item) => (item.key === row.key ? { ...item, allergen: event.target.value } : item)),
                    )
                  }
                />
                <input
                  className="input"
                  aria-label={`Allergy reaction ${index + 1}`}
                  placeholder="Reaction"
                  value={row.reaction}
                  onChange={(event) =>
                    setAllergies((current) =>
                      current.map((item) => (item.key === row.key ? { ...item, reaction: event.target.value } : item)),
                    )
                  }
                />
                <select
                  className="select"
                  aria-label={`Allergy severity ${index + 1}`}
                  value={row.severity}
                  onChange={(event) =>
                    setAllergies((current) =>
                      current.map((item) =>
                        item.key === row.key ? { ...item, severity: event.target.value as Severity } : item,
                      ),
                    )
                  }
                >
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                </select>
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  aria-label={`Remove allergy ${index + 1}`}
                  onClick={() => setAllergies((current) => current.filter((item) => item.key !== row.key))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}

            <div className="subhead-row">
              <div>
                <h3>Existing conditions</h3>
                <p>Long-standing diagnoses the doctor should know.</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setConditions((current) => [...current, { key: nextKey(), name: '', sinceYear: '' }])
                }
              >
                <Plus size={14} /> Add condition
              </button>
            </div>
            {conditions.map((row, index) => (
              <div key={row.key} className="mini-row-grid mini-row-condition">
                <input
                  className="input"
                  aria-label={`Condition ${index + 1}`}
                  placeholder="Condition (e.g. Type 2 diabetes)"
                  value={row.name}
                  onChange={(event) =>
                    setConditions((current) =>
                      current.map((item) => (item.key === row.key ? { ...item, name: event.target.value } : item)),
                    )
                  }
                />
                <input
                  className="input"
                  aria-label={`Condition since year ${index + 1}`}
                  placeholder="Since (year)"
                  inputMode="numeric"
                  value={row.sinceYear}
                  onChange={(event) =>
                    setConditions((current) =>
                      current.map((item) =>
                        item.key === row.key ? { ...item, sinceYear: event.target.value } : item,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  aria-label={`Remove condition ${index + 1}`}
                  onClick={() => setConditions((current) => current.filter((item) => item.key !== row.key))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </form>
    </Modal>
  );
}
