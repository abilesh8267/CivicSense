import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import type { Language } from '../types';

export function AdminSettings({
  lang,
  onSaved,
  onNotify,
}: {
  lang: Language;
  onSaved: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [settings, setSettings] = useState<Record<string, string>>({
    municipality_name: 'Greater Civic Municipal Corporation',
    auto_ai_triage: 'true',
    duplicate_radius_meters: '450',
    sla_critical_hours: '12',
    sla_high_hours: '24',
    sla_medium_hours: '72',
    sla_low_hours: '120',
    show_demo_records: 'true',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ settings: Record<string, string> }>('/api/admin/settings')
      .then((res) => setSettings((prev) => ({ ...prev, ...res.settings })))
      .catch((err) => onNotify('error', err instanceof Error ? err.message : 'Unable to load settings.'))
      .finally(() => setLoading(false));
  }, [onNotify]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: Record<string, string> }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setSettings(res.settings);
      await onSaved();
      onNotify('success', 'Municipal settings saved to database.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-64 bg-zinc-100 rounded-xl animate-pulse" />;
  }

  return (
    <div className="max-w-2xl space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{UI_TEXT[lang].navAdmin.settings}</h1>
        <p className="text-xs text-zinc-500 mt-1">
          Configure triage thresholds, duplicate detection radius, SLA targets, and demonstration record visibility.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5">
        <div>
          <label htmlFor="set-muni" className="block text-sm font-medium text-zinc-800 mb-1.5">
            Municipality Display Name
          </label>
          <input
            id="set-muni"
            type="text"
            value={settings.municipality_name}
            onChange={(e) => setSettings((s) => ({ ...s, municipality_name: e.target.value }))}
            className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-radius" className="block text-sm font-medium text-zinc-800 mb-1.5">
              Duplicate Detection Radius (meters)
            </label>
            <input
              id="set-radius"
              type="number"
              min={50}
              max={5000}
              value={settings.duplicate_radius_meters}
              onChange={(e) => setSettings((s) => ({ ...s, duplicate_radius_meters: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg min-h-[44px]"
            />
          </div>
          <div>
            <label htmlFor="set-sla-crit" className="block text-sm font-medium text-zinc-800 mb-1.5">
              Critical SLA Target (hours)
            </label>
            <input
              id="set-sla-crit"
              type="number"
              min={1}
              max={168}
              value={settings.sla_critical_hours}
              onChange={(e) => setSettings((s) => ({ ...s, sla_critical_hours: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg min-h-[44px]"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-zinc-100">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.auto_ai_triage === 'true'}
              onChange={(e) => setSettings((s) => ({ ...s, auto_ai_triage: String(e.target.checked) }))}
              className="mt-1 w-4 h-4 accent-violet-700"
            />
            <span>
              <span className="block text-sm font-medium text-zinc-900">
                Run preliminary AI triage on citizen submission
              </span>
              <span className="block text-xs text-zinc-500">
                Suggests priority and division automatically; officers still verify every recommendation.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.show_demo_records === 'true'}
              onChange={(e) => setSettings((s) => ({ ...s, show_demo_records: String(e.target.checked) }))}
              className="mt-1 w-4 h-4 accent-violet-700"
            />
            <span>
              <span className="block text-sm font-medium text-zinc-900">
                Include labeled demonstration records in public feed & overview
              </span>
              <span className="block text-xs text-zinc-500">
                Uncheck to show only live citizen submissions across dashboards.
              </span>
            </span>
          </label>
        </div>

        <div className="pt-3 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? UI_TEXT[lang].loading : UI_TEXT[lang].save}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
