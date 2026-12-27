'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/access';
import {
  auditActionLabel,
  auditIconName,
  auditMetadataEntries,
  auditTone,
} from '@/lib/audit';
import { formatDateTime, formatRelative, shortId } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { AuditRow, Role } from '@/lib/types';
import { AppIcon } from '@/components/art';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
  Skeleton,
} from '@/components/ui';

function roleLabel(role: string | null): string | null {
  if (!role) return null;
  return ROLE_LABEL[role as Role] ?? role;
}

export default function AdminAuditPage() {
  useDocumentTitle('Audit trail');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const query = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => api<{ items: AuditRow[] }>('/admin/audit?limit=200'),
    refetchInterval: 45_000,
  });
  const items = query.data?.items ?? [];
  const actionOptions = useMemo(
    () => Array.from(new Set(items.map((item) => item.action))).sort((a, b) =>
      auditActionLabel(a).localeCompare(auditActionLabel(b)),
    ),
    [items],
  );

  const needle = search.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (actionFilter !== 'all' && item.action !== actionFilter) return false;
    if (!needle) return true;
    const haystack = [
      item.actorName,
      item.actorRole ?? '',
      item.action,
      auditActionLabel(item.action),
      item.entityType,
      item.entityId ?? '',
      JSON.stringify(item.metadata),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });

  const filtersActive = needle.length > 0 || actionFilter !== 'all';

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Platform · Audit trail"
        title={
          <>
            Every hand leaves <em className="title-accent">a mark.</em>
          </>
        }
        subtitle="A plain-language record of sensitive activity across the clinic — never passwords, never clinical narrative. Search by person, action or detail."
        actions={
          <>
            <Link href="/admin" className="btn btn-secondary">
              <ArrowLeft size={16} /> Platform overview
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw size={15} className={query.isFetching ? 'spin' : undefined} /> Refresh
            </button>
          </>
        }
      />

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <>
          <div className="card search-card">
            <Skeleton width="45%" height={44} radius={14} />
            <Skeleton width="30%" height={12} />
          </div>
          <div className="card">
            <LoadingRows rows={6} />
          </div>
        </>
      )}

      {query.data && (
        <>
          <section className="card search-card" aria-label="Filter audit trail">
            <div className="inventory-toolbar">
              <div className="patient-search inventory-search">
                <Search size={18} className="patient-search-icon" aria-hidden="true" />
                <input
                  className="patient-search-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search actor, action or detail…"
                  aria-label="Search audit trail"
                  autoComplete="off"
                />
                {search && (
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost patient-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="Clear audit search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <label className="audit-filter-select">
                <span className="sr-only">Filter by action</span>
                <select
                  className="select"
                  value={actionFilter}
                  onChange={(event) => setActionFilter(event.target.value)}
                  aria-label="Filter audit by action"
                >
                  <option value="all">All actions</option>
                  {actionOptions.map((action) => (
                    <option key={action} value={action}>{auditActionLabel(action)}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="patient-search-foot">
              <span>{filtered.length} of {items.length} events shown · newest first</span>
              {filtersActive && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setSearch('');
                    setActionFilter('all');
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </section>

          <section className="card audit-card" aria-label="Audit events">
            {filtered.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title={filtersActive ? 'No audit events match' : 'No audit events yet'}
                body={
                  filtersActive
                    ? 'Try a different person, action or clear the filters to see the full trail.'
                    : 'Sensitive actions like finalizing a visit, dispensing medicines and managing staff will be recorded here.'
                }
                action={
                  filtersActive ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setSearch('');
                        setActionFilter('all');
                      }}
                    >
                      Clear filters
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="audit-list">
                {filtered.map((entry) => {
                  const meta = auditMetadataEntries(entry.metadata);
                  const role = roleLabel(entry.actorRole);
                  return (
                    <article key={entry.id} className="audit-row">
                      <div className="audit-time">
                        <strong>{formatDateTime(entry.createdAt)}</strong>
                        <span>{formatRelative(entry.createdAt)}</span>
                      </div>
                      <div className={`audit-icon tone-${auditTone(entry.action)}`}>
                        <AppIcon name={auditIconName(entry.action)} size={17} />
                      </div>
                      <div className="audit-main">
                        <div className="audit-title-line">
                          <h3>{auditActionLabel(entry.action)}</h3>
                          <Badge tone="neutral">{entry.entityType.replace(/_/g, ' ')}</Badge>
                        </div>
                        <div className="audit-actor-line">
                          <Avatar name={entry.actorName} size="sm" />
                          <strong>{entry.actorName}</strong>
                          {role && <Badge tone="sand">{role}</Badge>}
                          <span className="audit-entity">
                            {entry.entityType.replace(/_/g, ' ')} · <code>{shortId(entry.entityId)}</code>
                          </span>
                        </div>
                        {meta.length > 0 && (
                          <div className="audit-meta">
                            {meta.map((item) => (
                              <span key={item.key} className="audit-meta-chip">
                                <small>{item.key.replace(/([A-Z])/g, ' $1').toLowerCase()}</small>
                                <strong>{item.value}</strong>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
