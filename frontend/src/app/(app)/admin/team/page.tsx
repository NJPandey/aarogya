'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Lock,
  ShieldCheck,
  UserRoundCog,
  UserX,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/access';
import { formatRelative } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { AdminUser, Role } from '@/lib/types';
import {
  Avatar,
  Badge,
  Banner,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Skeleton,
  StatCard,
  Toggle,
} from '@/components/ui';
import { useToast } from '@/components/toast';

const STAFF_ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: 'doctor', label: 'Doctor' },
  { value: 'receptionist', label: 'Receptionist' },
  { value: 'nurse', label: 'Nurse' },
  { value: 'pharmacist', label: 'Pharmacist' },
  { value: 'lab', label: 'Lab reporter' },
];

const ROLE_TONE: Record<Role, string> = {
  admin: 'sand',
  doctor: 'mint',
  receptionist: 'sun',
  nurse: 'rose',
  pharmacist: 'sky',
  lab: 'lilac',
};

function AddStaffModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [title, setTitle] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFullName('');
    setEmail('');
    setRole('');
    setTitle('');
    setSpecialization('');
    setPhone('');
    setPassword('');
    setError(null);
  };

  useEffect(() => {
    if (!open) reset();
  }, [open]);

  const mutation = useMutation({
    mutationFn: () =>
      api<{ user: AdminUser }>('/admin/users', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          title: title.trim(),
          specialization: specialization.trim(),
          phone: phone.trim() || undefined,
          password,
        },
      }),
  });

  const handleClose = () => {
    reset();
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!fullName.trim() || !email.trim() || !role) {
      setError('Name, work email and role are required.');
      return;
    }
    if (password.length < 8) {
      setError('Set a temporary password with at least 8 characters.');
      return;
    }
    try {
      const result = await mutation.mutateAsync();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
      toast(`${result.user.fullName} added · ${ROLE_LABEL[result.user.role]}`, 'success');
      onCreated();
      reset();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      eyebrow="Team & access"
      title="Add a staff member"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button type="submit" form="add-staff-form" className="btn btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Creating account…' : 'Create staff account'}
          </button>
        </>
      }
    >
      <form id="add-staff-form" className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
        {error && (
          <Banner tone="danger" title="Could not add this staff member">
            {error}
          </Banner>
        )}
        <div className="form-grid cols-2">
          <label className="field">
            <span className="field-label">Full name</span>
            <input
              className="input"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="e.g. Dr. Nisha Verma"
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">Work email</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nisha@clinic.health"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span className="field-label">Role</span>
            <select
              className="select"
              value={role}
              onChange={(event) => setRole(event.target.value as Role | '')}
            >
              <option value="">Select a role</option>
              {STAFF_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <span className="field-hint">Platform admin stays with the founder.</span>
          </label>
          <label className="field">
            <span className="field-label">Phone <span className="optional">optional</span></span>
            <input
              className="input"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="10-digit mobile"
              inputMode="numeric"
            />
          </label>
          <label className="field">
            <span className="field-label">Title / designation <span className="optional">optional</span></span>
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Duty Medical Officer"
            />
          </label>
          <label className="field">
            <span className="field-label">Specialization <span className="optional">optional</span></span>
            <input
              className="input"
              value={specialization}
              onChange={(event) => setSpecialization(event.target.value)}
              placeholder="e.g. Family Medicine"
            />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Temporary password</span>
          <span className="password-wrap">
            <input
              className="input"
              type="text"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
            />
            <KeyRound size={16} className="password-field-icon" aria-hidden="true" />
          </span>
          <span className="field-hint">
            Share it privately. They can sign in with this email and password immediately.
          </span>
        </label>
      </form>
    </Modal>
  );
}

