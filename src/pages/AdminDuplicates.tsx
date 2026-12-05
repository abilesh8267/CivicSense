import React, { useCallback, useEffect, useState } from 'react';
import { Check, GitMerge, MapPin, Sparkles, XCircle } from 'lucide-react';
import { ResilientImage, StatusIndicator } from '../components/StatusVisuals';
import { ConfirmDialog } from '../components/ToastConfirm';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { DuplicatePair, Language } from '../types';

export function AdminDuplicates({
  lang,
  onMerged,
  onNotify,
}: {
  lang: Language;
  onMerged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [pairs, setPairs] = useState<DuplicatePair[]>([]);
  const [radiusMeters, setRadiusMeters] = useState(450);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiEvaluations, setAiEvaluations] = useState<
    Record<
      string,
      {
        similarityScore: number;
        isLikelyDuplicate: boolean;
        reasoning: string;
        recommendedAction: string;
      }
    >
  >({});
  const [analyzingKey, setAnalyzingKey] = useState<string | null>(null);
  const [confirmMerge, setConfirmMerge] = useState<{ primaryId: string; duplicateId: string } | null>(null);
  const [busyMerge, setBusyMerge] = useState(false);

  const loadDuplicates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ pairs: DuplicatePair[]; radiusMeters: number }>('/api/admin/duplicates');
      setPairs(data.pairs);
      setRadiusMeters(data.radiusMeters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan duplicate reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDuplicates();
  }, [loadDuplicates]);

  const handleAiCompare = async (pair: DuplicatePair) => {
    setAnalyzingKey(pair.pairKey);
    try {
      const res = await apiRequest<{
        analysis: {
          similarityScore: number;
          isLikelyDuplicate: boolean;
          reasoning: string;
          recommendedAction: string;
        };
      }>('/api/admin/duplicates/analyze', {
        method: 'POST',
        body: JSON.stringify({
          primaryId: pair.primary.id,
          candidateId: pair.candidate.id,
        }),
      });
      setAiEvaluations((prev) => ({ ...prev, [pair.pairKey]: res.analysis }));
      onNotify('info', `AI similarity score: ${Math.round(res.analysis.similarityScore * 100)}%`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI comparison failed.');
    } finally {
      setAnalyzingKey(null);
    }
  };

  const handleConfirmMerge = async () => {
    if (!confirmMerge) return;
    setBusyMerge(true);
    try {
      await apiRequest('/api/admin/duplicates/merge', {
        method: 'POST',
        body: JSON.stringify(confirmMerge),
      });
      onNotify('success', `Merged ${confirmMerge.duplicateId} into ${confirmMerge.primaryId}.`);
      setConfirmMerge(null);
      await loadDuplicates();
      await onMerged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to merge reports.');
    } finally {
      setBusyMerge(false);
    }
  };

  const handleDismiss = async (pair: DuplicatePair) => {
    try {
      await apiRequest('/api/admin/duplicates/dismiss', {
        method: 'POST',
        body: JSON.stringify({
          primaryId: pair.primary.id,
          candidateId: pair.candidate.id,
        }),
      });
      setPairs((prev) => prev.filter((p) => p.pairKey !== pair.pairKey));
      onNotify('info', 'Marked as distinct civic incidents.');
      await onMerged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not dismiss pair.');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{UI_TEXT[lang].navAdmin.duplicates}</h1>
        <p className="text-xs text-zinc-500 mt-1 tabular-nums">
          Scanning open same-category reports within {radiusMeters}m proximity. Officers verify before merging.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void loadDuplicates()} className="font-semibold underline">
            {UI_TEXT[lang].retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-44 bg-zinc-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : pairs.length === 0 ? (
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-10 text-center">
          <Check className="w-8 h-8 text-emerald-600 mx-auto mb-2" aria-hidden="true" />
          <h2 className="text-base font-semibold text-zinc-900 mb-1">No unresolved duplicate pairs</h2>
          <p className="text-sm text-zinc-600">
            All nearby open complaints have been verified or are distinct incidents.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {pairs.map((pair) => {
            const aiEval = aiEvaluations[pair.pairKey];
            return (
              <article key={pair.pairKey} className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                    <span className="font-semibold text-zinc-900">
                      {CATEGORY_LABELS[lang][pair.primary.category]}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-orange-700 font-semibold">
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      {pair.distanceMeters}m apart
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      Spatial match: {Math.round(pair.estimatedScore * 100)}%
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={analyzingKey === pair.pairKey}
                    onClick={() => void handleAiCompare(pair)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg min-h-[34px] disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {analyzingKey === pair.pairKey ? 'Comparing with Gemini...' : 'Verify Similarity with AI'}
                    </span>
                  </button>
                </div>

                {aiEval && (
                  <div className="p-3.5 rounded-xl bg-violet-50/70 border border-violet-200 text-xs text-zinc-800 space-y-1">
                    <div className="font-semibold text-violet-900">
                      Gemini Similarity Assessment: {Math.round(aiEval.similarityScore * 100)}% ·{' '}
                      {aiEval.isLikelyDuplicate ? 'Likely Same Incident' : 'Possibly Distinct'}
                    </div>
                    <p>{aiEval.reasoning}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'Primary Ticket (Older)', item: pair.primary },
                    { label: 'Candidate Duplicate (Newer)', item: pair.candidate },
                  ].map(({ label, item }) => (
                    <div key={item.id} className="border border-zinc-200 rounded-xl p-4 bg-zinc-50/50 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-500">{label}</span>
                        <StatusIndicator status={item.status} lang={lang} />
                      </div>
                      <div className="flex gap-3">
                        {item.image_url && (
                          <ResilientImage
                            src={item.image_url}
                            alt={item.title}
                            category={item.category}
                            className="w-20 h-16 rounded-lg object-cover shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-semibold text-zinc-900">{item.id}</div>
                          <h3 className="text-sm font-semibold text-zinc-900 leading-snug">{item.title}</h3>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-600 leading-relaxed">{item.description}</p>
                      <p className="text-xs text-zinc-500">{item.address}</p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleDismiss(pair)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg min-h-[38px]"
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Mark as Distinct</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmMerge({
                        primaryId: pair.primary.id,
                        duplicateId: pair.candidate.id,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg min-h-[38px]"
                  >
                    <GitMerge className="w-4 h-4" aria-hidden="true" />
                    <span>Merge {pair.candidate.id} into {pair.primary.id}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmMerge)}
        title="Confirm Duplicate Merge"
        description={
          confirmMerge
            ? `Merge ${confirmMerge.duplicateId} into primary ticket ${confirmMerge.primaryId}? Both timelines will record the link and duplicate field dispatch will be avoided.`
            : ''
        }
        confirmLabel="Confirm Merge"
        cancelLabel={UI_TEXT[lang].cancel}
        busy={busyMerge}
        onConfirm={() => void handleConfirmMerge()}
        onCancel={() => setConfirmMerge(null)}
      />
    </div>
  );
}
