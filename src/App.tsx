import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileUp,
  GraduationCap,
  KeyRound,
  Minus,
  Palette,
  PanelRight,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import {
  THEME_PRESETS,
  type ActiveDocMeta,
  type AiLogEntry,
  type DocProfile,
  type MemoryStats,
  type PdfFilterConfig,
  type PinnedTranslation,
  type RecentDocEntry,
  type TextSelectionPayload,
  type ThemeConfig,
  type ThemeMode,
} from './types.ts';
import {
  MemoryStore,
  addRecentDoc,
  loadPreferences,
  savePreferences,
} from './utils/memory.ts';
import { THOMAS_CALCULUS_PROFILE, isThomasCalculus } from './utils/prompts.ts';
import { buildAiHeaders, hasUserApiKey, parseAiErrorResponse } from './utils/apiKey.ts';
import { PdfWorkspace, type PdfWorkspaceHandle } from './components/PdfWorkspace.tsx';
import { TranslatorCard } from './components/TranslatorCard.tsx';
import { TutorDrawer } from './components/TutorDrawer.tsx';
import { SidePanel, type SidePanelTab } from './components/SidePanel.tsx';
import { ApiKeyModal } from './components/ApiKeyModal.tsx';

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function resolveEffectiveTheme(mode: ThemeMode): Exclude<ThemeMode, 'system'> {
  if (mode !== 'system') return mode;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'black';
  }
  return 'mint';
}

function applyThemeToCss(theme: ThemeConfig) {
  const root = document.documentElement;
  const effective = resolveEffectiveTheme(theme.mode);
  root.setAttribute('data-theme', effective);

  const preset = theme.mode === 'system' ? THEME_PRESETS[effective] : theme;
  root.style.setProperty('--bg-primary', preset.bgColor);
  root.style.setProperty('--bg-surface', preset.surfaceColor);
  root.style.setProperty('--bg-subtle', preset.subtleColor);
  root.style.setProperty('--border-subtle', preset.borderColor);
  root.style.setProperty('--text-primary', preset.textPrimary);
  root.style.setProperty('--text-secondary', preset.textSecondary);
  root.style.setProperty('--text-muted', preset.textMuted);
  root.style.setProperty('--accent-primary', preset.cyanAccent);
  root.style.setProperty('--accent-bronze', preset.bronzeAccent);
  root.style.setProperty('--accent-crimson', preset.crimsonAccent);
  root.style.setProperty('--accent-cyan', preset.cyanAccent);
  root.style.setProperty('--highlight-bg', preset.highlightColor);
  root.style.setProperty('--glass-opacity', String(theme.glassOpacity));
  root.style.setProperty('--glass-blur', `${theme.glassBlur}px`);
  root.style.setProperty('--font-ui', theme.fontFamily);
  root.style.setProperty('--card-width', `${theme.cardWidth}px`);
  root.style.setProperty('--card-font-size', `${theme.fontSize}px`);
}

function applyPdfFilterToBody(cfg: PdfFilterConfig) {
  document.body.classList.remove('filter-sepia', 'filter-normal', 'filter-dark', 'filter-contrast');
  document.body.classList.add(`filter-${cfg.preset}`);
  const root = document.documentElement;
  root.style.setProperty('--pdf-brightness', String(cfg.brightness));
  root.style.setProperty('--pdf-contrast', String(cfg.contrast));
  root.style.setProperty('--pdf-sepia', String(cfg.sepiaIntensity));
}

