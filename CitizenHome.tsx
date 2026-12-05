import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Clock, FileCheck2, Search, ShieldCheck, Wrench } from 'lucide-react';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import type { Complaint, Language } from '../types';
import { ResilientImage, StatusIndicator } from '../components/StatusVisuals';

const DEFAULT_PUBLIC_STATS = {
  total: 0,
  pending: 0,
  inProgress: 0,
  resolved: 0,
  liveCount: 0,
  demoCount: 0,
};

export function CitizenHome({
  lang,
  complaints,
  stats,
  loading,
  error,
  onRetry,
  onNavigate,
  onTrackId,
}: {
  lang: Language;
  complaints?: Complaint[];
  stats?: Partial<typeof DEFAULT_PUBLIC_STATS> | null;
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  onNavigate: (page: 'home' | 'report' | 'my-complaints' | 'track' | 'profile' | 'help') => void;
  onTrackId: (id: string) => void;
}) {
  const t = UI_TEXT[lang].home;
  const [quickId, setQuickId] = useState('');
  const safeStats = {
    ...DEFAULT_PUBLIC_STATS,
    ...(stats ?? {}),
  };
  const safeComplaints = Array.isArray(complaints) ? complaints : [];

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickId.trim()) {
      onTrackId(quickId.trim().toUpperCase());
    }
  };

  return (
    <div className="space-y-14 pb-12">
      {/* Hero Section */}
      <section className="pt-4 sm:pt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-wide text-violet-700 mb-3">{t.eyebrow}</p>
            <h1
              className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-zinc-900 leading-[1.12] mb-4"
              style={{ textWrap: 'balance' }}
            >
              {t.headline}
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 leading-relaxed max-w-2xl mb-7">
              {t.subheadline}
            </p>

            <div className="flex flex-wrap items-center gap-3 mb-7">
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[46px] shadow-xs whitespace-nowrap"
              >
                <span>{t.primaryCta}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('track')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors min-h-[46px] whitespace-nowrap"
              >
                <span>{t.secondaryCta}</span>
              </button>
            </div>

            {/* Quick Tracking ID Search */}
            <form onSubmit={handleQuickTrack} className="max-w-lg">
              <label htmlFor="home-quick-track" className="sr-only">
                {t.trackPlaceholder}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="home-quick-track"
                    type="text"
                    value={quickId}
                    onChange={(e) => setQuickId(e.target.value)}
                    placeholder={t.trackPlaceholder}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-xl focus:border-violet-700 min-h-[44px]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 text-sm font-medium text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl transition-colors min-h-[44px] whitespace-nowrap shrink-0"
                >
                  {t.trackButton}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100 h-64 sm:h-80 lg:h-full min-h-[260px]">
              <img
                src="/src/assets/images/hero_civic_streetscape_1795967212962.jpg"
                alt={
                  lang === 'ta'
                    ? 'தூய்மையான மற்றும் பாதுகாப்பான நகராட்சிச் சாலை'
                    : 'Clean, well-maintained municipal avenue with sidewalks and street lighting'
                }
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Municipal Snapshot Strip */}
      <section aria-labelledby="snapshot-heading">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-4">
          <div>
            <h2 id="snapshot-heading" className="text-lg font-semibold text-zinc-900">
              {t.snapshotTitle}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {t.snapshotNote} ({safeStats.liveCount} {UI_TEXT[lang].liveLabel} · {safeStats.demoCount} {UI_TEXT[lang].demoLabel})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
              <span>{t.statTotal}</span>
              <FileCheck2 className="w-4 h-4 text-violet-700" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {loading ? '—' : safeStats.total}
            </p>
          </div>
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
              <span>{t.statPending}</span>
              <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {loading ? '—' : safeStats.pending}
            </p>
          </div>
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
              <span>{t.statProgress}</span>
              <Wrench className="w-4 h-4 text-violet-700" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {loading ? '—' : safeStats.inProgress}
            </p>
          </div>
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
              <span>{t.statResolved}</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-zinc-900 tabular-nums">
              {loading ? '—' : safeStats.resolved}
            </p>
          </div>
        </div>
      </section>

      {/* 3-Step Guide */}
      <section aria-labelledby="how-heading" className="border-t border-zinc-200 pt-10">
        <h2 id="how-heading" className="text-xl sm:text-2xl font-bold text-zinc-900 mb-6">
          {t.howTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-zinc-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-zinc-900 mb-2">{t.step1Title}</h3>
            <p className="text-sm text-zinc-600 leading-relaxed">{t.step1Desc}</p>
          </div>
          <div className="bg-white border border-zinc-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-zinc-900 mb-2">{t.step2Title}</h3>
            <p className="text-sm text-zinc-600 leading-relaxed">{t.step2Desc}</p>
          </div>
          <div className="bg-white border border-zinc-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-zinc-900 mb-2">{t.step3Title}</h3>
            <p className="text-sm text-zinc-600 leading-relaxed">{t.step3Desc}</p>
          </div>
        </div>
      </section>

      {/* Recent Community Reports */}
      <section aria-labelledby="recent-heading" className="border-t border-zinc-200 pt-10">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h2 id="recent-heading" className="text-xl sm:text-2xl font-bold text-zinc-900">
            {t.recentTitle}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="text-sm font-medium text-violet-700 hover:text-violet-900 hover:underline whitespace-nowrap"
          >
            {t.viewAllTrack}
          </button>
        </div>

        {error && safeComplaints.length === 0 ? (
          <div
            role="alert"
            className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-3.5 py-2 text-xs font-semibold text-red-900 bg-white border border-red-200 hover:bg-red-100 rounded-lg self-start sm:self-auto"
              >
                {UI_TEXT[lang].retry}
              </button>
            )}
          </div>
        ) : loading && safeComplaints.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-72 bg-zinc-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : safeComplaints.length === 0 ? (
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-8 text-center">
            <p className="text-sm text-zinc-600">
              {lang === 'ta'
                ? 'தற்போது பொதுப் புகார்கள் எதுவும் பதிவாகவில்லை.'
                : 'No community reports are currently listed.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {safeComplaints.slice(0, 6).map((c) => (
              <article
                key={c.id}
                className="bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col hover:border-zinc-300 transition-colors"
              >
                <ResilientImage
                  src={c.image_url}
                  alt={`${CATEGORY_LABELS[lang][c.category]} — ${c.title}`}
                  category={c.category}
                  className="w-full h-44 object-cover"
                />
                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-center gap-2 text-xs text-zinc-500 mb-1.5 flex-wrap">
                    <span className="font-mono font-medium text-zinc-700">{c.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_LABELS[lang][c.category]}</span>
                    {c.is_demo === 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-orange-700 font-medium">{UI_TEXT[lang].demoLabel}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-zinc-900 leading-snug mb-2 line-clamp-2">
                    {c.title}
                  </h3>
                  <p className="text-xs text-zinc-600 mb-4 line-clamp-2 flex-1">{c.ward}</p>
                  <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
                    <StatusIndicator status={c.status} lang={lang} />
                    <button
                      type="button"
                      onClick={() => onTrackId(c.id)}
                      className="text-xs font-semibold text-violet-700 hover:text-violet-900 hover:underline py-1"
                    >
                      {UI_TEXT[lang].home.trackButton}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Trust & Transparency Callout */}
      <section className="bg-violet-50/70 border border-violet-200/80 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2.5 text-violet-800 font-semibold text-sm mb-2">
            <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t.trustBannerTitle}</span>
          </div>
          <p className="text-sm text-zinc-700 leading-relaxed">{t.trustBannerBody}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('help')}
          className="px-5 py-2.5 text-sm font-semibold text-violet-800 bg-white border border-violet-200 hover:bg-violet-50 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start md:self-center min-h-[42px]"
        >
          {t.learnTransparency}
        </button>
      </section>
    </div>
  );
}
