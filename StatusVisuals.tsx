import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Droplets,
  GitMerge,
  Lightbulb,
  MapPin,
  ShieldAlert,
  TrafficCone,
  Trash2,
  Trees,
  Waves,
  Wrench,
} from 'lucide-react';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../i18n/translations';
import { resolveAssetUrl } from '../lib/api';
import type { CategoryId, ComplaintPriority, ComplaintStatus, Language } from '../types';

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: CategoryId;
  className?: string;
}) {
  switch (category) {
    case 'roads':
      return <TrafficCone className={className} aria-hidden="true" />;
    case 'lighting':
      return <Lightbulb className={className} aria-hidden="true" />;
    case 'sanitation':
      return <Trash2 className={className} aria-hidden="true" />;
    case 'water':
      return <Droplets className={className} aria-hidden="true" />;
    case 'drainage':
      return <Waves className={className} aria-hidden="true" />;
    case 'parks':
      return <Trees className={className} aria-hidden="true" />;
    case 'traffic':
      return <ShieldAlert className={className} aria-hidden="true" />;
    default:
      return <MapPin className={className} aria-hidden="true" />;
  }
}

export function StatusIndicator({
  status,
  lang,
}: {
  status: ComplaintStatus;
  lang: Language;
}) {
  const label = STATUS_LABELS[lang][status] || status;
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'merged') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 whitespace-nowrap">
        <GitMerge className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function PriorityIndicator({
  priority,
  lang,
}: {
  priority: ComplaintPriority;
  lang: Language;
}) {
  const label = PRIORITY_LABELS[lang][priority] || priority;
  if (priority === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertOctagonIcon />
        <span>{label}</span>
      </span>
    );
  }
  if (priority === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (priority === 'medium') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 whitespace-nowrap">
      <span>{label}</span>
    </span>
  );
}

function AlertOctagonIcon() {
  return (
    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export function CategoryLabel({ category, lang }: { category: CategoryId; lang: Language }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
      <CategoryIcon category={category} className="w-3.5 h-3.5 text-violet-700 shrink-0" />
      <span>{CATEGORY_LABELS[lang][category] || category}</span>
    </span>
  );
}

export function ResilientImage({
  src,
  alt,
  category,
  className = 'w-full h-48 object-cover',
}: {
  src?: string | null;
  alt: string;
  category: CategoryId;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-zinc-100 text-zinc-500 border border-zinc-200 ${className}`}
        role="img"
        aria-label={alt}
      >
        <CategoryIcon category={category} className="w-8 h-8 text-violet-700/70 mb-1.5" />
        <span className="text-xs text-zinc-500 px-3 text-center">No photo attached</span>
      </div>
    );
  }

  return (
    <img
      src={resolveAssetUrl(src)}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
