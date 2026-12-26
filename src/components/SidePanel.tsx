import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  KeyRound,
  Palette,
  Pin,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  type ActiveDocMeta,
  type AiLogEntry,
  type DocProfile,
  type MemoryStats,
  type PinnedTranslation,
  type ThemeConfig,
  type ThemeMode,
} from '../types.ts';
import { MathText } from './MathText.tsx';

export type SidePanelTab = 'context' | 'pinned' | 'settings';

interface SidePanelProps {
  open: boolean;
  activeTab: SidePanelTab;
  docMeta: ActiveDocMeta | null;
  docProfile: DocProfile | null;
  docProfileSource: string;
  analyzingDoc: boolean;
  pinnedItems: PinnedTranslation[];
  memoryStats: MemoryStats;
  autoPopup: boolean;
  theme: ThemeConfig;
  aiLogs: AiLogEntry[];
  hasApiKey: boolean;
  onClose: () => void;
  onTabChange: (tab: SidePanelTab) => void;
  onOpenApiKeyModal: () => void;
  onAnalyzeDoc: () => void;
  onJumpToPage: (page: number) => void;
  onDeletePin: (id: string) => void;
  onExportPinned: (format: 'json' | 'md') => void;
  onAutoPopupChange: (val: boolean) => void;
  onExportGlossary: () => void;
  onClearBookMemory: () => void;
  onClearAllMemory: () => void;
  onThemeChange: (next: ThemeConfig) => void;
  onClearLogs: () => void;
  onToast: (msg: string) => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  open,
  activeTab,
  docMeta,
  docProfile,
  docProfileSource,
  analyzingDoc,
  pinnedItems,
  memoryStats,
  autoPopup,
  theme,
  aiLogs,
  hasApiKey,
  onClose,
  onTabChange,
  onOpenApiKeyModal,
  onAnalyzeDoc,
  onJumpToPage,
  onDeletePin,
  onExportPinned,
  onAutoPopupChange,
  onExportGlossary,
  onClearBookMemory,
  onClearAllMemory,
  onThemeChange,
  onClearLogs,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [themeJsonDraft, setThemeJsonDraft] = useState('');

