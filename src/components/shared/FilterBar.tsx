import * as React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { STATUS_NAMES } from '@/src/lib/config';
import type { DateFilters, Lead, LeadFilters } from '@/src/lib/types';
import { uniqueValues } from '@/src/lib/utils';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';
import { Button } from '@/src/components/ui/button';

interface FilterBarProps {
  filters: DateFilters & Partial<Pick<LeadFilters, 'q' | 'status'>>;
  onChange: (patch: Partial<LeadFilters>) => void;
  onReset?: () => void;
  leads: Lead[];
  sources: string[];
  products: string[];
  campaigns: string[];
  owners: string[];
  showSearch?: boolean;
  showStatus?: boolean;
}

export function FilterBar({
  filters,
  onChange,
  onReset,
  leads,
  sources,
  products,
  campaigns,
  owners,
  showSearch = false,
  showStatus = false,
}: FilterBarProps) {
  const sourceOpts = React.useMemo(() => uniqueValues(leads, 'source', sources), [leads, sources]);
  const productOpts = React.useMemo(() => uniqueValues(leads, 'product', products), [leads, products]);
  const campaignOpts = React.useMemo(() => uniqueValues(leads, 'campaign', campaigns), [leads, campaigns]);
  const ownerOpts = React.useMemo(() => uniqueValues(leads, 'owner', owners), [leads, owners]);

  const hasActiveFilter =
    filters.range !== 'all' ||
    Boolean(filters.source) ||
    Boolean(filters.product) ||
    Boolean(filters.campaign) ||
    Boolean(filters.owner) ||
    Boolean(filters.status) ||
    Boolean(filters.q);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card mb-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 xl:grid-cols-7 gap-3 items-end">
        {showSearch && (
          <FieldLabel className="sm:col-span-2">
            <span>Search name, institute, phone, email</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={filters.q || ''}
                onChange={(e) => onChange({ q: e.target.value, special: '' })}
                placeholder="Search leads…"
                className="pl-8"
              />
            </div>
          </FieldLabel>
        )}

        <FieldLabel>
          <span>Enquiry date</span>
          <SelectNative
            value={filters.range}
            onChange={(e) => onChange({ range: e.target.value, special: '' })}
          >
            <option value="all">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="custom">Custom…</option>
          </SelectNative>
        </FieldLabel>

        {filters.range === 'custom' && (
          <>
            <FieldLabel>
              <span>From</span>
              <Input
                type="date"
                value={filters.from}
                onChange={(e) => onChange({ from: e.target.value, special: '' })}
              />
            </FieldLabel>
            <FieldLabel>
              <span>To</span>
              <Input
                type="date"
                value={filters.to}
                onChange={(e) => onChange({ to: e.target.value, special: '' })}
              />
            </FieldLabel>
          </>
        )}

        <FieldLabel>
          <span>Source</span>
          <SelectNative
            value={filters.source}
            onChange={(e) => onChange({ source: e.target.value, special: '' })}
          >
            <option value="">All sources</option>
            {sourceOpts.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        <FieldLabel>
          <span>Product</span>
          <SelectNative
            value={filters.product}
            onChange={(e) => onChange({ product: e.target.value, special: '' })}
          >
            <option value="">All products</option>
            {productOpts.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        <FieldLabel>
          <span>Campaign</span>
          <SelectNative
            value={filters.campaign}
            onChange={(e) => onChange({ campaign: e.target.value, special: '' })}
          >
            <option value="">All campaigns</option>
            {campaignOpts.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        <FieldLabel>
          <span>Owner</span>
          <SelectNative
            value={filters.owner}
            onChange={(e) => onChange({ owner: e.target.value, special: '' })}
          >
            <option value="">All owners</option>
            {ownerOpts.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
            <option value="__none">Unassigned</option>
          </SelectNative>
        </FieldLabel>

        {showStatus && (
          <FieldLabel>
            <span>Status</span>
            <SelectNative
              value={filters.status || ''}
              onChange={(e) => onChange({ status: e.target.value, special: '' })}
            >
              <option value="">All statuses</option>
              {STATUS_NAMES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </SelectNative>
          </FieldLabel>
        )}

        {onReset && hasActiveFilter && (
          <div className="flex items-end">
            <Button
              variant="ghost"
              size="default"
              onClick={onReset}
              className="text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
