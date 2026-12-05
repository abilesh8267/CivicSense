import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Cpu, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { CategoryBreakdownChart, ForecastBandChart } from '../components/Charts';
import { UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { AdminOverview, AiAnalyticsBrief, Complaint, Language } from '../types';

export function AdminAnalyticsForecasts({
  lang,
  tab,
  overview,
  complaints,
  brief,
  generatedAt,
  onBriefGenerated,
  onNotify,
}: {
  lang: Language;
  tab: 'analytics' | 'forecasts';
  overview: AdminOverview | null;
  complaints: Complaint[];
  brief: AiAnalyticsBrief | null;
  generatedAt: string | null;
  onBriefGenerated: (b: AiAnalyticsBrief, ts: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ brief: AiAnalyticsBrief; generatedAt: string }>('/api/admin/ai/brief', {
        method: 'POST',
      });
      onBriefGenerated(res.brief, res.generatedAt);
      onNotify('success', 'Live Gemini AI briefing and 14-day forecast updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate AI briefing.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  const safeComplaints = Array.isArray(complaints) ? complaints : [];
  const reviewedCount = safeComplaints.filter((c) => c.ai_reviewed_by_admin === 1).length;
  const withAiCount = safeComplaints.filter((c) => Boolean(c.ai_recommended_priority)).length;
  const reviewPct = withAiCount > 0 ? Math.round((reviewedCount / withAiCount) * 100) : 100;

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">
            {tab === 'forecasts' ? UI_TEXT[lang].navAdmin.forecasts : UI_TEXT[lang].navAdmin.analytics}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            {generatedAt
              ? `Last generated from current municipal records: ${new Date(generatedAt).toLocaleString()}`
              : 'Run live Gemini analysis against current complaint records.'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGenerate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[42px] disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>{loading ? UI_TEXT[lang].admin.generatingBrief : UI_TEXT[lang].admin.generateBrief}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={handleGenerate} className="font-semibold underline text-xs shrink-0">
            {UI_TEXT[lang].retry}
          </button>
        </div>
      )}

      {/* Human Oversight & Database Grounding Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1">
            <span>Human-Reviewed AI Triage</span>
            <ShieldCheck className="w-4 h-4 text-violet-700" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">{reviewPct}%</p>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {reviewedCount} of {withAiCount} AI-triaged tickets verified by officers
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1">
            <span>Open Critical & High Backlog</span>
            <TrendingUp className="w-4 h-4 text-orange-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">
            {overview?.kpis?.criticalHighOpen ?? 0}
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">Active high-severity municipal cases</p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500 mb-1">
            <span>Resolution Completion</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold text-zinc-900 tabular-nums">
            {(overview?.kpis?.total ?? 0) > 0
              ? `${Math.round(((overview?.kpis?.resolved ?? 0) / (overview?.kpis?.total ?? 1)) * 100)}%`
              : '0%'}
          </p>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {overview?.kpis?.resolved ?? 0} resolved out of {overview?.kpis?.total ?? 0}
          </p>
        </div>
      </div>

      {!brief ? (
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-8 text-center space-y-3">
          <Cpu className="w-9 h-9 text-violet-700 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-zinc-900">
            {tab === 'forecasts' ? 'Generate 14-Day Municipal Workload Forecast' : 'Generate Live AI Operational Briefing'}
          </h2>
          <p className="text-sm text-zinc-600 max-w-lg mx-auto">
            Click the button above to send current database counts, category trends, and ward hotspots to Gemini for a bilingual briefing and 14-day crew forecast.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {tab === 'forecasts' ? (
            <section className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">14-Day Complaint Volume Forecast</h2>
                <p className="text-xs text-zinc-600 mt-1">{brief.forecastExplanation}</p>
              </div>
              <ForecastBandChart data={brief.forecast14Days} lang={lang} />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-zinc-100">
                {brief.forecast14Days.slice(0, 4).map((pt) => (
                  <div key={pt.dayOffset} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-xs">
                    <div className="font-mono font-semibold text-zinc-900">{pt.label}</div>
                    <div className="text-lg font-bold text-orange-700 tabular-nums my-0.5">
                      ~{pt.projectedVolume} reports
                    </div>
                    <div className="text-zinc-600">Focus: {pt.focusCategory}</div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
                <h2 className="text-base font-semibold text-zinc-900">
                  Executive Summary ({lang === 'ta' ? 'தமிழ் & English' : 'English & Tamil'})
                </h2>
                <p className="text-sm text-zinc-800 leading-relaxed">{brief.executiveSummaryEn}</p>
                <div className="p-3.5 rounded-lg bg-violet-50/70 border border-violet-200 text-sm text-zinc-800 leading-relaxed">
                  {brief.executiveSummaryTa}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                    Operational Bottlenecks
                  </h3>
                  <ul className="space-y-1.5 text-sm text-zinc-700 list-disc pl-5">
                    {brief.bottlenecks.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              </section>

              <section className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-5">
                <h2 className="text-base font-semibold text-zinc-900 mb-4">Category Distribution</h2>
                <CategoryBreakdownChart data={overview?.categoryCounts ?? []} lang={lang} />
              </section>
            </div>
          )}

          {/* Recommended Crew Actions */}
          <section className="bg-white border border-zinc-200 rounded-xl p-5">
            <h2 className="text-base font-semibold text-zinc-900 mb-4">Recommended Crew Dispatch Actions</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {brief.recommendedActions.map((act, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5">
                  <div className="text-xs font-semibold text-violet-800">{act.department}</div>
                  <p className="text-sm font-medium text-zinc-900">{act.action}</p>
                  <p className="text-xs text-zinc-600">{act.impact}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
