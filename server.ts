import dotenv from 'dotenv';
dotenv.config();

import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

import {
  THOMAS_CALCULUS_PROFILE,
  buildAlignWordPrompt,
  buildDetailsPrompt,
  buildDocProfilePrompt,
  buildTranslationPrompt,
  buildTutorSystemPrompt,
  isThomasCalculus,
} from './src/utils/prompts.ts';
import { restoreLatexControlChars, safeParseJson, stripThinkBlocks } from './src/utils/jsonRepair.ts';
import type { DocProfile } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-3.5-flash-lite';
const MODEL_LABEL = 'Gemini 3.5 Flash Lite';
const USER_KEY_HEADER = 'x-user-gemini-key';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 45;
const VERIFY_RATE_LIMIT_MAX_REQUESTS = 15;
const MAX_RATE_LIMIT_BUCKETS = 1000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const aiRateBuckets = new Map<string, RateBucket>();
const verifyRateBuckets = new Map<string, RateBucket>();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(buckets: Map<string, RateBucket>, maxRequests: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
      for (const [ip, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(ip);
      }
    }
    const ip = getClientIp(req);
    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
      buckets.set(ip, bucket);
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'تم تجاوز حد الطلبات المسموح مؤقتاً. يرجى المحاولة بعد لحظات.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    next();
  };
}

const aiRateLimiter = createRateLimiter(aiRateBuckets, RATE_LIMIT_MAX_REQUESTS);
const verifyRateLimiter = createRateLimiter(verifyRateBuckets, VERIFY_RATE_LIMIT_MAX_REQUESTS);

function isPlausibleUserKey(key: string): boolean {
  return key.length >= 20 && key.length <= 200 && /^[A-Za-z0-9_\-.]+$/.test(key);
}

function requireUserGeminiKey(req: Request, res: Response, next: NextFunction): void {
  const raw = req.headers[USER_KEY_HEADER];
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate || !isPlausibleUserKey(candidate)) {
    res.status(401).json({
      error: 'مطلوب إدخال مفتاح Gemini API الخاص بك أولاً.',
      code: 'MISSING_API_KEY',
    });
    return;
  }
  res.locals.userGeminiKey = candidate;
  next();
}

function createGeminiClient(userApiKey: string, timeoutMs = 20000): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: userApiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: timeoutMs,
    },
  });
}

function extractReadableError(err: unknown): { status: number; code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|invalid api key|api key not valid|UNAUTHENTICATED|\b401\b/i.test(msg)) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      message: 'مفتاح Gemini API غير صالح. يرجى التحقق منه أو تحديثه في إعدادات المفتاح.',
    };
  }
  if (/PERMISSION_DENIED|\b403\b/i.test(msg)) {
    return {
      status: 403,
      code: 'FORBIDDEN_API_KEY',
      message: 'لا يملك هذا المفتاح صلاحية الوصول المطلوبة. يرجى التحقق من صلاحيات المفتاح.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(msg)) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'تم بلوغ حد الاستخدام أو الحصة (Quota) لمفتاحك. يرجى المحاولة لاحقاً.',
    };
  }
  if (/timeout|timed out|abort/i.test(msg)) {
    return {
      status: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: 'انتهت مهلة الاتصال بخدمة Gemini. يرجى المحاولة مرة أخرى.',
    };
  }
  return {
    status: 502,
    code: 'AI_REQUEST_FAILED',
    message: 'تعذر إتمام الطلب حالياً. يرجى المحاولة مرة أخرى.',
  };
}

