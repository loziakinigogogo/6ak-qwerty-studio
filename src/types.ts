export type SoundProfile = 'thocky' | 'clicky' | 'tactile' | 'soft' | 'off';
export type ThemeMode = 'dark' | 'light';
export type ActiveTab = 'practice' | 'drill' | 'dictionaries' | 'analytics' | 'mistakes';

export type PracticeMode = 'smart' | 'new' | 'review';
export type WordQueueRole = 'review' | 'new' | 'consolidate';

export interface DictionaryItem {
  id: number;
  slug: string;
  name: string;
  language: string;
  description: string;
  defaultChapterSize: number;
  wordCount: number;
  mistakeCount: number;
  coveredCount: number;
  dueCount: number;
  masteredCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface DictionaryProgress {
  total: number;
  coveredCount: number;
  unseenCount: number;
  dueCount: number;
  learningCount: number;
  masteredCount: number;
}

export interface WordItem {
  id: number;
  dictionaryId: number;
  text: string;
  display: string;
  phonetic: string;
  translation: string;
  tags: string[];
  sortOrder?: number;
}

export interface PracticeWordItem extends WordItem {
  queueRole?: WordQueueRole;
  attempts?: number;
  streak?: number;
  mistakeCount?: number;
}

export interface PracticeQueueResponse {
  dictionary: Omit<DictionaryItem, 'wordCount' | 'mistakeCount' | 'coveredCount' | 'dueCount' | 'masteredCount'>;
  mode: PracticeMode;
  requestedSize: number;
  progress: DictionaryProgress;
  composition: {
    reviewCount: number;
    newCount: number;
    consolidateCount: number;
  };
  words: PracticeWordItem[];
}

export interface DictionaryWordsResponse {
  dictionary: Omit<DictionaryItem, 'wordCount' | 'mistakeCount' | 'coveredCount' | 'dueCount' | 'masteredCount'>;
  total: number;
  chapterSize: number;
  totalChapters: number;
  chapter: number | null;
  words: WordItem[];
}

export interface ValidationIssue {
  scope?: string;
  row?: string;
  field?: string;
  message: string;
}

export interface ImportPreviewResponse {
  valid: boolean;
  dryRun: boolean;
  dictionary: {
    slug: string;
    name: string;
    language: string;
    description: string;
    defaultChapterSize: number;
  } | null;
  totalParsed: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  preview?: Array<{
    text: string;
    display: string;
    phonetic: string;
    translation: string;
    tags: string[];
  }>;
  summary?: {
    slug: string;
    inserted: number;
    updated: number;
    totalWords: number;
    replaced: boolean;
  };
}

export interface KeyEventPayload {
  expectedKey: string;
  actualKey: string;
  isError: boolean;
  ikiMs?: number;
}

export interface WordResultPayload {
  wordId: number;
  hadError: boolean;
  avgIkiMs?: number;
}

export interface SessionSummaryPayload {
  dictionarySlug: string;
  chapterIndex?: number;
  chapterSize: number;
  mode: 'smart' | 'new' | 'review' | 'mistakes';
  wpm: number;
  accuracy: number;
  durationMs: number;
  totalChars: number;
  errorCount: number;
  wordResults: WordResultPayload[];
  keyEvents: KeyEventPayload[];
}

export interface RecentSession {
  id: number;
  dictionarySlug: string;
  dictionaryName: string;
  language: string;
  chapterIndex: number;
  chapterSize: number;
  mode: string;
  wpm: number;
  accuracy: number;
  durationMs: number;
  totalChars: number;
  errorCount: number;
  createdAt: string;
}

export interface OverviewStats {
  summary: {
    sessionCount: number;
    avgWpm: number;
    bestWpm: number;
    avgAccuracy: number;
    totalDurationMs: number;
    totalChars: number;
    mistakeCount: number;
  };
  recentSessions: RecentSession[];
}

export type KeyDiagnosticBucket =
  | 'priority'
  | 'low_sample_error'
  | 'steady'
  | 'blind_spot'
  | 'not_applicable';

export type DrillPacePreset = 'relaxed' | 'recommended' | 'advanced' | 'sprint';

export interface HeatmapKeyStat {
  key: string;
  total: number;
  errors: number;
  errorRate: number;
  smoothedErrorRate: number;
  confidence: number;
  riskScore: number;
  bucket: KeyDiagnosticBucket;
  corpusCount: number;
  inAlphabet: boolean;
}

export interface ConfusionPair {
  expected: string;
  actual: string;
  count: number;
}

export interface HeatmapBuckets {
  priority: HeatmapKeyStat[];
  lowSampleError: HeatmapKeyStat[];
  steady: HeatmapKeyStat[];
  blindSpot: HeatmapKeyStat[];
}

export interface HeatmapMeta {
  minConfidentSamples: number;
  globalErrorRate: number;
  avgWpm: number;
  recommendedIntervalMs: number;
  scopeLanguage: string;
}

export interface HeatmapResponse {
  keys: HeatmapKeyStat[];
  confusionPairs: ConfusionPair[];
  languages: string[];
  buckets: HeatmapBuckets;
  recommendedTargets: string[];
  meta: HeatmapMeta;
}

export interface DrillChunk {
  id: string;
  text: string;
  targetHits: string[];
  confusionPair: string | null;
  source: 'root' | 'corpus';
  isReview?: boolean;
  reviewPriority?: number;
  reviewReasons?: string[];
}

export interface DrillPacePresets {
  relaxed: number;
  recommended: number;
  advanced: number;
  sprint: number;
}

export interface DrillLaunchConfig {
  targetKeys: string[];
  language: string;
  dictionarySlug?: string;
  manualSelection?: boolean;
}

export interface DrillGenerateResponse {
  language: string;
  dictionarySlug: string;
  targetKeys: string[];
  chunks: DrillChunk[];
  pacePresets: DrillPacePresets;
  recommendedPreset: DrillPacePreset;
  avgWpm: number;
  matchedConfusionPairs: string[];
  reviewMixCount?: number;
  totalReviewDue?: number;
}

export interface DrillAttemptEventPayload {
  chunkText: string;
  source: 'root' | 'corpus';
  hadError: boolean;
  timedOut: boolean;
  errorKeys: number;
  totalKeys: number;
  avgIkiMs: number;
  maxIkiMs: number;
  passed: boolean;
  recordedAt: string;
}

export interface DrillSessionPayload {
  language: string;
  dictionarySlug?: string;
  targetKeys: string[];
  pacePreset: DrillPacePreset;
  intervalLimitMs: number;
  completedChunks: number;
  totalAttempts: number;
  initialErrorRate: number;
  finalErrorRate: number;
  avgIkiMs: number;
  onTempoRate: number;
  durationMs: number;
  graduated: boolean;
  attemptEvents?: DrillAttemptEventPayload[];
}

export interface DrillSessionRecord extends Omit<DrillSessionPayload, 'attemptEvents'> {
  id?: number;
  createdAt: string;
}

export interface DrillChunkCatalogItem {
  id: number;
  language: string;
  text: string;
  origin: 'curated' | 'custom';
  enabled: boolean;
  createdAt: string;
}

export interface DrillChunksResponse {
  chunks: DrillChunkCatalogItem[];
  summary: {
    total: number;
    curated: number;
    custom: number;
    byLanguage: Record<string, number>;
  };
}

export interface DrillReviewCandidatePreview {
  text: string;
  reviewPriority: number;
  reviewReasons: string[];
  emaIkiMs: number;
  daysSinceLast: number;
}

export interface DrillOverviewResponse {
  language: string;
  heatmap: HeatmapResponse;
  pacePresets: DrillPacePresets;
  chunkStats: {
    total: number;
    curated: number;
    custom: number;
  };
  telemetryCount: number;
  sessionCount: number;
  recentDrills: DrillSessionRecord[];
  reviewSummary?: {
    dueCount: number;
    topCandidates: DrillReviewCandidatePreview[];
  };
}

export interface MistakeItem {
  id: number;
  dictionaryId: number;
  dictionarySlug: string;
  dictionaryName: string;
  language: string;
  text: string;
  display: string;
  phonetic: string;
  translation: string;
  tags: string[];
  mistakeCount: number;
  lastMistakeAt: string;
}

export interface UserPreferences {
  theme?: ThemeMode;
  soundProfile?: SoundProfile;
  volume?: number;
  chapterSize?: number;
  showPhonetic?: boolean;
  showTranslation?: boolean;
  confirmWithEnter?: boolean;
  activeSlug?: string;
  drillPacePreset?: DrillPacePreset;
}

export interface ProfileSnapshot {
  schemaVersion: number;
  exportedAt: string;
  preferences: UserPreferences;
  sessions: Array<{
    dictionarySlug: string;
    chapterIndex: number;
    chapterSize: number;
    mode: 'smart' | 'new' | 'review' | 'mistakes' | 'chapter';
    wpm: number;
    accuracy: number;
    durationMs: number;
    totalChars: number;
    errorCount: number;
    createdAt: string;
  }>;
  mistakes: Array<{
    dictionarySlug: string;
    wordText: string;
    mistakeCount: number;
    lastMistakeAt: string;
  }>;
  keyStats: Array<{
    dictionarySlug: string;
    expectedKey: string;
    actualKey: string;
    isError: boolean;
    count: number;
  }>;
  wordProgress?: Array<{
    dictionarySlug: string;
    wordText: string;
    attempts: number;
    cleanCount: number;
    mistakeCount: number;
    streak: number;
    avgIkiMs: number;
    lastPracticedAt: string;
    nextReviewAt: string;
  }>;
  drillSessions?: DrillSessionRecord[];
  customDrillChunks?: Array<{ language: string; text: string; createdAt?: string }>;
  dailyKeyStats?: Array<{
    dictionarySlug: string;
    statDate: string;
    expectedKey: string;
    actualKey: string;
    isError: boolean;
    count: number;
    sumIkiMs: number;
    ikiCount: number;
  }>;
  drillChunkEvents?: Array<{
    language: string;
    chunkText: string;
    source: 'root' | 'corpus';
    targetKeys: string[];
    hadError: boolean;
    timedOut: boolean;
    errorKeys: number;
    totalKeys: number;
    avgIkiMs: number;
    maxIkiMs: number;
    intervalLimitMs: number;
    passed: boolean;
    recordedAt: string;
  }>;
}

export interface ProfileImportSummary {
  mode: 'merge' | 'replace';
  preferencesUpdated: number;
  sessionsInserted: number;
  sessionsSkipped: number;
  mistakesSynced: number;
  mistakesPending: number;
  keyStatsSynced: number;
  wordProgressSynced?: number;
  drillSessionsInserted?: number;
  drillSessionsSkipped?: number;
  missingDictionaries: string[];
}
