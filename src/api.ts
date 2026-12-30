import type {
  DictionaryItem,
  DictionaryProgress,
  DictionaryWordsResponse,
  DrillChunkCatalogItem,
  DrillChunksResponse,
  DrillGenerateResponse,
  DrillOverviewResponse,
  DrillSessionPayload,
  DrillSessionRecord,
  HeatmapResponse,
  ImportPreviewResponse,
  MistakeItem,
  OverviewStats,
  PracticeMode,
  PracticeQueueResponse,
  ProfileImportSummary,
  ProfileSnapshot,
  SessionSummaryPayload,
  UserPreferences,
  WordItem,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || data?.errors?.[0]?.message || `请求失败 (${res.status})`) as Error & {
      data?: unknown;
      status?: number;
    };
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  getDictionaries: () => request<{ dictionaries: DictionaryItem[] }>('/api/dictionaries'),

  createDictionary: (payload: {
    slug: string;
    name: string;
    language: string;
    description?: string;
    defaultChapterSize?: number;
  }) =>
    request<{ dictionary: DictionaryItem }>('/api/dictionaries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDictionary: (slug: string) =>
    request<{ deleted: boolean }>(`/api/dictionaries/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    }),

  getPracticeQueue: (
    slug: string,
    params?: {
      size?: number;
      mode?: PracticeMode;
      exclude?: number[];
    }
  ) => {
    const qs = new URLSearchParams();
    if (params?.size) qs.set('size', String(params.size));
    if (params?.mode) qs.set('mode', params.mode);
    if (params?.exclude && params.exclude.length > 0) {
      qs.set('exclude', params.exclude.join(','));
    }
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<PracticeQueueResponse>(
      `/api/dictionaries/${encodeURIComponent(slug)}/practice${query}`
    );
  },

  getWords: (
    slug: string,
    params?: {
      search?: string;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<DictionaryWordsResponse>(`/api/dictionaries/${encodeURIComponent(slug)}/words${query}`);
  },

  addWord: (
    slug: string,
    payload: { text: string; display?: string; phonetic?: string; translation?: string; tags?: string[] }
  ) =>
    request<{ word: WordItem }>(`/api/dictionaries/${encodeURIComponent(slug)}/words`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWord: (
    id: number,
    payload: { text?: string; display?: string; phonetic?: string; translation?: string; tags?: string[] }
  ) =>
    request<{ word: WordItem }>(`/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteWord: (id: number) =>
    request<{ deleted: boolean }>(`/api/words/${id}`, {
      method: 'DELETE',
    }),

  importDictionary: (payload: {
    format: 'json' | 'csv' | 'text';
    content: string;
    dictionary?: {
      slug: string;
      name: string;
      language: string;
      description?: string;
      defaultChapterSize?: number;
    };
    replace?: boolean;
    dryRun?: boolean;
  }) =>
    request<ImportPreviewResponse>('/api/dictionaries/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exportDictionaryUrl: (slug: string) =>
    `/api/dictionaries/${encodeURIComponent(slug)}/export`,

  recordSession: (payload: SessionSummaryPayload) =>
    request<{ sessionId: number; progress: DictionaryProgress }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOverview: () => request<OverviewStats>('/api/stats/overview'),

  getHeatmap: (params?: { dictionarySlug?: string; language?: string }) => {
    const qs = new URLSearchParams();
    if (params?.dictionarySlug) qs.set('dictionarySlug', params.dictionarySlug);
    if (params?.language) qs.set('language', params.language);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<HeatmapResponse>(`/api/stats/heatmap${query}`);
  },

  getDrillOverview: (language = 'en', pacePreset?: string) => {
    const qs = new URLSearchParams({ language });
    if (pacePreset) qs.set('pacePreset', pacePreset);
    return request<DrillOverviewResponse>(`/api/drills/overview?${qs.toString()}`);
  },

  getDrillChunks: (language?: string) => {
    const query = language ? `?language=${encodeURIComponent(language)}` : '';
    return request<DrillChunksResponse>(`/api/drills/chunks${query}`);
  },

  addDrillChunk: (payload: { language: string; text: string }) =>
    request<{ chunk: DrillChunkCatalogItem }>('/api/drills/chunks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDrillChunk: (id: number) =>
    request<{ deleted: boolean }>(`/api/drills/chunks/${id}`, {
      method: 'DELETE',
    }),

  generateDrill: (payload: {
    targetKeys: string[];
    language?: string;
    dictionarySlug?: string;
    pacePreset?: string;
    manualSelection?: boolean;
    count?: number;
  }) =>
    request<DrillGenerateResponse>('/api/drills/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordDrillSession: (payload: DrillSessionPayload) =>
    request<{ drillSessionId: number; session: DrillSessionRecord }>('/api/drills/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDrillSessions: (limit = 20) =>
    request<{ drillSessions: DrillSessionRecord[] }>(`/api/drills/sessions?limit=${limit}`),

  getMistakes: (dictionarySlug?: string) => {
    const query = dictionarySlug ? `?dictionarySlug=${encodeURIComponent(dictionarySlug)}` : '';
    return request<{ mistakes: MistakeItem[] }>(`/api/mistakes${query}`);
  },

  deleteMistake: (wordId: number) =>
    request<{ deleted: boolean }>(`/api/mistakes/${wordId}`, {
      method: 'DELETE',
    }),

  getPreferences: () => request<{ preferences: UserPreferences }>('/api/preferences'),

  updatePreferences: (patch: UserPreferences) =>
    request<{ preferences: UserPreferences }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  exportProfile: () => request<ProfileSnapshot>('/api/profile/export'),

  exportProfileDownloadUrl: () => '/api/profile/export?download=1',

  importProfile: (payload: { profile: ProfileSnapshot | string; mode: 'merge' | 'replace' }) =>
    request<{ ok: boolean; summary: ProfileImportSummary; preferences: UserPreferences }>(
      '/api/profile/import',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
};
