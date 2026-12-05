import React, { useState } from 'react';
import { CATEGORY_LABELS } from '../i18n/translations';
import type { CategoryId, Language } from '../types';

export function CategoryBreakdownChart({
  data,
  lang,
  onSelectCategory,
}: {
  data: Array<{ category: CategoryId; count: number; openCount: number }>;
  lang: Language;
  onSelectCategory?: (category: CategoryId) => void;
}) {
  const [hovered, setHovered] = useState<CategoryId | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));

  if (data.length === 0) {
    return (
      <p className="text-sm text-zinc-500 py-8 text-center">
        {lang === 'ta' ? 'பகுப்பாய்விற்கு புகார்கள் இல்லை.' : 'No complaint records available yet.'}
      </p>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Category distribution">
      {data.map((item) => {
        const totalPct = Math.round((item.count / max) * 100);
        const openPct = Math.round((item.openCount / max) * 100);
        const isActive = hovered === item.category;
        return (
          <button
            key={item.category}
            type="button"
            onClick={() => onSelectCategory?.(item.category)}
            onMouseEnter={() => setHovered(item.category)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(item.category)}
            onBlur={() => setHovered(null)}
            className={`w-full text-left p-2 -mx-2 rounded-lg transition-colors ${
              isActive ? 'bg-violet-50/70' : 'hover:bg-zinc-50'
            }`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
              <span className="font-medium text-zinc-800 truncate">
                {CATEGORY_LABELS[lang][item.category] || item.category}
              </span>
              <span className="font-mono tabular-nums text-zinc-600 shrink-0">
                {item.openCount} open / {item.count} total
              </span>
            </div>
            <div className="h-2.5 w-full bg-zinc-100 rounded-full overflow-hidden relative">
              <div
                className="h-full bg-violet-200 rounded-full transition-all duration-200"
                style={{ width: `${totalPct}%` }}
              />
              <div
                className="h-full bg-violet-700 rounded-full absolute top-0 left-0 transition-all duration-200"
                style={{ width: `${openPct}%` }}
              />
            </div>
          </button>
        );
      })}
      <div className="flex items-center gap-4 pt-2 text-xs text-zinc-500 border-t border-zinc-100">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-violet-700 inline-block" />
          {lang === 'ta' ? 'திறந்த புகார்கள்' : 'Open'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-violet-200 inline-block" />
          {lang === 'ta' ? 'மொத்த புகார்கள்' : 'Total Logged'}
        </span>
      </div>
    </div>
  );
}

export function TrendAreaChart({
  data,
  lang,
}: {
  data: Array<{ date: string; label: string; submitted: number; resolved: number }>;
  lang: Language;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  if (data.length === 0) return null;

  const width = 640;
  const height = 210;
  const padL = 32;
  const padR = 14;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(3, ...data.map((d) => Math.max(d.submitted, d.resolved)));
  const xFor = (i: number) => padL + (i / Math.max(1, data.length - 1)) * plotW;
  const yFor = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const submittedPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.submitted).toFixed(1)}`)
    .join(' ');
  const resolvedPath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.resolved).toFixed(1)}`)
    .join(' ');
  const areaPath = `${submittedPath} L ${xFor(data.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const active = activeIndex !== null ? data[activeIndex] : data[data.length - 1];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-zinc-700 font-medium">
            <span className="w-3 h-0.5 bg-violet-700 inline-block" />
            {lang === 'ta' ? 'புதிய புகார்கள்' : 'Submitted'}
          </span>
          <span className="inline-flex items-center gap-1.5 text-zinc-700 font-medium">
            <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
            {lang === 'ta' ? 'தீர்க்கப்பட்டவை' : 'Resolved'}
          </span>
        </div>
        {active && (
          <div className="font-mono tabular-nums text-zinc-600">
            {active.label}: {active.submitted} {lang === 'ta' ? 'புதிய' : 'in'} · {active.resolved}{' '}
            {lang === 'ta' ? 'தீர்வு' : 'resolved'}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="14-day complaint submission and resolution trend"
      >
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH * (1 - ratio);
          const val = Math.round(maxVal * ratio);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e4e4e7" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-zinc-400 text-[10px] font-mono">
                {val}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="#7c3aed" fillOpacity="0.08" />
        <path d={submittedPath} fill="none" stroke="#5b21b6" strokeWidth="2.2" strokeLinecap="round" />
        <path d={resolvedPath} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />

        {data.map((d, i) => {
          const cx = xFor(i);
          const isFocus = activeIndex === i;
          return (
            <g key={d.date}>
              {(i % 3 === 0 || i === data.length - 1) && (
                <text x={cx} y={height - 6} textAnchor="middle" className="fill-zinc-500 text-[10px]">
                  {d.label}
                </text>
              )}
              <circle
                cx={cx}
                cy={yFor(d.submitted)}
                r={isFocus ? 5 : 3}
                fill="#5b21b6"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle
                cx={cx}
                cy={yFor(d.resolved)}
                r={isFocus ? 4.5 : 2.5}
                fill="#059669"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <rect
                x={cx - plotW / (data.length * 2)}
                y={padT}
                width={plotW / data.length}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                tabIndex={0}
                aria-label={`${d.label}: ${d.submitted} submitted, ${d.resolved} resolved`}
                onMouseEnter={() => setActiveIndex(i)}
                onFocus={() => setActiveIndex(i)}
                onMouseLeave={() => setActiveIndex(null)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ForecastBandChart({
  data,
  lang,
}: {
  data: Array<{
    dayOffset: number;
    label: string;
    projectedVolume: number;
    lowerBound: number;
    upperBound: number;
    focusCategory: string;
  }>;
  lang: Language;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (data.length === 0) return null;

  const width = 640;
  const height = 220;
  const padL = 36;
  const padR = 18;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(4, ...data.map((d) => d.upperBound));
  const xFor = (i: number) => padL + (i / Math.max(1, data.length - 1)) * plotW;
  const yFor = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.projectedVolume).toFixed(1)}`)
    .join(' ');
  const bandPath = [
    ...data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.upperBound).toFixed(1)}`),
    ...[...data].reverse().map((d, revI) => {
      const i = data.length - 1 - revI;
      return `L ${xFor(i).toFixed(1)} ${yFor(d.lowerBound).toFixed(1)}`;
    }),
    'Z',
  ].join(' ');

  const active = hoveredIdx !== null ? data[hoveredIdx] : data[0];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
            <span className="w-3 h-0.5 bg-orange-600 inline-block" />
            {lang === 'ta' ? 'எதிர்பார்க்கப்படும் புகார்கள்' : 'Projected Volume'}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
            <span className="w-3 h-2.5 bg-orange-100 border border-orange-300 inline-block rounded-xs" />
            {lang === 'ta' ? 'நம்பிக்கை வரம்பு' : 'Confidence Range'}
          </span>
        </div>
        {active && (
          <div className="font-mono tabular-nums text-zinc-700">
            {active.label}: ~{active.projectedVolume} ({active.lowerBound}–{active.upperBound}) · {active.focusCategory}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" role="img" aria-label="14-day AI forecast chart">
        {[0, 0.5, 1].map((r, i) => {
          const y = padT + plotH * (1 - r);
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e4e4e7" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-zinc-400 text-[10px] font-mono">
                {Math.round(maxVal * r)}
              </text>
            </g>
          );
        })}

        <path d={bandPath} fill="#ea580c" fillOpacity="0.14" />
        <path d={linePath} fill="none" stroke="#ea580c" strokeWidth="2.5" strokeLinecap="round" />

        {data.map((d, i) => {
          const cx = xFor(i);
          const cy = yFor(d.projectedVolume);
          return (
            <g key={d.dayOffset}>
              <text x={cx} y={height - 8} textAnchor="middle" className="fill-zinc-500 text-[10px]">
                {d.label}
              </text>
              <circle
                cx={cx}
                cy={cy}
                r={hoveredIdx === i ? 5.5 : 3.5}
                fill="#ea580c"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <rect
                x={cx - 24}
                y={padT}
                width={48}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                tabIndex={0}
                onMouseEnter={() => setHoveredIdx(i)}
                onFocus={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
