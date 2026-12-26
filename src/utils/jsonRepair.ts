const T_LATEX_RE =
  /^(?:theta|Theta|times|text(?:bf|it|rm|sf|tt)?|tfrac|tanh?|tau|tilde|to(?![a-zA-Z])|top(?![a-zA-Z])|triangle(?:left|right|down)?|therefore|textstyle)/;
const R_LATEX_RE =
  /^(?:right|rightarrow|Rightarrow|rho(?![a-zA-Z])|rangle|rceil|rfloor|rbrack|rbrace|rm(?![a-zA-Z]))/;
const N_LATEX_RE =
  /^(?:nabla|neq(?![a-zA-Z])|ne(?![a-zA-Z])|nu(?![a-zA-Z])|not(?:in)?(?![a-zA-Z])|ni(?![a-zA-Z])|natural|nexists|nless|ngtr|nleq|ngeq|nparallel|nmid(?![a-zA-Z])|newline)/;

/**
 * Restores literal control characters (\f, \b, \t, \r, \n) that were accidentally
 * produced by JSON.parse when a model wrote single-escaped LaTeX (\frac, \theta, \beta, \right, \nabla).
 */
export function restoreLatexControlChars(input: string): string {
  if (typeof input !== 'string' || !input) return '';
  let out = input;

  // \f (0x0c) followed by letter -> \f... (e.g. \frac, \forall, \flat)
  out = out.replace(/\x0c(?=[a-zA-Z])/g, '\\f');
  // \b (0x08) followed by letter -> \b... (e.g. \beta, \binom, \bar, \begin, \boldsymbol)
  out = out.replace(/\x08(?=[a-zA-Z])/g, '\\b');
  // \r (0x0d) followed by LaTeX r-command stems -> \r...
  out = out.replace(
    /\x0d(?=(?:ight|ho(?![a-zA-Z])|angle|ceil|floor|brack|brace|rightarrow|Rightarrow|m(?![a-zA-Z])))/g,
    '\\r',
  );
  // \t (0x09) followed by LaTeX t-command stems -> \t...
  out = out.replace(
    /\x09(?=(?:heta|Theta|imes|ext(?:bf|it|rm|sf|tt)?|frac|anh?|au|ilde|o(?![a-zA-Z])|op(?![a-zA-Z])|riangle|herefore|extstyle))/g,
    '\\t',
  );
  // \n (0x0a) followed by LaTeX n-command stems -> \n...
  out = out.replace(
    /\x0a(?=(?:abla|eq(?![a-zA-Z])|e(?![a-zA-Z])|u(?![a-zA-Z])|ot(?:in)?(?![a-zA-Z])|i(?![a-zA-Z])|atural|exists|less|gtr|leq|geq|parallel|mid(?![a-zA-Z])|ewline))/g,
    '\\n',
  );

  return out;
}

function deepRestoreStrings<T>(value: T): T {
  if (typeof value === 'string') return restoreLatexControlChars(value) as T;
  if (Array.isArray(value)) return value.map((item) => deepRestoreStrings(item)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRestoreStrings(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Character-by-character JSON string escape repairer.
 * Preserves real JSON escapes (\n, \t, \", \\, \uXXXX) while double-escaping
 * single-backslash LaTeX commands (\frac, \theta, \int, \sqrt, \nabla, \right, \beta, etc.).
 */
export function repairJsonEscapes(raw: string): string {
  let out = '';
  let i = 0;
  const n = raw.length;
  let inString = false;

  while (i < n) {
    const ch = raw[i];
    if (!inString) {
      out += ch;
      if (ch === '"') inString = true;
      i += 1;
      continue;
    }

    if (ch === '"') {
      out += ch;
      inString = false;
      i += 1;
      continue;
    }

    if (ch === '\\') {
      if (i + 1 >= n) {
        out += '\\\\';
        i += 1;
        continue;
      }
      const nxt = raw[i + 1];
      const withNxt = raw.slice(i + 1, i + 26);
      const afterNxt = raw.slice(i + 2, i + 26);

      if (nxt === '"' || nxt === '\\' || nxt === '/') {
        out += '\\' + nxt;
        i += 2;
      } else if (nxt === 'u' && /^[0-9a-fA-F]{4}/.test(afterNxt)) {
        out += '\\u' + afterNxt.slice(0, 4);
        i += 6;
      } else if (nxt === 'f' && /^[a-zA-Z]/.test(afterNxt)) {
        out += '\\\\f';
        i += 2;
      } else if (nxt === 'b' && /^[a-zA-Z]/.test(afterNxt)) {
        out += '\\\\b';
        i += 2;
      } else if (nxt === 't' && T_LATEX_RE.test(withNxt)) {
        out += '\\\\t';
        i += 2;
      } else if (nxt === 'r' && R_LATEX_RE.test(withNxt)) {
        out += '\\\\r';
        i += 2;
      } else if (nxt === 'n' && N_LATEX_RE.test(withNxt)) {
        out += '\\\\n';
        i += 2;
      } else if (nxt === 'b' || nxt === 'f' || nxt === 'n' || nxt === 'r' || nxt === 't') {
        out += '\\' + nxt;
        i += 2;
      } else {
        out += '\\\\' + nxt;
        i += 2;
      }
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      i += 1;
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

export function extractOutermostJson(raw: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1].trim();
  }

  const start = text.indexOf('{');
  if (start === -1) return text;

  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  const last = text.lastIndexOf('}');
  if (last > start) return text.slice(start, last + 1);
  return text.slice(start);
}

export function safeParseJson<T = Record<string, unknown>>(rawText: string): T {
  const candidate = extractOutermostJson(rawText);
  if (!candidate) {
    throw new Error('Empty JSON response');
  }

  const escapeRepaired = repairJsonEscapes(candidate);
  try {
    return deepRestoreStrings(JSON.parse(escapeRepaired)) as T;
  } catch (err1) {
    const noTrailingCommas = escapeRepaired.replace(/,\s*([}\]])/g, '$1');
    try {
      return deepRestoreStrings(JSON.parse(noTrailingCommas)) as T;
    } catch {
      try {
        return deepRestoreStrings(JSON.parse(candidate)) as T;
      } catch {
        const message = err1 instanceof Error ? err1.message : String(err1);
        throw new Error(`JSON parse failed: ${message}`);
      }
    }
  }
}

export function stripThinkBlocks(text: string): string {
  if (typeof text !== 'string') return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}
