import type { DocProfile, TranslationDetails } from '../types.ts';
import {
  buildAiHeaders,
  getUserApiKey,
  isPlausibleGeminiKey,
  parseAiErrorResponse,
} from '../utils/apiKey.ts';
import {
  restoreLatexControlChars,
  safeParseJson,
  stripThinkBlocks,
} from '../utils/jsonRepair.ts';
import {
  THOMAS_CALCULUS_PROFILE,
  buildAlignWordPrompt,
  buildDetailsPrompt,
  buildDocProfilePrompt,
  buildTranslationPrompt,
  buildTutorSystemPrompt,
  isThomasCalculus,
} from '../utils/prompts.ts';

export const GEMINI_MODEL_NAME = 'gemini-3.5-flash-lite';
export const GEMINI_MODEL_LABEL = 'Gemini 3.5 Flash Lite';
export const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';

export type AppTarget = 'web' | 'extension';

export function getAppTarget(): AppTarget {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_APP_TARGET
      : undefined;
  return raw === 'extension' ? 'extension' : 'web';
}

export function isExtensionMode(): boolean {
  return getAppTarget() === 'extension';
}

export class AiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly shouldOpenKeyModal: boolean;
  public readonly isKeyIssue: boolean;

  constructor(opts: {
    message: string;
    code: string;
    status: number;
    shouldOpenKeyModal?: boolean;
    isKeyIssue?: boolean;
  }) {
    super(opts.message);
    this.name = 'AiClientError';
    this.code = opts.code;
    this.status = opts.status;
    this.shouldOpenKeyModal = Boolean(opts.shouldOpenKeyModal);
    this.isKeyIssue = Boolean(opts.isKeyIssue);
  }
}

export interface VerifyKeyResult {
  valid: boolean;
}

export interface DocProfilePayload {
  docTitle: string;
  sampleText: string;
}

export interface DocProfileResult {
  profile: DocProfile;
  winner: string;
  elapsedMs: number;
  fromPreset?: boolean;
}

export interface TranslatePayload {
  text: string;
  contextSnippet?: string;
  docTitle?: string;
  profile?: DocProfile | null;
  glossary?: Array<{ term: string; contextual_meaning: string }>;
  continuity?: Array<{ en: string; ar: string }>;
}

export interface TranslateResult {
  translation: string;
  winner: string;
  elapsedMs: number;
}

export interface ExplainDetailsPayload {
  text: string;
  translation: string;
  contextSnippet?: string;
  docTitle?: string;
  profile?: DocProfile | null;
  simplify?: boolean;
}

export interface ExplainDetailsResult {
  details: TranslationDetails;
  winner: string;
  elapsedMs: number;
}

export interface AlignWordPayload {
  arabicPhrase: string;
  englishSource: string;
  arabicTranslation?: string;
}

export interface AlignWordResult {
  en: string;
  note: string;
  source: 'ai';
  winner: string;
  elapsedMs: number;
}

export interface TutorChatPayload {
  docTitle?: string;
  profile?: DocProfile | null;
  attachedText?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface TutorChatResult {
  text: string;
  winner: string;
  elapsedMs: number;
}

interface AiClientOptions {
  target?: AppTarget;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

function safeString(val: unknown, maxLen = 6000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

/**
 * Mirrors @google/genai v2.32.x extraction of trailing model_output text from
 * an Interactions API response body.
 */
export function extractInteractionOutputText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const obj = payload as Record<string, unknown>;
  if (typeof obj.output_text === 'string' && obj.output_text) {
    return obj.output_text;
  }

  const steps = Array.isArray(obj.steps) ? obj.steps : [];
  const textParts: string[] = [];
  let collecting = false;

  outer: for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Record<string, unknown> | null;
    if (!step || typeof step !== 'object') continue;
    const type = step.type;
    if (type === 'user_input') break;
    if (type === 'thought') continue;
    if (type !== 'model_output') {
      if (collecting) break;
      continue;
    }
    const content = Array.isArray(step.content) ? step.content : [];
    for (let j = content.length - 1; j >= 0; j--) {
      const item = content[j] as Record<string, unknown> | null;
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'text') {
        collecting = true;
        textParts.push(typeof item.text === 'string' ? item.text : '');
      } else if (collecting) {
        break outer;
      }
    }
  }

