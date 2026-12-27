import { BrandMark } from './art';
import {
  formatDate,
  formatTime,
  patientMeta,
} from '@/lib/format';
import type { VisitFull } from '@/lib/types';

function vitalRows(visit: VisitFull): Array<{ label: string; value: string }> {
  const v = visit.vitals;
  const rows: Array<{ label: string; value: string }> = [];
  if (!v) return rows;
  if (v.bpSystolic && v.bpDiastolic) rows.push({ label: 'BP', value: `${v.bpSystolic}/${v.bpDiastolic} mmHg` });
  if (v.pulse) rows.push({ label: 'Pulse', value: `${v.pulse} /min` });
  if (v.temperatureC) rows.push({ label: 'Temp', value: `${v.temperatureC} °C` });
  if (v.spo2) rows.push({ label: 'SpO₂', value: `${v.spo2}%` });
  if (v.respRate) rows.push({ label: 'Resp.', value: `${v.respRate} /min` });
  if (v.weightKg) rows.push({ label: 'Weight', value: `${v.weightKg} kg` });
  if (v.heightCm) rows.push({ label: 'Height', value: `${v.heightCm} cm` });
  if (v.bmi) rows.push({ label: 'BMI', value: `${v.bmi}` });
  return rows;
}

export function PrescriptionSheet({ visit }: { visit: VisitFull }) {
  const patient = visit.patient;
  const vitals = vitalRows(visit);
  const planGroups: Array<{ category: 'advice' | 'exercise' | 'food'; heading: string }> = [
    { category: 'advice', heading: 'Advice' },
    { category: 'exercise', heading: 'Exercise' },
    { category: 'food', heading: 'Food plan' },
  ];
  const diagnoses = visit.diagnoses ?? [];
  const medicines = visit.medicines ?? [];
  const labOrders = visit.labOrders ?? [];
  const planItems = visit.planItems ?? [];
  const allergies = patient.allergies ?? [];
  const hasPlan = planItems.length > 0;
  const finalized = visit.status === 'finalized';

  return (
    <article className="prescription-sheet" aria-label={`Prescription for ${patient.fullName}`}>
      <header className="rx-head">
        <div className="rx-brand">
          <BrandMark size={42} />
          <div>
            <strong>{visit.clinic.name}</strong>
            <span>{visit.clinic.address}</span>
            <span>{visit.clinic.city} · {visit.clinic.phone}</span>
          </div>
        </div>
        <div className="rx-doctor">
          <h2>{visit.doctor.fullName}</h2>
          <p>{[visit.doctor.title, visit.doctor.specialization].filter(Boolean).join(' · ')}</p>
          {visit.doctor.registrationNo && <p>Reg. No. {visit.doctor.registrationNo}</p>}
        </div>
      </header>

      <div className="rx-rule" />

      <section className="rx-patient" aria-label="Patient details">
        <div>
          <span className="rx-label">Patient</span>
          <strong>{patient.fullName}</strong>
        </div>
        <div>
          <span className="rx-label">Age / sex</span>
          <span>{patientMeta(patient.age, patient.gender)}</span>
        </div>
        <div>
          <span className="rx-label">Patient ID</span>
          <span className="mono">{patient.code}</span>
        </div>
        <div>
          <span className="rx-label">Visit date</span>
          <span>{formatDate(visit.visitDate)}</span>
        </div>
        <div>
          <span className="rx-label">Token / time</span>
          <span>#{String(visit.appointment.tokenNo).padStart(2, '0')} · {formatTime(visit.appointment.slotTime)}</span>
        </div>
        <div>
          <span className="rx-label">Blood group</span>
          <span>{patient.bloodGroup ?? '—'}</span>
        </div>
      </section>

      {allergies.length > 0 && (
        <div className="rx-allergy">
          <strong>Allergies:</strong>{' '}
          {allergies
            .map((allergy) => `${allergy.allergen}${allergy.reaction ? ` (${allergy.reaction})` : ''}`)
            .join(' · ')}
        </div>
      )}

      <section className="rx-section rx-summary">
        {visit.chiefComplaint !== undefined && (
          <div>
            <h3>Presenting complaint</h3>
            <p>
              {visit.chiefComplaint || 'Not recorded'}
              {visit.duration ? ` · ${visit.duration}` : ''}
              {visit.severity !== null ? ` · severity ${visit.severity}/10` : ''}
            </p>
          </div>
        )}
        <div>
          <h3>Diagnosis</h3>
          {diagnoses.length === 0 ? (
            <p className="rx-muted">No diagnosis recorded</p>
          ) : (
            <ul className="rx-diagnoses">
              {diagnoses.map((diagnosis) => (
                <li key={diagnosis.id}>
                  <code>{diagnosis.code}</code>
                  <span>{diagnosis.name}</span>
                  {diagnosis.type === 'primary' && <em>Primary</em>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {vitals.length > 0 && (
        <section className="rx-section">
          <h3>Vitals</h3>
          <dl className="rx-vitals">
            {vitals.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {visit.clinicalNotes && (
        <section className="rx-section">
          <h3>Clinical notes</h3>
          <p className="rx-notes">{visit.clinicalNotes}</p>
        </section>
      )}

      <section className="rx-section">
        <h3>Medicines</h3>
        {medicines.length === 0 ? (
          <p className="rx-muted">No medicines prescribed.</p>
        ) : (
          <div className="rx-med-wrap">
            <table className="rx-meds">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Medicine</th>
                  <th>Dose &amp; frequency</th>
                  <th>Duration</th>
                  <th>Qty</th>
                </tr>
              </thead>
              <tbody>
                {medicines.map((medicine, index) => (
                  <tr key={medicine.id}>
                    <td>{index + 1}</td>
                    <td>
                      <strong>{medicine.drugName}</strong>
                      <span>
                        {[medicine.strength, medicine.form].filter(Boolean).join(' · ')}
                      </span>
                      {medicine.instructions && <small>{medicine.instructions}</small>}
                    </td>
                    <td>
                      <strong>{medicine.dose}</strong>
                      <span>{[medicine.frequency, medicine.timing].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td>{medicine.durationDays} days</td>
                    <td>{medicine.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {labOrders.length > 0 && (
        <section className="rx-section">
          <h3>Investigations advised</h3>
          <ul className="rx-labs">
            {labOrders.map((lab) => (
              <li key={lab.id}>
                <span>{lab.testName}</span>
                {lab.priority === 'urgent' && <em>Urgent</em>}
                {lab.clinicalNote && <small>{lab.clinicalNote}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasPlan && (
        <section className="rx-section">
          <h3>Lifestyle plan</h3>
          <div className="rx-plan">
            {planGroups.map((group) => {
              const items = planItems.filter((item) => item.category === group.category);
              if (items.length === 0) return null;
              return (
                <div key={group.category}>
                  <h4>{group.heading}</h4>
                  <ul>
                    {items.map((item) => (
                      <li key={item.id}>{item.text}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <footer className="rx-foot">
        <div>
          <span className="rx-label">Follow-up</span>
          <strong>{visit.followUpDate ? formatDate(visit.followUpDate) : 'As required'}</strong>
          {visit.referredTo && <p>Referred to: {visit.referredTo}</p>}
        </div>
        <div className="rx-sign">
          <span className="rx-signature" aria-hidden="true" />
          <strong>{visit.doctor.fullName}</strong>
          <span>Signature</span>
        </div>
      </footer>
      <div className="rx-disclaimer">
        <span>{finalized ? 'Finalized clinical record' : 'Draft — not a final prescription'}</span>
        <span>
          {finalized && visit.finalizedAt ? `Finalized ${formatDate(visit.finalizedAt)}` : 'AarogyaOS'}
          {' · '}Synthetic demo data
        </span>
      </div>
    </article>
  );
}
