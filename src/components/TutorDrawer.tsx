import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  GraduationCap,
  Maximize2,
  Minimize2,
  Paperclip,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveDocMeta, AiLogEntry, TutorMessage } from '../types.ts';
import type { MemoryStore } from '../utils/memory.ts';
import { buildAiHeaders, hasUserApiKey, parseAiErrorResponse } from '../utils/apiKey.ts';
import { MarkdownMath, MathText } from './MathText.tsx';

interface TutorDrawerProps {
  open: boolean;
  attachedText: string;
  docMeta: ActiveDocMeta | null;
  memoryStore: MemoryStore;
  onOpen: () => void;
  onClose: () => void;
  onClearAttached: () => void;
  onGrabSelection: () => boolean;
  onRequireApiKey: (prompt?: string) => void;
  onLogActivity: (entry: Omit<AiLogEntry, 'ts'>) => void;
  onToast: (msg: string) => void;
}

const QUICK_CHIPS = [
  { id: 'grab', label: 'جلب المظلّل / آخر ترجمة' },
  { id: 'derive', label: 'اشتقاق خطوة بخطوة' },
  { id: 'mech', label: 'تطبيق ميكانيكي' },
  { id: 'simplify', label: 'شرح مبسّط' },
  { id: 'example', label: 'مثال محلول' },
] as const;

const CHIP_PROMPTS: Record<string, string> = {
  derive:
    'اشرح واشتق هذه المسألة أو المفهوم **خطوة بخطوة** دون القفز عن أي خطوة جبرية، مع التحقق من شروط النظرية وقيود المجال والوحدات.',
  mech: 'وضّح الحدس الفيزيائي لهذا المفهوم واربطه بتطبيق عملي واضح في **الهندسة الميكانيكية** (مثل الحركة أو الشغل والطاقة أو العزم أو الموائع أو انتقال الحرارة) مع المعادلات والوحدات.',
  simplify: 'اشرح هذا المقطع بأسلوب **مبسّط وواضح** مع تعريف كل رمز ومتغير رياضي أو فيزيائي وارد فيه.',
  example:
    "قدّم **مثالاً محلولاً** على نمط تمارين Thomas' Calculus يوضح تطبيق هذه القاعدة خطوة بخطوة مع التحقق من الأبعاد والوحدات الهندسية.",
};

