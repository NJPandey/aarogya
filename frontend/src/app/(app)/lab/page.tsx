'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CircleCheck,
  Clock,
  FileText,
  FlaskConical,
  LoaderCircle,
  Phone,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import {
  formatDate,
  formatLabResult,
  formatRelative,
  formatTime,
  patientMeta,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { LabFlag, LabOrder, LabStatus } from '@/lib/types';
import {
  Avatar,
  Badge,
  Banner,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Segmented,
  Skeleton,
  StatCard,
  StatusBadge,
  Toggle,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';

type LabFilter = 'all' | 'to_collect' | 'in_lab' | 'completed';

function formatWaitMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
}

function matchesFilter(status: LabStatus, filter: LabFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'to_collect') return status === 'ordered';
  if (filter === 'in_lab') return status === 'sample_collected' || status === 'processing';
  return status === 'completed';
}

function ResultModal({ order, onClose }: { order: LabOrder; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [resultValue, setResultValue] = useState(order.resultValue ?? '');
  const [resultUnit, setResultUnit] = useState(order.resultUnit ?? '');
  const [referenceRange, setReferenceRange] = useState(order.referenceRange ?? '');
  const [flag, setFlag] = useState<LabFlag | ''>(order.resultFlag ?? '');
  const [notes, setNotes] = useState(order.resultNotes ?? '');
  const [error, setError] = useState<string | null>(null);
  const formId = `lab-result-${order.id}`;

  const release = useMutation({
    mutationFn: () =>
      api<{ order: LabOrder }>(`/lab/orders/${order.id}`, {
        method: 'PATCH',
        body: {
          action: 'complete',
          resultValue: resultValue.trim(),
          resultUnit: resultUnit.trim(),
          referenceRange: referenceRange.trim(),
          resultFlag: flag,
          resultNotes: notes.trim(),
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lab', 'orders'] }),
        queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['patient', order.patient.id] }),
      ]);
      toast(`Result released · ${order.testName} for ${order.patient.fullName}`, 'success');
      onClose();
    },
    onError: (cause) => {
      setError(errorMessage(cause));
      void queryClient.invalidateQueries({ queryKey: ['lab', 'orders'] });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!resultValue.trim()) {
      setError('Enter the result value before releasing.');
      return;
    }
    if (!flag) {
      setError('Choose a result flag so the doctor can scan it at a glance.');
      return;
    }
    release.mutate();
  };

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={`Result entry · ${order.testName}`}
      title={order.patient.fullName}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={release.isPending}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={release.isPending}>
            {release.isPending ? (
              <>
                <LoaderCircle size={16} className="spin" /> Releasing…
              </>
            ) : (
              <>
                <Check size={16} /> Release result
              </>
            )}
          </button>
        </>
      }
    >
      <div className="result-modal">
        {error && (
          <Banner tone="danger" title="The result could not be released">
            {error}
          </Banner>
        )}
        <div className="result-patient-strip">
          <Avatar name={order.patient.fullName} size="md" />
          <div>
            <strong>{patientMeta(order.patient.age, order.patient.gender)} · {order.patient.code}</strong>
            <span>{order.patient.phone} · Token {String(order.appointment.tokenNo).padStart(2, '0')} · {order.doctorName}</span>
          </div>
          {order.priority === 'urgent' && <Badge tone="rose">Urgent</Badge>}
        </div>
        <form id={formId} className="form-stack" onSubmit={submit}>
          <label className="field">
            <span className="field-label">Result value</span>
            <textarea
              className="textarea"
              rows={2}
              value={resultValue}
              onChange={(event) => setResultValue(event.target.value)}
              placeholder="e.g. 7.8, or Hb 11.2 g/dL; WBC 7,200/µL"
              autoFocus
            />
            <span className="field-hint">Enter the measured value or the key panel summary exactly as reported.</span>
          </label>
          <div className="form-grid cols-2">
            <label className="field">
              <span className="field-label">Unit <span className="optional">optional</span></span>
              <input
                className="input"
                value={resultUnit}
                onChange={(event) => setResultUnit(event.target.value)}
                placeholder="e.g. %, mg/dL"
              />
            </label>
            <label className="field">
              <span className="field-label">Reference range <span className="optional">optional</span></span>
              <input
                className="input"
                value={referenceRange}
                onChange={(event) => setReferenceRange(event.target.value)}
                placeholder="e.g. 4.0–5.6"
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Result flag</span>
            <select
              className={cx('select', !flag && 'select-placeholder')}
              value={flag}
              onChange={(event) => setFlag(event.target.value as LabFlag | '')}
            >
              <option value="">Select a flag…</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="low">Low</option>
              <option value="critical">Critical</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Result notes <span className="optional">optional</span></span>
            <textarea
              className="textarea"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Any comment that helps the ordering doctor act on this result."
            />
          </label>
        </form>
        <Banner tone="info">
          Releasing notifies {order.doctorName} and makes this result read-only on the patient’s timeline.
        </Banner>
      </div>
    </Modal>
  );
}

