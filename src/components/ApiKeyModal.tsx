import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearUserApiKey,
  getUserApiKey,
  isPlausibleGeminiKey,
  setUserApiKey,
} from '../utils/apiKey.ts';
import { isExtensionMode, verifyKey } from '../services/aiClient.ts';

interface ApiKeyModalProps {
  open: boolean;
  promptMessage?: string;
  onClose: () => void;
  onKeyChanged: (hasKey: boolean) => void;
  onToast: (msg: string) => void;
}

type StatusState =
  | { kind: 'idle'; text: '' }
  | { kind: 'success'; text: string }
  | { kind: 'error'; text: string };

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  open,
  promptMessage,
  onClose,
  onKeyChanged,
  onToast,
}) => {
  const [draft, setDraft] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [testing, setTesting] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [status, setStatus] = useState<StatusState>({ kind: 'idle', text: '' });

  useEffect(() => {
    if (!open) return;
    const saved = getUserApiKey();
    setDraft(saved);
    setHasSavedKey(saved.length > 0);
    setRevealed(false);
    setStatus({ kind: 'idle', text: '' });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = () => {
    const clean = draft.trim();
    if (!clean) {
      setStatus({ kind: 'error', text: 'يرجى إدخال مفتاح Gemini API قبل الحفظ.' });
      return;
    }
    if (!isPlausibleGeminiKey(clean)) {
      setStatus({
        kind: 'error',
        text: 'صيغة المفتاح غير صحيحة. تأكد من لصق المفتاح كاملاً بدون مسافات.',
      });
      return;
    }
    setUserApiKey(clean);
    setHasSavedKey(true);
    onKeyChanged(true);
    setStatus({ kind: 'success', text: 'تم حفظ المفتاح في متصفحك بنجاح.' });
    onToast('تم حفظ مفتاح Gemini API محلياً في متصفحك.');
  };

  const handleClear = () => {
    clearUserApiKey();
    setDraft('');
    setHasSavedKey(false);
    onKeyChanged(false);
    setStatus({ kind: 'idle', text: '' });
    onToast('تم مسح مفتاح Gemini API من متصفحك.');
  };

  const handleVerify = async () => {
    const clean = draft.trim();
    if (!clean) {
      setStatus({ kind: 'error', text: 'يرجى إدخال المفتاح أولاً لاختباره.' });
      return;
    }
    if (!isPlausibleGeminiKey(clean)) {
      setStatus({
        kind: 'error',
        text: 'صيغة المفتاح غير صحيحة. تأكد من لصق المفتاح كاملاً بدون مسافات.',
      });
      return;
    }
    setTesting(true);
    setStatus({ kind: 'idle', text: '' });
    try {
      const data = await verifyKey(clean);
      if (!data?.valid) {
        setStatus({ kind: 'error', text: 'مفتاح Gemini API غير صالح. يرجى التحقق منه.' });
        return;
      }
      setStatus({ kind: 'success', text: 'المفتاح صالح ويعمل بنجاح. يمكنك الضغط على حفظ.' });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'تعذر الاتصال لاختبار المفتاح. حاول مرة أخرى.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        className="glass-panel rounded-2xl w-full max-w-md overflow-hidden border-[var(--border-subtle)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--accent-primary)] shrink-0">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2
              id="byok-modal-title"
              className="text-sm font-bold text-[var(--text-primary)] m-0 truncate"
            >
              مفتاح Gemini API الخاص بك
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المفتاح"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 bg-[var(--bg-surface)] text-xs leading-relaxed">
          {promptMessage && (
            <div className="p-2.5 rounded-xl ui-card-subtle text-[var(--text-primary)] font-medium">
              {promptMessage}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="byok-api-key-input"
              className="block font-semibold text-[var(--text-primary)]"
            >
              مفتاح Gemini API
            </label>
            <div className="relative flex items-center">
              <input
                id="byok-api-key-input"
                type={revealed ? 'text' : 'password'}
                dir="ltr"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (status.kind !== 'idle') setStatus({ kind: 'idle', text: '' });
                }}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                className="ui-input w-full rounded-xl py-2 ps-3 pe-10 font-mono text-xs placeholder:text-[var(--text-muted)]"
              />
              <button
                type="button"
                onClick={() => setRevealed((r) => !r)}
                aria-label={revealed ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                className="absolute right-2 w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
              >
                {revealed ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="p-2.5 rounded-xl ui-card-inner flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
            <ShieldCheck
              className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="m-0">
              {isExtensionMode() ? (
                <>
                  يُحفظ مفتاحك داخل التخزين المحلي لإضافة المتصفح فقط، وتُرسَل الطلبات مباشرة من المتصفح إلى Gemini API من Google دون أي خادم وسيط، ويمكنك مسحه في أي وقت.
                </>
              ) : (
                <>
                  يُحفظ مفتاحك داخل متصفحك فقط (<code>localStorage</code>) ولا يُخزَّن على الخادم. يُرسَل فقط عبر ترويسة الطلب لتنفيذ طلباتك الخاصة، ويمكنك مسحه في أي وقت.
                </>
              )}
            </p>
          </div>

          <div className="p-2.5 rounded-xl ui-card-inner flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--text-secondary)]">
              يمكنك إنشاء مفتاح Gemini مجاني خاص بك من:
            </span>
            <a
              href="https://aistudio.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              Google AI Studio
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>

          {status.kind === 'success' && (
            <div className="p-2.5 rounded-xl ui-card-subtle flex items-center gap-2 text-[var(--accent-primary)] font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{status.text}</span>
            </div>
          )}

          {status.kind === 'error' && (
            <div className="p-2.5 rounded-xl ui-danger-btn text-xs leading-relaxed">
              {status.text}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <button
            type="button"
            disabled={!hasSavedKey && !draft.trim()}
            onClick={handleClear}
            className="ui-danger-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            مسح المفتاح
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testing || !draft.trim()}
              onClick={handleVerify}
              className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {testing && (
                <span className="w-3 h-3 rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--accent-primary)] animate-spin" />
              )}
              اختبار المفتاح
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="ui-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              حفظ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
