import * as React from 'react';
import {
  flexRender,
} from '@tanstack/react-table';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
} from 'lucide-react';
import { STATUS_NAMES } from '@/src/lib/config';
import type { AppSettings, Lead, LeadFilters } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { exportLeads } from '@/src/lib/excel';
import {
  autoFU,
  cn,
  computeDupSet,
  fmtD,
  isOpen,
  lastNote,
  matchLead,
  outcome,
  SPECIAL_LABELS,
  today,
} from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Checkbox } from '@/src/components/ui/checkbox';
import { SelectNative } from '@/src/components/ui/input';
import { OutcomeBadge, OwnerChip, StatusBadge } from '@/src/components/ui/crm-badges';
import { FilterBar } from '@/src/components/shared/FilterBar';

interface LeadsPageProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  filters: LeadFilters;
  onFiltersChange: (patch: Partial<LeadFilters>) => void;
  onResetFilters: () => void;
  role: UserRole;
  currentUser: string;
  selectedLeadId?: string | null;
  onSelectLead?: (id: string) => void;
  onOpenLead: (id: string) => void;
  onBulkUpdate: (ids: string[], field: 'owner' | 'status', value: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function LeadsPage({
  leads,
  settings,
  owners,
  filters,
  onFiltersChange,
  onResetFilters,
  role,
  currentUser,
  selectedLeadId,
  onSelectLead,
  onOpenLead,
  onBulkUpdate,
  onNotify,
}: LeadsPageProps) {
  const perms = ROLES[role].permissions;
  const canBulk = perms.canBulkEdit;
  const t = today();
  const visibleLeads = React.useMemo(
    () =>
      perms.scopeToOwnLeads && currentUser
        ? leads.filter((l) => !l.owner || l.owner === currentUser)
        : leads,
    [leads, perms.scopeToOwnLeads, currentUser],
  );
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkOwner, setBulkOwner] = React.useState('');
  const [bulkStatus, setBulkStatus] = React.useState('');
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const filtered = React.useMemo(
    () => visibleLeads.filter((l) => matchLead(l, filters, dupSet)),
    [visibleLeads, filters, dupSet],
  );

  // Clear stale selections when leads change
  React.useEffect(() => {
    setSelectedIds((prev) => {
      const valid = new Set(leads.map((l) => l.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [leads]);

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((l) => selectedIds.has(l.id));

  const toggleAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((l) => l.id)));
    }
  };

  const columns = React.useMemo<LegacyColumnDef<Lead, unknown>[]>(() => {
    const cols: LegacyColumnDef<Lead, unknown>[] = [];
    if (canBulk) {
      cols.push({
        id: 'select',
        enableSorting: false,
        header: () => (
          <div onClick={(e) => e.stopPropagation()} className="flex items-center">
            <Checkbox
              checked={allFilteredSelected}
              onCheckedChange={toggleAllFiltered}
              aria-label="Select all filtered leads"
            />
          </div>
        ),
        cell: ({ row }) => (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center"
          >
            <Checkbox
              checked={selectedIds.has(row.original.id)}
              onCheckedChange={() => toggleOne(row.original.id)}
              aria-label={`Select ${row.original.name}`}
            />
          </div>
        ),
      });
    }

    cols.push(
      {
        accessorKey: 'token',
        header: 'Token / outcome',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="space-y-1">
              <div className="font-mono text-xs font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                {l.token || '—'}
              </div>
              <OutcomeBadge outcome={outcome(l)} />
            </div>
          );
        },
      },
      {
        accessorKey: 'name',
        header: 'Name / institute',
        cell: ({ row }) => {
          const l = row.original;
          const isDup = dupSet.has(l.id);
          return (
            <div className="min-w-[180px] max-w-[260px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={cn(
                    'font-semibold text-sm',
                    isDup ? 'text-red-700' : 'text-slate-900',
                  )}
                >
                  {l.name || '(no name)'}
                </span>
                {isDup && (
                  <span className="rounded bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 leading-none">
                    Duplicate
                  </span>
                )}
              </div>
              {(l.designation || l.institute) && (
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {[l.designation, l.institute].filter(Boolean).join(', ')}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'phone',
        header: 'Contact',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="whitespace-nowrap">
              <div className="text-xs font-medium text-slate-800 tabular-nums">{l.phone}</div>
              <div className="text-xs text-slate-500">{l.email || l.workEmail}</div>
            </div>
          );
        },
      },
      {
        accessorKey: 'source',
        header: 'Source / product',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="min-w-[140px]">
              <div className="text-xs font-medium text-slate-800">{l.source}</div>
              <div className="text-xs text-slate-500">{l.product}</div>
            </div>
          );
        },
      },
      {
        accessorKey: 'owner',
        header: 'Owner',
        cell: ({ row }) => <OwnerChip owner={row.original.owner} />,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'nextFollowUp',
        header: 'Next follow-up',
        cell: ({ row }) => {
          const l = row.original;
          const fu = l.nextFollowUp;
          if (!fu) return <span className="text-xs text-slate-300">—</span>;
          const isOver = isOpen(l) && fu < t;
          const isDueToday = isOpen(l) && fu === t;
          return (
            <span
              className={cn(
                'text-xs whitespace-nowrap tabular-nums',
                isOver
                  ? 'text-red-600 font-semibold'
                  : isDueToday
                    ? 'text-amber-700 font-semibold'
                    : 'text-slate-700',
              )}
            >
              {fmtD(fu)}
            </span>
          );
        },
      },
      {
        accessorKey: 'enquiryDate',
        header: 'Enquiry date',
        cell: ({ row }) => (
          <span className="text-xs text-slate-700 whitespace-nowrap tabular-nums">
            {fmtD(row.original.enquiryDate)}
          </span>
        ),
      },
      {
        id: 'autoFU',
        accessorFn: (l) => autoFU(l, settings.followUpGapDays),
        header: 'Auto follow-up',
        cell: ({ row }) => {
          const a = autoFU(row.original, settings.followUpGapDays);
          if (!a) return null;
          const dueNow = a <= t;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <div className={cn('text-xs', dueNow ? 'text-red-600 font-semibold' : 'text-slate-700')}>
                {fmtD(a)}
              </div>
              {a < t && <div className="text-[10px] font-semibold text-red-600">overdue</div>}
              {a === t && <div className="text-[10px] font-semibold text-amber-700">due today</div>}
            </div>
          );
        },
      },
      {
        id: 'latestNote',
        enableSorting: false,
        header: 'Latest note',
        cell: ({ row }) => {
          const n = lastNote(row.original);
          if (!n) return null;
          return (
            <div className="text-xs text-slate-500 max-w-[230px] line-clamp-2">
              <span className="text-slate-700 font-medium">{fmtD(n.at)}:</span>{' '}
              {n.text.slice(0, 110)}
            </div>
          );
        },
      },
    );

    return cols;
  }, [canBulk, allFilteredSelected, selectedIds, dupSet, settings.followUpGapDays, t]);

  const table = useLegacyTable({
    data: filtered,
    columns,
    initialState: {
      sorting: [{ id: 'enquiryDate', desc: true }],
      pagination: { pageSize: 25, pageIndex: 0 },
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const specialLabel = filters.special
    ? SPECIAL_LABELS[filters.special] || filters.special
    : '';

  const runBulk = async (field: 'owner' | 'status', value: string) => {
    if (!value) {
      onNotify('Choose a value first.', 'error');
      return;
    }
    setBulkBusy(true);
    try {
      await onBulkUpdate([...selectedIds], field, value);
      setSelectedIds(new Set());
      setBulkOwner('');
      setBulkStatus('');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      const msg = await exportLeads(filtered, 'xlsx', settings.followUpGapDays);
      onNotify(msg);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        onReset={onResetFilters}
        leads={leads}
        sources={settings.sources}
        products={settings.products}
        campaigns={settings.campaigns}
        owners={owners}
        showSearch
        showStatus
      />

      {/* Bulk action bar */}
      {canBulk && selectedIds.size > 0 && (
        <div className="rounded-xl bg-[var(--color-navy)] text-white px-4 py-2.5 flex flex-wrap items-center gap-2.5 shadow-card">
          <span className="text-sm font-semibold tabular-nums mr-1">
            {selectedIds.size} selected
          </span>
          <SelectNative
            value={bulkOwner}
            onChange={(e) => setBulkOwner(e.target.value)}
            className="h-8 w-auto min-w-[140px] bg-white text-slate-900 border-0 text-xs"
          >
            <option value="">Assign owner…</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </SelectNative>
          <Button
            size="sm"
            variant="secondary"
            disabled={bulkBusy || !bulkOwner}
            onClick={() => runBulk('owner', bulkOwner)}
          >
            Assign
          </Button>
          <SelectNative
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
            className="h-8 w-auto min-w-[140px] bg-white text-slate-900 border-0 text-xs"
          >
            <option value="">Set status…</option>
            {STATUS_NAMES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNative>
          <Button
            size="sm"
            variant="secondary"
            disabled={bulkBusy || !bulkStatus}
            onClick={() => runBulk('status', bulkStatus)}
          >
            Apply
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelectedIds(new Set())}
            className="text-slate-200 hover:text-white hover:bg-slate-800 ml-auto"
          >
            Clear
          </Button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-sm text-slate-600 tabular-nums flex flex-wrap items-center gap-2">
          <span>
            <b className="text-slate-900">{filtered.length}</b> of{' '}
            <b className="text-slate-900">{visibleLeads.length}</b> leads
          </span>
          {specialLabel && (
            <span className="inline-flex items-center rounded-md bg-blue-50 text-[var(--color-brand)] border border-blue-200/80 px-2 py-0.5 text-xs font-medium">
              Showing {specialLabel}
            </span>
          )}
          {perms.canViewSeoSection && (
            <div className="inline-flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => onFiltersChange({ special: filters.special === 'seo' ? '' : 'seo' })}
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                  filters.special === 'seo'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
                )}
              >
                SEO leads
              </button>
              <button
                type="button"
                onClick={() => onFiltersChange({ special: filters.special === 'website' ? '' : 'website' })}
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                  filters.special === 'website'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-teal-700 border-teal-200 hover:bg-teal-50',
                )}
              >
                Website enquiries
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onResetFilters}>
            <RotateCcw className="w-3.5 h-3.5" />
            Reset filters
          </Button>
          {perms.canExportReports && (
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export this list
            </Button>
          )}
        </div>
      </div>

      {/* TanStack Data Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr
                  key={hg.id}
                  className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  {hg.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    const sortState = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                        className={cn(
                          'text-left px-3.5 py-3 whitespace-nowrap select-none',
                          canSort && 'cursor-pointer hover:text-slate-800',
                        )}
                      >
                        <div className="inline-flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {canSort &&
                            (sortState === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[var(--color-brand)]" />
                            ) : sortState === 'desc' ? (
                              <ArrowDown className="w-3 h-3 text-[var(--color-brand)]" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-slate-300" />
                            ))}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-12 text-center text-slate-500">
                    {visibleLeads.length === 0 ? 'No leads found' : 'No leads match these filters.'}
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const isDup = dupSet.has(row.original.id);
                  const isSelected = selectedLeadId === row.original.id;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        onSelectLead?.(row.original.id);
                        onOpenLead(row.original.id);
                      }}
                      className={cn(
                        'cursor-pointer transition-colors align-top',
                        isSelected
                          ? 'bg-blue-50/70'
                          : isDup
                            ? 'bg-red-50/45 hover:bg-red-50/80'
                            : 'hover:bg-slate-50/90',
                      )}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={cn(
                            'px-3.5 py-3',
                            isDup && cell.column.id === 'select' && 'border-l-2 border-red-500',
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filtered.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>Rows per page</span>
              <select
                value={table.getState().pagination.pageSize}
                onChange={(e) => table.setPageSize(Number(e.target.value))}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
              >
                {[15, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              <span>
                Page <b>{table.getState().pagination.pageIndex + 1}</b> of{' '}
                <b>{Math.max(1, table.getPageCount())}</b>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                className="h-7 w-7 p-0"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                className="h-7 w-7 p-0"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