export default function App() {
  const pdfRef = useRef<PdfWorkspaceHandle | null>(null);
  const memoryStore = useMemo(() => new MemoryStore(), []);
  const initialPrefs = useMemo(() => loadPreferences(), []);

  const [theme, setTheme] = useState<ThemeConfig>(initialPrefs.theme);
  const [pdfFilter, setPdfFilter] = useState<PdfFilterConfig>(initialPrefs.pdfFilter);
  const [autoPopup, setAutoPopup] = useState<boolean>(initialPrefs.autoPopup);
  const [recentFiles, setRecentFiles] = useState<RecentDocEntry[]>(initialPrefs.recentFiles);

  const [activeDocMeta, setActiveDocMeta] = useState<ActiveDocMeta | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [pageInputVal, setPageInputVal] = useState('1');
  const [zoomScale, setZoomScale] = useState(1.15);

  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorAttachedText, setTutorAttachedText] = useState('');
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [sidePanelTab, setSidePanelTab] = useState<SidePanelTab>('context');

  const [cardVisible, setCardVisible] = useState(false);
  const [cardSelection, setCardSelection] = useState<TextSelectionPayload | null>(null);
  const lastTranslationRef = useRef<{ english: string; arabic: string; page: number } | null>(null);

  const [docProfile, setDocProfile] = useState<DocProfile | null>(null);
  const [docProfileSource, setDocProfileSource] = useState('بانتظار مستند');
  const [analyzingDoc, setAnalyzingDoc] = useState(false);

  const [pinnedItems, setPinnedItems] = useState<PinnedTranslation[]>(() => memoryStore.getPinned());
  const [memoryStats, setMemoryStats] = useState<MemoryStats>(() =>
    memoryStore.getStats('default-doc'),
  );
  const [aiLogs, setAiLogs] = useState<AiLogEntry[]>([]);
  const [hasApiKey, setHasApiKey] = useState<boolean>(() => hasUserApiKey());
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [apiKeyPrompt, setApiKeyPrompt] = useState('');

  const [recentMenuOpen, setRecentMenuOpen] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{
    sel: TextSelectionPayload;
    x: number;
    y: number;
  } | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string }>>([]);

  const showToast = useCallback((msg: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, msg }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Sync theme, OS preference listener when mode === 'system', filter, and preferences
  useEffect(() => {
    applyThemeToCss(theme);
    if (theme.mode !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToCss(theme);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const handleSelectThemeMode = useCallback((mode: ThemeMode) => {
    setTheme((prev) => {
      if (mode === 'system') {
        const eff = resolveEffectiveTheme('system');
        return { ...prev, ...THEME_PRESETS[eff], mode: 'system' };
      }
      return { ...prev, ...THEME_PRESETS[mode], mode };
    });
  }, []);

  useEffect(() => {
    applyPdfFilterToBody(pdfFilter);
  }, [pdfFilter]);

  useEffect(() => {
    savePreferences({ autoPopup, pdfFilter, theme, recentFiles });
  }, [autoPopup, pdfFilter, theme, recentFiles]);

  // Close popovers/context menu on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-ctx-menu]')) setCtxMenu(null);
      if (!target.closest('[data-recent-wrap]')) setRecentMenuOpen(false);
      if (!target.closest('[data-filter-wrap]')) setFilterPopoverOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCardVisible(false);
        setCtxMenu(null);
        setRecentMenuOpen(false);
        setFilterPopoverOpen(false);
      } else if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        setTutorOpen((o) => !o);
      } else if (e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        setSidePanelOpen((o) => !o);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        pdfRef.current?.openFilePicker();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const refreshMemoryStats = useCallback(
    (docId?: string) => {
      setMemoryStats(memoryStore.getStats(docId || activeDocMeta?.docId || 'default-doc'));
    },
    [memoryStore, activeDocMeta?.docId],
  );

  const recordSessionLog = useCallback((entry: Omit<AiLogEntry, 'ts'>) => {
    setAiLogs((prev) => [{ ts: new Date().toISOString(), ...entry }, ...prev].slice(0, 40));
  }, []);

  const openApiKeyModal = useCallback((prompt = '') => {
    setApiKeyPrompt(prompt);
    setApiKeyModalOpen(true);
  }, []);

  const handleDocumentLoaded = useCallback(
    (meta: ActiveDocMeta) => {
      setActiveDocMeta(meta);
      document.title = `${meta.fileName} — ContextLens AI Reader`;
      setRecentFiles((prev) =>
        addRecentDoc(prev, {
          docId: meta.docId,
          fileName: meta.fileName,
          docTitle: meta.docTitle,
          lastPage: 1,
          isSample: meta.isSample,
        }),
      );
      refreshMemoryStats(meta.docId);

      if (isThomasCalculus(meta.docTitle, meta.sampleText)) {
        memoryStore.saveDocProfile(meta.docId, THOMAS_CALCULUS_PROFILE);
        setDocProfile(THOMAS_CALCULUS_PROFILE);
        setDocProfileSource("تم التعرف على Thomas' Calculus");
      } else {
        const cached = memoryStore.getDocProfile(meta.docId);
        if (cached) {
          setDocProfile(cached);
          setDocProfileSource('محفوظ في الذاكرة');
        } else {
          setDocProfile(null);
          setDocProfileSource('لم يُحلّل بعد');
        }
      }
    },
    [memoryStore, refreshMemoryStats],
  );

  const handleAnalyzeDoc = async () => {
    if (!activeDocMeta) return;
    if (isThomasCalculus(activeDocMeta.docTitle, activeDocMeta.sampleText)) {
      memoryStore.saveDocProfile(activeDocMeta.docId, THOMAS_CALCULUS_PROFILE);
      setDocProfile(THOMAS_CALCULUS_PROFILE);
      setDocProfileSource('إعداد مسبق ذكي · 1ms');
      refreshMemoryStats(activeDocMeta.docId);
      return;
    }
    if (!hasUserApiKey()) {
      openApiKeyModal('أضف مفتاح Gemini API الخاص بك أولاً لتحليل المستند بالذكاء الاصطناعي.');
      return;
    }
    const t0 = Date.now();
    setAnalyzingDoc(true);
    setDocProfileSource('جارٍ التحليل...');
    try {
      const res = await fetch('/api/ai/doc-profile', {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({
          docTitle: activeDocMeta.docTitle,
          sampleText: activeDocMeta.sampleText,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseAiErrorResponse(res.status, data);
        if (parsed.shouldOpenKeyModal) openApiKeyModal(parsed.message);
        throw new Error(parsed.message);
      }
      memoryStore.saveDocProfile(activeDocMeta.docId, data.profile);
      if (Array.isArray(data.profile?.key_terminology)) {
        memoryStore.learnGlossaryTerms(
          activeDocMeta.docId,
          data.profile.key_terminology.map(
            (t: { term: string; meaning: string; note?: string }) => ({
              term: t.term,
              contextual_meaning: t.meaning,
              reason: t.note,
            }),
          ),
        );
      }
      setDocProfile(data.profile);
      setDocProfileSource(`${data.winner} · ${data.elapsedMs}ms`);
      refreshMemoryStats(activeDocMeta.docId);
      recordSessionLog({
        task: 'doc-profile',
        status: 'ok',
        winner: data.winner || 'Gemini',
        elapsedMs: data.elapsedMs || Math.max(1, Date.now() - t0),
      });
    } catch (err) {
      setDocProfileSource('تعذر التحليل');
      recordSessionLog({
        task: 'doc-profile',
        status: 'error',
        winner: null,
        elapsedMs: Math.max(1, Date.now() - t0),
      });
      showToast(err instanceof Error ? err.message : 'تعذر تحليل المستند.');
    } finally {
      setAnalyzingDoc(false);
    }
  };

  const handleGrabSelectionForTutor = useCallback(() => {
    const live = pdfRef.current?.getCurrentSelectionText() || '';
    if (live) {
      setTutorAttachedText(live);
      showToast('تم جلب النص المظلّل وإرفاقه بالمساعد.');
      return true;
    }
    const last = lastTranslationRef.current;
    if (last?.english) {
      const combined = last.arabic
        ? `${last.english}\n[الترجمة السياقية: ${last.arabic}]`
        : last.english;
      setTutorAttachedText(combined);
      showToast('تم جلب آخر فقرة مترجمة وإرفاقها بالمساعد.');
      return true;
    }
    showToast('ظلّل نصاً في الكتاب أولاً أو ترجم فقرة لجلبه هنا.');
    return false;
  }, [showToast]);

  const handlePageChanged = useCallback(
    (page: number, total: number) => {
      setCurrentPage(page);
      setTotalPages(total);
      setPageInputVal(String(page));
      if (activeDocMeta) {
        setRecentFiles((prev) =>
          prev.map((r) => (r.docId === activeDocMeta.docId ? { ...r, lastPage: page } : r)),
        );
      }
    },
    [activeDocMeta],
  );

  const handleOpenRecent = (entry: RecentDocEntry) => {
    setRecentMenuOpen(false);
    if (entry.isSample) {
      pdfRef.current?.loadSampleDocument();
    } else {
      showToast('اختر ملف PDF من جهازك لإعادة فتحه (الخصوصية تمنع تخزين الملفات تلقائياً في المتصفح).');
      pdfRef.current?.openFilePicker();
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div className="hud-blueprint-grid" aria-hidden="true" />

      {/* Top Floating Workspace Bar */}
      <header
        dir="rtl"
        className="fixed top-2.5 left-3 right-3 h-[50px] z-40 glass-panel rounded-xl px-3 flex items-center justify-between gap-2 overflow-visible"
      >
        {/* Right (RTL Start): Brand + Open + Recent */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-bold text-sm tracking-tight whitespace-nowrap text-[var(--text-primary)] pe-1">
            ContextLens <span className="text-[var(--accent-primary)]">AI</span>
          </span>

          <button
            type="button"
            onClick={() => pdfRef.current?.openFilePicker()}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            فتح PDF
          </button>

          <div className="relative" data-recent-wrap>
            <button
              type="button"
              onClick={() => setRecentMenuOpen((o) => !o)}
              aria-expanded={recentMenuOpen}
              className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              الأخيرة
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" aria-hidden="true" />
            </button>

            {recentMenuOpen && (
              <div className="absolute top-[calc(100%+8px)] right-0 w-72 max-h-80 overflow-y-auto glass-panel rounded-xl p-2 z-50 border-[var(--border-subtle)]">
                {recentFiles.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)] p-2">لا توجد ملفات أخيرة بعد.</div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {recentFiles.map((item) => (
                      <button
                        key={item.docId}
                        type="button"
                        onClick={() => handleOpenRecent(item)}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] cursor-pointer text-right"
                      >
                        <span dir="ltr" className="truncate font-sans">
                          {item.fileName}
                        </span>
                        <span className="text-[var(--accent-primary)] font-semibold shrink-0 tabular-nums">
                          ص {item.lastPage || 1}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center: Page Nav & Zoom */}
        <div dir="ltr" className="hidden lg:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={totalPages === 0 || currentPage <= 1}
            onClick={() => pdfRef.current?.goToPage(currentPage - 1)}
            aria-label="الصفحة السابقة"
            className="ui-btn w-7 h-7 rounded-lg flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const num = Number(pageInputVal);
              if (Number.isFinite(num)) pdfRef.current?.goToPage(num);
            }}
            className="ui-input flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-sans tabular-nums"
          >
            <input
              type="number"
              min={1}
              max={Math.max(1, totalPages)}
              value={pageInputVal}
              onChange={(e) => setPageInputVal(e.target.value)}
              onBlur={() => {
                const num = Number(pageInputVal);
                if (Number.isFinite(num) && totalPages > 0) pdfRef.current?.goToPage(num);
              }}
              aria-label="رقم الصفحة"
              className="w-10 bg-transparent text-center text-[var(--text-primary)] outline-none tabular-nums"
            />
            <span className="text-[var(--text-muted)]">/ {totalPages}</span>
          </form>

          <button
            type="button"
            disabled={totalPages === 0 || currentPage >= totalPages}
            onClick={() => pdfRef.current?.goToPage(currentPage + 1)}
            aria-label="الصفحة التالية"
            className="ui-btn w-7 h-7 rounded-lg flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <span className="w-px h-5 bg-[var(--border-subtle)] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={() => pdfRef.current?.setZoom(zoomScale - 0.15)}
            aria-label="تصغير"
            className="ui-btn w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="ui-btn w-12 h-7 rounded-lg inline-flex items-center justify-center text-xs font-sans text-[var(--text-primary)] tabular-nums pointer-events-none">
            {Math.round(zoomScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => pdfRef.current?.setZoom(zoomScale + 0.15)}
            aria-label="تكبير"
            className="ui-btn w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => pdfRef.current?.fitToWidth()}
            className="ui-btn px-2.5 h-7 rounded-lg text-[11px] font-sans cursor-pointer whitespace-nowrap"
          >
            Fit Width
          </button>
        </div>

        {/* Left (RTL End): Theme + Filter + Tutor + Panel + Studio */}
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="ثيم الواجهة"
            value={theme.mode}
            onChange={(e) => handleSelectThemeMode(e.target.value as ThemeMode)}
            className="hidden sm:block ui-btn rounded-lg px-2 py-1.5 text-xs cursor-pointer"
          >
            <option value="mint">ثيم: الصورة</option>
            <option value="black">ثيم: أسود</option>
            <option value="gray">ثيم: رمادي</option>
            <option value="system">ثيم: النظام</option>
          </select>

          <div className="relative flex items-center gap-1" data-filter-wrap>
            <select
              aria-label="فلتر ألوان القراءة"
              value={pdfFilter.preset}
              onChange={(e) =>
                setPdfFilter((prev) => ({
                  ...prev,
                  preset: e.target.value as PdfFilterConfig['preset'],
                }))
              }
              className="hidden xl:block ui-btn rounded-lg px-2 py-1.5 text-xs cursor-pointer"
            >
              <option value="normal">ورقة: عادي</option>
              <option value="sepia">ورقة: سيبيا</option>
              <option value="dark">ورقة: ليلي</option>
              <option value="contrast">ورقة: تباين</option>
            </select>
            <button
              type="button"
              onClick={() => setFilterPopoverOpen((o) => !o)}
              aria-label="ضبط السطوع والتباين"
              className="ui-btn w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {filterPopoverOpen && (
              <div className="absolute top-[calc(100%+8px)] left-0 w-64 glass-panel rounded-xl p-3.5 z-50 border-[var(--border-subtle)] space-y-2.5 text-xs">
                <div className="font-bold text-[var(--accent-primary)]">ضبط ألوان الصفحة</div>
                <label className="block text-[var(--text-secondary)]">
                  <div className="flex justify-between mb-1">
                    <span>السطوع</span>
                    <span className="tabular-nums text-[var(--text-primary)]">
                      {Math.round(pdfFilter.brightness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={135}
                    value={Math.round(pdfFilter.brightness * 100)}
                    onChange={(e) =>
                      setPdfFilter((p) => ({ ...p, brightness: Number(e.target.value) / 100 }))
                    }
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </label>
                <label className="block text-[var(--text-secondary)]">
                  <div className="flex justify-between mb-1">
                    <span>التباين</span>
                    <span className="tabular-nums text-[var(--text-primary)]">
                      {Math.round(pdfFilter.contrast * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={160}
                    value={Math.round(pdfFilter.contrast * 100)}
                    onChange={(e) =>
                      setPdfFilter((p) => ({ ...p, contrast: Number(e.target.value) / 100 }))
                    }
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </label>
                <label className="block text-[var(--text-secondary)]">
                  <div className="flex justify-between mb-1">
                    <span>شدة السيبيا</span>
                    <span className="tabular-nums text-[var(--text-primary)]">
                      {Math.round(pdfFilter.sepiaIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(pdfFilter.sepiaIntensity * 100)}
                    onChange={(e) =>
                      setPdfFilter((p) => ({ ...p, sepiaIntensity: Number(e.target.value) / 100 }))
                    }
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => openApiKeyModal('')}
            aria-label={hasApiKey ? 'مفتاح API مُفعّل — اضغط للإدارة' : 'إضافة مفتاح API'}
            className="ui-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <KeyRound
              className={`w-3.5 h-3.5 ${hasApiKey ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {hasApiKey ? 'المفتاح مُفعّل' : 'إضافة مفتاح API'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTutorOpen((o) => !o)}
            className="ui-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">مساعد توماس</span>
          </button>

          <button
            type="button"
            onClick={() => setSidePanelOpen((o) => !o)}
            aria-label="إظهار أو إخفاء اللوحة الجانبية"
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <PanelRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">اللوحة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSidePanelOpen(true);
              setSidePanelTab('settings');
            }}
            aria-label="فتح استوديو التصميم"
            className="ui-btn w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace (forced LTR row so Left Tutor stays left, Right Panel stays right) */}
      <div dir="ltr" className="relative z-10 flex flex-row w-full h-screen pt-[68px]">
        <TutorDrawer
          open={tutorOpen}
          attachedText={tutorAttachedText}
          docMeta={activeDocMeta}
          memoryStore={memoryStore}
          onOpen={() => setTutorOpen(true)}
          onClose={() => setTutorOpen(false)}
          onClearAttached={() => setTutorAttachedText('')}
          onGrabSelection={handleGrabSelectionForTutor}
          onRequireApiKey={openApiKeyModal}
          onLogActivity={recordSessionLog}
          onToast={showToast}
        />

        <PdfWorkspace
          ref={pdfRef}
          recentFiles={recentFiles}
          onDocumentLoaded={handleDocumentLoaded}
          onPageChanged={handlePageChanged}
          onZoomChanged={(s) => setZoomScale(s)}
          onSelection={(sel) => {
            setCtxMenu(null);
            if (autoPopup) {
              setCardSelection(sel);
              setCardVisible(true);
            }
          }}
          onContextMenu={(sel, x, y) => setCtxMenu({ sel, x, y })}
          onToast={showToast}
          onOpenRecent={handleOpenRecent}
        />

        <SidePanel
          open={sidePanelOpen}
          activeTab={sidePanelTab}
          docMeta={activeDocMeta}
          docProfile={docProfile}
          docProfileSource={docProfileSource}
          analyzingDoc={analyzingDoc}
          pinnedItems={pinnedItems}
          memoryStats={memoryStats}
          autoPopup={autoPopup}
          theme={theme}
          aiLogs={aiLogs}
          hasApiKey={hasApiKey}
          onClose={() => setSidePanelOpen(false)}
          onTabChange={(tab) => {
            setSidePanelTab(tab);
            if (tab === 'settings') {
              refreshMemoryStats();
            }
          }}
          onOpenApiKeyModal={() => openApiKeyModal('')}
          onAnalyzeDoc={handleAnalyzeDoc}
          onJumpToPage={(p) => pdfRef.current?.goToPage(p)}
          onDeletePin={(id) => {
            setPinnedItems(memoryStore.removePinned(id));
            refreshMemoryStats();
          }}
          onExportPinned={(format) => {
            if (format === 'md') {
              const md = [
                '# الترجمات المثبتة — ContextLens AI Reader',
                '',
                ...pinnedItems.map((it, i) => {
                  const meta = [it.docTitle, it.page ? `Page ${it.page}` : '']
                    .filter(Boolean)
                    .join(' · ');
                  return `## ${i + 1}. ${meta || 'Pinned'}\n\n**Original English:**\n> ${it.english}\n\n**الترجمة السياقية:**\n${it.arabic}\n`;
                }),
              ].join('\n');
              downloadFile('contextlens_pinned.md', md, 'text/markdown;charset=utf-8');
            } else {
              downloadFile(
                'contextlens_pinned.json',
                JSON.stringify(pinnedItems, null, 2),
                'application/json;charset=utf-8',
              );
            }
            showToast(`تم تصدير ${pinnedItems.length} عنصر بنجاح.`);
          }}
          onAutoPopupChange={setAutoPopup}
          onExportGlossary={() => {
            const docId = activeDocMeta?.docId || 'default-doc';
            const terms = memoryStore.exportGlossary(docId);
            downloadFile(
              `${docId}_glossary.json`,
              JSON.stringify({ docId, terms }, null, 2),
              'application/json;charset=utf-8',
            );
            showToast(`تم تصدير ${terms.length} مصطلحاً.`);
          }}
          onClearBookMemory={() => {
            const docId = activeDocMeta?.docId || 'default-doc';
            memoryStore.clearBook(docId);
            refreshMemoryStats(docId);
            showToast('تم مسح ذاكرة الكتاب الحالي.');
          }}
          onClearAllMemory={() => {
            memoryStore.clearAllMemory();
            refreshMemoryStats();
            showToast('تم مسح كافة طبقات الذاكرة والقاموس.');
          }}
          onThemeChange={setTheme}
          onClearLogs={() => setAiLogs([])}
          onToast={showToast}
        />
      </div>

      {/* Floating Contextual Translation Card */}
      <TranslatorCard
        visible={cardVisible}
        selection={cardSelection}
        docMeta={activeDocMeta}
        memoryStore={memoryStore}
        onClose={() => setCardVisible(false)}
        onSendToTutor={({ english, arabic }) => {
          const payload = arabic ? `${english}\n[الترجمة السياقية: ${arabic}]` : english;
          setTutorAttachedText(payload);
          setTutorOpen(true);
        }}
        onOpenStudio={() => {
          setSidePanelOpen(true);
          setSidePanelTab('settings');
        }}
        onRequireApiKey={openApiKeyModal}
        onLogActivity={recordSessionLog}
        onPin={({ english, arabic, page }) => {
          const next = memoryStore.addPinned({
            docId: activeDocMeta?.docId || 'default-doc',
            docTitle: activeDocMeta?.docTitle || activeDocMeta?.fileName || '',
            page,
            english,
            arabic,
          });
          setPinnedItems(next);
          refreshMemoryStats();
          showToast('تم تثبيت الترجمة في قائمة المثبّتات.');
        }}
        onMemoryChanged={() => refreshMemoryStats()}
        onTranslationReady={(p) => {
          lastTranslationRef.current = p;
        }}
        onToast={showToast}
      />

      {/* BYOK Gemini API Key Modal */}
      <ApiKeyModal
        open={apiKeyModalOpen}
        promptMessage={apiKeyPrompt}
        onClose={() => setApiKeyModalOpen(false)}
        onKeyChanged={(has) => setHasApiKey(has)}
        onToast={showToast}
      />

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <div
          data-ctx-menu
          dir="rtl"
          style={{
            left: `${Math.min(Math.max(8, ctxMenu.x), window.innerWidth - 250)}px`,
            top: `${Math.min(Math.max(66, ctxMenu.y), window.innerHeight - 150)}px`,
          }}
          className="fixed z-50 w-60 glass-panel rounded-xl p-1.5 flex flex-col gap-0.5 border-[var(--border-subtle)]"
        >
          <button
            type="button"
            onClick={() => {
              setCardSelection(ctxMenu.sel);
              setCardVisible(true);
              setCtxMenu(null);
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] text-right cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            ترجمة سياقية عبر ContextLens
          </button>
          <button
            type="button"
            onClick={() => {
              setTutorAttachedText(ctxMenu.sel.text);
              setTutorOpen(true);
              setCtxMenu(null);
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] text-right cursor-pointer"
          >
            <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            إرسال إلى مساعد توماس
          </button>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(ctxMenu.sel.text);
              setCtxMenu(null);
              showToast('تم نسخ النص الإنجليزي.');
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] text-right cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            نسخ النص الإنجليزي
          </button>
        </div>
      )}

      {/* Toast Container */}
      <div
        dir="rtl"
        aria-live="polite"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="px-4 py-2 rounded-full bg-[var(--accent-primary)] text-[var(--accent-contrast)] text-xs font-medium shadow-lg"
          >
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
