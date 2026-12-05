export type Language = 'en' | 'ta';

export type CategoryId =
  | 'roads'
  | 'lighting'
  | 'sanitation'
  | 'water'
  | 'drainage'
  | 'parks'
  | 'traffic'
  | 'other';

export type ComplaintStatus = 'pending' | 'in_progress' | 'resolved' | 'merged';
export type ComplaintPriority = 'low' | 'medium' | 'high' | 'critical';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  ward: string;
  role: 'citizen' | 'admin';
  preferred_lang: Language;
}

export interface ComplaintEvent {
  id: string;
  complaint_id: string;
  status: ComplaintStatus;
  note: string;
  actor_name: string;
  actor_role: string;
  created_at: string;
}

export interface Complaint {
  id: string;
  reporter_name: string;
  reporter_contact?: string;
  category: CategoryId;
  title: string;
  description: string;
  image_url: string;
  latitude: number | null;
  longitude: number | null;
  address: string;
  ward: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  ai_recommended_priority: ComplaintPriority | null;
  ai_summary: string | null;
  ai_department: string | null;
  ai_reasoning: string | null;
  ai_confidence: number | null;
  ai_reviewed_by_admin: number;
  duplicate_of_id: string | null;
  duplicate_score: number | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
  events?: ComplaintEvent[];
}

export interface AdminOverview {
  kpis: {
    total: number;
    pending: number;
    inProgress: number;
    resolved: number;
    merged: number;
    criticalHighOpen: number;
    unreviewedAi: number;
    duplicatePairs: number;
    liveCount: number;
    demoCount: number;
  };
  categoryCounts: Array<{ category: CategoryId; count: number; openCount: number }>;
  wardCounts: Array<{
    ward: string;
    count: number;
    openCount: number;
    avgLat: number | null;
    avgLng: number | null;
  }>;
  dailyTrend: Array<{ date: string; label: string; submitted: number; resolved: number }>;
}

export interface DuplicatePair {
  pairKey: string;
  distanceMeters: number;
  estimatedScore: number;
  primary: Complaint;
  candidate: Complaint;
}

export interface AiAnalyticsBrief {
  executiveSummaryEn: string;
  executiveSummaryTa: string;
  bottlenecks: string[];
  recommendedActions: Array<{ department: string; action: string; impact: string }>;
  forecast14Days: Array<{
    dayOffset: number;
    label: string;
    projectedVolume: number;
    lowerBound: number;
    upperBound: number;
    focusCategory: string;
  }>;
  forecastExplanation: string;
}

export interface PublicConfig {
  municipalityName: string;
  mapsApiKey: string;
  mapsConfigured: boolean;
  geminiConfigured: boolean;
  showDemoRecords: boolean;
}

export const CHENNAI_WARDS = [
  'Anna Nagar (Ward 102)',
  'Adyar (Ward 173)',
  'T. Nagar (Ward 136)',
  'Mylapore (Ward 124)',
  'Velachery (Ward 178)',
  'Tambaram (Ward 165)',
  'Kodambakkam (Ward 133)',
  'Guindy (Ward 170)',
] as const;

export const DEFAULT_CENTER = { lat: 13.0475, lng: 80.2376 };