function safeString(val: unknown, maxLen = 6000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/ai', express.json({ limit: '150kb' }));
  app.use(express.json({ limit: '256kb' }));

  // Serve PDF.js fonts, CMaps, ICC profiles, and WASM decoders for accurate PDF rendering
  const pdfjsBase = fs.existsSync(path.resolve(__dirname, 'dist', 'pdfjs'))
    ? path.resolve(__dirname, 'dist', 'pdfjs')
    : path.resolve(__dirname, 'node_modules', 'pdfjs-dist');
  for (const sub of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
    const dir = path.join(pdfjsBase, sub);
    if (fs.existsSync(dir)) {
      app.use(`/pdfjs/${sub}`, express.static(dir, { maxAge: '7d' }));
    }
  }

  // 0. Lightweight API Key Verification (BYOK)
  app.post('/api/ai/verify-key', verifyRateLimiter, requireUserGeminiKey, async (_req, res) => {
    try {
      const userApiKey = String(res.locals.userGeminiKey);
      const ai = createGeminiClient(userApiKey, 12000);
      await ai.interactions.create({
        model: MODEL_NAME,
        input: 'OK',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      res.json({ valid: true });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ valid: false, error: info.message, code: info.code });
    }
  });

  // 1. Contextual Translation (Stage 1)
  app.post('/api/ai/translate', aiRateLimiter, requireUserGeminiKey, async (req, res) => {
    const t0 = Date.now();
    try {
      const text = safeString(req.body?.text, 3500);
      if (!text) {
        res.status(400).json({ error: 'لم يتم تحديد نص صالح للترجمة.', code: 'INVALID_INPUT' });
        return;
      }
      const contextSnippet = safeString(req.body?.contextSnippet, 2000);
      const docTitle = safeString(req.body?.docTitle, 300);
      const profile: DocProfile | null = isThomasCalculus(docTitle, contextSnippet)
        ? THOMAS_CALCULUS_PROFILE
        : req.body?.profile || null;
      const glossary = Array.isArray(req.body?.glossary) ? req.body.glossary.slice(0, 7) : [];
      const continuity = Array.isArray(req.body?.continuity) ? req.body.continuity.slice(-2) : [];

      const { systemPrompt, userPrompt } = buildTranslationPrompt({
        text,
        contextSnippet,
        docTitle,
        profile,
        glossary,
        continuity,
      });

      const ai = createGeminiClient(String(res.locals.userGeminiKey));
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: userPrompt,
        system_instruction: systemPrompt,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const rawText = interaction.output_text || '';
      const parsed = safeParseJson<{ t?: string }>(rawText);
      const translation = restoreLatexControlChars(String(parsed?.t || '').trim());
      if (!translation) {
        res.status(502).json({ error: 'لم تُرجع الخدمة ترجمة صالحة.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const elapsedMs = Math.max(1, Date.now() - t0);
      res.json({ translation, winner: MODEL_LABEL, elapsedMs });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 2. Deep Contextual Explanation (Stage 2)
  app.post('/api/ai/explain-details', aiRateLimiter, requireUserGeminiKey, async (req, res) => {
    const t0 = Date.now();
    try {
      const text = safeString(req.body?.text, 3500);
      if (!text) {
        res.status(400).json({ error: 'النص الأصلي مطلوب للتحليل.', code: 'INVALID_INPUT' });
        return;
      }
      const translation = safeString(req.body?.translation, 4000);
      const contextSnippet = safeString(req.body?.contextSnippet, 2000);
      const docTitle = safeString(req.body?.docTitle, 300);
      const simplify = Boolean(req.body?.simplify);
      const profile: DocProfile | null = isThomasCalculus(docTitle, contextSnippet)
        ? THOMAS_CALCULUS_PROFILE
        : req.body?.profile || null;

      const { systemPrompt, userPrompt } = buildDetailsPrompt({
        text,
        translation,
        contextSnippet,
        docTitle,
        profile,
        simplify,
      });

      const ai = createGeminiClient(String(res.locals.userGeminiKey));
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: userPrompt,
        system_instruction: systemPrompt,
        generation_config: { thinking_level: simplify ? 'low' : 'minimal' },
        store: false,
      });

      const parsed = safeParseJson<Record<string, unknown>>(interaction.output_text || '');
      const details = {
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

      const elapsedMs = Math.max(1, Date.now() - t0);
      res.json({ details, winner: MODEL_LABEL, elapsedMs });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 3. Interactive Arabic <-> English Word Alignment
  app.post('/api/ai/align-word', aiRateLimiter, requireUserGeminiKey, async (req, res) => {
    const t0 = Date.now();
    try {
      const arabicPhrase = safeString(req.body?.arabicPhrase, 200);
      const englishSource = safeString(req.body?.englishSource, 3500);
      const arabicTranslation = safeString(req.body?.arabicTranslation, 4000);

      if (!arabicPhrase || !englishSource) {
        res.status(400).json({
          error: 'العبارة العربية والنص الإنجليزي مطلوبان للمطابقة.',
          code: 'INVALID_INPUT',
        });
        return;
      }

      const { systemPrompt, userPrompt } = buildAlignWordPrompt({
        arabicPhrase,
        englishSource,
        arabicTranslation,
      });

      const ai = createGeminiClient(String(res.locals.userGeminiKey));
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: userPrompt,
        system_instruction: systemPrompt,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const parsed = safeParseJson<{ en?: string; note?: string }>(interaction.output_text || '');
      const en = String(parsed?.en || '').trim();
      if (!en) {
        res.status(502).json({ error: 'تعذر مطابقة المصطلح في النص الأصلي.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const elapsedMs = Math.max(1, Date.now() - t0);
      res.json({
        en,
        note: restoreLatexControlChars(String(parsed?.note || '').trim()),
        source: 'ai',
        winner: MODEL_LABEL,
        elapsedMs,
      });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 4. Document Context Profile Generation
  app.post('/api/ai/doc-profile', aiRateLimiter, requireUserGeminiKey, async (req, res) => {
    const t0 = Date.now();
    try {
      const docTitle = safeString(req.body?.docTitle, 300);
      const sampleText = safeString(req.body?.sampleText, 6000);

      if (isThomasCalculus(docTitle, sampleText)) {
        res.json({
          profile: THOMAS_CALCULUS_PROFILE,
          winner: 'إعداد مسبق ذكي',
          elapsedMs: 1,
          fromPreset: true,
        });
        return;
      }

      if (!sampleText) {
        res.status(400).json({ error: 'لا يتوفر نص كافٍ من المستند لتحليله.', code: 'INVALID_INPUT' });
        return;
      }

      const { systemPrompt, userPrompt } = buildDocProfilePrompt({ docTitle, sampleText });
      const ai = createGeminiClient(String(res.locals.userGeminiKey));
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: userPrompt,
        system_instruction: systemPrompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const parsed = safeParseJson<Record<string, unknown>>(interaction.output_text || '');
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

      const elapsedMs = Math.max(1, Date.now() - t0);
      res.json({ profile, winner: MODEL_LABEL, elapsedMs });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // 5. Thomas' Calculus AI Tutor Chat (Markdown + LaTeX)
  app.post('/api/ai/tutor-chat', aiRateLimiter, requireUserGeminiKey, async (req, res) => {
    const t0 = Date.now();
    try {
      const docTitle = safeString(req.body?.docTitle, 300);
      const attachedText = safeString(req.body?.attachedText, 4000);
      const profile: DocProfile | null = isThomasCalculus(docTitle, attachedText)
        ? THOMAS_CALCULUS_PROFILE
        : req.body?.profile || null;

      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-12) : [];
      const history = rawMessages
        .filter(
          (m: unknown) =>
            m &&
            typeof m === 'object' &&
            ((m as { role?: string }).role === 'user' ||
              (m as { role?: string }).role === 'assistant') &&
            typeof (m as { content?: string }).content === 'string' &&
            (m as { content: string }).content.trim().length > 0,
        )
        .map((m: { role: 'user' | 'assistant'; content: string }) => ({
          role: m.role,
          content: m.content.trim().slice(0, 4000),
        }));

      if (history.length === 0) {
        res.status(400).json({ error: 'لا توجد رسالة لإرسالها إلى مساعد توماس.', code: 'INVALID_INPUT' });
        return;
      }

      const systemPrompt = buildTutorSystemPrompt({ docTitle, profile, attachedText });
      const transcript = history
        .map((m: { role: 'user' | 'assistant'; content: string }) =>
          m.role === 'user' ? `Student: ${m.content}` : `Tutor: ${m.content}`,
        )
        .join('\n\n');

      const ai = createGeminiClient(String(res.locals.userGeminiKey));
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: transcript,
        system_instruction: systemPrompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const text = restoreLatexControlChars(stripThinkBlocks(interaction.output_text || '').trim());
      if (!text) {
        res.status(502).json({ error: 'لم تُرجع الخدمة رداً نصياً.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const elapsedMs = Math.max(1, Date.now() - t0);
      res.json({ text, winner: MODEL_LABEL, elapsedMs });
    } catch (err) {
      const info = extractReadableError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  // Return explicit JSON 404 for unknown/removed API endpoints (including removed /api/ai/logs)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'المسار غير موجود.', code: 'NOT_FOUND' });
  });

  // Mount Vite middlewares in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ContextLens AI Reader listening on http://localhost:${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Failed to start ContextLens AI Reader server.');
  process.exit(1);
});
