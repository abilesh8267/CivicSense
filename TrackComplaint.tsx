import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, MapPin, Search, ShieldCheck } from 'lucide-react';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { Complaint, ComplaintEvent, Language } from '../types';
import { PriorityIndicator, ResilientImage, StatusIndicator } from '../components/StatusVisuals';

const SAMPLE_IDS = ['CS-2026-1001', 'CS-2026-1003', 'CS-2026-1004', 'CS-2026-1005'];

export function TrackComplaint({
  lang,
  initialTrackingId,
}: {
  lang: Language;
  initialTrackingId?: string;
}) {
  const t = UI_TEXT[lang].track;
  const [inputId, setInputId] = useState(initialTrackingId || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ complaint: Complaint; events: ComplaintEvent[] } | null>(null);

  const performLookup = async (idToFind: string) => {
    const clean = idToFind.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ complaint: Complaint; events: ComplaintEvent[] }>(
        `/api/complaints/track/${encodeURIComponent(clean)}`
      );
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Unable to find tracking ID.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTrackingId) {
      setInputId(initialTrackingId);
      void performLookup(initialTrackingId);
    }
  }, [initialTrackingId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(inputId);
  };

  return (
    <div className="max-w-3xl mx-auto pb-12 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 mb-2">{t.title}</h1>
        <p className="text-sm text-zinc-600">{t.subtitle}</p>
      </div>

      {/* Search Form */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor="track-id-input" className="block text-sm font-medium text-zinc-800">
            {t.inputLabel}
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="track-id-input"
                type="text"
                value={inputId}
                onChange={(e) => setInputId(e.target.value)}
                placeholder={t.placeholder}
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono uppercase bg-white border border-zinc-300 rounded-xl focus:border-violet-700 min-h-[44px]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl transition-colors min-h-[44px] disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? UI_TEXT[lang].loading : t.searchBtn}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="text-zinc-500">{t.quickSamples}</span>
          {SAMPLE_IDS.map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => {
                setInputId(sid);
                void performLookup(sid);
              }}
              className="px-2.5 py-1 font-mono font-medium text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-md transition-colors"
            >
              {sid}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-medium">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void performLookup(inputId)}
            className="text-xs font-semibold text-red-800 underline"
          >
            {UI_TEXT[lang].retry}
          </button>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-8 text-center">
          <Clock className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h2 className="text-base font-semibold text-zinc-900 mb-1">{t.emptyTitle}</h2>
          <p className="text-sm text-zinc-600 max-w-md mx-auto">{t.emptyDesc}</p>
        </div>
      )}

      {result && (
        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-5 sm:p-7 border-b border-zinc-200">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2 text-xs text-zinc-500 flex-wrap">
                <span className="font-mono font-semibold text-zinc-900 text-sm">{result.complaint.id}</span>
                <span aria-hidden="true">·</span>
                <span>{CATEGORY_LABELS[lang][result.complaint.category]}</span>
                {result.complaint.is_demo === 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-orange-700 font-medium">{UI_TEXT[lang].demoLabel}</span>
                  </>
                )}
              </div>
              <StatusIndicator status={result.complaint.status} lang={lang} />
            </div>

            <h2 className="text-xl font-bold text-zinc-900 mb-2">{result.complaint.title}</h2>
            <p className="text-sm text-zinc-600 leading-relaxed mb-5">{result.complaint.description}</p>

            {result.complaint.image_url && (
              <div className="mb-5 rounded-xl overflow-hidden border border-zinc-200 max-w-md">
                <ResilientImage
                  src={result.complaint.image_url}
                  alt={result.complaint.title}
                  category={result.complaint.category}
                  className="w-full h-52 object-cover"
                />
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-zinc-100 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">{t.wardLabel}</dt>
                <dd className="font-medium text-zinc-900 mt-0.5">{result.complaint.ward}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t.departmentLabel}</dt>
                <dd className="font-medium text-zinc-900 mt-0.5">
                  {result.complaint.ai_department || 'Municipal Operations'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t.locationLabel}</dt>
                <dd className="font-medium text-zinc-900 mt-0.5 flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{result.complaint.address}</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">{t.priorityLabel}</dt>
                <dd className="mt-0.5 flex flex-col gap-1">
                  <PriorityIndicator priority={result.complaint.priority} lang={lang} />
                  <span className="text-xs text-zinc-500 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
                    {result.complaint.ai_reviewed_by_admin === 1 ? t.aiReviewVerified : t.aiReviewPending}
                  </span>
                </dd>
              </div>
            </dl>
          </div>

          {/* Timeline */}
          <div className="p-5 sm:p-7 bg-zinc-50/70">
            <h3 className="text-sm font-semibold text-zinc-900 mb-4">{t.timelineTitle}</h3>
            <ol className="space-y-4">
              {result.events.map((ev, idx) => (
                <li key={ev.id} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        ev.status === 'resolved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-violet-100 text-violet-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                    {idx < result.events.length - 1 && <div className="w-px flex-1 bg-zinc-200 my-1" />}
                  </div>
                  <div className="pb-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mb-0.5">
                      <StatusIndicator status={ev.status} lang={lang} />
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.actor_name}</span>
                    </div>
                    <p className="text-sm text-zinc-800">{ev.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
