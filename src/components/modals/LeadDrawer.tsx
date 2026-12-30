import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  MessageSquarePlus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACTIVITY_CHANNELS,
  CLOSED_STATUSES,
  LEADDESK_CONFIG,
  STATUS_NAMES,
} from '@/src/lib/config';
import type { AppSettings, Lead } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import {
  findDuplicates,
  fmtD,
  fmtPhone,
  outcome,
  today,
  uniqueValues,
} from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';
import { OutcomeBadge, StatusBadge } from '@/src/components/ui/crm-badges';

interface LeadDrawerProps {
  open: boolean;
  lead: Lead | null; // null = new enquiry
  allLeads: Lead[];
  settings: AppSettings;
  owners: string[];
  currentUser: string;
  role: UserRole;
  onClose: () => void;
  onCreate: (payload: Partial<Lead> & { note?: string; actor?: string }) => Promise<Lead>;
  onUpdate: (id: string, payload: Partial<Lead> & { actor?: string }) => Promise<Lead>;
  onDelete: (id: string) => Promise<void>;
  onLogActivity: (
    id: string,
    payload: { channel: string; status: string; nextFollowUp: string; text: string; by: string },
  ) => Promise<Lead>;
  onMergeRepeat: (
    id: string,
    payload: Partial<Lead> & { note?: string; by?: string },
  ) => Promise<Lead>;
  onOpenLead: (id: string) => void;
  onOpenReport: (lead: Lead) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function LeadDrawer({
  open,
  lead,
  allLeads,
  settings,
  owners,
  currentUser,
  role,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onLogActivity,
  onMergeRepeat,
  onOpenLead,
  onOpenReport,
  onNotify,
}: LeadDrawerProps) {
  const isNew = !lead;
  const isAdmin = ROLES[role].permissions.canDeleteLeads;

  const [form, setForm] = React.useState<Record<string, string>>({});
  const [firstNote, setFirstNote] = React.useState('');
  const [actCh, setActCh] = React.useState<string>('Call');
  const [actSt, setActSt] = React.useState('New');
  const [actFu, setActFu] = React.useState('');
  const [actText, setActText] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [logging, setLogging] = React.useState(false);
  const [delArm, setDelArm] = React.useState(false);
  const [forceDup, setForceDup] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setDelArm(false);
    setForceDup(false);
    setFirstNote('');
    if (lead) {
      const initial: Record<string, string> = {};
      for (const f of LEADDESK_CONFIG.fields) {
        const val = String((lead as unknown as Record<string, unknown>)[f.key] ?? '');
        initial[f.key] = f.type === 'date' ? val.slice(0, 10) : val;
      }
      setForm(initial);
      setActSt(lead.status);
      setActFu(lead.nextFollowUp || '');
      setActText('');
      setActCh('Call');
    } else {
      const initial: Record<string, string> = {};
      for (const f of LEADDESK_CONFIG.fields) initial[f.key] = '';
      initial.owner = currentUser || '';
      initial.status = STATUS_NAMES[0];
      initial.enquiryDate = today();
      setForm(initial);
    }
  }, [open, lead, currentUser]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const dups = React.useMemo(() => {
    if (!open) return [];
    if (!form.phone && !form.email && !form.workEmail) return [];
    return findDuplicates(allLeads, form, lead?.id || '');
  }, [open, allLeads, form, lead?.id]);

  if (!open) return null;

