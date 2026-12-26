import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  GraduationCap,
  Pin,
  Settings,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActiveDocMeta,
  AiLogEntry,
  TextSelectionPayload,
  TranslationDetails,
} from '../types.ts';
import type { MemoryStore } from '../utils/memory.ts';
import { buildAiHeaders, hasUserApiKey, parseAiErrorResponse } from '../utils/apiKey.ts';
import { InteractiveArabicMath, MathText } from './MathText.tsx';

interface TranslatorCardProps {
  visible: boolean;
  selection: TextSelectionPayload | null;
  docMeta: ActiveDocMeta | null;
  memoryStore: MemoryStore;
  onClose: () => void;
  onSendToTutor: (payload: { english: string; arabic: string; page: number }) => void;
  onOpenStudio: () => void;
  onRequireApiKey: (prompt?: string) => void;
  onLogActivity: (entry: Omit<AiLogEntry, 'ts'>) => void;
  onPin: (payload: { english: string; arabic: string; page: number }) => void;
  onMemoryChanged: () => void;
  onTranslationReady: (payload: { english: string; arabic: string; page: number }) => void;
  onToast: (msg: string) => void;
}

function renderHighlightedEnglish(source: string, match: string): React.ReactNode {
  if (!source) return null;
  if (!match) return source;
  const idx = source.toLowerCase().indexOf(match.toLowerCase());
  if (idx === -1) return source;
  return (
    <>
      {source.slice(0, idx)}
      <mark className="en-align-highlight">{source.slice(idx, idx + match.length)}</mark>
      {source.slice(idx + match.length)}
    </>
  );
}

