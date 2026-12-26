export const USER_API_KEY_STORAGE = 'contextlens_user_gemini_key';
export const USER_API_KEY_HEADER = 'x-user-gemini-key';

export interface KeyStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getDefaultStorage(): KeyStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isPlausibleGeminiKey(rawKey: string): boolean {
  const key = rawKey.trim();
  return key.length >= 20 && key.length <= 200 && /^[A-Za-z0-9_\-.]+$/.test(key);
}

export function getUserApiKey(storage?: KeyStorageLike | null): string {
  const s = storage === undefined ? getDefaultStorage() : storage;
  if (!s) return '';
  try {
    return (s.getItem(USER_API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setUserApiKey(rawKey: string, storage?: KeyStorageLike | null): string {
  const clean = rawKey.trim();
  const s = storage === undefined ? getDefaultStorage() : storage;
  if (!s) return clean;
  try {
    if (!clean) {
      if (typeof s.removeItem === 'function') s.removeItem(USER_API_KEY_STORAGE);
      else s.setItem(USER_API_KEY_STORAGE, '');
      return '';
    }
    s.setItem(USER_API_KEY_STORAGE, clean);
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export function clearUserApiKey(storage?: KeyStorageLike | null): void {
  const s = storage === undefined ? getDefaultStorage() : storage;
  if (!s) return;
  try {
    if (typeof s.removeItem === 'function') s.removeItem(USER_API_KEY_STORAGE);
    else s.setItem(USER_API_KEY_STORAGE, '');
  } catch {
    // ignore storage errors
  }
}

export function hasUserApiKey(storage?: KeyStorageLike | null): boolean {
  return getUserApiKey(storage).length > 0;
}

export function buildAiHeaders(
  overrideKey?: string,
  storage?: KeyStorageLike | null,
): Record<string, string> {
  const key = (overrideKey !== undefined ? overrideKey : getUserApiKey(storage)).trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (key) {
    headers[USER_API_KEY_HEADER] = key;
  }
  return headers;
}

export interface ParsedAiError {
  message: string;
  code: string;
  shouldOpenKeyModal: boolean;
  isKeyIssue: boolean;
}

export function parseAiErrorResponse(status: number, data: unknown): ParsedAiError {
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const code = typeof obj.code === 'string' ? obj.code : '';
  const serverMsg = typeof obj.error === 'string' ? obj.error : '';

  if (code === 'MISSING_API_KEY' || (status === 401 && !code)) {
    return {
      code: 'MISSING_API_KEY',
      message: serverMsg || 'مطلوب إدخال مفتاح Gemini API الخاص بك أولاً.',
      shouldOpenKeyModal: true,
      isKeyIssue: true,
    };
  }
  if (code === 'INVALID_API_KEY' || status === 401) {
    return {
      code: 'INVALID_API_KEY',
      message:
        serverMsg ||
        'مفتاح Gemini API غير صالح أو منتهي الصلاحية. يرجى تحديثه من نافذة المفتاح.',
      shouldOpenKeyModal: false,
      isKeyIssue: true,
    };
  }
  if (code === 'FORBIDDEN_API_KEY' || status === 403) {
    return {
      code: 'FORBIDDEN_API_KEY',
      message:
        serverMsg ||
        'لا يملك مفتاح Gemini API صلاحية تنفيذ هذا الطلب. يرجى التحقق منه أو تغييره.',
      shouldOpenKeyModal: false,
      isKeyIssue: true,
    };
  }
  if (code === 'RATE_LIMITED' || code === 'QUOTA_EXCEEDED' || status === 429) {
    return {
      code: code || 'QUOTA_EXCEEDED',
      message:
        serverMsg ||
        'تم بلوغ حد الطلبات أو الحصة (Quota) لمفتاحك مؤقتاً. يرجى المحاولة لاحقاً.',
      shouldOpenKeyModal: false,
      isKeyIssue: false,
    };
  }

  return {
    code: code || 'AI_REQUEST_FAILED',
    message: serverMsg || 'تعذر إتمام الطلب حالياً. يرجى المحاولة مرة أخرى.',
    shouldOpenKeyModal: false,
    isKeyIssue: false,
  };
}