export default function AdminTeamPage() {
  useDocumentTitle('Team & access');
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);

  const query = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api<{ items: AdminUser[] }>('/admin/users'),
  });
  const users = query.data?.items ?? [];
  const activeCount = users.filter((member) => member.isActive).length;
  const pausedCount = users.filter((member) => !member.isActive).length;

  const toggleAccess = useMutation({
    mutationFn: (vars: { id: string; isActive: boolean }) =>
      api<{ user: AdminUser }>(`/admin/users/${vars.id}`, {
        method: 'PATCH',
        body: { isActive: vars.isActive },
      }),
    onSuccess: async (result) => {
      toast(
        result.user.isActive
          ? `${result.user.fullName} can sign in again`
          : `${result.user.fullName}’s access is paused`,
        'success',
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
    },
    onError: (cause) => {
      toast(errorMessage(cause), 'error');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Platform · Team & access"
        title={
          <>
            A team with the <em className="title-accent">right keys.</em>
          </>
        }
        subtitle="Give every person the lane they need — and take access away the moment it is no longer needed. Platform admin stays with the founder."
        actions={
          <>
            <Link href="/admin/audit" className="btn btn-secondary">
              <ShieldCheck size={16} /> Audit trail
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <UserRoundCog size={16} /> Add staff member
            </button>
          </>
        }
      />

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <>
          <div className="stat-grid stat-grid-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="45%" height={12} />
                <Skeleton width="24%" height={36} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Loading your team…" />
        </>
      )}

      {query.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="Active team" value={activeCount} hint="Can sign in to their own lane" icon={Users} tone="mint" />
            <StatCard
              label="Paused access"
              value={pausedCount}
              hint={pausedCount > 0 ? 'Sessions are revoked immediately' : 'No one is paused right now'}
              icon={UserX}
              tone="sun"
            />
            <StatCard label="Platform admins" value={users.filter((member) => member.role === 'admin').length} hint="Founder-only, by design" icon={Lock} tone="sand" />
          </div>

          <div className="privacy-note">
            <ShieldCheck size={16} />
            <span>
              Admins run the clinic account — they never see diagnoses, prescriptions or lab results.
              Pausing someone ends their active sessions at once.
            </span>
          </div>

          <section className="card team-card" aria-label="Team members">
            <div className="card-head">
              <div>
                <div className="eyebrow">Directory</div>
                <h2 className="card-title">{users.length} people with a lane</h2>
                <p className="card-sub">New accounts can sign in as soon as they are created.</p>
              </div>
            </div>
            {users.length === 0 ? (
              <EmptyState icon={Users} title="No team members yet" body="Add your first doctor or front-desk colleague to get started." />
            ) : (
              <div className="team-list">
                <div className="team-row team-head-row" aria-hidden="true">
                  <span>Member</span>
                  <span>Role</span>
                  <span>Last sign-in</span>
                  <span>Access</span>
                </div>
                {users.map((member) => {
                  const self = member.id === user?.id;
                  const protectedAdmin = member.role === 'admin';
                  const disableToggle = self || protectedAdmin || toggleAccess.isPending;
                  const pending = toggleAccess.isPending && toggleAccess.variables?.id === member.id;
                  return (
                    <div className="team-row" key={member.id}>
                      <div className="team-member">
                        <Avatar name={member.fullName} size="md" />
                        <div>
                          <strong>{member.fullName}{self ? ' (you)' : ''}</strong>
                          <span>{member.email}</span>
                          {member.title && <small>{member.title}</small>}
                        </div>
                      </div>
                      <div className="team-role">
                        <Badge tone={ROLE_TONE[member.role]}>{ROLE_LABEL[member.role]}</Badge>
                      </div>
                      <div className="team-last-login">
                        {member.lastLoginAt ? formatRelative(member.lastLoginAt) : 'Never signed in'}
                      </div>
                      <div className="team-access">
                        {protectedAdmin ? (
                          <span className="team-protected"><Lock size={14} /> Founder · protected</span>
                        ) : (
                          <>
                            <Badge tone={member.isActive ? 'mint' : 'neutral'} dot>
                              {member.isActive ? 'Active' : 'Paused'}
                            </Badge>
                            <Toggle
                              checked={member.isActive}
                              disabled={disableToggle}
                              ariaLabel={`${member.isActive ? 'Pause' : 'Restore'} access for ${member.fullName}`}
                              onChange={(next) => toggleAccess.mutate({ id: member.id, isActive: next })}
                            />
                            {pending && <span className="team-pending">Saving…</span>}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <AddStaffModal open={addOpen} onClose={() => setAddOpen(false)} onCreated={() => undefined} />
    </div>
  );
}
