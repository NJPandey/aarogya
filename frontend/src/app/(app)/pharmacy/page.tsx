'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Package,
  Pill,
  Plus,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import {
  formatDate,
  formatDateTime,
  formatRelative,
  patientMeta,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type {
  InventoryItem,
  PharmacyRx,
  PharmacyRxItem,
} from '@/lib/types';
import {
  Avatar,
  Badge,
  Banner,
  Drawer,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Segmented,
  Skeleton,
  StatCard,
  StatusBadge,
} from '@/components/ui';
import { useToast } from '@/components/toast';

type RxFilter = 'pending' | 'dispensed' | 'all';

function stockBadge(item: PharmacyRxItem) {
  if (!item.tracked) {
    return <Badge tone="neutral">Not tracked</Badge>;
  }
  if (!item.sufficient) {
    return <Badge tone="danger">Need {item.quantity} · only {item.stock} in stock</Badge>;
  }
  return <Badge tone="mint">{item.stock} in stock</Badge>;
}

function PharmacyDetail({ rx, onClose }: { rx: PharmacyRx; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const shortages = rx.items.filter((item) => item.tracked && !item.sufficient);
  const pending = rx.status === 'pending';

  const dispense = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; dispensedAt: string }>(`/pharmacy/prescriptions/${rx.visitId}/dispense`, {
        method: 'POST',
        body: { notes: notes.trim() },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pharmacy', 'rx'] }),
        queryClient.invalidateQueries({ queryKey: ['pharmacy', 'inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['patient', rx.patient.id] }),
      ]);
      toast(`Medicines dispensed for ${rx.patient.fullName}`, 'success');
      onClose();
    },
    onError: (cause) => {
      setError(errorMessage(cause));
      void queryClient.invalidateQueries({ queryKey: ['pharmacy', 'rx'] });
      void queryClient.invalidateQueries({ queryKey: ['pharmacy', 'inventory'] });
    },
  });

  const submit = () => {
    setError(null);
    dispense.mutate();
  };

  return (
    <Drawer
      open
      onClose={onClose}
      eyebrow={`Prescription · Token ${String(rx.tokenNo).padStart(2, '0')} · ${formatDate(rx.visitDate)}`}
      title={rx.patient.fullName}
      footer={
        pending ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={submit}
              disabled={dispense.isPending || shortages.length > 0}
            >
              <Pill size={17} />
              {dispense.isPending
                ? 'Dispensing…'
                : shortages.length > 0
                  ? 'Stock needed to dispense'
                  : `Dispense ${rx.items.length} medicine${rx.items.length === 1 ? '' : 's'}`}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        )
      }
    >
      <div className="pharmacy-detail">
        {error && (
          <Banner tone="danger" title="Dispensing could not be completed">
            {error}
          </Banner>
        )}
        <div className="rx-detail-head">
          <div className="rx-detail-patient">
            <Avatar name={rx.patient.fullName} size="lg" />
            <div>
              <strong>{rx.patient.fullName}</strong>
              <span>{patientMeta(rx.patient.age, rx.patient.gender)} · {rx.patient.code}</span>
            </div>
          </div>
          <StatusBadge status={rx.status} />
        </div>
        <div className="rx-detail-facts">
          <div>
            <span><UserRound size={14} /> Prescribed by</span>
            <strong>{rx.doctorName}</strong>
          </div>
          <div>
            <span><Clock size={14} /> Finalized</span>
            <strong>{formatDateTime(rx.finalizedAt)}</strong>
          </div>
          {rx.status === 'dispensed' && (
            <div>
              <span><CircleCheck size={14} /> Dispensed</span>
              <strong>
                {formatDateTime(rx.dispensedAt)}{rx.dispensedByName ? ` · ${rx.dispensedByName}` : ''}
              </strong>
            </div>
          )}
        </div>

        <div className="rx-detail-section">
          <h3>Diagnosis</h3>
          <div className="diagnosis-chips">
            {rx.diagnoses.length === 0 ? (
              <p className="muted-text">No diagnosis recorded on this prescription.</p>
            ) : (
              rx.diagnoses.map((diagnosis) => (
                <span key={diagnosis.code} className="dx-chip">
                  <code>{diagnosis.code}</code> {diagnosis.name}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="rx-detail-section">
          <h3>Medicines to dispense</h3>
          <ul className="rx-detail-items">
            {rx.items.map((item) => (
              <li key={item.id} className="rx-detail-item">
                <div className="rx-item-main">
                  <div className="rx-item-title">
                    <strong>{item.drugName} {item.strength}</strong>
                    <span>{item.form}</span>
                  </div>
                  <p>{item.dose} · {item.frequency}{item.timing ? ` · ${item.timing}` : ''}</p>
                  {item.instructions && <p className="rx-item-instruction">{item.instructions}</p>}
                </div>
                <div className="rx-item-side">
                  <div className="rx-item-qty">
                    <span>Qty</span>
                    <strong>{item.quantity}</strong>
                  </div>
                  {stockBadge(item)}
                  <span className="rx-item-duration">{item.durationDays} days</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {shortages.length > 0 && (
          <Banner
            tone="warning"
            title="Stock is short for this prescription"
            action={
              <Link href="/pharmacy/inventory" className="btn btn-secondary btn-sm" onClick={onClose}>
                Open inventory
              </Link>
            }
          >
            <ul className="shortage-list">
              {shortages.map((item) => (
                <li key={item.id}>
                  <strong>{item.drugName} {item.strength}</strong>: need {item.quantity}, have {item.stock}. Restock it before dispensing.
                </li>
              ))}
            </ul>
          </Banner>
        )}

        {pending ? (
          <label className="field">
            <span className="field-label">Dispensing note <span className="optional">optional</span></span>
            <textarea
              className="textarea"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. Counselled on after-food dosing; substitute dispensed with consent."
            />
          </label>
        ) : (
          rx.dispenseNotes && (
            <div className="rx-dispense-note">
              <span className="eyebrow">Dispensing note</span>
              <p>{rx.dispenseNotes}</p>
            </div>
          )
        )}

        {!pending && (
          <Banner tone="success" title="This prescription has been dispensed">
            The stock deduction and dispense record were saved together. This prescription is now read-only.
          </Banner>
        )}
      </div>
    </Drawer>
  );
}

export default function PharmacyPage() {
  useDocumentTitle('Pharmacy');
  const [filter, setFilter] = useState<RxFilter>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rxQuery = useQuery({
    queryKey: ['pharmacy', 'rx'],
    queryFn: () => api<{ items: PharmacyRx[] }>('/pharmacy/prescriptions'),
    refetchInterval: 30_000,
  });
  const inventoryQuery = useQuery({
    queryKey: ['pharmacy', 'inventory'],
    queryFn: () => api<{ items: InventoryItem[] }>('/pharmacy/inventory'),
    refetchInterval: 60_000,
  });

  const items = rxQuery.data?.items ?? [];
  const pending = items.filter((item) => item.status === 'pending');
  const dispensed = items.filter((item) => item.status === 'dispensed');
  const lowStock = (inventoryQuery.data?.items ?? []).filter((item) => item.lowStock);
  const filtered = filter === 'all' ? items : items.filter((item) => item.status === filter);
  const selected = items.find((item) => item.visitId === selectedId) ?? null;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Pharmacy"
        title={
          <>
            Prescriptions, <em className="title-accent">ready to dispense.</em>
          </>
        }
        subtitle="Finalized prescriptions land here with the diagnosis and stock position. One careful dispense keeps stock and records in step."
        actions={
          <Link href="/pharmacy/inventory" className="btn btn-secondary">
            <Package size={16} /> Inventory
            {lowStock.length > 0 && <span className="btn-count">{lowStock.length}</span>}
          </Link>
        }
      />

      {rxQuery.isError && (
        <ErrorState message={errorMessage(rxQuery.error)} onRetry={() => void rxQuery.refetch()} />
      )}

      {rxQuery.isLoading && (
        <>
          <div className="stat-grid stat-grid-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="45%" height={12} />
                <Skeleton width="30%" height={36} />
                <Skeleton width="70%" height={11} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Loading the pharmacy queue…" />
        </>
      )}

      {rxQuery.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="Pending" value={pending.length} hint="Finalized prescriptions waiting to be dispensed" icon={Pill} tone="sun" />
            <StatCard label="Dispensed" value={dispensed.length} hint="Stored in the dispensing history" icon={CircleCheck} tone="mint" />
            <StatCard
              label="Low stock items"
              value={lowStock.length}
              hint={lowStock.length > 0 ? 'At or below reorder level' : 'Inventory is above reorder levels'}
              icon={TriangleAlert}
              tone={lowStock.length > 0 ? 'rose' : 'sky'}
            />
          </div>

          <div className="rx-layout">
            <section className="card queue-card" aria-label="Prescription queue">
              <div className="card-head">
                <div>
                  <div className="eyebrow">Dispensing queue</div>
                  <h2 className="card-title">Prescriptions</h2>
                  <p className="card-sub">{pending.length} pending · {dispensed.length} dispensed</p>
                </div>
                <Segmented
                  ariaLabel="Filter prescriptions"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'pending', label: 'Pending', count: pending.length },
                    { value: 'dispensed', label: 'Dispensed', count: dispensed.length },
                    { value: 'all', label: 'All', count: items.length },
                  ]}
                />
              </div>

              {filtered.length === 0 ? (
                <EmptyState
                  icon={filter === 'pending' ? CircleCheck : Pill}
                  title={
                    filter === 'pending'
                      ? 'Nothing waiting to be dispensed'
                      : filter === 'dispensed'
                        ? 'No dispensed prescriptions yet'
                        : 'No prescriptions yet'
                  }
                  body={
                    filter === 'pending'
                      ? 'New prescriptions appear here the moment a doctor finalizes a visit with medicines.'
                      : 'Dispense a pending prescription and it will be recorded here with its stock deduction.'
                  }
                />
              ) : (
                <div className="rx-queue-list">
                  {filtered.map((rx) => {
                    const hasShortage = rx.items.some((item) => item.tracked && !item.sufficient);
                    return (
                      <button
                        key={rx.visitId}
                        type="button"
                        className="rx-card"
                        onClick={() => setSelectedId(rx.visitId)}
                        aria-label={`Open prescription for ${rx.patient.fullName}`}
                      >
                        <span className="rx-card-token">
                          <small>Token</small>
                          <strong>{String(rx.tokenNo).padStart(2, '0')}</strong>
                        </span>
                        <Avatar name={rx.patient.fullName} size="md" />
                        <span className="rx-card-main">
                          <span className="rx-card-name-line">
                            <strong>{rx.patient.fullName}</strong>
                            <small>{patientMeta(rx.patient.age, rx.patient.gender)} · {rx.patient.code}</small>
                          </span>
                          <span className="rx-card-diagnosis">
                            {rx.diagnoses[0] ? `${rx.diagnoses[0].code} · ${rx.diagnoses[0].name}` : 'Diagnosis not recorded'}
                          </span>
                          <span className="rx-card-meta">
                            {rx.doctorName} · {rx.status === 'dispensed' ? `dispensed ${formatRelative(rx.dispensedAt)}` : `finalized ${formatRelative(rx.finalizedAt)}`}
                          </span>
                        </span>
                        <span className="rx-card-side">
                          <StatusBadge status={rx.status} />
                          {hasShortage && pendingBadge(hasShortage)}
                          <small className="rx-card-items">{rx.items.length} medicine{rx.items.length === 1 ? '' : 's'}</small>
                          <ChevronRight size={18} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="queue-footnote">
                <span className="live-dot" aria-hidden="true" /> Queue refreshes every 30 seconds
              </div>
            </section>

            <aside className="rail" aria-label="Stock watch">
              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-rose"><Package size={16} /></span>
                    <h3>Stock watch</h3>
                  </div>
                  <Link href="/pharmacy/inventory" className="link-btn">Inventory</Link>
                </div>
                {inventoryQuery.isLoading ? (
                  <LoadingBlock label="Checking stock…" />
                ) : lowStock.length === 0 ? (
                  <div className="stock-ok">
                    <span className="stock-ok-icon"><CircleCheck size={18} /></span>
                    <div>
                      <strong>Stock levels look healthy</strong>
                      <small>Every item is above its reorder level.</small>
                    </div>
                  </div>
                ) : (
                  <div className="low-stock-list">
                    {lowStock.slice(0, 5).map((item) => (
                      <Link key={item.id} href="/pharmacy/inventory" className="low-stock-row">
                        <span>
                          <strong>{item.name} {item.strength}</strong>
                          <small>{item.form} · reorder at {item.reorderLevel}</small>
                        </span>
                        <Badge tone="danger">{item.stockQty} left</Badge>
                      </Link>
                    ))}
                    <Link href="/pharmacy/inventory" className="btn btn-secondary btn-sm low-stock-link">
                      Review inventory <Plus size={14} />
                    </Link>
                  </div>
                )}
              </section>
              <section className="card rail-card rail-tip">
                <div className="rail-title">
                  <span className="rail-icon tone-sky"><CircleAlert size={16} /></span>
                  <h3>Before you dispense</h3>
                </div>
                <p>
                  Check the patient, the diagnosis and every medicine line. Dispensing deducts stock from inventory in the
                  same step, so a second click can never double-dispense.
                </p>
              </section>
            </aside>
          </div>
        </>
      )}

      {selected && <PharmacyDetail key={selected.visitId} rx={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

function pendingBadge(hasShortage: boolean) {
  if (!hasShortage) return null;
  return <Badge tone="danger">Shortage</Badge>;
}
