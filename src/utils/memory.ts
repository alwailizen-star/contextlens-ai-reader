import type {
  DocProfile,
  MemoryStats,
  PdfFilterConfig,
  PinnedTranslation,
  RecentDocEntry,
  ThemeConfig,
} from '../types.ts';
import { DEFAULT_PDF_FILTER, DEFAULT_THEME } from '../types.ts';

const STORAGE_KEY = 'contextlens_memory_v1';
const PREFS_KEY = 'contextlens_prefs_v1';

const MAX_CACHE_ENTRIES = 650;
const MAX_GLOSSARY_PER_DOC = 400;
const MAX_CONTINUITY_PER_DOC = 2;
const MAX_RECENT_FILES = 14;

export interface GlossaryEntry {
  term: string;
  contextual_meaning: string;
  reason: string;
  normTerm: string;
  ts: number;
}

export interface ContinuityEntry {
  en: string;
  ar: string;
  ts: number;
}

export interface MemoryData {
  cache: Record<string, { value: unknown; ts: number }>;
  glossaries: Record<string, GlossaryEntry[]>;
  continuity: Record<string, ContinuityEntry[]>;
  profiles: Record<string, DocProfile>;
  pinned: PinnedTranslation[];
}

export interface UserPreferences {
  autoPopup: boolean;
  pdfFilter: PdfFilterConfig;
  theme: ThemeConfig;
  recentFiles: RecentDocEntry[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function normalizeDocKey(docId: string): string {
  return String(docId || 'default-doc').trim().toLowerCase();
}

export function normalizeTextKey(text: string): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/([a-zA-Z])-\s*[\r\n]+\s*([a-zA-Z])/g, '$1$2')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export class MemoryStore {
  private storage: StorageLike | null;
  public data: MemoryData;

  constructor(storage?: StorageLike | null) {
    this.storage = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    this.data = {
      cache: {},
      glossaries: {},
      continuity: {},
      profiles: {},
      pinned: [],
    };
    this.load();
  }

  private load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        this.data.cache = parsed.cache && typeof parsed.cache === 'object' ? parsed.cache : {};
        this.data.glossaries =
          parsed.glossaries && typeof parsed.glossaries === 'object' ? parsed.glossaries : {};
        this.data.continuity =
          parsed.continuity && typeof parsed.continuity === 'object' ? parsed.continuity : {};
        this.data.profiles =
          parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {};
        this.data.pinned = Array.isArray(parsed.pinned) ? parsed.pinned : [];
      }
    } catch {
      // ignore corrupted storage
    }
  }

  private persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore quota error
    }
  }

  makeCacheKey(docId: string, mode: string, text: string): string {
    return `${normalizeDocKey(docId)}::${mode}::${normalizeTextKey(text)}`;
  }

  getCached<T = unknown>(docId: string, mode: string, text: string): T | null {
    const key = this.makeCacheKey(docId, mode, text);
    const entry = this.data.cache[key];
    if (!entry) return null;
    entry.ts = Date.now();
    return entry.value as T;
  }

  setCached(docId: string, mode: string, text: string, value: unknown): void {
    const key = this.makeCacheKey(docId, mode, text);
    this.data.cache[key] = { value, ts: Date.now() };
    this.pruneCache();
    this.persist();
  }

  private pruneCache(): void {
    const entries = Object.entries(this.data.cache);
    if (entries.length <= MAX_CACHE_ENTRIES) return;
    entries.sort((a, b) => (a[1]?.ts || 0) - (b[1]?.ts || 0));
    const toRemove = entries.length - MAX_CACHE_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      delete this.data.cache[entries[i][0]];
    }
  }

  learnGlossaryTerms(
    docId: string,
    terms: Array<{ term: string; contextual_meaning: string; reason?: string }>,
  ): void {
    if (!Array.isArray(terms) || terms.length === 0) return;
    const dk = normalizeDocKey(docId);
    if (!Array.isArray(this.data.glossaries[dk])) {
      this.data.glossaries[dk] = [];
    }
    const list = this.data.glossaries[dk];

    for (const item of terms) {
      if (!item?.term || !item?.contextual_meaning) continue;
      const normTerm = normalizeTextKey(item.term);
      if (!normTerm) continue;

      const existingIdx = list.findIndex((g) => g.normTerm === normTerm);
      const record: GlossaryEntry = {
        term: item.term.trim(),
        contextual_meaning: item.contextual_meaning.trim(),
        reason: (item.reason || '').trim(),
        normTerm,
        ts: Date.now(),
      };
      if (existingIdx >= 0) {
        list[existingIdx] = record;
      } else {
        list.unshift(record);
      }
    }

    if (list.length > MAX_GLOSSARY_PER_DOC) {
      list.length = MAX_GLOSSARY_PER_DOC;
    }
    this.persist();
  }

  findRelevantGlossary(docId: string, text: string, limit = 7): GlossaryEntry[] {
    const dk = normalizeDocKey(docId);
    const list = this.data.glossaries[dk];
    if (!Array.isArray(list) || list.length === 0) return [];

    const normText = normalizeTextKey(text);
    const matches: GlossaryEntry[] = [];
    for (const g of list) {
      if (g.normTerm.length >= 2 && normText.includes(g.normTerm)) {
        matches.push(g);
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }

  findGlossaryByArabic(
    docId: string,
    arabicPhrase: string,
    englishSource = '',
  ): GlossaryEntry | null {
    const dk = normalizeDocKey(docId);
    const list = this.data.glossaries[dk];
    if (!Array.isArray(list) || list.length === 0) return null;

    const cleanAr = String(arabicPhrase || '').trim().replace(/^ال/, '');
    const normSource = normalizeTextKey(englishSource);
    if (!cleanAr || cleanAr.length < 2) return null;

    for (const g of list) {
      const meaning = (g.contextual_meaning || '').trim();
      const normTerm = g.normTerm || normalizeTextKey(g.term);
      if (!meaning || !normTerm) continue;
      if (normSource && !normSource.includes(normTerm)) continue;
      if (
        meaning === arabicPhrase.trim() ||
        meaning.includes(cleanAr) ||
        cleanAr.includes(meaning.replace(/^ال/, ''))
      ) {
        return g;
      }
    }
    return null;
  }

  exportGlossary(docId: string) {
    const dk = normalizeDocKey(docId);
    return (this.data.glossaries[dk] || []).map(({ term, contextual_meaning, reason }) => ({
      term,
      contextual_meaning,
      reason,
    }));
  }

  pushContinuity(docId: string, en: string, ar: string): void {
    if (!en || !ar) return;
    const dk = normalizeDocKey(docId);
    if (!Array.isArray(this.data.continuity[dk])) {
      this.data.continuity[dk] = [];
    }
    const list = this.data.continuity[dk];
    const cleanEn = en.trim().slice(0, 220);
    const cleanAr = ar.trim().slice(0, 240);

    if (list.length > 0 && list[list.length - 1].en === cleanEn) return;
    list.push({ en: cleanEn, ar: cleanAr, ts: Date.now() });
    if (list.length > MAX_CONTINUITY_PER_DOC) {
      this.data.continuity[dk] = list.slice(-MAX_CONTINUITY_PER_DOC);
    }
    this.persist();
  }

  getContinuity(docId: string): ContinuityEntry[] {
    return this.data.continuity[normalizeDocKey(docId)] || [];
  }

  getDocProfile(docId: string): DocProfile | null {
    return this.data.profiles[normalizeDocKey(docId)] || null;
  }

  saveDocProfile(docId: string, profile: DocProfile): void {
    this.data.profiles[normalizeDocKey(docId)] = profile;
    this.persist();
  }

  getPinned(): PinnedTranslation[] {
    return this.data.pinned;
  }

  addPinned(item: Omit<PinnedTranslation, 'id' | 'ts'> & { id?: string }): PinnedTranslation[] {
    const entry: PinnedTranslation = {
      id: item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      docId: item.docId || '',
      docTitle: item.docTitle || '',
      page: item.page ?? null,
      english: item.english || '',
      arabic: item.arabic || '',
      ts: Date.now(),
    };
    const existing = this.data.pinned.find(
      (p) =>
        normalizeTextKey(p.english) === normalizeTextKey(entry.english) && p.docId === entry.docId,
    );
    if (existing) {
      existing.arabic = entry.arabic;
      existing.ts = Date.now();
    } else {
      this.data.pinned.unshift(entry);
    }
    this.persist();
    return [...this.data.pinned];
  }

  removePinned(id: string): PinnedTranslation[] {
    this.data.pinned = this.data.pinned.filter((p) => p.id !== id);
    this.persist();
    return [...this.data.pinned];
  }

  getStats(docId: string): MemoryStats {
    const dk = normalizeDocKey(docId);
    let totalTranslations = 0;
    let totalDetails = 0;
    const docs = new Set<string>();

    for (const key of Object.keys(this.data.cache)) {
      const parts = key.split('::');
      if (parts[0]) docs.add(parts[0]);
      if (parts[1] === 't') totalTranslations += 1;
      else if (parts[1] === 'details') totalDetails += 1;
    }

    for (const gDoc of Object.keys(this.data.glossaries)) docs.add(gDoc);

    return {
      totalTranslations,
      totalDetails,
      totalDocs: docs.size,
      docGlossaryCount: (this.data.glossaries[dk] || []).length,
      docContinuityCount: (this.data.continuity[dk] || []).length,
      pinnedCount: this.data.pinned.length,
    };
  }

  clearBook(docId: string): void {
    const dk = normalizeDocKey(docId);
    const prefix = `${dk}::`;
    for (const key of Object.keys(this.data.cache)) {
      if (key.startsWith(prefix)) delete this.data.cache[key];
    }
    delete this.data.glossaries[dk];
    delete this.data.continuity[dk];
    delete this.data.profiles[dk];
    this.persist();
  }

  clearAllMemory(): void {
    this.data.cache = {};
    this.data.glossaries = {};
    this.data.continuity = {};
    this.data.profiles = {};
    this.persist();
  }
}

export function loadPreferences(storage?: StorageLike | null): UserPreferences {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const defaults: UserPreferences = {
    autoPopup: true,
    pdfFilter: { ...DEFAULT_PDF_FILTER },
    theme: { ...DEFAULT_THEME },
    recentFiles: [],
  };
  if (!s) return defaults;
  try {
    const raw = s.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const savedTheme = parsed.theme;
    const hasValidMode =
      savedTheme &&
      (savedTheme.mode === 'mint' ||
        savedTheme.mode === 'black' ||
        savedTheme.mode === 'gray' ||
        savedTheme.mode === 'system');
    return {
      autoPopup: typeof parsed.autoPopup === 'boolean' ? parsed.autoPopup : true,
      pdfFilter: hasValidMode
        ? { ...DEFAULT_PDF_FILTER, ...(parsed.pdfFilter || {}) }
        : { ...DEFAULT_PDF_FILTER },
      theme: hasValidMode
        ? { ...DEFAULT_THEME, ...savedTheme }
        : { ...DEFAULT_THEME },
      recentFiles: Array.isArray(parsed.recentFiles)
        ? parsed.recentFiles.slice(0, MAX_RECENT_FILES)
        : [],
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: UserPreferences, storage?: StorageLike | null): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!s) return;
  try {
    s.setItem(
      PREFS_KEY,
      JSON.stringify({
        ...prefs,
        recentFiles: prefs.recentFiles.slice(0, MAX_RECENT_FILES),
      }),
    );
  } catch {
    // ignore quota error
  }
}

export function addRecentDoc(
  list: RecentDocEntry[],
  entry: Omit<RecentDocEntry, 'lastOpenedAt'>,
): RecentDocEntry[] {
  const existing = list.find((r) => r.docId === entry.docId);
  const preservedPage = existing && existing.lastPage > 1 ? existing.lastPage : entry.lastPage;
  return [
    {
      ...entry,
      lastPage: preservedPage,
      lastOpenedAt: Date.now(),
    },
    ...list.filter((r) => r.docId !== entry.docId),
  ].slice(0, MAX_RECENT_FILES);
}

export function computeBufferFingerprint(bytes: Uint8Array): string {
  // Fast FNV-1a 32-bit hash over byte length + sampled head/mid/tail slices
  let h = 0x811c9dc5 >>> 0;
  const len = bytes.length;
  const mix = (v: number) => {
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  mix(len);
  mix(len >>> 8);
  mix(len >>> 16);
  mix(len >>> 24);
  const chunk = 16384;
  if (len <= chunk * 3) {
    for (let i = 0; i < len; i++) mix(bytes[i]);
  } else {
    for (let i = 0; i < chunk; i++) mix(bytes[i]);
    const mid = Math.floor(len / 2 - chunk / 2);
    for (let i = mid; i < mid + chunk; i++) mix(bytes[i]);
    for (let i = len - chunk; i < len; i++) mix(bytes[i]);
  }
  return `${len.toString(16)}-${h.toString(16)}`;
}

export function computeDocId(fileName: string, contentFingerprint?: string): string {
  const norm = fileName.toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  const base = `${norm.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${hash.toString(16)}`;
  return contentFingerprint ? `${base}-${contentFingerprint}` : base;
}
