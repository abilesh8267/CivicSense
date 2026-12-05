import React, { useState } from 'react';
import { MapPin } from 'lucide-react';
import { AdminHotspotMap } from '../components/MapsWidget';
import { CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import type { AdminOverview, CategoryId, Complaint, ComplaintStatus, Language } from '../types';

export function AdminHotspotMapPage({
  lang,
  mapsApiKey,
  complaints,
  overview,
  onInspectComplaint,
}: {
  lang: Language;
  mapsApiKey: string;
  complaints: Complaint[];
  overview: AdminOverview | null;
  onInspectComplaint: (c: Complaint) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryId>('all');
  const [focusCenter, setFocusCenter] = useState<{ lat: number; lng: number } | null>(null);

  const safeComplaints = Array.isArray(complaints) ? complaints : [];
  const filtered = safeComplaints.filter((c) => {
    if (c.status === 'merged') return false;
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
    return true;
  });

  const wards = Array.isArray(overview?.wardCounts) ? overview.wardCounts : [];

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">{UI_TEXT[lang].navAdmin.map}</h1>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            Showing {filtered.filter((c) => c.latitude !== null).length} geotagged complaints · Orange circles indicate multi-issue hotspots
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter map by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ComplaintStatus)}
            className="px-3 py-2 text-xs font-medium border border-zinc-300 rounded-lg bg-white min-h-[38px]"
          >
            <option value="all">All Active & Resolved</option>
            <option value="pending">Pending Only</option>
            <option value="in_progress">In Progress Only</option>
            <option value="resolved">Resolved Only</option>
          </select>
          <select
            aria-label="Filter map by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | CategoryId)}
            className="px-3 py-2 text-xs font-medium border border-zinc-300 rounded-lg bg-white min-h-[38px]"
          >
            <option value="all">All Categories</option>
            {(Object.keys(CATEGORY_LABELS[lang]) as CategoryId[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[lang][cat]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-3">
          <AdminHotspotMap
            apiKey={mapsApiKey}
            lang={lang}
            complaints={filtered}
            wards={wards}
            focusCenter={focusCenter}
            onInspectComplaint={onInspectComplaint}
          />
          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600 px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600 inline-block" /> High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-700 inline-block" /> Standard Open
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Resolved
            </span>
          </div>
        </div>

        <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl p-4 h-fit">
          <h2 className="text-sm font-semibold text-zinc-900 mb-3">Ward Hotspot Zones</h2>
          <div className="divide-y divide-zinc-100">
            {wards.map((w) => (
              <button
                key={w.ward}
                type="button"
                onClick={() => {
                  if (w.avgLat !== null && w.avgLng !== null) {
                    setFocusCenter({ lat: w.avgLat, lng: w.avgLng });
                  }
                }}
                className="w-full text-left py-2.5 px-2 -mx-2 rounded-lg hover:bg-violet-50/70 transition-colors flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <MapPin
                    className={`w-4 h-4 shrink-0 ${w.openCount >= 2 ? 'text-orange-600' : 'text-violet-700'}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-zinc-900 truncate">{w.ward}</span>
                </div>
                <span className="font-mono tabular-nums text-xs text-zinc-600 shrink-0">
                  {w.openCount} open / {w.count}
                </span>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
