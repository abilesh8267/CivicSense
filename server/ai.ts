import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAiError(err: unknown): Error & { statusCode?: number } {
  const raw = err instanceof Error ? err.message : String(err ?? 'AI service error');
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    const clean = new Error('AI triage service is temporarily busy. Please try again in a moment.');
    (clean as Error & { statusCode?: number }).statusCode = 503;
    return clean;
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('quota')) {
    const clean = new Error('AI request limit reached temporarily. Please try again shortly.');
    (clean as Error & { statusCode?: number }).statusCode = 429;
    return clean;
  }
  if (raw.includes('GEMINI_API_KEY')) {
    const clean = new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
    (clean as Error & { statusCode?: number }).statusCode = 503;
    return clean;
  }
  const clean = new Error('Unable to complete AI analysis right now. Please retry.');
  (clean as Error & { statusCode?: number }).statusCode = 502;
  return clean;
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
      await new Promise((r) => setTimeout(r, 700));
      try {
        return await fn();
      } catch (retryErr) {
        throw formatAiError(retryErr);
      }
    }
    throw formatAiError(err);
  }
}

export interface ComplaintAnalysisInput {
  title: string;
  description: string;
  category: string;
  ward: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface ComplaintAnalysisResult {
  recommendedCategory: string;
  recommendedPriority: 'low' | 'medium' | 'high' | 'critical';
  suggestedDepartment: string;
  summary: string;
  reasoning: string;
  safetyFlag: boolean;
  confidence: number;
}

export async function analyzeComplaintWithAI(input: ComplaintAnalysisInput): Promise<ComplaintAnalysisResult> {
  const ai = getAiClient();

  const promptText = [
    'Analyze this municipal civic complaint and return structured triage recommendations.',
    `Citizen-selected category: ${input.category}`,
    `Ward: ${input.ward}`,
    `Title: ${input.title}`,
    `Description: ${input.description}`,
    'Categories must be one of: roads, lighting, sanitation, water, drainage, parks, traffic, other.',
    'Priorities: critical (immediate safety/health/school hazard or major infrastructure break), high (significant disruption or safety risk), medium (standard maintenance issue), low (minor cosmetic/non-urgent issue).',
    'Provide a concise 1-2 sentence triage summary, transparent reasoning explaining why this priority was recommended (knowing a human administrator will review it), and whether there is an immediate public safety flag.',
  ].join('\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.imageBase64 && input.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.imageMimeType,
        data: input.imageBase64,
      },
    });
  }
  parts.push({ text: promptText });

  const response = await withTransientRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction:
          'You are a civic infrastructure triage assistant supporting municipal officers. Never fabricate facts not present in the complaint or photo. Keep reasoning objective and transparent.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendedCategory: { type: Type.STRING },
            recommendedPriority: { type: Type.STRING },
            suggestedDepartment: { type: Type.STRING },
            summary: { type: Type.STRING },
            reasoning: { type: Type.STRING },
            safetyFlag: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
          },
          required: [
            'recommendedCategory',
            'recommendedPriority',
            'suggestedDepartment',
            'summary',
            'reasoning',
            'safetyFlag',
            'confidence',
          ],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<ComplaintAnalysisResult>;
  const allowedCategories = ['roads', 'lighting', 'sanitation', 'water', 'drainage', 'parks', 'traffic', 'other'];
  const allowedPriorities = ['low', 'medium', 'high', 'critical'] as const;

  return {
    recommendedCategory: allowedCategories.includes(parsed.recommendedCategory ?? '')
      ? (parsed.recommendedCategory as string)
      : input.category,
    recommendedPriority: (allowedPriorities as readonly string[]).includes(parsed.recommendedPriority ?? '')
      ? (parsed.recommendedPriority as 'low' | 'medium' | 'high' | 'critical')
      : 'medium',
    suggestedDepartment: parsed.suggestedDepartment || 'Municipal Operations Desk',
    summary: parsed.summary || input.title,
    reasoning: parsed.reasoning || 'Priority inferred from issue category and citizen description.',
    safetyFlag: Boolean(parsed.safetyFlag),
    confidence: typeof parsed.confidence === 'number' ? Math.max(0.5, Math.min(0.99, parsed.confidence)) : 0.82,
  };
}

export interface DuplicatePairInput {
  primary: { id: string; category: string; title: string; description: string; address: string };
  candidate: { id: string; category: string; title: string; description: string; address: string };
  distanceMeters: number;
}

export interface DuplicateComparisonResult {
  similarityScore: number;
  isLikelyDuplicate: boolean;
  reasoning: string;
  recommendedAction: 'merge' | 'keep_separate';
}