export const TutorDrawer: React.FC<TutorDrawerProps> = ({
  open,
  attachedText,
  docMeta,
  memoryStore,
  onOpen,
  onClose,
  onClearAttached,
  onGrabSelection,
  onRequireApiKey,
  onLogActivity,
  onToast,
}) => {
  const [wide, setWide] = useState(false);
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, busy]);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || busy) return;

    if (!hasUserApiKey()) {
      onRequireApiKey('أضف مفتاح Gemini API الخاص بك أولاً لاستخدام مساعد توماس.');
      return;
    }

    const t0 = Date.now();
    const userMsg: TutorMessage = {
      id: `${Date.now()}-u`,
      role: 'user',
      content: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);

    try {
      const docId = docMeta?.docId || 'default-doc';
      const res = await fetch('/api/ai/tutor-chat', {
        method: 'POST',
        headers: buildAiHeaders(),
        body: JSON.stringify({
          docTitle: docMeta?.docTitle || docMeta?.fileName || '',
          profile: memoryStore.getDocProfile(docId),
          attachedText,
          messages: nextHistory
            .filter((m) => !m.isError)
            .slice(-12)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseAiErrorResponse(res.status, data);
        if (parsed.shouldOpenKeyModal) onRequireApiKey(parsed.message);
        throw new Error(parsed.message);
      }

      onLogActivity({
        task: 'tutor-chat',
        status: 'ok',
        winner: data.winner || 'Gemini',
        elapsedMs: data.elapsedMs || Math.max(1, Date.now() - t0),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          role: 'assistant',
          content: data.text,
          metaLabel: `${data.winner} · ${data.elapsedMs}ms`,
        },
      ]);
    } catch (err) {
      onLogActivity({
        task: 'tutor-chat',
        status: 'error',
        winner: null,
        elapsedMs: Math.max(1, Date.now() - t0),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-e`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'تعذر الاتصال بمساعد توماس.',
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleChip = (chipId: string) => {
    if (chipId === 'grab') {
      onGrabSelection();
      return;
    }
    if (!attachedText) {
      onGrabSelection();
    }
    const prompt = CHIP_PROMPTS[chipId];
    if (prompt) sendMessage(prompt);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={onOpen}
          aria-label="فتح مساعد توماس"
          className="tutor-edge-handle ui-btn-primary fixed left-0 top-1/2 -translate-y-1/2 z-30 py-3.5 px-2 rounded-r-xl border-l-0 text-xs font-semibold shadow-md cursor-pointer"
        >
          مساعد توماس
        </button>
      )}

      <aside
        aria-label="مساعد توماس للرياضيات"
        dir="rtl"
        className={`fixed left-3 top-[70px] bottom-3 z-30 glass-panel rounded-2xl flex flex-col overflow-hidden transition-transform duration-200 max-w-[calc(100vw-24px)] ${
          wide ? 'w-[min(680px,54vw)]' : 'w-[420px]'
        } ${open ? 'translate-x-0 opacity-100' : '-translate-x-[115%] opacity-0 pointer-events-none'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-primary)] shrink-0">
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold m-0 truncate text-[var(--accent-primary)]">
                مساعد توماس
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] m-0 truncate">
                الرياضيات التطبيقية والهندسة الميكانيكية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setWide((w) => !w)}
              aria-label={wide ? 'تضييق عرض المساعد' : 'توسيع عرض المساعد'}
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
            >
              {wide ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMessages([])}
              aria-label="بدء محادثة جديدة"
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق مساعد توماس"
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Attached Passage Context */}
        {attachedText && (
          <div className="mx-3 mt-2.5 p-2.5 rounded-xl ui-card-subtle">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--accent-primary)] mb-1">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Paperclip className="w-3 h-3" aria-hidden="true" />
                نص مرفق من الكتاب
              </span>
              <button
                type="button"
                onClick={onClearAttached}
                aria-label="إزالة النص المرفق"
                className="p-0.5 rounded hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
            <div dir="ltr" className="font-sans text-xs text-[var(--text-primary)] line-clamp-3">
              {attachedText}
            </div>
          </div>
        )}

        {/* Quick Action Chips */}
        <div className="flex flex-wrap gap-1.5 px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/60">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => handleChip(chip.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                chip.id === 'grab' ? 'ui-btn-primary font-semibold' : 'ui-btn-soft'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-3 bg-[var(--bg-surface)]">
          {messages.length === 0 && (
            <div className="text-center p-5 rounded-xl bg-[var(--bg-primary)] border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
              <GraduationCap
                className="w-8 h-8 mx-auto mb-2 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-[var(--text-primary)] mb-1">
                مرحباً بك في مساعد توماس
              </h3>
              <p className="m-0">
                ظلّل أي نص أو معادلة في الكتاب ثم اضغط <strong>&quot;جلب المظلّل / آخر ترجمة&quot;</strong> أو اكتب سؤالك هنا للحصول على اشتقاقات كاملة خطوة بخطوة.
              </p>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div
                  key={msg.id}
                  className="ms-auto max-w-[90%] rounded-xl px-3.5 py-2.5 ui-card-subtle text-xs md:text-sm leading-relaxed"
                >
                  <MathText text={msg.content} />
                </div>
              );
            }
            if (msg.isError) {
              return (
                <div
                  key={msg.id}
                  dir="auto"
                  className="ui-danger-btn rounded-xl px-3.5 py-2.5 text-xs leading-relaxed space-y-2"
                >
                  <div>{msg.content}</div>
                  {/(مفتاح|صلاحية)/.test(msg.content) && (
                    <button
                      type="button"
                      onClick={() => onRequireApiKey('')}
                      className="ui-btn px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                    >
                      إدارة مفتاح Gemini API
                    </button>
                  )}
                </div>
              );
            }
            return (
              <div
                key={msg.id}
                className="rounded-xl px-3.5 py-3 ui-card-inner text-xs md:text-[13.5px] leading-relaxed"
              >
                <MarkdownMath text={msg.content} />
                <div className="mt-2.5 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="tabular-nums">{msg.metaLabel}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(msg.content);
                      onToast('تم نسخ إجابة المساعد.');
                    }}
                    className="ui-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    نسخ
                  </button>
                </div>
              </div>
            );
          })}

          {busy && (
            <div className="rounded-xl px-3.5 py-3 ui-card-inner flex items-center gap-2.5 text-xs text-[var(--accent-primary)]">
              <span className="w-4 h-4 rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)] animate-spin" />
              <span>مساعد توماس يُعدّ الاشتقاق والشرح...</span>
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-end gap-2 p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            rows={2}
            aria-label="سؤال لمساعد توماس"
            placeholder="اكتب سؤالك هنا... (Enter للإرسال)"
            className="flex-1 min-w-0 resize-none rounded-xl px-3 py-2 bg-[var(--bg-surface)] border border-[var(--accent-primary)] text-xs md:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--highlight-bg)]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="إرسال السؤال"
            className="ui-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            إرسال
          </button>
        </form>
      </aside>
    </>
  );
};