function speakEnglish(text: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const enVoice =
    voices.find((v) => /^en[-_](US|GB)/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
  if (enVoice) utter.voice = enVoice;
  utter.lang = 'en-US';
  utter.rate = 0.98;
  window.speechSynthesis.speak(utter);
}

export const TranslatorCard: React.FC<TranslatorCardProps> = ({
  visible,
  selection,
  docMeta,
  memoryStore,
  onClose,
  onSendToTutor,
  onOpenStudio,
  onRequireApiKey,
  onLogActivity,
  onPin,
  onMemoryChanged,
  onTranslationReady,
  onToast,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  }>({ active: false, startX: 0, startY: 0, origLeft: 0, origTop: 0 });
  const pointerDownRef = useRef({ x: 0, y: 0 });

  const translateTokenRef = useRef(0);
  const detailsTokenRef = useRef(0);
  const alignTokenRef = useRef(0);

  const [pos, setPos] = useState({ left: 100, top: 100 });
  const [speedLabel, setSpeedLabel] = useState('جاهز');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorIsKeyIssue, setErrorIsKeyIssue] = useState(false);
  const [translation, setTranslation] = useState('');

  // Alignment state
  const [matchOpen, setMatchOpen] = useState(false);
  const [matchAr, setMatchAr] = useState('');
  const [matchEn, setMatchEn] = useState('');
  const [matchNote, setMatchNote] = useState('');
  const [activeWord, setActiveWord] = useState('');
  const [alignLoading, setAlignLoading] = useState(false);

  // Stage 2 details state
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsSpeed, setDetailsSpeed] = useState('');
  const [details, setDetails] = useState<TranslationDetails | null>(null);

  const clampPosition = useCallback((left: number, top: number) => {
    const el = cardRef.current;
    const width = el?.offsetWidth || 460;
    const height = Math.min(el?.offsetHeight || 280, window.innerHeight - 92);
    const margin = 12;
    const topFloor = 72;
    return {
      left: Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - width - margin)),
      top: Math.min(Math.max(topFloor, top), Math.max(topFloor, window.innerHeight - height - margin)),
    };
  }, []);

  // Position near selection when opened
  useEffect(() => {
    if (!visible || !selection) return;
    const cardWidth = Math.min(460, window.innerWidth - 24);
    const r = selection.rect;
    let left = r.left + r.width / 2 - cardWidth / 2;
    let top = r.bottom + 12;
    if (top + 280 > window.innerHeight - 16 && r.top - 292 >= 74) {
      top = r.top - 292;
    }
    setPos(clampPosition(left, top));
  }, [visible, selection, clampPosition]);

  // Run translation whenever selection changes
  useEffect(() => {
    if (!visible || !selection?.text) return;
    const token = ++translateTokenRef.current;
    detailsTokenRef.current += 1;
    alignTokenRef.current += 1;

    setError('');
    setErrorIsKeyIssue(false);
    setTranslation('');
    setMatchOpen(false);
    setMatchEn('');
    setMatchNote('');
    setActiveWord('');
    setDetailsExpanded(false);
    setDetails(null);
    setDetailsSpeed('');

    const docId = docMeta?.docId || 'default-doc';
    const docTitle = docMeta?.docTitle || docMeta?.fileName || '';
    const cached = memoryStore.getCached<{ t: string }>(docId, 't', selection.text);

    if (cached?.t) {
      memoryStore.pushContinuity(docId, selection.text, cached.t);
      setTranslation(cached.t);
      setSpeedLabel('ذاكرة · 1ms');
      setLoading(false);
      onTranslationReady({
        english: selection.text,
        arabic: cached.t,
        page: selection.pageNum,
      });
      onMemoryChanged();
      return;
    }

    if (!hasUserApiKey()) {
      setLoading(false);
      setSpeedLabel('مطلوب مفتاح API');
      setError('مطلوب إدخال مفتاح Gemini API الخاص بك أولاً لتنفيذ الترجمة السياقية.');
      setErrorIsKeyIssue(true);
      onRequireApiKey('أضف مفتاح Gemini API الخاص بك أولاً لتنفيذ الترجمة السياقية.');
      return;
    }

    const t0 = Date.now();
    setLoading(true);
    setSpeedLabel('جاري الترجمة...');

    const glossary = memoryStore.findRelevantGlossary(docId, selection.text, 7);
    const continuity = memoryStore.getContinuity(docId);
    const profile = memoryStore.getDocProfile(docId);

    fetch('/api/ai/translate', {
      method: 'POST',
      headers: buildAiHeaders(),
      body: JSON.stringify({
        text: selection.text,
        contextSnippet: selection.contextSnippet,
        docTitle,
        profile,
        glossary: glossary.map((g) => ({
          term: g.term,
          contextual_meaning: g.contextual_meaning,
        })),
        continuity: continuity.map((c) => ({ en: c.en, ar: c.ar })),
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const parsed = parseAiErrorResponse(res.status, data);
          const err = new Error(parsed.message) as Error & {
            shouldOpenKeyModal?: boolean;
            isKeyIssue?: boolean;
          };
          err.shouldOpenKeyModal = parsed.shouldOpenKeyModal;
          err.isKeyIssue = parsed.isKeyIssue;
          throw err;
        }
        return data;
      })
      .then((data) => {
        if (token !== translateTokenRef.current) return;
        memoryStore.setCached(docId, 't', selection.text, { t: data.translation });
        memoryStore.pushContinuity(docId, selection.text, data.translation);
        setTranslation(data.translation);
        setSpeedLabel(`${data.winner} · ${data.elapsedMs}ms`);
        setLoading(false);
        onLogActivity({
          task: 'translate',
          status: 'ok',
          winner: data.winner || 'Gemini',
          elapsedMs: data.elapsedMs || Math.max(1, Date.now() - t0),
        });
        onTranslationReady({
          english: selection.text,
          arabic: data.translation,
          page: selection.pageNum,
        });
        onMemoryChanged();
      })
      .catch((err) => {
        if (token !== translateTokenRef.current) return;
        const typedErr = err as Error & { shouldOpenKeyModal?: boolean; isKeyIssue?: boolean };
        setLoading(false);
        setSpeedLabel('تعذر');
        setError(typedErr instanceof Error ? typedErr.message : 'حدث خطأ أثناء الترجمة.');
        setErrorIsKeyIssue(Boolean(typedErr?.isKeyIssue));
        onLogActivity({
          task: 'translate',
          status: 'error',
          winner: null,
          elapsedMs: Math.max(1, Date.now() - t0),
        });
        if (typedErr?.shouldOpenKeyModal) {
          onRequireApiKey(typedErr.message);
        }
      });
  }, [visible, selection?.text, selection?.pageNum, docMeta?.docId]);

  // Global mouse move/up for dragging
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      setPos(clampPosition(dragStateRef.current.origLeft + dx, dragStateRef.current.origTop + dy));
    };
    const onUp = () => {
      dragStateRef.current.active = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [clampPosition]);

  const fetchDetails = async (simplify = false) => {
    if (!selection?.text) return;
    const token = ++detailsTokenRef.current;
    const docId = docMeta?.docId || 'default-doc';
    const docTitle = docMeta?.docTitle || docMeta?.fileName || '';

    if (!simplify) {
      const hit = memoryStore.getCached<TranslationDetails>(docId, 'details', selection.text);
      if (hit?.why_this_meaning) {
        setDetails(hit);
        setDetailsSpeed('ذاكرة · 1ms');
        setDetailsLoading(false);
        return;
      }
    }

    if (!hasUserApiKey()) {
      setDetailsSpeed('مطلوب مفتاح API');
      onRequireApiKey('أضف مفتاح Gemini API الخاص بك أولاً لجلب الشرح التفصيلي.');
      return;
    }

    const t0 = Date.now();
    setDetailsLoading(true);
    setDetailsSpeed(simplify ? 'جارٍ التبسيط...' : 'جارٍ التحليل...');
    try {
      const res = await fetch('/api/ai/explain-details', {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({
          text: selection.text,
          translation,
          contextSnippet: selection.contextSnippet,
          docTitle,
          profile: memoryStore.getDocProfile(docId),
          simplify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseAiErrorResponse(res.status, data);
        if (parsed.shouldOpenKeyModal) onRequireApiKey(parsed.message);
        throw new Error(parsed.message);
      }
      if (token !== detailsTokenRef.current) return;

      if (!simplify) {
        memoryStore.setCached(docId, 'details', selection.text, data.details);
      }
      if (Array.isArray(data.details?.key_terms) && data.details.key_terms.length > 0) {
        memoryStore.learnGlossaryTerms(docId, data.details.key_terms);
      }
      setDetails(data.details);
      setDetailsSpeed(`${data.winner} · ${data.elapsedMs}ms`);
      onLogActivity({
        task: simplify ? 'simplify-details' : 'explain-details',
        status: 'ok',
        winner: data.winner || 'Gemini',
        elapsedMs: data.elapsedMs || Math.max(1, Date.now() - t0),
      });
      onMemoryChanged();
    } catch (err) {
      if (token !== detailsTokenRef.current) return;
      setDetailsSpeed('تعذر التحليل');
      onLogActivity({
        task: simplify ? 'simplify-details' : 'explain-details',
        status: 'error',
        winner: null,
        elapsedMs: Math.max(1, Date.now() - t0),
      });
      setDetails({
        why_this_meaning: err instanceof Error ? err.message : 'تعذر جلب الشرح التفصيلي.',
        literal_vs_contextual: '',
        grammar_and_nuance: '',
        key_terms: [],
      });
    } finally {
      if (token === detailsTokenRef.current) setDetailsLoading(false);
    }
  };

  const runWordAlignment = async (arabicPhrase: string) => {
    if (!selection?.text || !arabicPhrase) return;
    const token = ++alignTokenRef.current;

    setMatchOpen(true);
    setMatchAr(arabicPhrase);
    setMatchEn('');
    setMatchNote('');
    setAlignLoading(true);

    // 1. Check current details key_terms
    const cleanAr = arabicPhrase.trim().replace(/^ال/, '');
    const localTerm = details?.key_terms?.find((kt) => {
      const cm = (kt.contextual_meaning || '').trim();
      return cm === arabicPhrase.trim() || cm.includes(cleanAr) || cleanAr.includes(cm.replace(/^ال/, ''));
    });
    if (localTerm) {
      setMatchEn(localTerm.term);
      setMatchNote(localTerm.reason || `المعنى السياقي: ${localTerm.contextual_meaning}`);
      setAlignLoading(false);
      return;
    }

    // 2. Check Layer 2 cumulative glossary
    const docId = docMeta?.docId || 'default-doc';
    const gHit = memoryStore.findGlossaryByArabic(docId, arabicPhrase, selection.text);
    if (gHit) {
      setMatchEn(gHit.term);
      setMatchNote(gHit.reason || `المعنى السياقي: ${gHit.contextual_meaning}`);
      setAlignLoading(false);
      return;
    }

    // 3. Call server alignment API
    if (!hasUserApiKey()) {
      setAlignLoading(false);
      setMatchNote('أضف مفتاح Gemini API الخاص بك أولاً لاستخدام المطابقة الذكية.');
      onRequireApiKey('أضف مفتاح Gemini API الخاص بك أولاً لاستخدام المطابقة الذكية.');
      return;
    }
    const t0 = Date.now();
    try {
      const res = await fetch('/api/ai/align-word', {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({
          arabicPhrase,
          englishSource: selection.text,
          arabicTranslation: translation,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseAiErrorResponse(res.status, data);
        if (parsed.shouldOpenKeyModal) onRequireApiKey(parsed.message);
        throw new Error(parsed.message);
      }
      if (token !== alignTokenRef.current) return;
      setMatchEn(data.en || '');
      setMatchNote(data.note || '');
      onLogActivity({
        task: 'align-word',
        status: 'ok',
        winner: data.winner || 'Gemini',
        elapsedMs: data.elapsedMs || Math.max(1, Date.now() - t0),
      });
    } catch (err) {
      if (token !== alignTokenRef.current) return;
      setMatchEn('');
      setMatchNote(err instanceof Error ? err.message : 'تعذر تحديد المقابل.');
      onLogActivity({
        task: 'align-word',
        status: 'error',
        winner: null,
        elapsedMs: Math.max(1, Date.now() - t0),
      });
    } finally {
      if (token === alignTokenRef.current) setAlignLoading(false);
    }
  };

  if (!visible || !selection) return null;

  const snippetHtml = (() => {
    if (!matchEn || !selection.text) return null;
    const idx = selection.text.toLowerCase().indexOf(matchEn.toLowerCase());
    if (idx === -1) return null;
    const start = Math.max(0, idx - 36);
    const end = Math.min(selection.text.length, idx + matchEn.length + 36);
    const slice = selection.text.slice(start, end);
    return (
      <div
        dir="ltr"
        className="font-sans text-xs leading-relaxed px-2.5 py-1.5 rounded-lg ui-card-inner text-[var(--text-secondary)]"
      >
        {start > 0 ? '...' : ''}
        {renderHighlightedEnglish(slice, matchEn)}
        {end < selection.text.length ? '...' : ''}
      </div>
    );
  })();

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="بطاقة الترجمة السياقية"
      dir="rtl"
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        width: 'var(--card-width)',
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100vh - 96px)',
      }}
      className="fixed z-40 glass-panel rounded-2xl flex flex-col overflow-hidden border-[var(--border-subtle)]"
    >
      {/* Draggable Header */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const rect = cardRef.current?.getBoundingClientRect();
          if (!rect) return;
          dragStateRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            origLeft: rect.left,
            origTop: rect.top,
          };
          e.preventDefault();
        }}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-xs text-[var(--text-primary)] whitespace-nowrap">
            ContextLens AI
          </span>
          <span aria-hidden="true" className="text-[var(--text-muted)] text-xs">
            ·
          </span>
          <span className="text-[11px] text-[var(--accent-primary)] font-medium truncate tabular-nums">
            {speedLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => speakEnglish(selection.text)}
            aria-label="استماع للنص الإنجليزي"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() =>
              onSendToTutor({
                english: selection.text,
                arabic: translation,
                page: selection.pageNum,
              })
            }
            aria-label="إرسال إلى مساعد توماس"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--accent-primary)] transition-colors cursor-pointer"
          >
            <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenStudio}
            aria-label="استوديو التصميم"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              window.speechSynthesis?.cancel();
              onClose();
            }}
            aria-label="إغلاق بطاقة الترجمة"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 overflow-y-auto space-y-3 bg-[var(--bg-surface)]">
        {loading && (
          <div className="flex items-center gap-2.5 text-sm text-[var(--accent-primary)] py-2">
            <span className="w-4 h-4 rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)] animate-spin" />
            <span>جارٍ إعداد الترجمة السياقية...</span>
          </div>
        )}

        {error && (
          <div dir="auto" className="ui-danger-btn p-3 rounded-lg text-xs leading-relaxed space-y-2">
            <div>{error}</div>
            {errorIsKeyIssue && (
              <button
                type="button"
                onClick={() => onRequireApiKey('')}
                className="ui-btn px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
              >
                إدارة مفتاح Gemini API
              </button>
            )}
          </div>
        )}

        {translation && (
          <div
            style={{ fontSize: 'var(--card-font-size)' }}
            className="leading-[1.9] text-[var(--text-primary)] select-text"
            onMouseDown={(e) => {
              pointerDownRef.current = { x: e.clientX, y: e.clientY };
            }}
            onMouseUp={(e) => {
              if (e.button !== 0) return;
              const dist = Math.hypot(
                e.clientX - pointerDownRef.current.x,
                e.clientY - pointerDownRef.current.y,
              );
              if (dist < 6) {
                window.getSelection()?.removeAllRanges();
                const target = e.target as HTMLElement;
                if (target.closest('.katex, .math-inline, .math-display')) return;
                const wordEl = target.closest('.ar-word') as HTMLElement | null;
                if (wordEl?.dataset.word) {
                  setActiveWord(wordEl.dataset.word);
                  runWordAlignment(wordEl.dataset.word);
                }
              } else {
                const phrase = window.getSelection()?.toString().trim() || '';
                if (phrase.length >= 2 && phrase.length <= 120) {
                  setActiveWord('');
                  runWordAlignment(phrase);
                }
              }
            }}
          >
            <InteractiveArabicMath text={translation} activeWord={activeWord} />
          </div>
        )}

        {/* Interactive Word Alignment Box */}
        {matchOpen && (
          <div className="p-3 rounded-xl ui-card-subtle space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-[var(--text-secondary)]">
                المطابقة: <strong className="text-[var(--accent-primary)]">{matchAr}</strong>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!matchEn}
                  onClick={() => speakEnglish(matchEn)}
                  className="ui-btn inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                  نطق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    alignTokenRef.current += 1;
                    setMatchOpen(false);
                    setMatchEn('');
                    setActiveWord('');
                  }}
                  aria-label="إغلاق المطابقة"
                  className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-[var(--text-muted)]">المقابل:</span>
              <span
                dir="ltr"
                className="font-sans font-semibold text-xs text-[var(--text-primary)] bg-[var(--highlight-bg)] border border-[var(--accent-primary)] px-2 py-0.5 rounded"
              >
                {alignLoading ? 'جارٍ المطابقة...' : matchEn || 'غير محدد'}
              </span>
            </div>

            {matchNote && (
              <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                <MathText text={matchNote} />
              </div>
            )}

            {snippetHtml}
          </div>
        )}

        {/* Stage 2 Details */}
        {detailsExpanded && (
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>النص الإنجليزي الأصلي</span>
              {detailsSpeed && (
                <span className="text-[11px] text-[var(--accent-primary)]">{detailsSpeed}</span>
              )}
            </div>
            <div
              dir="ltr"
              className="font-sans text-xs leading-relaxed p-2.5 rounded-lg ui-card-inner text-[var(--text-secondary)]"
            >
              {renderHighlightedEnglish(selection.text, matchEn)}
            </div>

            {detailsLoading && (
              <div className="flex items-center gap-2 text-xs text-[var(--accent-primary)]">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)] animate-spin" />
                <span>جارٍ تحليل السياق والمصطلحات...</span>
              </div>
            )}

            {details && !detailsLoading && (
              <div className="space-y-2.5 text-xs leading-relaxed">
                {details.why_this_meaning && (
                  <div className="p-2.5 rounded-lg ui-card-inner">
                    <div className="font-bold text-[var(--accent-primary)] mb-1">
                      لماذا هذا المعنى السياقي؟
                    </div>
                    <MathText text={details.why_this_meaning} />
                  </div>
                )}
                {details.literal_vs_contextual && (
                  <div className="p-2.5 rounded-lg ui-card-inner">
                    <div className="font-bold text-[var(--accent-primary)] mb-1">
                      الحرفي مقابل السياقي
                    </div>
                    <MathText text={details.literal_vs_contextual} />
                  </div>
                )}
                {details.key_terms?.length > 0 && (
                  <div className="p-2.5 rounded-lg ui-card-inner space-y-2">
                    <div className="font-bold text-[var(--accent-primary)]">المصطلحات المحورية</div>
                    {details.key_terms.map((kt, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="font-sans font-semibold text-[var(--text-primary)]">
                            {kt.term}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[var(--accent-primary)]">
                              <MathText text={kt.contextual_meaning} />
                            </span>
                            <button
                              type="button"
                              onClick={() => speakEnglish(kt.term)}
                              aria-label={`نطق ${kt.term}`}
                              className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        {kt.reason && (
                          <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                            <MathText text={kt.reason} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {details.grammar_and_nuance && (
                  <div className="p-2.5 rounded-lg ui-card-inner">
                    <div className="font-bold text-[var(--accent-primary)] mb-1">
                      الصياغة والدقة العلمية
                    </div>
                    <MathText text={details.grammar_and_nuance} />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fetchDetails(true)}
                  className="ui-btn px-3 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap"
                >
                  تبسيط الشرح
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => {
            const next = !detailsExpanded;
            setDetailsExpanded(next);
            if (next && !details) fetchDetails(false);
          }}
          className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
        >
          {detailsExpanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              إخفاء التفاصيل
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              إظهار المزيد
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!translation}
            onClick={async () => {
              if (!translation) return;
              await navigator.clipboard.writeText(translation);
              onToast('تم نسخ الترجمة إلى الحافظة.');
            }}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3 h-3" aria-hidden="true" />
            نسخ
          </button>
          <button
            type="button"
            disabled={!translation}
            onClick={() => {
              if (!translation) return;
              onPin({
                english: selection.text,
                arabic: translation,
                page: selection.pageNum,
              });
            }}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Pin className="w-3 h-3 text-[var(--accent-primary)]" aria-hidden="true" />
            تثبيت
          </button>
        </div>
      </div>
    </div>
  );
};
