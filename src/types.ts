export interface KeyTerm {
  term: string;
  contextual_meaning: string;
  reason: string;
}

export interface TranslationDetails {
  why_this_meaning: string;
  literal_vs_contextual: string;
  grammar_and_nuance: string;
  key_terms: KeyTerm[];
}

export interface DocProfileTerm {
  term: string;
  meaning: string;
  note: string;
}

export interface DocProfile {
  domain: string;
  register_and_tone: string;
  core_thesis: string;
  global_summary: string;
  key_terminology: DocProfileTerm[];
}

export interface PinnedTranslation {
  id: string;
  docId: string;
  docTitle: string;
  page: number | null;
  english: string;
  arabic: string;
  ts: number;
}

export interface RecentDocEntry {
  docId: string;
  fileName: string;
  docTitle: string;
  lastPage: number;
  lastOpenedAt: number;
  isSample?: boolean;
}

export interface PdfFilterConfig {
  preset: 'sepia' | 'normal' | 'dark' | 'contrast';
  brightness: number;
  contrast: number;
  sepiaIntensity: number;
}

export type ThemeMode = 'mint' | 'black' | 'gray' | 'system';

export interface ThemeConfig {
  mode: ThemeMode;
  bgColor: string;
  surfaceColor: string;
  subtleColor: string;
  borderColor: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  glassOpacity: number;
  glassBlur: number;
  bronzeAccent: string;
  crimsonAccent: string;
  cyanAccent: string;
  highlightColor: string;
  fontFamily: string;
  cardWidth: number;
  fontSize: number;
}

export interface SelectionRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TextSelectionPayload {
  text: string;
  contextSnippet: string;
  pageNum: number;
  rect: SelectionRect;
}

export interface ActiveDocMeta {
  docId: string;
  fileName: string;
  docTitle: string;
  totalPages: number;
  sampleText: string;
  isSample?: boolean;
}

export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metaLabel?: string;
  isError?: boolean;
}

export interface MemoryStats {
  totalTranslations: number;
  totalDetails: number;
  totalDocs: number;
  docGlossaryCount: number;
  docContinuityCount: number;
  pinnedCount: number;
}

export interface AiLogEntry {
  ts: string;
  task: string;
  status: 'ok' | 'error';
  winner: string | null;
  elapsedMs: number;
  note?: string;
}

export const THEME_PRESETS: Record<Exclude<ThemeMode, 'system'>, Omit<ThemeConfig, 'mode' | 'fontFamily' | 'cardWidth' | 'fontSize' | 'glassBlur' | 'glassOpacity'>> = {
  mint: {
    bgColor: '#eef6f5',
    surfaceColor: '#ffffff',
    subtleColor: '#dcefed',
    borderColor: '#cddfdd',
    textPrimary: '#14232b',
    textSecondary: '#303030',
    textMuted: '#52646b',
    cyanAccent: '#0b6e69',
    bronzeAccent: '#0b6e69',
    crimsonAccent: '#8c3b3b',
    highlightColor: '#b9ebe5',
  },
  black: {
    bgColor: '#000000',
    surfaceColor: '#0c0c0c',
    subtleColor: '#181818',
    borderColor: '#262626',
    textPrimary: '#f5f5f5',
    textSecondary: '#d4d4d4',
    textMuted: '#9e9e9e',
    cyanAccent: '#129a93',
    bronzeAccent: '#129a93',
    crimsonAccent: '#a84a4a',
    highlightColor: '#134e4a',
  },
  gray: {
    bgColor: '#222426',
    surfaceColor: '#2c2f33',
    subtleColor: '#373b40',
    borderColor: '#474c52',
    textPrimary: '#f1f3f5',
    textSecondary: '#cfd4da',
    textMuted: '#a4adb5',
    cyanAccent: '#2aa198',
    bronzeAccent: '#2aa198',
    crimsonAccent: '#a84a4a',
    highlightColor: '#1e5450',
  },
};

export const DEFAULT_THEME: ThemeConfig = {
  mode: 'mint',
  ...THEME_PRESETS.mint,
  glassOpacity: 0.98,
  glassBlur: 10,
  fontFamily: '"Reem Kufi", "Cairo", "Segoe UI", Tahoma, sans-serif',
  cardWidth: 460,
  fontSize: 15,
};

export const DEFAULT_PDF_FILTER: PdfFilterConfig = {
  preset: 'normal',
  brightness: 1.0,
  contrast: 1.02,
  sepiaIntensity: 0.35,
};