  return textParts.reverse().join('');
}

export function mapGeminiHttpError(status: number, body: unknown): AiClientError {
  const errObj =
    body && typeof body === 'object' && (body as Record<string, unknown>).error
      ? ((body as Record<string, unknown>).error as Record<string, unknown>)
      : null;
  const statusStr = typeof errObj?.status === 'string' ? errObj.status : '';
  const msgStr = typeof errObj?.message === 'string' ? errObj.message : '';
  const combined = `${statusStr} ${msgStr}`;

  if (
    status === 401 ||
    /API_KEY_INVALID|invalid api key|api key not valid|UNAUTHENTICATED/i.test(combined)
  ) {
    return new AiClientError({
      status: 401,
      code: 'INVALID_API_KEY',
      message: 'مفتاح Gemini API غير صالح. يرجى التحقق منه أو تحديثه في إعدادات المفتاح.',
      isKeyIssue: true,
    });
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(combined)) {
    return new AiClientError({
      status: 403,
      code: 'FORBIDDEN_API_KEY',
      message: 'لا يملك هذا المفتاح صلاحية الوصول المطلوبة. يرجى التحقق من صلاحيات المفتاح.',
      isKeyIssue: true,
    });
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(combined)) {
    return new AiClientError({
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'تم بلوغ حد الاستخدام أو الحصة (Quota) لمفتاحك. يرجى المحاولة لاحقاً.',
    });
  }
  if (status === 504) {
    return new AiClientError({
      status: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'انتهت مهلة الاتصال بخدمة Gemini. يرجى المحاولة مرة أخرى.',
    });
  }
  return new AiClientError({
    status: status >= 400 ? status : 502,
    code: 'AI_REQUEST_FAILED',
    message: 'تعذر إتمام الطلب حالياً. يرجى المحاولة مرة أخرى.',
  });
}

function getRequiredExtensionKey(overrideKey?: string): string {
  const key = (overrideKey !== undefined ? overrideKey : getUserApiKey()).trim();
  if (!key || !isPlausibleGeminiKey(key)) {
    throw new AiClientError({
      status: 401,
      code: 'MISSING_API_KEY',
      message: 'مطلوب إدخال مفتاح Gemini API الخاص بك أولاً.',
      shouldOpenKeyModal: true,
      isKeyIssue: true,
    });
  }
  return key;
}

