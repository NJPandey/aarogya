import { titleCase } from './format';

const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.demo_login': 'Demo sign-in',
  'auth.signup_requested': 'Signup request received',
  'patient.created': 'Patient registered',
  'appointment.created': 'Appointment booked',
  'appointment.checked_in': 'Patient checked in',
  'appointment.cancelled': 'Appointment cancelled',
  'visit.started': 'Consultation started',
  'visit.finalized': 'Visit finalized',
  'lab.sample_collected': 'Sample collected',
  'lab.processing': 'Lab processing started',
  'lab.result_released': 'Lab result released',
  'pharmacy.dispensed': 'Medicines dispensed',
  'inventory.restocked': 'Stock restocked',
  'daycare.updated': 'Day-care status updated',
  'daycare.observed': 'Day-care observations saved',
  'user.created': 'Staff member added',
  'user.deactivated': 'Staff access paused',
  'user.reactivated': 'Staff access restored',
  'user.approved': 'Signup approved & role assigned',
  'user.role_changed': 'Staff role changed',
  'role.created': 'Custom role created',
  'role.updated': 'Custom role updated',
  'intake.recorded': 'Intake vitals recorded',
  'intake.updated': 'Intake vitals updated',
  'receipt.issued': 'Payment receipt issued',
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? titleCase(action.replace('.', ' '));
}

export function auditTone(action: string): string {
  if (action.startsWith('user.') || action.startsWith('auth.')) return 'sand';
  if (action.startsWith('lab.')) return 'sky';
  if (action.startsWith('pharmacy.') || action.startsWith('inventory.')) return 'mint';
  if (action.startsWith('daycare.')) return 'rose';
  if (action.startsWith('appointment.')) return 'sun';
  if (action.startsWith('visit.')) return 'mint';
  if (action.startsWith('patient.')) return 'lilac';
  if (action.startsWith('intake.')) return 'sky';
  if (action.startsWith('receipt.')) return 'mint';
  if (action.startsWith('role.')) return 'sand';
  return 'neutral';
}

export function auditIconName(action: string): string {
  if (action.startsWith('user.') || action.startsWith('auth.')) return 'user-round-cog';
  if (action.startsWith('lab.')) return 'flask-conical';
  if (action.startsWith('pharmacy.') || action.startsWith('inventory.')) return 'pill';
  if (action.startsWith('daycare.')) return 'heart-pulse';
  if (action.startsWith('appointment.')) return 'calendar';
  if (action.startsWith('visit.')) return 'stethoscope';
  if (action.startsWith('patient.')) return 'users';
  if (action.startsWith('intake.')) return 'heart-pulse';
  if (action.startsWith('receipt.')) return 'scroll-text';
  if (action.startsWith('role.')) return 'user-round-cog';
  return 'shield-check';
}

export function auditMetadataEntries(metadata: Record<string, unknown>): Array<{ key: string; value: string }> {
  return Object.entries(metadata)
    .filter(([key, value]) => {
      if (key === 'visitId' || value === null || value === undefined || value === '') return false;
      if (Array.isArray(value) && value.length === 0) return false;
      return true;
    })
    .map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value) : String(value),
    }))
    .slice(0, 6);
}
