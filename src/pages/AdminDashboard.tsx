import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  GitMerge,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { CategoryBreakdownChart, TrendAreaChart } from '../components/Charts';
import { PriorityIndicator, StatusIndicator } from '../components/StatusVisuals';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import type { AdminOverview, CategoryId, Complaint, Language } from '../types';

export function AdminDashboard({
  lang,
  overview,
  complaints,
  loading,
  error,
  onRetry,
  onSelectCategoryFilter,
  onInspectComplaint,
  onNavigateTab,
}: {
  lang: Language;
  overview: AdminOverview | null;
  complaints: Complaint[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onSelectCategoryFilter: (cat: CategoryId) => void;
  onInspectComplaint: (c: Complaint) => void;
  onNavigateTab: (
    tab: 'admin-dashboard' | 'admin-complaints' | 'admin-priority' | 'admin-duplicates' | 'admin-map' | 'admin-analytics' | 'admin-forecasts' | 'admin-settings'
  ) => void;
}) {
  const t = UI_TEXT[lang].admin;

  if (error) {
    return (
      <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center justify-between">
        <span>{error}</span>
        <button type="button" onClick={onRetry} className="font-semibold underline">
          {UI_TEXT[lang].retry}
        </button>
      </div>
    );
  }

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-24 bg-zinc-100 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-zinc-100 rounded-xl animate-pulse" />
          <div className="h-72 bg-zinc-100 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!overview || !overview.kpis) {
    return (
      <div className="p-6 rounded-xl bg-zinc-50 border border-zinc-200 text-sm text-zinc-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span>
          {lang === 'ta'
            ? 'நகராட்சிப் புள்ளிவிவரங்களை ஏற்ற முடியவில்லை.'
            : 'Municipal overview data is currently unavailable.'}
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-semibold text-violet-800 bg-white border border-violet-200 hover:bg-violet-50 rounded-lg self-start sm:self-auto"
        >
          {UI_TEXT[lang].retry}
        </button>
      </div>
    );
  }

  const rawKpis = overview.kpis;
  const kpis = {
    total: rawKpis?.total ?? 0,
    pending: rawKpis?.pending ?? 0,
    inProgress: rawKpis?.inProgress ?? 0,
    resolved: rawKpis?.resolved ?? 0,
    merged: rawKpis?.merged ?? 0,
    criticalHighOpen: rawKpis?.criticalHighOpen ?? 0,
    unreviewedAi: rawKpis?.unreviewedAi ?? 0,
    duplicatePairs: rawKpis?.duplicatePairs ?? 0,
    liveCount: rawKpis?.liveCount ?? 0,
    demoCount: rawKpis?.demoCount ?? 0,
  };
  const categoryCounts = Array.isArray(overview.categoryCounts) ? overview.categoryCounts : [];
  const wardCounts = Array.isArray(overview.wardCounts) ? overview.wardCounts : [];
  const dailyTrend = Array.isArray(overview.dailyTrend) ? overview.dailyTrend : [];
  const safeComplaints = Array.isArray(complaints) ? complaints : [];

  const urgentQueue = safeComplaints
    .filter((c) => c.status !== 'resolved' && c.status !== 'merged' && (c.priority === 'critical' || c.priority === 'high' || c.ai_reviewed_by_admin === 0))
    .slice(0, 6);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">{UI_TEXT[lang].navAdmin.dashboard}</h1>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            Live municipal metrics · {kpis.liveCount} {UI_TEXT[lang].liveLabel} · {kpis.demoCount} {UI_TEXT[lang].demoLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('admin-map')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-800 bg-white border border-zinc-300 hover:bg-zinc-50 rounded-lg min-h-[38px]"
          >
            <MapPin className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
            <span>{UI_TEXT[lang].navAdmin.map}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('admin-analytics')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg min-h-[38px]"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{UI_TEXT[lang].navAdmin.analytics}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{t.totalComplaints}</span>
            <FileSpreadsheet className="w-4 h-4 text-violet-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{kpis.total}</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{t.pending}</span>
            <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{kpis.pending}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('admin-priority')}
          className="text-left bg-white border border-zinc-200 hover:border-orange-300 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{t.criticalHigh}</span>
            <AlertTriangle className="w-4 h-4 text-orange-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-orange-700 tabular-nums">{kpis.criticalHighOpen}</p>
        </button>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{t.resolved}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{kpis.resolved}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('admin-duplicates')}
          className="text-left bg-white border border-zinc-200 hover:border-violet-300 rounded-xl p-4 transition-colors col-span-2 md:col-span-1"
        >
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
            <span>{t.duplicates}</span>
            <GitMerge className="w-4 h-4 text-violet-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{kpis.duplicatePairs}</p>
        </button>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-zinc-900 mb-4">{t.trendTitle}</h2>
          <TrendAreaChart data={dailyTrend} lang={lang} />
        </section>

        <section className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-zinc-900 mb-4">{t.categoryTitle}</h2>
          <CategoryBreakdownChart
            data={categoryCounts}
            lang={lang}
            onSelectCategory={(cat) => {
              onSelectCategoryFilter(cat);
              onNavigateTab('admin-complaints');
            }}
          />
        </section>
      </div>

      {/* Hotspots & AI Review Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-zinc-900">{t.wardsTitle}</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('admin-map')}
              className="text-xs font-semibold text-violet-700 hover:underline"
            >
              {UI_TEXT[lang].navAdmin.map}
            </button>
          </div>
          <div className="divide-y divide-zinc-100">
            {wardCounts.length === 0 ? (
              <p className="py-6 text-sm text-zinc-500 text-center">No ward hotspot data available yet.</p>
            ) : (
              wardCounts.slice(0, 6).map((w) => (
                <div key={w.ward} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-zinc-800 truncate">{w.ward}</span>
                  <span className="font-mono tabular-nums text-xs text-zinc-600 shrink-0">
                    {w.openCount} open · {w.count} total
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">{t.aiQueueTitle}</h2>
              <p className="text-xs text-zinc-500">
                {kpis.unreviewedAi} {t.unreviewedAi}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('admin-priority')}
              className="text-xs font-semibold text-violet-700 hover:underline"
            >
              View queue
            </button>
          </div>

          <div className="divide-y divide-zinc-100">
            {urgentQueue.length === 0 ? (
              <p className="py-6 text-sm text-zinc-500 text-center">
                All priority issues and AI recommendations have been reviewed.
              </p>
            ) : (
              urgentQueue.map((c) => (
                <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 mb-0.5 flex-wrap">
                      <span className="font-mono font-semibold text-zinc-800">{c.id}</span>
                      <span>·</span>
                      <span>{CATEGORY_LABELS[lang][c.category]}</span>
                      <span>·</span>
                      <PriorityIndicator priority={c.priority} lang={lang} />
                      {c.ai_reviewed_by_admin === 0 && (
                        <>
                          <span>·</span>
                          <span className="text-violet-700 font-medium">AI review pending</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-medium text-zinc-900 truncate">{c.title}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusIndicator status={c.status} lang={lang} />
                    <button
                      type="button"
                      onClick={() => onInspectComplaint(c)}
                      className="px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 rounded-lg min-h-[34px]"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