export async function evaluateDuplicatesWithAI(input: DuplicatePairInput): Promise<DuplicateComparisonResult> {
  const ai = getAiClient();

  const prompt = `Compare these two civic complaints located ${input.distanceMeters} meters apart:
Primary Report (${input.primary.id}):
- Category: ${input.primary.category}
- Address: ${input.primary.address}
- Title: ${input.primary.title}
- Description: ${input.primary.description}

Candidate Report (${input.candidate.id}):
- Category: ${input.candidate.category}
- Address: ${input.candidate.address}
- Title: ${input.candidate.title}
- Description: ${input.candidate.description}

Determine if both reports describe the exact same physical civic incident or defect.`;

  const response = await withTransientRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You evaluate municipal duplicate reports accurately so repair crews are not dispatched twice to the same incident while avoiding false merges of nearby distinct issues.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            similarityScore: { type: Type.NUMBER, description: 'Score between 0.0 and 1.0' },
            isLikelyDuplicate: { type: Type.BOOLEAN },
            reasoning: { type: Type.STRING },
            recommendedAction: { type: Type.STRING, description: 'merge or keep_separate' },
          },
          required: ['similarityScore', 'isLikelyDuplicate', 'reasoning', 'recommendedAction'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<DuplicateComparisonResult>;
  const score = typeof parsed.similarityScore === 'number' ? Math.max(0, Math.min(1, parsed.similarityScore)) : 0.5;
  return {
    similarityScore: score,
    isLikelyDuplicate: Boolean(parsed.isLikelyDuplicate),
    reasoning: parsed.reasoning || 'Evaluated geographic proximity and issue description similarity.',
    recommendedAction: parsed.recommendedAction === 'merge' ? 'merge' : 'keep_separate',
  };
}

export interface AnalyticsSummaryInput {
  total: number;
  liveCount: number;
  demoCount: number;
  pending: number;
  inProgress: number;
  resolved: number;
  criticalHighOpen: number;
  categoryCounts: Array<{ category: string; count: number; openCount: number }>;
  wardCounts: Array<{ ward: string; count: number; openCount: number }>;
  dailyTrend: Array<{ date: string; submitted: number; resolved: number }>;
}

export interface AiAnalyticsBriefResult {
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

export async function generateAnalyticsAndForecastWithAI(
  stats: AnalyticsSummaryInput
): Promise<AiAnalyticsBriefResult> {
  const ai = getAiClient();

  const prompt = `Analyze these live CivicSense municipal database metrics and generate an operational briefing plus a 7-point (every 2 days over 14 days) workload forecast:
${JSON.stringify(stats, null, 2)}

Requirements:
- executiveSummaryEn: 2-3 clear sentences in plain English summarizing current civic backlog, top hotspot wards, and resolution pace.
- executiveSummaryTa: Natural, respectful Tamil translation of the executive summary.
- bottlenecks: 2-4 concrete operational observations grounded strictly in the numbers above.
- recommendedActions: 3 concrete dispatch actions with department, action, and expected impact.
- forecast14Days: 7 entries with dayOffset (2, 4, 6, 8, 10, 12, 14), label (e.g., "+2d", "+4d"), projectedVolume (integer), lowerBound (integer), upperBound (integer), and focusCategory.
- forecastExplanation: 1-2 sentences explaining the assumptions behind the 14-day projection.`;

  const response = await withTransientRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a municipal operations analyst. Ground all observations strictly in the provided database metrics. Provide natural Tamil in executiveSummaryTa.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummaryEn: { type: Type.STRING },
            executiveSummaryTa: { type: Type.STRING },
            bottlenecks: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedActions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  department: { type: Type.STRING },
                  action: { type: Type.STRING },
                  impact: { type: Type.STRING },
                },
                required: ['department', 'action', 'impact'],
              },
            },
            forecast14Days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayOffset: { type: Type.INTEGER },
                  label: { type: Type.STRING },
                  projectedVolume: { type: Type.INTEGER },
                  lowerBound: { type: Type.INTEGER },
                  upperBound: { type: Type.INTEGER },
                  focusCategory: { type: Type.STRING },
                },
                required: ['dayOffset', 'label', 'projectedVolume', 'lowerBound', 'upperBound', 'focusCategory'],
              },
            },
            forecastExplanation: { type: Type.STRING },
          },
          required: [
            'executiveSummaryEn',
            'executiveSummaryTa',
            'bottlenecks',
            'recommendedActions',
            'forecast14Days',
            'forecastExplanation',
          ],
        },
      },
    })
  );

  return JSON.parse((response.text ?? '{}').trim()) as AiAnalyticsBriefResult;
}