  const filteredPinned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return pinnedItems;
    return pinnedItems.filter(
      (it) =>
        it.english.toLowerCase().includes(q) ||
        it.arabic.toLowerCase().includes(q) ||
        it.docTitle.toLowerCase().includes(q) ||
        String(it.page || '').includes(q),
    );
  }, [pinnedItems, searchQuery]);

  const updateThemeField = <K extends keyof ThemeConfig>(key: K, value: ThemeConfig[K]) => {
    onThemeChange({ ...theme, [key]: value });
  };

  const applyThemePreset = (mode: ThemeMode) => {
    if (mode === 'system') {
      const isDark =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const eff = isDark ? 'black' : 'mint';
      onThemeChange({ ...theme, ...THEME_PRESETS[eff], mode: 'system' });
      return;
    }
    onThemeChange({ ...theme, ...THEME_PRESETS[mode], mode });
  };

  return (
    <>
      <aside
        aria-label="اللوحة الجانبية"
        dir="rtl"
        className={`glass-panel rounded-2xl flex flex-col overflow-hidden shrink-0 transition-all duration-200 max-w-[44vw] ${
          open
            ? 'w-[375px] m-1 mr-3 mb-3 opacity-100'
            : 'w-0 m-0 border-0 opacity-0 pointer-events-none'
        }`}
      >
        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="أقسام اللوحة الجانبية"
          className="flex items-center gap-1 p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'context'}
            onClick={() => onTabChange('context')}
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'context'
                ? 'ui-btn-primary font-semibold'
                : 'ui-btn text-[var(--text-secondary)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            السياق
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pinned'}
            onClick={() => onTabChange('pinned')}
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'pinned'
                ? 'ui-btn-primary font-semibold'
                : 'ui-btn text-[var(--text-secondary)]'
            }`}
          >
            <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            المثبّتات
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            onClick={() => onTabChange('settings')}
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'settings'
                ? 'ui-btn-primary font-semibold'
                : 'ui-btn text-[var(--text-secondary)]'
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            الإعدادات
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="طي اللوحة الجانبية"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Tab 1: Document Context */}
        {activeTab === 'context' && (
          <div role="tabpanel" className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg-surface)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[var(--text-primary)] m-0 break-words">
                  {docMeta?.docTitle || 'لم يُفتح مستند بعد'}
                </h3>
                <div className="text-[11px] text-[var(--accent-primary)] font-medium mt-0.5">
                  {docProfileSource}
                </div>
              </div>
              <button
                type="button"
                disabled={!docMeta || analyzingDoc}
                onClick={onAnalyzeDoc}
                className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3 h-3 text-[var(--accent-primary)] ${analyzingDoc ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                تحليل
              </button>
            </div>

            {!docProfile ? (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {docMeta
                  ? 'اضغط "تحليل" لاستخراج المجال والأسلوب والمصطلحات المرجعية لهذا الملف.'
                  : "افتح ملف PDF أو جرّب نموذج Thomas' Calculus لاستخراج المجال والأطروحة والمصطلحات المرجعية للكتاب."}
              </p>
            ) : (
              <div className="space-y-2.5 text-xs leading-relaxed">
                <div className="p-3 rounded-xl ui-card-inner">
                  <div className="font-bold text-[var(--accent-primary)] mb-1">التخصص والمجال</div>
                  <div dir="auto">
                    <MathText text={docProfile.domain} />
                  </div>
                </div>
                <div className="p-3 rounded-xl ui-card-inner">
                  <div className="font-bold text-[var(--accent-primary)] mb-1">الأسلوب الأكاديمي</div>
                  <div dir="auto">
                    <MathText text={docProfile.register_and_tone} />
                  </div>
                </div>
                <div className="p-3 rounded-xl ui-card-inner">
                  <div className="font-bold text-[var(--accent-primary)] mb-1">المحور الأساسي</div>
                  <div dir="auto">
                    <MathText text={docProfile.core_thesis} />
                  </div>
                </div>
                <div className="p-3 rounded-xl ui-card-inner">
                  <div className="font-bold text-[var(--accent-primary)] mb-1">الملخص العام</div>
                  <div dir="auto">
                    <MathText text={docProfile.global_summary} />
                  </div>
                </div>
                <div className="p-3 rounded-xl ui-card-inner space-y-2">
                  <div className="font-bold text-[var(--accent-primary)] tabular-nums">
                    مصطلحات مرجعية ({docProfile.key_terminology.length})
                  </div>
                  {docProfile.key_terminology.map((t, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                    >
                      <div
                        dir="ltr"
                        className="font-sans font-semibold text-[var(--accent-primary)] text-xs"
                      >
                        {t.term}
                      </div>
                      <div dir="auto" className="font-semibold text-[var(--text-primary)] mt-0.5">
                        <MathText text={t.meaning} />
                      </div>
                      {t.note && (
                        <div dir="auto" className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          <MathText text={t.note} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Pinned Translations */}
        {activeTab === 'pinned' && (
          <div role="tabpanel" className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg-surface)]">
            <div className="space-y-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="بحث في المثبّتات"
                  placeholder="ابحث بالعربي أو الإنجليزي..."
                  className="ui-input w-full rounded-lg ps-8 pe-3 py-1.5 text-xs placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onExportPinned('json')}
                  className="ui-btn flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  تصدير JSON
                </button>
                <button
                  type="button"
                  onClick={() => onExportPinned('md')}
                  className="ui-btn flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  تصدير Markdown
                </button>
              </div>
            </div>

            {filteredPinned.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-6">
                لا توجد ترجمات مثبتة مطابقة.
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredPinned.map((item) => {
                  const canJump =
                    Boolean(item.page) && (!docMeta?.docId || item.docId === docMeta.docId);
                  return (
                    <div key={item.id} className="p-3 rounded-xl ui-card-inner space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="truncate">{item.docTitle || 'PDF'}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.page && (
                            <button
                              type="button"
                              disabled={!canJump}
                              onClick={() => item.page && onJumpToPage(item.page)}
                              className="ui-btn px-1.5 py-0.5 rounded text-[var(--accent-primary)] font-semibold disabled:opacity-40 cursor-pointer tabular-nums"
                            >
                              ص {item.page}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(item.arabic);
                              onToast('تم نسخ الترجمة المثبتة.');
                            }}
                            aria-label="نسخ الترجمة المثبتة"
                            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePin(item.id)}
                            aria-label="حذف الترجمة المثبتة"
                            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--accent-crimson)] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div
                        dir="ltr"
                        className="font-sans text-xs text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5"
                      >
                        {item.english}
                      </div>
                      <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                        <MathText text={item.arabic} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Settings & Design Studio */}
        {activeTab === 'settings' && (
          <div role="tabpanel" className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg-surface)]">
            {/* Theme Selector (exact image palette + black + gray + system) */}
            <div className="p-3 rounded-xl ui-card-inner space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)] m-0">
                  <Palette className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  مظهر الواجهة
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {(
                  [
                    { id: 'mint', label: 'نعناعي (الصورة)', swatch: '#eef6f5', dot: '#0b6e69' },
                    { id: 'black', label: 'أسود', swatch: '#000000', dot: '#129a93' },
                    { id: 'gray', label: 'رمادي', swatch: '#222426', dot: '#2aa198' },
                    { id: 'system', label: 'تابع للنظام', swatch: 'linear-gradient(135deg,#eef6f5 50%,#000000 50%)', dot: '#0b6e69' },
                  ] as const
                ).map((item) => {
                  const active = theme.mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyThemePreset(item.id)}
                      aria-pressed={active}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                        active ? 'ui-btn-primary font-semibold' : 'ui-btn'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-[var(--border-subtle)]"
                        style={{ background: item.swatch }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reading Behavior */}
            <div className="p-3 rounded-xl ui-card-inner space-y-2">
              <h3 className="text-xs font-bold text-[var(--text-primary)] m-0">
                سلوك القراءة والترجمة
              </h3>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPopup}
                  onChange={(e) => onAutoPopupChange(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>فتح بطاقة الترجمة تلقائياً عند تظليل النص</span>
              </label>
              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {hasApiKey ? 'مفتاح Gemini API محفوظ في متصفحك.' : 'لم يُضف مفتاح Gemini API بعد.'}
                </span>
                <button
                  type="button"
                  onClick={onOpenApiKeyModal}
                  className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  <KeyRound
                    className={`w-3 h-3 ${hasApiKey ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}`}
                    aria-hidden="true"
                  />
                  {hasApiKey ? 'إدارة المفتاح' : 'إضافة مفتاح API'}
                </button>
              </div>
            </div>

            {/* 3-Layer Cumulative Memory */}
            <div className="p-3 rounded-xl ui-card-inner space-y-2.5">
              <h3 className="text-xs font-bold text-[var(--text-primary)] m-0">
                الذاكرة التراكمية (3 طبقات)
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center">
                  <div className="text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                    {memoryStats.totalTranslations}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">جملة مخزّنة</div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center">
                  <div className="text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                    {memoryStats.totalDetails}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">تحليل مخزّن</div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center">
                  <div className="text-sm font-bold text-[var(--accent-primary)] tabular-nums">
                    {memoryStats.docGlossaryCount}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">مصطلح للكتاب</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={onExportGlossary}
                  className="ui-btn px-2.5 py-1 rounded-lg text-[11px] cursor-pointer whitespace-nowrap"
                >
                  تصدير القاموس JSON
                </button>
                <button
                  type="button"
                  onClick={onClearBookMemory}
                  className="ui-btn px-2.5 py-1 rounded-lg text-[11px] cursor-pointer whitespace-nowrap"
                >
                  مسح ذاكرة الكتاب
                </button>
                <button
                  type="button"
                  onClick={onClearAllMemory}
                  className="ui-danger-btn px-2.5 py-1 rounded-lg text-[11px] cursor-pointer whitespace-nowrap"
                >
                  مسح الكل
                </button>
              </div>
            </div>

            {/* Design Studio */}
            <div className="p-3 rounded-xl ui-card-inner space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)] m-0">
                  <Palette className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  تخصيص التصميم
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onThemeChange({ ...DEFAULT_THEME });
                    onToast('تمت استعادة ألوان الصورة الافتراضية.');
                  }}
                  className="ui-btn px-2 py-0.5 rounded text-[11px] cursor-pointer"
                >
                  الافتراضي
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span>الخلفية</span>
                  <input
                    type="color"
                    value={theme.bgColor}
                    onChange={(e) => updateThemeField('bgColor', e.target.value)}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span>اللون الرئيسي</span>
                  <input
                    type="color"
                    value={theme.cyanAccent}
                    onChange={(e) => {
                      onThemeChange({
                        ...theme,
                        cyanAccent: e.target.value,
                        bronzeAccent: e.target.value,
                      });
                    }}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span>البطاقات</span>
                  <input
                    type="color"
                    value={theme.surfaceColor}
                    onChange={(e) => updateThemeField('surfaceColor', e.target.value)}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span>التظليل</span>
                  <input
                    type="color"
                    value={theme.highlightColor}
                    onChange={(e) => updateThemeField('highlightColor', e.target.value)}
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </label>
              </div>

              <label className="block text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between mb-1">
                  <span>الضبابية الزجاجية (Blur)</span>
                  <span className="tabular-nums text-[var(--text-primary)]">{theme.glassBlur}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={28}
                  value={theme.glassBlur}
                  onChange={(e) => updateThemeField('glassBlur', Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between mb-1">
                  <span>شفافية الواجهة</span>
                  <span className="tabular-nums text-[var(--text-primary)]">
                    {Math.round(theme.glassOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={55}
                  max={100}
                  value={Math.round(theme.glassOpacity * 100)}
                  onChange={(e) => updateThemeField('glassOpacity', Number(e.target.value) / 100)}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between mb-1">
                  <span>عرض البطاقة العائمة</span>
                  <span className="tabular-nums text-[var(--text-primary)]">{theme.cardWidth}px</span>
                </div>
                <input
                  type="range"
                  min={360}
                  max={640}
                  value={theme.cardWidth}
                  onChange={(e) => updateThemeField('cardWidth', Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between mb-1">
                  <span>حجم خط الترجمة</span>
                  <span className="tabular-nums text-[var(--text-primary)]">{theme.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={13}
                  max={20}
                  value={theme.fontSize}
                  onChange={(e) => updateThemeField('fontSize', Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </label>

              <label className="block text-[11px] text-[var(--text-secondary)]">
                <span className="block mb-1">الخط العربي للواجهة والبطاقة</span>
                <select
                  value={theme.fontFamily}
                  onChange={(e) => updateThemeField('fontFamily', e.target.value)}
                  className="ui-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <option value='"Reem Kufi", "Cairo", "Segoe UI", Tahoma, sans-serif'>
                    Reem Kufi (الافتراضي)
                  </option>
                  <option value='"Segoe UI", Tahoma, Arial, sans-serif'>Segoe UI / Tahoma</option>
                  <option value='"Amiri", "Traditional Arabic", serif'>Amiri / نسخ تقليدي</option>
                  <option value='system-ui, -apple-system, sans-serif'>خط النظام</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => {
                  setThemeJsonDraft(JSON.stringify(theme, null, 2));
                  setThemeModalOpen(true);
                }}
                className="ui-btn w-full px-3 py-1.5 rounded-lg text-xs cursor-pointer"
              >
                تصدير / استيراد CSS &amp; JSON
              </button>
            </div>

            {/* Session Activity Logs */}
            <div className="p-3 rounded-xl ui-card-inner space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)] m-0">سجل الجلسة المحلي</h3>
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="ui-btn px-2 py-0.5 rounded text-[11px] cursor-pointer"
                >
                  مسح
                </button>
              </div>
              <pre
                dir="ltr"
                className="font-mono text-[10px] leading-relaxed max-h-36 overflow-y-auto p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] m-0 whitespace-pre-wrap"
              >
                {aiLogs.length === 0
                  ? 'No requests recorded in this session yet.'
                  : aiLogs
                      .map((l) => {
                        const t = l.ts.slice(11, 19);
                        return l.status === 'ok'
                          ? `[${t}] ${l.task} -> ${l.winner} (${l.elapsedMs}ms)`
                          : `[${t}] ${l.task} -> ERROR (${l.elapsedMs}ms)`;
                      })
                      .join('\n')}
              </pre>
            </div>
          </div>
        )}
      </aside>

      {/* Theme Export / Import Modal */}
      {themeModalOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="glass-panel rounded-2xl w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)] m-0">
                تصدير واستيراد تصميم الواجهة (JSON &amp; CSS)
              </h3>
              <button
                type="button"
                onClick={() => setThemeModalOpen(false)}
                aria-label="إغلاق نافذة التصميم"
                className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <textarea
              dir="ltr"
              rows={9}
              value={themeJsonDraft}
              onChange={(e) => setThemeJsonDraft(e.target.value)}
              className="ui-input w-full rounded-xl p-3 font-mono text-xs"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  const css = `:root {\n  --bg-primary: ${theme.bgColor};\n  --bg-surface: ${theme.surfaceColor};\n  --bg-subtle: ${theme.subtleColor};\n  --border-subtle: ${theme.borderColor};\n  --accent-primary: ${theme.cyanAccent};\n  --highlight-bg: ${theme.highlightColor};\n  --glass-opacity: ${theme.glassOpacity};\n  --glass-blur: ${theme.glassBlur}px;\n  --font-ui: ${theme.fontFamily};\n  --card-width: ${theme.cardWidth}px;\n  --card-font-size: ${theme.fontSize}px;\n}`;
                  await navigator.clipboard.writeText(css);
                  onToast('تم نسخ متغيرات CSS إلى الحافظة.');
                }}
                className="ui-btn px-3 py-1.5 rounded-lg text-xs cursor-pointer"
              >
                نسخ متغيرات CSS
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const parsed = JSON.parse(themeJsonDraft);
                    onThemeChange({ ...theme, ...parsed });
                    setThemeModalOpen(false);
                    onToast('تم تطبيق التصميم المستورد.');
                  } catch {
                    onToast('تنسيق JSON غير صالح.');
                  }
                }}
                className="ui-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                تطبيق JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
