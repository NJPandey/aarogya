'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeIndianRupee, CheckCircle2, Plus, ReceiptText, Search } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/access';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { PatientListItem, PaymentReceipt } from '@/lib/types';
import {
  Badge,
  Banner,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  StatCard,
} from '@/components/ui';
import { useToast } from '@/components/toast';

const CATEGORIES: Array<{ value: PaymentReceipt['category']; label: string }> = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'lab', label: 'Lab' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'daycare', label: 'Day-care' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'other', label: 'Other' },
];
const METHODS: Array<{ value: PaymentReceipt['method']; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
];

function inr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function ReceiptModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [patientId, setPatientId] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<PaymentReceipt['category']>('consultation');
  const [method, setMethod] = useState<PaymentReceipt['method']>('upi');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const patientsQuery = useQuery({
    queryKey: ['patients', 'billing'],
    queryFn: () => api<{ items: PatientListItem[] }>('/patients'),
    enabled: open,
  });
  useEffect(() => {
    if (!open) return;
    setPatientId('');
    setAmount('');
    setCategory('consultation');
    setMethod('upi');
    setNotes('');
    setError(null);
  }, [open]);

  const mutation = useMutation({
    mutationFn: () =>
      api<{ receipt: PaymentReceipt }>('/billing/receipts', {
        method: 'POST',
        body: {
          patientId,
          amountInr: Number(amount),
          category,
          method,
          notes: notes.trim(),
        },
      }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!patientId) {
      setError('Choose the patient this receipt belongs to.');
      return;
    }
    const numeric = Number(amount);
    if (!Number.isInteger(numeric) || numeric <= 0) {
      setError('Amount must be a whole rupee value greater than zero.');
      return;
    }
    try {
      const result = await mutation.mutateAsync();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['billing', 'receipts'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]);
      toast(`Receipt ${result.receipt.receiptNo} issued · ${inr(result.receipt.amountInr)}`, 'success');
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Billing · New receipt"
      title="Record a payment receipt"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </button>
          <button type="submit" form="receipt-form" className="btn btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Issuing…' : 'Issue receipt'}
          </button>
        </>
      }
    >
      <form id="receipt-form" className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
        {error && <Banner tone="danger" title="Could not issue this receipt">{error}</Banner>}
        <div className="form-grid cols-2">
          <label className="field">
            <span className="field-label">Patient</span>
            <select className="select" value={patientId} onChange={(event) => setPatientId(event.target.value)}>
              <option value="">Choose a patient</option>
              {(patientsQuery.data?.items ?? []).map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.fullName} · {patient.code}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Amount (INR)</span>
            <input
              className="input"
              type="number"
              min={1}
              step={1}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="e.g. 700"
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">Category</span>
            <select className="select" value={category} onChange={(event) => setCategory(event.target.value as PaymentReceipt['category'])}>
              {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Payment method</span>
            <select className="select" value={method} onChange={(event) => setMethod(event.target.value as PaymentReceipt['method'])}>
              {METHODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Notes <span className="optional">optional</span></span>
          <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. OPD consultation and dressing" />
        </label>
      </form>
    </Modal>
  );
}

export default function BillingPage() {
  useDocumentTitle('Billing & receipts');
  const { user } = useAuth();
  const canManage = hasPermission(user, 'billing.manage');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const queryResult = useQuery({
    queryKey: ['billing', 'receipts'],
    queryFn: () =>
      api<{ items: PaymentReceipt[]; totalAmountInr: number }>('/billing/receipts'),
  });
  const items = queryResult.data?.items ?? [];
  const needle = query.trim().toLowerCase();
  const filtered = items.filter((receipt) =>
    !needle ||
    receipt.receiptNo.toLowerCase().includes(needle) ||
    receipt.patientName.toLowerCase().includes(needle) ||
    receipt.patientCode.toLowerCase().includes(needle),
  );
  const total = filtered.reduce((sum, receipt) => sum + receipt.amountInr, 0);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Front desk · Billing"
        title={
          <>
            Every payment, <em className="title-accent">receipted.</em>
          </>
        }
        subtitle="Issue numbered payment receipts for consultations, labs, pharmacy, day-care and procedures. Patients see only their own receipts in their portal."
        actions={
          canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
              <Plus size={16} /> New receipt
            </button>
          ) : undefined
        }
      />

      {queryResult.isError && (
        <ErrorState message={errorMessage(queryResult.error)} onRetry={() => void queryResult.refetch()} />
      )}
      {queryResult.isLoading && <LoadingBlock label="Opening payment receipts…" />}

      {queryResult.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="Receipts" value={items.length} hint="Issued across the clinic" icon={ReceiptText} tone="sky" />
            <StatCard label="Amount collected" value={inr(queryResult.data.totalAmountInr)} hint="All recorded categories" icon={BadgeIndianRupee} tone="mint" />
            <StatCard label="Latest receipt" value={items[0]?.receiptNo ?? '—'} hint={items[0] ? formatRelative(items[0].issuedAt) : 'No payments yet'} icon={CheckCircle2} tone="sun" />
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="eyebrow">Payment ledger</div>
                <h2 className="card-title">Payment receipts</h2>
                <p className="card-sub">{filtered.length} receipt{filtered.length === 1 ? '' : 's'} · {inr(total)} shown</p>
              </div>
              <label className="search-field" style={{ minWidth: 240 }}>
                <Search size={15} />
                <input
                  aria-label="Search receipts"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Receipt no., patient or code"
                />
              </label>
            </div>
            {filtered.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title={items.length === 0 ? 'No receipts yet' : 'Nothing matches that search'}
                body={items.length === 0 ? 'Record the first payment at the front desk.' : 'Try a receipt number, patient name or patient code.'}
              />
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {filtered.map((receipt) => (
                  <article
                    key={receipt.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 16,
                      padding: '14px 16px',
                      display: 'flex',
                      gap: 14,
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 95 }}>
                      <div className="eyebrow">Receipt</div>
                      <strong>{receipt.receiptNo}</strong>
                    </div>
                    <div style={{ flex: '1 1 210px' }}>
                      <strong>{receipt.patientName}</strong>
                      <div className="card-sub">{receipt.patientCode}{receipt.notes ? ` · ${receipt.notes}` : ''}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                      <Badge tone="sky">{receipt.category}</Badge>
                      <Badge tone="neutral">{receipt.method}</Badge>
                    </div>
                    <div style={{ minWidth: 95, textAlign: 'right' }}>
                      <strong>{inr(receipt.amountInr)}</strong>
                      <div className="card-sub">{formatDateTime(receipt.issuedAt)}</div>
                    </div>
                    <div className="card-sub" style={{ minWidth: 110 }}>{receipt.issuedByName ?? 'Front desk'}</div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {canManage && <ReceiptModal open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}
