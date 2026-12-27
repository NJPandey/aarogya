'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CircleCheck,
  LoaderCircle,
  Package,
  PackagePlus,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatDate, inr } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { InventoryItem } from '@/lib/types';
import {
  Badge,
  Banner,
  EmptyState,
  ErrorState,
  LoadingRows,
  Modal,
  PageHeader,
  Skeleton,
  StatCard,
  Toggle,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';

export default function InventoryPage() {
  useDocumentTitle('Inventory');
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [restockItem, setRestockItem] = useState<InventoryItem | null>(null);
  const [quantity, setQuantity] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['pharmacy', 'inventory'],
    queryFn: () => api<{ items: InventoryItem[] }>('/pharmacy/inventory'),
  });
  const items = query.data?.items ?? [];
  const lowStock = items.filter((item) => item.lowStock);
  const stockValue = items.reduce((sum, item) => sum + item.stockQty * item.priceInr, 0);
  const needle = search.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (lowOnly && !item.lowStock) return false;
    if (!needle) return true;
    return `${item.name} ${item.strength} ${item.form}`.toLowerCase().includes(needle);
  });

  const restock = useMutation({
    mutationFn: () =>
      api<{ item: InventoryItem }>(`/pharmacy/inventory/${restockItem?.id}/restock`, {
        method: 'POST',
        body: { quantity: Number(quantity) },
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['pharmacy', 'inventory'] });
      toast(`${result.item.name} restocked · ${result.item.stockQty} now in stock`, 'success');
      setRestockItem(null);
      setQuantity('');
    },
    onError: (cause) => setFormError(errorMessage(cause)),
  });

  const openRestock = (item: InventoryItem) => {
    setQuantity('');
    setFormError(null);
    setRestockItem(item);
  };

  const submitRestock = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const value = Number(quantity);
    if (!Number.isInteger(value) || value < 1) {
      setFormError('Enter a whole number of units to add (1 or more).');
      return;
    }
    restock.mutate();
  };

  const newStock = restockItem ? restockItem.stockQty + (Number(quantity) || 0) : 0;

  return (
    <div className="page-stack">
      <PageHeader
        backHref="/pharmacy"
        backLabel="Prescriptions"
        eyebrow="Pharmacy · Inventory"
        title={
          <>
            Inventory, <em className="title-accent">without surprises.</em>
          </>
        }
        subtitle="Know what is on the shelf before the prescription reaches the counter. Low-stock items stay visible until they are restocked."
      />

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <>
          <div className="stat-grid stat-grid-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="50%" height={12} />
                <Skeleton width="35%" height={36} />
              </div>
            ))}
          </div>
          <div className="card"><LoadingRows rows={6} /></div>
        </>
      )}

      {query.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="Items tracked" value={items.length} hint="Medicines in the clinic inventory" icon={Package} tone="sky" />
            <StatCard
              label="Low stock"
              value={lowStock.length}
              hint={lowStock.length > 0 ? 'At or below reorder level' : 'Everything is above reorder level'}
              icon={TriangleAlert}
              tone={lowStock.length > 0 ? 'rose' : 'mint'}
            />
            <StatCard label="Stock value" value={inr(stockValue)} hint="At current unit prices" icon={CircleCheck} tone="mint" />
          </div>

          <section className="card search-card" aria-label="Search inventory">
            <div className="inventory-toolbar">
              <div className="patient-search inventory-search">
                <Search size={18} className="patient-search-icon" aria-hidden="true" />
                <input
                  className="patient-search-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search medicine, strength or form…"
                  aria-label="Search inventory"
                  autoComplete="off"
                />
                {search && (
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost patient-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="Clear inventory search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <Toggle checked={lowOnly} onChange={setLowOnly} label="Low stock only" ariaLabel="Show low stock only" />
            </div>
            <div className="patient-search-foot">
              <span>{filtered.length} shown of {items.length} items</span>
              <span className="patient-search-hint">Restock adds units without touching dispensed history</span>
            </div>
          </section>

          {filtered.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Package}
                title={lowOnly ? 'No low-stock items — nice' : 'No inventory items match'}
                body={
                  lowOnly
                    ? 'Switch the filter off to see the full inventory.'
                    : 'Try a different medicine name or clear the search.'
                }
                action={
                  search || lowOnly ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setSearch('');
                        setLowOnly(false);
                      }}
                    >
                      Clear filters
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <section className="card inventory-card" aria-label="Medicine inventory">
              <div className="inventory-head-row">
                <span>Medicine</span>
                <span>Stock level</span>
                <span>Reorder level</span>
                <span>Expiry</span>
                <span>Price</span>
                <span className="sr-only">Action</span>
              </div>
              <div className="inventory-list">
                {filtered.map((item) => {
                  const ratio = Math.max(4, Math.min(100, Math.round((item.stockQty / Math.max(item.reorderLevel * 2, 1)) * 100)));
                  return (
                    <div className={cx('inventory-row', item.lowStock && 'is-low')} key={item.id}>
                      <div className="inventory-med">
                        <span className={cx('inventory-med-icon', item.lowStock ? 'tone-rose' : 'tone-mint')}>
                          <Package size={17} />
                        </span>
                        <div>
                          <strong>{item.name}</strong>
                          <span>{item.strength} · {item.form} · batch {item.batchNo ?? '—'}</span>
                        </div>
                      </div>
                      <div className="inventory-stock">
                        <div className="inventory-stock-line">
                          <strong>{item.stockQty}</strong>
                          <span>{item.unit}{item.stockQty === 1 ? '' : 's'} on shelf</span>
                          {item.lowStock && <Badge tone="danger">Low</Badge>}
                        </div>
                        <div className="stock-bar" role="presentation">
                          <span className={cx('stock-bar-fill', item.lowStock && 'is-low')} style={{ width: `${ratio}%` }} />
                        </div>
                      </div>
                      <div className="inventory-cell">
                        <span className="inventory-mobile-label">Reorder at</span>
                        <strong>{item.reorderLevel}</strong>
                      </div>
                      <div className="inventory-cell">
                        <span className="inventory-mobile-label">Expiry</span>
                        <span>{item.expiryDate ? formatDate(item.expiryDate) : '—'}</span>
                      </div>
                      <div className="inventory-cell">
                        <span className="inventory-mobile-label">Price</span>
                        <span>{inr(item.priceInr)}</span>
                      </div>
                      <div className="inventory-action">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openRestock(item)} aria-label={`Restock ${item.name}`}>
                          <PackagePlus size={15} /> Restock
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <Modal
        open={!!restockItem}
        onClose={() => {
          if (!restock.isPending) setRestockItem(null);
        }}
        eyebrow="Inventory"
        title={restockItem ? `Restock ${restockItem.name}` : 'Restock'}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRestockItem(null)} disabled={restock.isPending}>
              Cancel
            </button>
            <button type="submit" form="restock-form" className="btn btn-primary" disabled={restock.isPending}>
              {restock.isPending ? (
                <>
                  <LoaderCircle size={16} className="spin" /> Restocking…
                </>
              ) : (
                <>
                  <Check size={16} /> Add stock
                </>
              )}
            </button>
          </>
        }
      >
        {restockItem && (
          <form id="restock-form" className="form-stack" onSubmit={submitRestock}>
            {formError && <Banner tone="danger">{formError}</Banner>}
            <div className="restock-summary">
              <div>
                <span>On shelf now</span>
                <strong>{restockItem.stockQty} {restockItem.unit}{restockItem.stockQty === 1 ? '' : 's'}</strong>
              </div>
              <span className="restock-arrow">+</span>
              <div>
                <span>Adding</span>
                <strong>{Number(quantity) > 0 ? `${Number(quantity)}` : '—'}</strong>
              </div>
              <span className="restock-arrow">=</span>
              <div>
                <span>New stock</span>
                <strong>{Number(quantity) > 0 ? newStock : '—'}</strong>
              </div>
            </div>
            <label className="field">
              <span className="field-label">Quantity to add</span>
              <input
                className="input"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="e.g. 30"
                autoFocus
                aria-label="Quantity to add"
              />
              <span className="field-hint">
                Current reorder level: {restockItem.reorderLevel} {restockItem.unit}{restockItem.reorderLevel === 1 ? '' : 's'}.
              </span>
            </label>
          </form>
        )}
      </Modal>
    </div>
  );
}
