import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PrescriptionSheet } from '@/components/prescription-sheet';
import type { VisitFull } from '@/lib/types';

function makeVisit(): VisitFull {
  return {
    id: 'visit-test',
    appointmentId: 'apt-test',
    patientId: 'pat-test',
    doctorId: 'usr-test',
    doctorName: 'Dr. Ananya Sharma',
    visitDate: '2026-12-27',
    status: 'finalized',
    chiefComplaint: 'Increased thirst and fatigue for 2 weeks',
    duration: '2 weeks',
    severity: 5,
    historyNotes: 'History notes',
    examinationNotes: 'Examination notes',
    clinicalNotes: 'Suboptimal glycaemic control; reinforce adherence and review labs.',
    vitals: {
      temperatureC: 36.9,
      bpSystolic: 130,
      bpDiastolic: 84,
      pulse: 78,
      respRate: 16,
      spo2: 98,
      weightKg: 72,
      heightCm: 165,
      bmi: 26.4,
    },
    diagnoses: [
      {
        id: 'dx-1',
        code: 'E11.9',
        name: 'Type 2 diabetes mellitus without complications',
        type: 'primary',
        notes: '',
      },
    ],
    medicines: [
      {
        id: 'med-1',
        drugName: 'Metformin',
        strength: '500 mg',
        form: 'Tablet',
        dose: '1 tablet',
        frequency: 'Twice daily',
        timing: 'After food',
        durationDays: 14,
        quantity: 28,
        instructions: 'Take with water.',
      },
    ],
    labOrders: [
      {
        id: 'lab-1',
        testName: 'HbA1c',
        testCode: '4548-4',
        priority: 'routine',
        clinicalNote: 'Assess 3-month glycaemic control',
        status: 'ordered',
        resultValue: null,
        resultUnit: null,
        referenceRange: null,
        resultFlag: null,
        resultNotes: null,
        orderedAt: '2026-12-27T04:30:00.000Z',
        sampleCollectedAt: null,
        processingAt: null,
        completedAt: null,
      },
    ],
    planItems: [
      { id: 'plan-1', category: 'advice', text: 'Return sooner if symptoms worsen.' },
      { id: 'plan-2', category: 'exercise', text: 'Walk 30 minutes daily, 5 days a week.' },
      { id: 'plan-3', category: 'food', text: 'Low-salt, low-sugar home-cooked meals.' },
    ],
    followUpDate: '2027-01-10',
    referredTo: '',
    createdAt: '2026-12-27T04:20:00.000Z',
    updatedAt: '2026-12-27T04:40:00.000Z',
    finalizedAt: '2026-12-27T04:40:00.000Z',
    finalizedBy: 'usr-test',
    appointment: {
      id: 'apt-test',
      tokenNo: 1,
      slotTime: '09:00',
      appointmentType: 'OPD',
      status: 'completed',
      reason: 'Diabetes follow-up',
      date: '2026-12-27',
    },
    patient: {
      id: 'pat-test',
      clinicId: 'clinic-a',
      code: 'A1-0001',
      fullName: 'Sunita Verma',
      phone: '9000000000',
      gender: 'female',
      dateOfBirth: '1972-04-10',
      age: 54,
      bloodGroup: 'B+',
      address: 'Civil Lines',
      city: 'Jabalpur',
      emergencyContactName: 'Ramesh Verma',
      emergencyContactPhone: '9000000001',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      allergies: [{ id: 'allergy-1', allergen: 'Penicillin', reaction: 'Rash and facial swelling', severity: 'severe' }],
      conditions: [{ id: 'condition-1', name: 'Type 2 diabetes mellitus', sinceYear: 2016, notes: '' }],
    },
    clinic: {
      name: 'Aarogya OPD & Day Care',
      address: '12, Civil Lines, Near Wright Town, Jabalpur, Madhya Pradesh 482002',
      city: 'Jabalpur',
      phone: '0761-4002200',
      email: 'hello@aarogya.health',
    },
    doctor: {
      id: 'usr-test',
      fullName: 'Dr. Ananya Sharma',
      title: 'General Physician',
      specialization: 'Internal Medicine',
      registrationNo: 'MPMC/2012/44121',
    },
    previousVisit: null,
  };
}

