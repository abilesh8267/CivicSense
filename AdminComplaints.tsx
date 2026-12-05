import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  PriorityIndicator,
  ResilientImage,
  StatusIndicator,
} from '../components/StatusVisuals';
import { ConfirmDialog } from '../components/ToastConfirm';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS, UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type {
  CategoryId,
  Complaint,
  ComplaintEvent,
  ComplaintPriority,
  ComplaintStatus,
  Language,
} from '../types';

export function AdminComplaints({
  lang,
  mode,
  complaints,
  loading,
  initialCategoryFilter,
  inspectedComplaint,
  setInspectedComplaint,
  onRefresh,
  onNotify,
}: {
  lang: Language;
  mode: 'all' | 'priority';
  complaints: Complaint[];
  loading: boolean;
  initialCategoryFilter: CategoryId | 'all';
  inspectedComplaint: Complaint | null;
  setInspectedComplaint: (c: Complaint | null) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | ComplaintPriority>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryId>(initialCategoryFilter);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'live' | 'demo'>('all');

  useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  const filtered = complaints.filter((c) => {
    if (mode === 'priority') {
      if (c.status === 'resolved' || c.status === 'merged') return false;
      if (c.priority !== 'critical' && c.priority !== 'high') return false;
    }
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;
    if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
    if (sourceFilter === 'live' && c.is_demo !== 0) return false;
    if (sourceFilter === 'demo' && c.is_demo !== 1) return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.ward.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.reporter_name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">
            {mode === 'priority' ? UI_TEXT[lang].navAdmin.priority : UI_TEXT[lang].navAdmin.complaints}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            Showing {filtered.length} of {complaints.length} complaints
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-zinc-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, street, ward, title..."
            aria-label="Search complaints"
            className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg min-h-[40px]"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ComplaintStatus)}
          className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
        >
          <option value="all">All Statuses</option>
          <option value="pending">{STATUS_LABELS[lang].pending}</option>
          <option value="in_progress">{STATUS_LABELS[lang].in_progress}</option>
          <option value="resolved">{STATUS_LABELS[lang].resolved}</option>
          <option value="merged">{STATUS_LABELS[lang].merged}</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | CategoryId)}
          className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
        >
          <option value="all">All Categories</option>
          {(Object.keys(CATEGORY_LABELS[lang]) as CategoryId[]).map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABELS[lang][cat]}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | ComplaintPriority)}
            className="flex-1 px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="all">All Priorities</option>
            <option value="critical">{PRIORITY_LABELS[lang].critical}</option>
            <option value="high">{PRIORITY_LABELS[lang].high}</option>
            <option value="medium">{PRIORITY_LABELS[lang].medium}</option>
            <option value="low">{PRIORITY_LABELS[lang].low}</option>
          </select>
          <select
            aria-label="Filter by record source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | 'live' | 'demo')}
            className="px-2.5 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="all">All</option>
            <option value="live">Live</option>
            <option value="demo">Demo</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 bg-zinc-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-8 text-center text-sm text-zinc-600">
          No complaints match the current filters.
        </div>
      ) : (
        <>
          {/* Mobile-Friendly Cards (no horizontal scroll) */}
          <div className="md:hidden space-y-3">
            {filtered.map((c) => (
              <article key={c.id} className="bg-white border border-zinc-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-zinc-900">{c.id}</span>
                  <StatusIndicator status={c.status} lang={lang} />
                </div>
                <h2 className="text-sm font-semibold text-zinc-900">{c.title}</h2>
                <p className="text-xs text-zinc-600">
                  {CATEGORY_LABELS[lang][c.category]} · {c.ward}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-100">
                  <PriorityIndicator priority={c.priority} lang={lang} />
                  <button
                    type="button"
                    onClick={() => setInspectedComplaint(c)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg min-h-[36px]"
                  >
                    Inspect
                  </button>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden md:block bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Issue & Ward</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Logged</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-sm">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-zinc-900 whitespace-nowrap">
                        <div>{c.id}</div>
                        {c.is_demo === 1 && (
                          <div className="text-[11px] font-sans font-normal text-orange-700">Demo</div>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-zinc-900 truncate">{c.title}</div>
                        <div className="text-xs text-zinc-500 truncate">{c.ward}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-700 whitespace-nowrap">
                        {CATEGORY_LABELS[lang][c.category]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityIndicator priority={c.priority} lang={lang} />
                        {c.ai_reviewed_by_admin === 0 && c.ai_recommended_priority && (
                          <div className="text-[11px] text-violet-700 mt-0.5">AI awaiting review</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator status={c.status} lang={lang} />
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {new Date(c.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectedComplaint(c)}
                          className="px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 rounded-lg transition-colors"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {inspectedComplaint && (
        <ComplaintInspectorDrawer
          lang={lang}
          complaint={inspectedComplaint}
          onClose={() => setInspectedComplaint(null)}
          onUpdated={async (updated) => {
            setInspectedComplaint(updated);
            await onRefresh();
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

export function ComplaintInspectorDrawer({
  lang,
  complaint,
  onClose,
  onUpdated,
  onNotify,
}: {
  lang: Language;
  complaint: Complaint;
  onClose: () => void;
  onUpdated: (updated: Complaint) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [status, setStatus] = useState<ComplaintStatus>(complaint.status);
  const [priority, setPriority] = useState<ComplaintPriority>(complaint.priority);
  const [department, setDepartment] = useState(complaint.ai_department || 'Municipal Operations');
  const [note, setNote] = useState('');
  const [events, setEvents] = useState<ComplaintEvent[]>([]);
  const [saving, setSaving] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [confirmResolveOpen, setConfirmResolveOpen] = useState(false);

  useEffect(() => {
    setStatus(complaint.status);
    setPriority(complaint.priority);
    setDepartment(complaint.ai_department || 'Municipal Operations');
    setNote('');
    apiRequest<{ complaint: Complaint; events: ComplaintEvent[] }>(
      `/api/admin/complaints/${encodeURIComponent(complaint.id)}`
    )
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]));
  }, [complaint]);

  const commitUpdate = async (overridePriority?: ComplaintPriority, markAiReviewed = true) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ complaint: Complaint; events: ComplaintEvent[] }>(
        `/api/admin/complaints/${encodeURIComponent(complaint.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            priority: overridePriority ?? priority,
            department,
            aiReviewed: markAiReviewed,
            note: note.trim() || undefined,
          }),
        }
      );
      setEvents(res.events);
      setNote('');
      await onUpdated(res.complaint);
      onNotify('success', `${complaint.id} updated.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update complaint.');
    } finally {
      setSaving(false);
      setConfirmResolveOpen(false);
    }
  };

  const handleSaveClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'resolved' && complaint.status !== 'resolved') {
      setConfirmResolveOpen(true);
      return;
    }
    void commitUpdate();
  };

  const handleRunAiTriage = async () => {
    setRunningAi(true);
    try {
      const res = await apiRequest<{ complaint: Complaint }>(
        `/api/admin/complaints/${encodeURIComponent(complaint.id)}/ai-triage`,
        { method: 'POST' }
      );
      await onUpdated(res.complaint);
      onNotify('success', 'AI triage recommendation refreshed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI triage failed.');
    } finally {
      setRunningAi(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-zinc-950/35" role="dialog" aria-modal="true" aria-label={`Inspect ${complaint.id}`}>
      <div className="bg-white w-full max-w-xl h-full overflow-y-auto border-l border-zinc-200 shadow-xl flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-zinc-200 px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono font-semibold text-violet-800">{complaint.id}</div>
            <h2 className="text-base font-bold text-zinc-900 line-clamp-1">{complaint.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={UI_TEXT[lang].close}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-6 flex-1">
          {complaint.image_url && (
            <div className="rounded-xl overflow-hidden border border-zinc-200">
              <ResilientImage
                src={complaint.image_url}
                alt={complaint.title}
                category={complaint.category}
                className="w-full h-56 object-cover"
              />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mb-2">
              <span>{CATEGORY_LABELS[lang][complaint.category]}</span>
              <span>·</span>
              <StatusIndicator status={complaint.status} lang={lang} />
              <span>·</span>
              <PriorityIndicator priority={complaint.priority} lang={lang} />
            </div>
            <p className="text-sm text-zinc-800 leading-relaxed">{complaint.description}</p>
            <div className="mt-3 text-xs text-zinc-600 flex items-start gap-1.5">
              <MapPin className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {complaint.ward} — {complaint.address}
                {complaint.latitude !== null && complaint.longitude !== null && (
                  <span className="block font-mono tabular-nums text-zinc-400">
                    {complaint.latitude.toFixed(5)}, {complaint.longitude.toFixed(5)}
                  </span>
                )}
              </span>
            </div>
            <div className="mt-2 text-xs text-zinc-500">
              Reporter: <span className="font-medium text-zinc-800">{complaint.reporter_name}</span>
            </div>
          </div>

          {/* Human-in-the-loop AI Triage Review */}
          <section className="bg-violet-50/70 border border-violet-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-violet-900">
                <Cpu className="w-4 h-4" aria-hidden="true" />
                <span>AI Triage Suggestion (Human Review Required)</span>
              </div>
              <button
                type="button"
                disabled={runningAi}
                onClick={handleRunAiTriage}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-800 hover:underline disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{runningAi ? 'Analyzing...' : 'Re-run AI'}</span>
              </button>
            </div>

            {complaint.ai_recommended_priority ? (
              <>
                <div className="text-xs text-zinc-700 space-y-1">
                  <p>
                    Suggested Priority:{' '}
                    <strong className="uppercase">{complaint.ai_recommended_priority}</strong>
                    {complaint.ai_confidence && (
                      <span className="font-mono text-zinc-500 ml-1">
                        ({Math.round(complaint.ai_confidence * 100)}% confidence)
                      </span>
                    )}
                  </p>
                  {complaint.ai_summary && <p className="text-zinc-800">{complaint.ai_summary}</p>}
                  {complaint.ai_reasoning && (
                    <p className="text-zinc-600">Basis: {complaint.ai_reasoning}</p>
                  )}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600">
                    <ShieldCheck className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
                    {complaint.ai_reviewed_by_admin === 1
                      ? 'Verified by officer'
                      : 'Pending officer confirmation'}
                  </span>
                  {complaint.ai_reviewed_by_admin === 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        const rec = complaint.ai_recommended_priority!;
                        setPriority(rec);
                        void commitUpdate(rec, true);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg"
                    >
                      {UI_TEXT[lang].admin.approveAi}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-zinc-600">
                No AI triage suggestion recorded yet. Click "Re-run AI" to generate one via Gemini.
              </p>
            )}
          </section>

          {/* Officer Status & Assignment Form */}
          <form onSubmit={handleSaveClick} className="space-y-4 border-t border-zinc-200 pt-5">
            <h3 className="text-sm font-semibold text-zinc-900">Officer Action & Status Update</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="insp-status" className="block text-xs font-medium text-zinc-700 mb-1">
                  Status
                </label>
                <select
                  id="insp-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ComplaintStatus)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
                >
                  <option value="pending">{STATUS_LABELS[lang].pending}</option>
                  <option value="in_progress">{STATUS_LABELS[lang].in_progress}</option>
                  <option value="resolved">{STATUS_LABELS[lang].resolved}</option>
                </select>
              </div>
              <div>
                <label htmlFor="insp-priority" className="block text-xs font-medium text-zinc-700 mb-1">
                  Confirmed Priority
                </label>
                <select
                  id="insp-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white min-h-[40px]"
                >
                  <option value="low">{PRIORITY_LABELS[lang].low}</option>
                  <option value="medium">{PRIORITY_LABELS[lang].medium}</option>
                  <option value="high">{PRIORITY_LABELS[lang].high}</option>
                  <option value="critical">{PRIORITY_LABELS[lang].critical}</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="insp-dept" className="block text-xs font-medium text-zinc-700 mb-1">
                Assigned Division
              </label>
              <input
                id="insp-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg min-h-[40px]"
              />
            </div>

            <div>
              <label htmlFor="insp-note" className="block text-xs font-medium text-zinc-700 mb-1">
                Public Timeline Update Note
              </label>
              <textarea
                id="insp-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Describe crew dispatch, inspection findings, or repair details..."
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
            >
              {saving ? UI_TEXT[lang].loading : UI_TEXT[lang].save}
            </button>
          </form>

          {/* Timeline History */}
          <div className="border-t border-zinc-200 pt-5">
            <h3 className="text-sm font-semibold text-zinc-900 mb-3">Audit Timeline</h3>
            <ol className="space-y-3">
              {events.map((ev) => (
                <li key={ev.id} className="text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="text-zinc-500 font-mono tabular-nums">
                      {new Date(ev.created_at).toLocaleString()} · {ev.actor_name}
                    </div>
                    <p className="text-zinc-800 mt-0.5">{ev.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResolveOpen}
        title="Confirm Marking Issue as Resolved"
        description={`Are you sure you want to mark ${complaint.id} as Resolved? Citizens tracking this ID will immediately see the completion update.`}
        confirmLabel="Mark Resolved"
        cancelLabel={UI_TEXT[lang].cancel}
        busy={saving}
        onConfirm={() => void commitUpdate()}
        onCancel={() => setConfirmResolveOpen(false)}
      />
    </div>
  );
}
