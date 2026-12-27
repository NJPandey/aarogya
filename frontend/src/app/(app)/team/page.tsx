'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  UserRoundCog,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission, roleLabel } from '@/lib/access';
import { formatRelative } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type {
  AdminUser,
  PatientListItem,
  PermissionDefinition,
  RoleDefinition,
} from '@/lib/types';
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

interface AccessRolesResponse {
  items: RoleDefinition[];
  permissionCatalog: PermissionDefinition[];
}

function toneForLevel(level: number): string {
  if (level >= 80) return 'mint';
  if (level >= 60) return 'sky';
  if (level >= 40) return 'sun';
  return 'lilac';
}

function memberCanBeManaged(user: AdminUser, actorLevel: number, actorIsWildcard: boolean): boolean {
  if (user.role === 'admin') return false;
  return actorIsWildcard || user.roleLevel < actorLevel;
}

function RoleChecklist({
  catalog,
  selected,
  onChange,
  actorIsWildcard,
}: {
  catalog: PermissionDefinition[];
  selected: string[];
  onChange: (next: string[]) => void;
  actorIsWildcard: boolean;
}) {
  const groups = catalog.reduce<Record<string, PermissionDefinition[]>>((acc, permission) => {
    (acc[permission.group] ??= []).push(permission);
    return acc;
  }, {});
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {Object.entries(groups).map(([group, permissions]) => (
        <fieldset key={group} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field-label">{group}</legend>
          <div style={{ display: 'grid', gap: 7, marginTop: 7 }}>
            {permissions.map((permission) => {
              const disabled = !actorIsWildcard && !permission.delegable;
              return (
                <label
                  key={permission.key}
                  style={{
                    display: 'flex',
                    gap: 9,
                    alignItems: 'flex-start',
                    opacity: disabled ? 0.45 : 1,
                    fontSize: 13,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(permission.key)}
                    disabled={disabled}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, permission.key]
                          : selected.filter((key) => key !== permission.key),
                      )
                    }
                  />
                  <span>
                    {permission.label}
                    <small style={{ display: 'block', opacity: 0.65 }}>{permission.key}</small>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function MemberModal({
  open,
  onClose,
  roles,
  member,
}: {
  open: boolean;
  onClose: () => void;
  roles: RoleDefinition[];
  member?: AdminUser | null;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [title, setTitle] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [patientId, setPatientId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isEdit = Boolean(member);
  const approvingSignup = member?.role === 'pending';
  const options = roles.filter((item) => item.assignable || item.key === member?.role);
  const selectedRole = options.find((item) => item.key === role);
  const patientsQuery = useQuery({
    queryKey: ['patients', 'team-link'],
    queryFn: () => api<{ items: PatientListItem[] }>('/patients'),
    enabled: open && selectedRole?.key === 'patient' && hasPermission(user, 'patients.read'),
  });

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (member) {
      setRole(member.role === 'pending' ? '' : member.role);
      setPatientId(member.patientId ?? '');
      setFullName(member.fullName);
      setEmail(member.email);
    } else {
      setFullName('');
      setEmail('');
      setRole('');
      setTitle('');
      setSpecialization('');
      setPhone('');
      setPassword('');
      setPatientId('');
    }
  }, [open, member]);

  const mutation = useMutation({
    mutationFn: () =>
      isEdit
        ? api<{ user: AdminUser }>(`/access/users/${member!.id}`, {
            method: 'PATCH',
            body: {
              role,
              ...(approvingSignup ? { isActive: true } : {}),
              ...(selectedRole?.key === 'patient' ? { patientId } : {}),
            },
          })
        : api<{ user: AdminUser }>('/access/users', {
            method: 'POST',
            body: {
              fullName: fullName.trim(),
              email: email.trim(),
              role,
              title: title.trim(),
              specialization: specialization.trim(),
              phone: phone.trim() || undefined,
              password,
              ...(selectedRole?.key === 'patient' ? { patientId } : {}),
            },
          }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!role) {
      setError('Choose a role below your seniority level.');
      return;
    }
    if (selectedRole?.key === 'patient' && !patientId) {
      setError('Link the portal account to a patient record.');
      return;
    }
    if (!isEdit && (!fullName.trim() || !email.trim())) {
      setError('Name and work email are required.');
      return;
    }
    if (!isEdit && password.length < 8) {
      setError('Set a temporary password of at least 8 characters.');
      return;
    }
    try {
      const result = await mutation.mutateAsync();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['access', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['access', 'roles'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
      toast(
        approvingSignup
          ? `${result.user.fullName} approved as ${roleLabel(result.user.role, result.user.roleName)}`
          : isEdit
            ? `${result.user.fullName} is now ${roleLabel(result.user.role, result.user.roleName)}`
            : `${result.user.fullName} added as ${roleLabel(result.user.role, result.user.roleName)}`,
        'success',
      );
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Team & access"
      title={isEdit ? (approvingSignup ? `Approve signup for ${member?.fullName}` : `Change ${member?.fullName}’s role`) : 'Add a person to the team'}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button type="submit" form="member-access-form" className="btn btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : approvingSignup ? 'Approve & assign role' : isEdit ? 'Save role' : 'Create account'}
          </button>
        </>
      }
    >
      <form id="member-access-form" className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
        {error && <Banner tone="danger" title="Could not save this account">{error}</Banner>}
        {approvingSignup && (
          <Banner tone="info" title="This signup has no access yet">
            Assign a role below your level. Approving activates the account and signs them in with only that role’s capabilities.
          </Banner>
        )}
        <div className="form-grid cols-2">
          <label className="field">
            <span className="field-label">Full name</span>
            <input
              className="input"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={isEdit}
              placeholder="e.g. Dr. Nisha Verma"
            />
          </label>
          <label className="field">
            <span className="field-label">Work email</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isEdit}
              placeholder="nisha@clinic.health"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span className="field-label">Role</span>
            <select className="select" value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">Choose a role</option>
              {options.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.name} · level {item.level}
                </option>
              ))}
            </select>
            <span className="field-hint">
              You are level {user?.level}. Roles strictly below you are assignable.
            </span>
          </label>
          {selectedRole?.key === 'patient' ? (
            <label className="field">
              <span className="field-label">Patient record</span>
              <select className="select" value={patientId} onChange={(event) => setPatientId(event.target.value)}>
                <option value="">Choose the patient</option>
                {(patientsQuery.data?.items ?? []).map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.fullName} · {patient.code}
                  </option>
                ))}
              </select>
              <span className="field-hint">The portal account sees only this patient’s records.</span>
            </label>
          ) : (
            <label className="field">
              <span className="field-label">Phone <span className="optional">optional</span></span>
              <input
                className="input"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={isEdit}
                placeholder="10-digit mobile"
                inputMode="numeric"
              />
            </label>
          )}
        </div>
        {!isEdit && (
          <>
            <div className="form-grid cols-2">
              <label className="field">
                <span className="field-label">Title <span className="optional">optional</span></span>
                <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Duty Medical Officer" />
              </label>
              <label className="field">
                <span className="field-label">Specialization <span className="optional">optional</span></span>
                <input className="input" value={specialization} onChange={(event) => setSpecialization(event.target.value)} placeholder="e.g. Family Medicine" />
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
            </label>
          </>
        )}
      </form>
    </Modal>
  );
}

function RoleModal({
  open,
  onClose,
  role,
  catalog,
}: {
  open: boolean;
  onClose: () => void;
  role?: RoleDefinition | null;
  catalog: PermissionDefinition[];
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('30');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const actorIsWildcard = Boolean(user?.permissions.includes('*'));

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(role?.name ?? '');
    setDescription(role?.description ?? '');
    setLevel(String(role?.level ?? Math.max(1, Math.min(99, (user?.level ?? 10) - 1))));
    setPermissions(role?.permissions.filter((permission) => permission !== '*') ?? []);
  }, [open, role, user?.level]);

  const mutation = useMutation({
    mutationFn: () =>
      role
        ? api<{ role: RoleDefinition }>(`/access/roles/${role.id}`, {
            method: 'PATCH',
            body: { name: name.trim(), description: description.trim(), level: Number(level), permissions },
          })
        : api<{ role: RoleDefinition }>('/access/roles', {
            method: 'POST',
            body: { name: name.trim(), description: description.trim(), level: Number(level), permissions },
          }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Give the role a name of at least two characters.');
      return;
    }
    if (permissions.length === 0) {
      setError('Pick at least one capability for this role.');
      return;
    }
    try {
      const result = await mutation.mutateAsync();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['access', 'roles'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
      toast(`${result.role.name} saved · level ${result.role.level}`, 'success');
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Role builder"
      title={role ? 'Edit custom role' : 'Create a custom role'}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button type="submit" form="role-builder-form" className="btn btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : role ? 'Save role' : 'Create role'}
          </button>
        </>
      }
    >
      <form id="role-builder-form" className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
        {error && <Banner tone="danger" title="Could not save this role">{error}</Banner>}
        <div className="form-grid cols-2">
          <label className="field">
            <span className="field-label">Role name</span>
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Sample Collector" autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Seniority level</span>
            <input
              className="input"
              type="number"
              min={1}
              max={99}
              value={level}
              onChange={(event) => setLevel(event.target.value)}
            />
            <span className="field-hint">Must stay below your level ({user?.level}).</span>
          </label>
        </div>
        <label className="field">
          <span className="field-label">What is this role for?</span>
          <input className="input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A short, plain-language description" />
        </label>
        <div>
          <div className="field-label" style={{ marginBottom: 10 }}>
            Capabilities
          </div>
          <RoleChecklist
            catalog={catalog}
            selected={permissions}
            onChange={setPermissions}
            actorIsWildcard={actorIsWildcard}
          />
        </div>
      </form>
    </Modal>
  );
}

export default function TeamAccessPage() {
  useDocumentTitle('Team & roles');
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'team' | 'roles'>('team');
  const [memberOpen, setMemberOpen] = useState(false);
  const [memberEdit, setMemberEdit] = useState<AdminUser | null>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleEdit, setRoleEdit] = useState<RoleDefinition | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['access', 'roles'],
    queryFn: () => api<AccessRolesResponse>('/access/roles'),
  });
  const usersQuery = useQuery({
    queryKey: ['access', 'users'],
    queryFn: () => api<{ items: AdminUser[] }>('/access/users'),
  });
  const roles = rolesQuery.data?.items ?? [];
  const permissionCatalog = rolesQuery.data?.permissionCatalog ?? [];
  const users = usersQuery.data?.items ?? [];
  const active = users.filter((member) => member.isActive).length;
  const pendingCount = users.filter((member) => member.role === 'pending').length;
  const customRoles = roles.filter((role) => !role.isSystem).length;
  const canManage = hasPermission(user, 'staff.manage');
  const canManageRoles = hasPermission(user, 'roles.manage');
  const wildcard = Boolean(user?.permissions.includes('*'));
  const actorLevel = user?.level ?? 0;

  const toggleAccess = useMutation({
    mutationFn: (vars: { id: string; isActive: boolean }) =>
      api<{ user: AdminUser }>(`/access/users/${vars.id}`, {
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
        queryClient.invalidateQueries({ queryKey: ['access', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
    },
    onError: (cause) => {
      toast(errorMessage(cause), 'error');
      void queryClient.invalidateQueries({ queryKey: ['access', 'users'] });
    },
  });

  const openNewMember = () => {
    setMemberEdit(null);
    setMemberOpen(true);
  };
  const openEditMember = (member: AdminUser) => {
    setMemberEdit(member);
    setMemberOpen(true);
  };
  const openNewRole = () => {
    setRoleEdit(null);
    setRoleOpen(true);
  };
  const openEditRole = (role: RoleDefinition) => {
    setRoleEdit(role);
    setRoleOpen(true);
  };

  const loading = rolesQuery.isLoading || usersQuery.isLoading;
  const error = rolesQuery.error ?? usersQuery.error;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Delegation · Team & roles"
        title={
          <>
            The right access, <em className="title-accent">by design.</em>
          </>
        }
        subtitle="Roles are capabilities, not fixed job titles. Admin owns the clinic; doctors can delegate to assistants and lower roles; assistants can run their own tier and custom roles."
        actions={
          <>
            {canManageRoles && (
              <button type="button" className="btn btn-secondary" onClick={openNewRole}>
                <Plus size={16} /> Custom role
              </button>
            )}
            {canManage && (
              <button type="button" className="btn btn-primary" onClick={openNewMember}>
                <UserRoundCog size={16} /> Add person
              </button>
            )}
          </>
        }
      />

      {error ? (
        <ErrorState
          message={errorMessage(error)}
          onRetry={() => {
            void rolesQuery.refetch();
            void usersQuery.refetch();
          }}
        />
      ) : loading ? (
        <>
          <div className="stat-grid stat-grid-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="45%" height={12} />
                <Skeleton width="24%" height={36} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Loading the team and role catalogue…" />
        </>
      ) : (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="People in directory" value={users.length} hint={`${active} active · ${pendingCount} pending`} icon={Users} tone="mint" />
            <StatCard label="Roles in your orbit" value={roles.filter((role) => role.level <= actorLevel).length} hint="Below or at your level" icon={ShieldCheck} tone="sky" />
            <StatCard label="Custom roles" value={customRoles} hint="Editable, level-scoped grants" icon={UserRoundCog} tone="sun" />
          </div>

          <div className="privacy-note">
            <ShieldCheck size={16} />
            <span>
              Every account is gated by capabilities on the server. You can manage only people and roles
              below your level ({actorLevel}); custom-role grants can never reach above your delegation ceiling.
            </span>
          </div>

          {pendingCount > 0 && (
            <div className="privacy-note" role="status">
              <UserRoundCog size={16} />
              <span>
                <strong>{pendingCount} signup request{pendingCount === 1 ? '' : 's'} awaiting approval.</strong>{' '}
                Open <strong>Assign role</strong>, choose a role below your level and approve to activate the account.
              </span>
            </div>
          )}

          <div className="tabs" role="tablist" aria-label="Team and roles">
            <button type="button" role="tab" aria-selected={tab === 'team'} className={`tab${tab === 'team' ? ' is-active' : ''}`} onClick={() => setTab('team')}>
              Team <span className="tab-count">{users.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'roles'} className={`tab${tab === 'roles' ? ' is-active' : ''}`} onClick={() => setTab('roles')}>
              Roles & capabilities <span className="tab-count">{roles.length}</span>
            </button>
          </div>

          {tab === 'team' && (
            <section className="card team-card" aria-label="Team members">
              <div className="card-head">
                <div>
                  <div className="eyebrow">Who can do what</div>
                  <h2 className="card-title">Your clinic team</h2>
                  <p className="card-sub">This view only shows accounts at or below the level you are allowed to manage.</p>
                </div>
              </div>
              {users.length === 0 ? (
                <EmptyState icon={Users} title="No accounts here yet" body="Add a doctor, assistant or front-desk colleague to get started." />
              ) : (
                <div className="team-list">
                  <div className="team-row team-head-row" aria-hidden="true">
                    <span>Member</span>
                    <span>Role</span>
                    <span>Reports to</span>
                    <span>Access</span>
                  </div>
                  {users.map((member) => {
                    const self = member.id === user?.id;
                    const protectedAdmin = member.role === 'admin';
                    const pendingSignup = member.role === 'pending';
                    const manageable =
                      canManage &&
                      !self &&
                      member.manageable === true &&
                      memberCanBeManaged(member, actorLevel, wildcard);
                    const pending = toggleAccess.isPending && toggleAccess.variables?.id === member.id;
                    return (
                      <div className="team-row" key={member.id}>
                        <div className="team-member">
                          <Avatar name={member.fullName} size="md" />
                          <div>
                            <strong>{member.fullName}{self ? ' (you)' : ''}</strong>
                            <span>{member.email}</span>
                            {member.patientName && <small>Portal · {member.patientName}</small>}
                          </div>
                        </div>
                        <div className="team-role" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                          <Badge tone={pendingSignup ? 'sun' : toneForLevel(member.roleLevel)}>{member.roleName}</Badge>
                          <span className="field-hint" style={{ display: 'block', marginTop: 4 }}>
                            {pendingSignup ? 'Choose a role to approve' : `Level ${member.roleLevel}`}
                          </span>
                        </div>
                        <div className="team-last-login">
                          {member.managerName ?? '—'}
                          <small style={{ display: 'block' }}>{member.lastLoginAt ? `Last seen ${formatRelative(member.lastLoginAt)}` : 'Never signed in'}</small>
                        </div>
                        <div className="team-access">
                          {protectedAdmin ? (
                            <span>Owner · protected</span>
                          ) : pendingSignup ? (
                            <>
                              <Badge tone="sun" dot>Awaiting approval</Badge>
                              {manageable && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openEditMember(member)}
                                  aria-label={`Assign role for ${member.fullName}`}
                                >
                                  Assign role
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <Badge tone={member.isActive ? 'mint' : 'neutral'} dot>
                                {member.isActive ? 'Active' : 'Paused'}
                              </Badge>
                              <Toggle
                                checked={member.isActive}
                                disabled={!manageable || toggleAccess.isPending || pending}
                                ariaLabel={`${member.isActive ? 'Pause' : 'Restore'} access for ${member.fullName}`}
                                onChange={(next) => toggleAccess.mutate({ id: member.id, isActive: next })}
                              />
                              {manageable && (
                                <button type="button" className="btn btn-icon btn-ghost" onClick={() => openEditMember(member)} aria-label={`Change role for ${member.fullName}`} title="Change role and patient link">
                                  <Pencil size={15} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {tab === 'roles' && (
            <section className="card" aria-label="Roles and capabilities">
              <div className="card-head">
                <div>
                  <div className="eyebrow">Role catalogue</div>
                  <h2 className="card-title">{roles.length} roles, one capability map</h2>
                  <p className="card-sub">Built-in roles are immutable. Custom roles can be edited if they sit below your level.</p>
                </div>
              </div>
              <div style={{ display: 'grid', gap: 12 }}>
                {roles.map((role) => (
                  <article key={role.id} style={{ border: '1px solid var(--border)', borderRadius: 16, padding: 16 }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 240px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{role.name}</strong>
                          <Badge tone={toneForLevel(role.level)}>Level {role.level}</Badge>
                          {role.isSystem ? <Badge tone="neutral">Built-in</Badge> : <Badge tone="lilac">Custom</Badge>}
                          {role.assignable && <Badge tone="mint">Assignable to you</Badge>}
                        </div>
                        <p className="card-sub" style={{ marginTop: 6 }}>{role.description || 'No description.'}</p>
                        <small style={{ opacity: 0.7 }}>
                          {role.userCount} account{role.userCount === 1 ? '' : 's'} · {role.permissions.includes('*') ? 'Full access' : `${role.permissions.length} capabilities`} · lands on {role.homePath}
                        </small>
                      </div>
                      {role.editable && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditRole(role)}>
                          <Pencil size={14} /> Edit role
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                      {role.permissions.includes('*') ? (
                        <Badge tone="mint">Everything</Badge>
                      ) : (
                        role.permissions.slice(0, 12).map((permission) => (
                          <Badge key={permission} tone="neutral">{permission}</Badge>
                        ))
                      )}
                      {role.permissions.length > 12 && <Badge tone="neutral">+{role.permissions.length - 12} more</Badge>}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <MemberModal
        key={memberEdit?.id ?? 'new-member'}
        open={memberOpen}
        onClose={() => setMemberOpen(false)}
        roles={roles}
        member={memberEdit}
      />
      <RoleModal
        key={roleEdit?.id ?? 'new-role'}
        open={roleOpen}
        onClose={() => setRoleOpen(false)}
        role={roleEdit}
        catalog={permissionCatalog}
      />
    </div>
  );
}