async function callGeminiDirect(params: {
  apiKey: string;
  input: string;
  systemInstruction?: string;
  thinkingLevel?: 'minimal' | 'low';
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchFn = params.fetchImpl || fetch;
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 20000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const payload: Record<string, unknown> = {
    model: GEMINI_MODEL_NAME,
    input: params.input,
    generation_config: {
      thinking_level: params.thinkingLevel || 'minimal',
    },
    store: false,
  };
  if (params.systemInstruction) {
    payload.system_instruction = params.systemInstruction;
  }

  let res: Response;
  try {
    res = await fetchFn(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiClientError({
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        message: 'انتهت مهلة الاتصال بخدمة Gemini. يرجى المحاولة مرة أخرى.',
      });
    }
    throw new AiClientError({
      status: 502,
      code: 'NETWORK_ERROR',
      message: 'تعذر الاتصال بخدمة Gemini. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.',
    });
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw mapGeminiHttpError(res.status, data);
  }
  return extractInteractionOutputText(data);
}

async function callWebApi<T>(
  endpoint: string,
  body?: unknown,
  opts?: AiClientOptions,
): Promise<T> {
  const fetchFn = opts?.fetchImpl || fetch;
  let res: Response;
  try {
    res = await fetchFn(endpoint, {
      method: 'POST',
      headers: buildAiHeaders(opts?.apiKey),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AiClientError({
      status: 502,
      code: 'NETWORK_ERROR',
      message: 'تعذر الاتصال بالخادم حالياً. يرجى المحاولة مرة أخرى.',
    });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const parsed = parseAiErrorResponse(res.status, data);
    throw new AiClientError({
      status: res.status,
      code: parsed.code,
      message: parsed.message,
      shouldOpenKeyModal: parsed.shouldOpenKeyModal,
      isKeyIssue: parsed.isKeyIssue,
    });
  }
  return data as T;
}

export async function verifyKey(
  apiKey: string,
  opts?: AiClientOptions,
): Promise<VerifyKeyResult> {
  const runExt = async () => {
    const key = getRequiredExtensionKey(apiKey);
    await callGeminiDirect({
      apiKey: key,
      input: 'OK',
      thinkingLevel: 'minimal',
      timeoutMs: 12000,
      fetchImpl: opts?.fetchImpl,
    });
    return { valid: true };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  const data = await callWebApi<{ valid?: boolean }>('/api/ai/verify-key', undefined, {
    ...opts,
    apiKey,
  });
  return { valid: Boolean(data?.valid) };
}

export async function docProfile(
  payload: DocProfilePayload,
  opts?: AiClientOptions,
): Promise<DocProfileResult> {
  const runExt = async (): Promise<DocProfileResult> => {
    const t0 = Date.now();
    const key = getRequiredExtensionKey(opts?.apiKey);
    const docTitle = safeString(payload.docTitle, 300);
    const sampleText = safeString(payload.sampleText, 6000);

    if (isThomasCalculus(docTitle, sampleText)) {
      return {
        profile: THOMAS_CALCULUS_PROFILE,
        winner: 'إعداد مسبق ذكي',
        elapsedMs: 1,
        fromPreset: true,
      };
    }
    if (!sampleText) {
      throw new AiClientError({
        status: 400,
        code: 'INVALID_INPUT',
        message: 'لا يتوفر نص كافٍ من المستند لتحليله.',
      });
    }

    const { systemPrompt, userPrompt } = buildDocProfilePrompt({ docTitle, sampleText });
    const rawText = await callGeminiDirect({
      apiKey: key,
      input: userPrompt,
      systemInstruction: systemPrompt,
      thinkingLevel: 'low',
      fetchImpl: opts?.fetchImpl,
    });

    const parsed = safeParseJson<Record<string, unknown>>(rawText);
    const profile: DocProfile = {
      domain: restoreLatexControlChars(String(parsed.domain || '')),
      register_and_tone: restoreLatexControlChars(String(parsed.register_and_tone || '')),
      core_thesis: restoreLatexControlChars(String(parsed.core_thesis || '')),
      global_summary: restoreLatexControlChars(String(parsed.global_summary || '')),
      key_terminology: Array.isArray(parsed.key_terminology)
        ? parsed.key_terminology
            .slice(0, 15)
            .map((t) => {
              const obj = t as Record<string, unknown>;
              return {
                term: String(obj.term || '').trim(),
                meaning: restoreLatexControlChars(String(obj.meaning || '').trim()),
                note: restoreLatexControlChars(String(obj.note || '').trim()),
              };
            })
            .filter((t) => t.term && t.meaning)
        : [],
    };
    return {
      profile,
      winner: GEMINI_MODEL_LABEL,
      elapsedMs: Math.max(1, Date.now() - t0),
    };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  return callWebApi<DocProfileResult>('/api/ai/doc-profile', payload, opts);
}

export async function translate(
  payload: TranslatePayload,
  opts?: AiClientOptions,
): Promise<TranslateResult> {
  const runExt = async (): Promise<TranslateResult> => {
    const t0 = Date.now();
    const key = getRequiredExtensionKey(opts?.apiKey);
    const text = safeString(payload.text, 3500);
    if (!text) {
      throw new AiClientError({
        status: 400,
        code: 'INVALID_INPUT',
        message: 'لم يتم تحديد نص صالح للترجمة.',
      });
    }
    const contextSnippet = safeString(payload.contextSnippet, 2000);
    const docTitle = safeString(payload.docTitle, 300);
    const profile: DocProfile | null = isThomasCalculus(docTitle, contextSnippet)
      ? THOMAS_CALCULUS_PROFILE
      : payload.profile || null;
    const glossary = Array.isArray(payload.glossary) ? payload.glossary.slice(0, 7) : [];
    const continuity = Array.isArray(payload.continuity) ? payload.continuity.slice(-2) : [];

    const { systemPrompt, userPrompt } = buildTranslationPrompt({
      text,
      contextSnippet,
      docTitle,
      profile,
      glossary,
      continuity,
    });

    const rawText = await callGeminiDirect({
      apiKey: key,
      input: userPrompt,
      systemInstruction: systemPrompt,
      thinkingLevel: 'minimal',
      fetchImpl: opts?.fetchImpl,
    });
    const parsed = safeParseJson<{ t?: string }>(rawText);
    const translation = restoreLatexControlChars(String(parsed?.t || '').trim());
    if (!translation) {
      throw new AiClientError({
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'لم تُرجع الخدمة ترجمة صالحة.',
      });
    }
    return {
      translation,
      winner: GEMINI_MODEL_LABEL,
      elapsedMs: Math.max(1, Date.now() - t0),
    };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  return callWebApi<TranslateResult>('/api/ai/translate', payload, opts);
}

export async function explainDetails(
  payload: ExplainDetailsPayload,
  opts?: AiClientOptions,
): Promise<ExplainDetailsResult> {
  const runExt = async (): Promise<ExplainDetailsResult> => {
    const t0 = Date.now();
    const key = getRequiredExtensionKey(opts?.apiKey);
    const text = safeString(payload.text, 3500);
    if (!text) {
      throw new AiClientError({
        status: 400,
        code: 'INVALID_INPUT',
        message: 'النص الأصلي مطلوب للتحليل.',
      });
    }
    const translation = safeString(payload.translation, 4000);
    const contextSnippet = safeString(payload.contextSnippet, 2000);
    const docTitle = safeString(payload.docTitle, 300);
    const simplify = Boolean(payload.simplify);
    const profile: DocProfile | null = isThomasCalculus(docTitle, contextSnippet)
      ? THOMAS_CALCULUS_PROFILE
      : payload.profile || null;

    const { systemPrompt, userPrompt } = buildDetailsPrompt({
      text,
      translation,
      contextSnippet,
      docTitle,
      profile,
      simplify,
    });

    const rawText = await callGeminiDirect({
      apiKey: key,
      input: userPrompt,
      systemInstruction: systemPrompt,
      thinkingLevel: simplify ? 'low' : 'minimal',
      fetchImpl: opts?.fetchImpl,
    });
    const parsed = safeParseJson<Record<string, unknown>>(rawText);
    const details: TranslationDetails = {
      why_this_meaning: restoreLatexControlChars(String(parsed.why_this_meaning || '')),
      literal_vs_contextual: restoreLatexControlChars(String(parsed.literal_vs_contextual || '')),
      grammar_and_nuance: restoreLatexControlChars(String(parsed.grammar_and_nuance || '')),
      key_terms: Array.isArray(parsed.key_terms)
        ? parsed.key_terms
            .slice(0, 4)
            .map((kt) => {
              const obj = kt as Record<string, unknown>;
              return {
                term: String(obj.term || '').trim(),
                contextual_meaning: restoreLatexControlChars(
                  String(obj.contextual_meaning || '').trim(),
                ),
                reason: restoreLatexControlChars(String(obj.reason || '').trim()),
              };
            })
            .filter((kt) => kt.term && kt.contextual_meaning)
        : [],
    };
    return {
      details,
      winner: GEMINI_MODEL_LABEL,
      elapsedMs: Math.max(1, Date.now() - t0),
    };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  return callWebApi<ExplainDetailsResult>('/api/ai/explain-details', payload, opts);
}

export async function alignWord(
  payload: AlignWordPayload,
  opts?: AiClientOptions,
): Promise<AlignWordResult> {
  const runExt = async (): Promise<AlignWordResult> => {
    const t0 = Date.now();
    const key = getRequiredExtensionKey(opts?.apiKey);
    const arabicPhrase = safeString(payload.arabicPhrase, 200);
    const englishSource = safeString(payload.englishSource, 3500);
    const arabicTranslation = safeString(payload.arabicTranslation, 4000);

    if (!arabicPhrase || !englishSource) {
      throw new AiClientError({
        status: 400,
        code: 'INVALID_INPUT',
        message: 'العبارة العربية والنص الإنجليزي مطلوبان للمطابقة.',
      });
    }

    const { systemPrompt, userPrompt } = buildAlignWordPrompt({
      arabicPhrase,
      englishSource,
      arabicTranslation,
    });

    const rawText = await callGeminiDirect({
      apiKey: key,
      input: userPrompt,
      systemInstruction: systemPrompt,
      thinkingLevel: 'minimal',
      fetchImpl: opts?.fetchImpl,
    });
    const parsed = safeParseJson<{ en?: string; note?: string }>(rawText);
    const en = String(parsed?.en || '').trim();
    if (!en) {
      throw new AiClientError({
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'تعذر مطابقة المصطلح في النص الأصلي.',
      });
    }
    return {
      en,
      note: restoreLatexControlChars(String(parsed?.note || '').trim()),
      source: 'ai',
      winner: GEMINI_MODEL_LABEL,
      elapsedMs: Math.max(1, Date.now() - t0),
    };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  return callWebApi<AlignWordResult>('/api/ai/align-word', payload, opts);
}

export async function tutorChat(
  payload: TutorChatPayload,
  opts?: AiClientOptions,
): Promise<TutorChatResult> {
  const runExt = async (): Promise<TutorChatResult> => {
    const t0 = Date.now();
    const key = getRequiredExtensionKey(opts?.apiKey);
    const docTitle = safeString(payload.docTitle, 300);
    const attachedText = safeString(payload.attachedText, 4000);
    const profile: DocProfile | null = isThomasCalculus(docTitle, attachedText)
      ? THOMAS_CALCULUS_PROFILE
      : payload.profile || null;

    const history = (Array.isArray(payload.messages) ? payload.messages.slice(-12) : [])
      .filter(
        (m) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0,
      )
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 4000),
      }));

    if (history.length === 0) {
      throw new AiClientError({
        status: 400,
        code: 'INVALID_INPUT',
        message: 'لا توجد رسالة لإرسالها إلى مساعد توماس.',
      });
    }

    const systemPrompt = buildTutorSystemPrompt({ docTitle, profile, attachedText });
    const transcript = history
      .map((m) => (m.role === 'user' ? `Student: ${m.content}` : `Tutor: ${m.content}`))
      .join('\n\n');

    const rawText = await callGeminiDirect({
      apiKey: key,
      input: transcript,
      systemInstruction: systemPrompt,
      thinkingLevel: 'low',
      fetchImpl: opts?.fetchImpl,
    });
    const text = restoreLatexControlChars(stripThinkBlocks(rawText).trim());
    if (!text) {
      throw new AiClientError({
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'لم تُرجع الخدمة رداً نصياً.',
      });
    }
    return {
      text,
      winner: GEMINI_MODEL_LABEL,
      elapsedMs: Math.max(1, Date.now() - t0),
    };
  };

  if (typeof import.meta.env !== 'undefined' && import.meta.env.VITE_APP_TARGET === 'extension') {
    return runExt();
  }
  if (opts?.target === 'extension') {
    return runExt();
  }

  return callWebApi<TutorChatResult>('/api/ai/tutor-chat', payload, opts);
}