describe('PrescriptionSheet', () => {
  it('renders the complete finalized clinical record as a printable document', () => {
    render(<PrescriptionSheet visit={makeVisit()} />);
    const sheet = screen.getByRole('article', { name: 'Prescription for Sunita Verma' });
    expect(sheet).toBeInTheDocument();
    expect(sheet).toHaveTextContent('Aarogya OPD & Day Care');
    expect(sheet).toHaveTextContent('Sunita Verma');
    expect(sheet).toHaveTextContent('54 yrs · Female');
    expect(sheet).toHaveTextContent('A1-0001');
    expect(sheet).toHaveTextContent('Penicillin (Rash and facial swelling)');
    expect(sheet).toHaveTextContent('E11.9');
    expect(sheet).toHaveTextContent('Type 2 diabetes mellitus without complications');
    expect(sheet).toHaveTextContent('Primary');
    expect(sheet).toHaveTextContent('130/84 mmHg');
    expect(sheet).toHaveTextContent('26.4');
    expect(sheet).toHaveTextContent('Metformin');
    expect(sheet).toHaveTextContent('500 mg · Tablet');
    expect(sheet).toHaveTextContent('1 tablet');
    expect(sheet).toHaveTextContent('Twice daily · After food');
    expect(sheet).toHaveTextContent('14 days');
    expect(sheet).toHaveTextContent('28');
    expect(sheet).toHaveTextContent('HbA1c');
    expect(sheet).toHaveTextContent('Walk 30 minutes daily, 5 days a week.');
    expect(sheet).toHaveTextContent('Follow-up');
    expect(sheet).toHaveTextContent('10 Jan 2027');
    expect(sheet).toHaveTextContent('Finalized clinical record');
    expect(sheet).toHaveTextContent('Dr. Ananya Sharma');
    expect(sheet).toHaveTextContent('Signature');
  });

  it('uses an explicit draft disclosure and graceful empty states', () => {
    render(
      <PrescriptionSheet
        visit={{
          ...makeVisit(),
          status: 'draft',
          finalizedAt: null,
          finalizedBy: null,
          diagnoses: [],
          medicines: [],
          labOrders: [],
          planItems: [],
          followUpDate: null,
        }}
      />,
    );
    expect(screen.getByText('Draft — not a final prescription')).toBeInTheDocument();
    expect(screen.getByText('No diagnosis recorded')).toBeInTheDocument();
    expect(screen.getByText('No medicines prescribed.')).toBeInTheDocument();
    expect(screen.queryByText('Investigations advised')).not.toBeInTheDocument();
    expect(screen.queryByText('Lifestyle plan')).not.toBeInTheDocument();
    expect(screen.getByText('As required')).toBeInTheDocument();
  });

  it('renders a pharmacy prescription projection without clinical narrative or labs', () => {
    const full = makeVisit();
    const narrow: any = { ...full };
    delete narrow.historyNotes;
    delete narrow.examinationNotes;
    delete narrow.clinicalNotes;
    delete narrow.chiefComplaint;
    delete narrow.duration;
    delete narrow.severity;
    delete narrow.vitals;
    delete narrow.labOrders;
    narrow.diagnoses = full.diagnoses.map(({ id, code, name, type }) => ({ id, code, name, type }));
    narrow.patient = {
      id: full.patient.id,
      code: full.patient.code,
      fullName: full.patient.fullName,
      gender: full.patient.gender,
      age: full.patient.age,
      bloodGroup: full.patient.bloodGroup,
      allergies: full.patient.allergies,
    };

    render(<PrescriptionSheet visit={narrow} />);
    const sheet = screen.getByRole('article', { name: 'Prescription for Sunita Verma' });
    expect(sheet).toHaveTextContent('E11.9');
    expect(sheet).toHaveTextContent('Metformin');
    expect(sheet).toHaveTextContent('Penicillin');
    expect(sheet).toHaveTextContent('Walk 30 minutes daily, 5 days a week.');
    expect(sheet).not.toHaveTextContent('Clinical notes');
    expect(sheet).not.toHaveTextContent('Presenting complaint');
    expect(sheet).not.toHaveTextContent('Investigations advised');
    expect(sheet).not.toHaveTextContent('HbA1c');
    expect(sheet).not.toHaveTextContent('130/84 mmHg');
    expect(sheet).not.toHaveTextContent('Diabetes follow-up');
  });
});
