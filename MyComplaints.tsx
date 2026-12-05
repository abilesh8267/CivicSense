import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, FileText, Plus, Search, UserCheck, Wrench } from 'lucide-react';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { AuthUser, Complaint, ComplaintStatus, Language } from '../types';
import { PriorityIndicator, ResilientImage, StatusIndicator } from '../components/StatusVisuals';

export function MyComplaints({
  lang,
  user,
  onNavigateReport,
  onNavigateProfile,
  onDemoCitizenLogin,
}: {
  lang: Language;
  user: AuthUser | null;
  onNavigateReport: () => void;
  onNavigateProfile: () => void;
  onDemoCitizenLogin: () => Promise<void>;
}) {
  const t = UI_TEXT[lang].myComplaints;
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, inProgress: 0, resolved: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | ComplaintStatus>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{
        complaints?: Complaint[];
        stats?: { total: number; pending: number; inProgress: number; resolved: number };
      }>('/api/complaints/mine');
      setComplaints(Array.isArray(data?.complaints) ? data.complaints : []);
      setStats({
        total: 0,
        pending: 0,
        inProgress: 0,
        resolved: 0,
        ...(data?.stats ?? {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your complaints.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-10">
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 text-center shadow-xs">
          <UserCheck className="w-10 h-10 text-violet-700 mx-auto mb-3" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-zinc-900 mb-2">{t.signedOutTitle}</h1>
          <p className="text-sm text-zinc-600 leading-relaxed mb-6">{t.signedOutDesc}</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateProfile}
              className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[44px]"
            >
              {UI_TEXT[lang].signIn}
            </button>
            <button
              type="button"
              onClick={() => void onDemoCitizenLogin()}
              className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl transition-colors min-h-[44px]"
            >
              {t.tryDemoCitizen}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filtered = complaints.filter((c) => {
    if (filterStatus !== 'all' && c.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">{t.title}</h1>
          <p className="text-sm text-zinc-600 mt-1">{t.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onNavigateReport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[44px] self-start whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.reportNew}</span>
        </button>
      </div>

      {/* Citizen KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{UI_TEXT[lang].home.statTotal}</span>
            <FileText className="w-4 h-4 text-violet-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{UI_TEXT[lang].home.statPending}</span>
            <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{stats.pending}</p>
        </div>
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{UI_TEXT[lang].home.statProgress}</span>
            <Wrench className="w-4 h-4 text-violet-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{stats.inProgress}</p>
        </div>
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{UI_TEXT[lang].home.statResolved}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{stats.resolved}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-xl overflow-x-auto">
          {(['all', 'pending', 'in_progress', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[34px] ${
                filterStatus === st
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {st === 'all'
                ? t.allStatuses
                : st === 'pending'
                  ? UI_TEXT[lang].home.statPending
                  : st === 'in_progress'
                    ? UI_TEXT[lang].home.statProgress
                    : UI_TEXT[lang].home.statResolved}
            </button>
          ))}
        </div>

        <div className="relative sm:w-72">
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-zinc-300 rounded-xl focus:border-violet-700 min-h-[40px]"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void loadMine()} className="font-semibold underline">
            {UI_TEXT[lang].retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 bg-zinc-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-8 text-center">
          <FileText className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-zinc-900 mb-1">{t.emptyTitle}</h2>
          <p className="text-sm text-zinc-600 mb-4">{t.emptyDesc}</p>
          <button
            type="button"
            onClick={onNavigateReport}
            className="px-4 py-2 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg"
          >
            {t.reportNew}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((c) => {
            const isExpanded = expandedId === c.id;
            return (
              <article key={c.id} className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
                  {c.image_url && (
                    <ResilientImage
                      src={c.image_url}
                      alt={c.title}
                      category={c.category}
                      className="w-full sm:w-32 h-36 sm:h-24 object-cover rounded-lg shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 text-xs text-zinc-500 flex-wrap">
                        <span className="font-mono font-semibold text-zinc-900">{c.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[lang][c.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(c.created_at).toLocaleDateString()}
                        </span>
                        {c.is_demo === 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-orange-700 font-medium">{UI_TEXT[lang].demoLabel}</span>
                          </>
                        )}
                      </div>
                      <StatusIndicator status={c.status} lang={lang} />
                    </div>
                    <h2 className="text-base font-semibold text-zinc-900 mb-1">{c.title}</h2>
                    <p className="text-xs text-zinc-600 mb-3">
                      {c.ward} · {c.address}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <PriorityIndicator priority={c.priority} lang={lang} />
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : c.id)}
                        className="text-xs font-semibold text-violet-700 hover:underline py-1"
                      >
                        {isExpanded
                          ? lang === 'ta'
                            ? 'காலவரிசையை மறை'
                            : 'Hide Timeline'
                          : lang === 'ta'
                            ? 'காலவரிசையைப் பார்க்க'
                            : 'View Status Timeline'}
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && c.events && c.events.length > 0 && (
                  <div className="px-5 py-4 bg-zinc-50 border-t border-zinc-200">
                    <ol className="space-y-3">
                      {c.events.map((ev) => (
                        <li key={ev.id} className="text-xs flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                          <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                            {new Date(ev.created_at).toLocaleString()}
                          </span>
                          <StatusIndicator status={ev.status} lang={lang} />
                          <span className="text-zinc-800">{ev.note}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