export default function LabPage() {
  useDocumentTitle('Lab worklist');
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filter, setFilter] = useState<LabFilter>('all');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [resultOrder, setResultOrder] = useState<LabOrder | null>(null);

  const query = useQuery({
    queryKey: ['lab', 'orders'],
    queryFn: () => api<{ items: LabOrder[] }>('/lab/orders'),
    refetchInterval: 25_000,
  });
  const items = query.data?.items ?? [];

  const advance = useMutation({
    mutationFn: (vars: { id: string; action: 'collect' | 'process' }) =>
      api<{ order: LabOrder }>(`/lab/orders/${vars.id}`, {
        method: 'PATCH',
        body: { action: vars.action },
      }),
    onSuccess: (result, vars) => {
      toast(
        vars.action === 'collect'
          ? `Sample collected · ${result.order.testName} for ${result.order.patient.fullName}`
          : `Processing started · ${result.order.testName}`,
        'success',
      );
      void queryClient.invalidateQueries({ queryKey: ['lab', 'orders'] });
    },
    onError: (cause) => {
      toast(errorMessage(cause), 'error');
      void queryClient.invalidateQueries({ queryKey: ['lab', 'orders'] });
    },
  });

  const counts = {
    all: items.length,
    to_collect: items.filter((item) => item.status === 'ordered').length,
    in_lab: items.filter((item) => item.status === 'sample_collected' || item.status === 'processing').length,
    completed: items.filter((item) => item.status === 'completed').length,
  };
  const filtered = items.filter(
    (item) => matchesFilter(item.status, filter) && (!urgentOnly || item.priority === 'urgent'),
  );

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Diagnostics · Lab worklist"
        title={
          <>
            Samples in, <em className="title-accent">answers out.</em>
          </>
        }
        subtitle="Orders arrive the moment a doctor finalizes a consultation. Move each sample forward and release results straight to the ordering doctor."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw size={15} className={query.isFetching ? 'spin' : undefined} /> Refresh
          </button>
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
          <LoadingBlock label="Loading the lab worklist…" />
        </>
      )}

      {query.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="To collect" value={counts.to_collect} hint="Samples waiting at the desk" icon={FlaskConical} tone="sun" />
            <StatCard label="In the lab" value={counts.in_lab} hint="Collected or being processed" icon={LoaderCircle} tone="sky" />
            <StatCard label="Completed" value={counts.completed} hint="Results released to doctors" icon={CircleCheck} tone="mint" />
          </div>

          <section className="card queue-card" aria-label="Lab orders">
            <div className="card-head">
              <div>
                <div className="eyebrow">Worklist</div>
                <h2 className="card-title">Lab orders</h2>
                <p className="card-sub">
                  {counts.all} orders · urgent and oldest collection first
                </p>
              </div>
              <div className="lab-controls">
                <Segmented
                  ariaLabel="Filter lab orders"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'All', count: counts.all },
                    { value: 'to_collect', label: 'To collect', count: counts.to_collect },
                    { value: 'in_lab', label: 'In lab', count: counts.in_lab },
                    { value: 'completed', label: 'Completed', count: counts.completed },
                  ]}
                  className="segmented-scroll"
                />
                <Toggle
                  checked={urgentOnly}
                  onChange={setUrgentOnly}
                  label="Urgent only"
                  ariaLabel="Show urgent lab orders only"
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={filter === 'completed' ? CircleCheck : FlaskConical}
                title={
                  counts.all === 0
                    ? 'The worklist is clear'
                    : filter === 'completed' && counts.completed === 0
                      ? 'No results released yet'
                      : 'Nothing in this view'
                }
                body={
                  counts.all === 0
                    ? 'Finalize a consultation with investigations and the orders will arrive here automatically.'
                    : urgentOnly
                      ? 'No urgent orders in this view. Switch “Urgent only” off to see the rest.'
                      : 'Try another status filter to see the rest of the worklist.'
                }
                action={
                  urgentOnly || filter !== 'all' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setUrgentOnly(false);
                        setFilter('all');
                      }}
                    >
                      Show all orders
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="lab-order-list">
                {filtered.map((order) => {
                  const isPendingAdvance = advance.isPending && advance.variables?.id === order.id;
                  return (
                    <article key={order.id} className={cx('lab-order', order.priority === 'urgent' && 'is-urgent', order.status === 'completed' && 'is-complete')}>
                      <div className="lab-order-icon tone-sky">
                        <FlaskConical size={20} />
                      </div>
                      <div className="lab-order-main">
                        <div className="lab-order-title-line">
                          <h3>{order.testName}</h3>
                          {order.priority === 'urgent' && <Badge tone="rose">Urgent</Badge>}
                          <StatusBadge status={order.status} />
                        </div>
                        <div className="lab-order-patient-line">
                          <Avatar name={order.patient.fullName} size="sm" />
                          <strong>{order.patient.fullName}</strong>
                          <span>{patientMeta(order.patient.age, order.patient.gender)} · {order.patient.code}</span>
                          <span className="lab-order-phone"><Phone size={12} /> {order.patient.phone}</span>
                        </div>
                        <div className="lab-order-meta">
                          <span><Stethoscope size={13} /> {order.doctorName}</span>
                          <span><Clock size={13} /> Token {String(order.appointment.tokenNo).padStart(2, '0')} · {formatTime(order.appointment.slotTime)}</span>
                          <span>Ordered {formatRelative(order.orderedAt)}</span>
                          {order.status === 'completed' && order.turnaroundMinutes !== null && (
                            <span aria-label="Report turnaround time">
                              Turnaround {formatWaitMinutes(order.turnaroundMinutes)}
                            </span>
                          )}
                          {order.status !== 'completed' && order.waitingMinutes !== null && (
                            <span aria-label="Report waiting time">
                              Waiting {formatWaitMinutes(order.waitingMinutes)}
                            </span>
                          )}
                        </div>
                        {order.clinicalNote && (
                          <p className="lab-order-note"><FileText size={13} /> {order.clinicalNote}</p>
                        )}
                        {order.status === 'completed' && (
                          <div className="lab-order-result">
                            <div>
                              <span className="eyebrow">Released {formatDate(order.completedAt)}</span>
                              <strong>{formatLabResult(order.resultValue, order.resultUnit)}</strong>
                            </div>
                            {order.referenceRange && <span className="lab-order-ref">Reference: {order.referenceRange}</span>}
                            {order.resultFlag && <StatusBadge status={order.resultFlag} />}
                            {order.resultNotes && <p>{order.resultNotes}</p>}
                          </div>
                        )}
                      </div>
                      <div className="lab-order-action">
                        {order.status === 'ordered' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => advance.mutate({ id: order.id, action: 'collect' })}
                            disabled={isPendingAdvance}
                            aria-label={`Collect sample for ${order.testName} — ${order.patient.fullName}`}
                          >
                            {isPendingAdvance ? 'Collecting…' : 'Collect sample'}
                          </button>
                        )}
                        {order.status === 'sample_collected' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => advance.mutate({ id: order.id, action: 'process' })}
                            disabled={isPendingAdvance}
                            aria-label={`Start processing ${order.testName} — ${order.patient.fullName}`}
                          >
                            {isPendingAdvance ? 'Starting…' : 'Start processing'}
                          </button>
                        )}
                        {order.status === 'processing' && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setResultOrder(order)}
                            aria-label={`Enter result for ${order.testName} — ${order.patient.fullName}`}
                          >
                            Enter result
                          </button>
                        )}
                        {order.status === 'completed' && (
                          <span className="lab-order-done"><CircleCheck size={16} /> Released</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <div className="queue-footnote">
              <span className="live-dot" aria-hidden="true" /> Worklist refreshes every 25 seconds
            </div>
          </section>
        </>
      )}

      {resultOrder && <ResultModal key={resultOrder.id} order={resultOrder} onClose={() => setResultOrder(null)} />}
    </div>
  );
}