  const setField = (key: string, val: string) => {
    setForceDup(false);
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const optionsFor = (listKey?: string, currentVal?: string) => {
    let base: string[] = [];
    if (listKey === 'owners') base = owners;
    else if (listKey === 'statuses') base = STATUS_NAMES;
    else if (listKey === 'sources') base = uniqueValues(allLeads, 'source', settings.sources);
    else if (listKey === 'products') base = uniqueValues(allLeads, 'product', settings.products);
    else if (listKey === 'campaigns') base = uniqueValues(allLeads, 'campaign', settings.campaigns);
    return [...new Set([...base, currentVal || ''].filter(Boolean))];
  };

  const handleSaveDetails = async () => {
    if (!form.name?.trim()) {
      onNotify('Please enter a name.', 'error');
      return;
    }
    if (!form.phone?.trim() && !form.email?.trim() && !form.workEmail?.trim()) {
      onNotify('Please enter a phone number or email.', 'error');
      return;
    }
    if (isNew && dups.length > 0 && !forceDup) {
      onNotify('Possible duplicate detected. Merge into the existing lead or click Save again to create anyway.', 'error');
      setForceDup(true);
      return;
    }

    const payload: Record<string, string> = { ...form };
    if (payload.phone) payload.phone = fmtPhone(payload.phone) || payload.phone;
    if (payload.email) payload.email = payload.email.toLowerCase();
    if (payload.workEmail) payload.workEmail = payload.workEmail.toLowerCase();

    setSaving(true);
    try {
      if (isNew) {
        await onCreate({ ...payload, note: firstNote.trim(), actor: currentUser });
        onNotify('Enquiry saved.');
        onClose();
      } else if (lead) {
        await onUpdate(lead.id, { ...payload, actor: currentUser });
        onNotify('Lead details saved.');
      }
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMerge = async (targetId: string) => {
    setSaving(true);
    try {
      const updated = await onMergeRepeat(targetId, {
        ...form,
        note: firstNote.trim(),
        by: currentUser,
      });
      onNotify('Added as repeat enquiry on existing lead.');
      onOpenLead(updated.id);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLog = async () => {
    if (!lead) return;
    if (!actText.trim() && actSt === lead.status && actFu === (lead.nextFollowUp || '')) {
      onNotify('Write what happened, or change status / follow-up date.', 'error');
      return;
    }
    setLogging(true);
    try {
      const updated = await onLogActivity(lead.id, {
        channel: actCh,
        status: actSt,
        nextFollowUp: CLOSED_STATUSES.includes(actSt) ? '' : actFu,
        text: actText.trim() || '(no note)',
        by: currentUser,
      });
      setActText('');
      setActSt(updated.status);
      setActFu(updated.nextFollowUp || '');
      onNotify('Activity logged.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setLogging(false);
    }
  };

  const handleDelete = async () => {
    if (!lead || !isAdmin) return;
    if (!delArm) {
      setDelArm(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(lead.id);
      onNotify('Lead deleted.');
      onClose();
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[680px] bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col animate-fade-in"
      >
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-slate-900 truncate">
              {isNew ? 'New enquiry' : lead.name || '(no name)'}
            </h2>
            {isNew ? (
              <p className="text-xs text-slate-500 mt-0.5">
                Fill in what you know. Name and phone (or email) are required.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500">
                {lead.token && (
                  <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                    {lead.token}
                  </span>
                )}
                <StatusBadge status={lead.status} />
                <OutcomeBadge outcome={outcome(lead)} />
                <span className="truncate">
                  {[lead.institute, lead.source].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close drawer">
            <X className="w-4.5 h-4.5" />
          </Button>
        </div>

        {/* Drawer Body */}
        <div className="p-6 space-y-6 flex-1">
          {/* Duplicate Warning */}
          {dups.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4.5 h-4.5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="font-semibold text-red-800">Possible duplicate enquiry</p>
                  <p className="text-xs text-red-700 leading-relaxed">
                    Same phone or email as:{' '}
                    {dups.map((d, i) => (
                      <React.Fragment key={d.id}>
                        {i > 0 && ', '}
                        <button
                          type="button"
                          onClick={() => onOpenLead(d.id)}
                          className="font-semibold underline hover:text-red-900 cursor-pointer"
                        >
                          {d.name} ({d.source || 'no source'}, {d.owner || 'unassigned'})
                        </button>
                      </React.Fragment>
                    ))}
                  </p>
                  {isNew && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleMerge(dups[0].id)}
                      disabled={saving}
                      className="border-red-300 text-red-800 hover:bg-red-100"
                    >
                      Add as a repeat enquiry on existing lead
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Log Activity Section (existing leads) */}
          {!isNew && lead && (
            <div className="rounded-xl border border-blue-200/70 bg-blue-50/40 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-[var(--color-brand)]" />
                <h3 className="text-sm font-semibold text-slate-900">Log activity</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FieldLabel>
                  <span>Channel</span>
                  <SelectNative value={actCh} onChange={(e) => setActCh(e.target.value)}>
                    {ACTIVITY_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel>
                  <span>New status</span>
                  <SelectNative
                    value={actSt}
                    onChange={(e) => {
                      const next = e.target.value;
                      setActSt(next);
                      if (CLOSED_STATUSES.includes(next)) setActFu('');
                    }}
                  >
                    {STATUS_NAMES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel>
                  <span>Next follow-up</span>
                  <Input
                    type="date"
                    value={actFu}
                    onChange={(e) => setActFu(e.target.value)}
                    disabled={CLOSED_STATUSES.includes(actSt)}
                  />
                </FieldLabel>
              </div>
              <FieldLabel>
                <span>What happened?</span>
                <Textarea
                  value={actText}
                  onChange={(e) => setActText(e.target.value)}
                  placeholder="e.g. Spoke to HOD, wants quotation for 3 departments. Call back Monday."
                  className="min-h-[70px] bg-white"
                />
              </FieldLabel>
              <div className="flex justify-end">
                <Button onClick={handleLog} disabled={logging}>
                  {logging ? 'Saving…' : 'Save activity'}
                </Button>
              </div>
            </div>
          )}

          {/* Lead Details Form */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Lead details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {LEADDESK_CONFIG.fields.map((f) => {
                const isReq = f.required || f.key === 'phone';
                const val = form[f.key] ?? '';
                if (f.type === 'select') {
                  const opts = optionsFor(f.list, val);
                  return (
                    <FieldLabel key={f.key}>
                      <span>
                        {f.label}
                        {isReq ? ' *' : ''}
                      </span>
                      <SelectNative
                        value={val}
                        onChange={(e) => setField(f.key, e.target.value)}
                      >
                        {f.key !== 'status' && <option value="">—</option>}
                        {opts.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </SelectNative>
                    </FieldLabel>
                  );
                }
                if (f.type === 'combo') {
                  const opts = optionsFor(f.list, val);
                  return (
                    <FieldLabel key={f.key}>
                      <span>{f.label}</span>
                      <Input
                        list={`dl_${f.key}`}
                        value={val}
                        onChange={(e) => setField(f.key, e.target.value)}
                        placeholder={f.placeholder}
                      />
                      <datalist id={`dl_${f.key}`}>
                        {opts.map((o) => (
                          <option key={o} value={o} />
                        ))}
                      </datalist>
                    </FieldLabel>
                  );
                }
                return (
                  <FieldLabel key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
                    <span>
                      {f.label}
                      {isReq ? ' *' : ''}
                    </span>
                    <Input
                      type={
                        f.type === 'date'
                          ? 'date'
                          : f.type === 'email'
                            ? 'email'
                            : f.type === 'tel'
                              ? 'tel'
                              : 'text'
                      }
                      inputMode={f.type === 'number' ? 'decimal' : undefined}
                      value={val}
                      onChange={(e) => setField(f.key, e.target.value)}
                      placeholder={f.placeholder}
                    />
                  </FieldLabel>
                );
              })}

              {isNew && (
                <FieldLabel className="sm:col-span-2">
                  <span>Enquiry message / first note</span>
                  <Textarea
                    value={firstNote}
                    onChange={(e) => setFirstNote(e.target.value)}
                    placeholder="What did they ask for?"
                  />
                </FieldLabel>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
              {!isNew && lead && (
                <>
                  <Button variant="outline" onClick={() => onOpenReport(lead)}>
                    <FileText className="w-4 h-4" />
                    Lead report
                  </Button>
                  {isAdmin && (
                    <Button
                      variant={delArm ? 'destructiveSolid' : 'destructive'}
                      onClick={handleDelete}
                      disabled={saving}
                    >
                      <Trash2 className="w-4 h-4" />
                      {delArm ? 'Click again to delete permanently' : 'Delete lead'}
                    </Button>
                  )}
                </>
              )}
              <Button onClick={handleSaveDetails} disabled={saving}>
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving…' : isNew ? 'Save enquiry' : 'Save details'}
              </Button>
            </div>
          </div>

          {/* Activity History Timeline */}
          {!isNew && lead && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Activity history ({lead.notes.length})
              </h3>
              {lead.notes.length === 0 ? (
                <p className="text-xs text-slate-500">No activity recorded yet.</p>
              ) : (
                <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
                  {lead.notes
                    .slice()
                    .reverse()
                    .map((n, i) => (
                      <li key={n.id || i} className="pl-5 relative">
                        <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-[var(--color-brand)] ring-2 ring-white" />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-medium text-slate-700 tabular-nums">
                            {fmtD(n.at)}
                          </span>
                          {n.by && <span>· {n.by}</span>}
                          {n.ch && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {n.ch}
                            </span>
                          )}
                          {n.st && (
                            <span className="text-[var(--color-brand)] font-semibold">
                              status → {n.st}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 mt-1 whitespace-pre-wrap">{n.text}</p>
                      </li>
                    ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
