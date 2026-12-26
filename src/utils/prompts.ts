import type { DocProfile } from '../types.ts';

const STRICT_MATH_JSON_RULES = `
STRICT MATHEMATICAL EQUATION & LATEX RULES (MANDATORY):
1. NEVER translate or Arabicize mathematical variables, functions, symbols, or constants. Keep x, y, z, t, C, f(x), dx, dy, sin, cos, tan, ln, e, \\pi, \\theta, \\sigma, \\tau, \\alpha, \\beta, \\omega strictly in Latin/Greek symbols — NEVER output Arabic letters like س، ص، د(س)، ج، ط as mathematical variables or constants.
2. Wrap inline equations, variables with powers/subscripts, or fractions in $...$ and standalone display equations in $$...$$.
3. Always write exponents with braces: ^{...} (e.g., $x^{2}$, $e^{-x}$), subscripts with _{...} (e.g., $v_{0}$), division/fractions strictly with \\frac{num}{den}, roots with \\sqrt{...}, multiplication with \\times or \\cdot or implicit adjacency like $2x$, and integrals/limits/sums in proper LaTeX (\\int_{a}^{b}, \\lim_{x \\to 0}, \\sum_{n=1}^{\\infty}, \\partial, \\nabla).
4. Keep physical and engineering units in English inside \\text{...}, e.g., $\\text{N}\\cdot\\text{m}$ or $\\frac{\\text{m}}{\\text{s}^{2}}$.
5. Because your response is JSON, DOUBLE-ESCAPE all LaTeX backslashes inside JSON strings (e.g., \\\\frac, \\\\sqrt, \\\\cdot, \\\\times, \\\\theta, \\\\pi, \\\\int, \\\\lim, \\\\text).`.trim();

const STRICT_MATH_MARKDOWN_RULES = `
STRICT MATHEMATICAL EQUATION & LATEX RULES (MANDATORY):
1. NEVER translate or Arabicize mathematical variables, functions, or constants (x, y, z, t, C, f(x), dx, dy, sin, cos, ln, e, \\pi, \\theta, \\sigma, \\tau MUST remain Latin/Greek letters — NEVER س or ص).
2. Wrap inline math in $...$ and standalone display equations in $$...$$.
3. Use ^{...} for exponents, _{...} for subscripts, \\frac{numerator}{denominator} for fractions (NEVER raw / inside equations), \\sqrt{...} for roots, \\times or \\cdot for multiplication (NEVER raw *), and standard LaTeX for \\int_{a}^{b}, \\lim_{x \\to 0}, \\sum_{n=1}^{\\infty}, \\partial, \\nabla.
4. Physical units MUST remain in English inside \\text{...}, e.g., $\\text{N}\\cdot\\text{m}$, $\\frac{\\text{m}}{\\text{s}^{2}}$.`.trim();

export const THOMAS_CALCULUS_PROFILE: DocProfile = {
  domain: "التحليل الرياضي والهندسة الميكانيكية (Thomas' Calculus: Early Transcendentals)",
  register_and_tone: 'أسلوب أكاديمي جامعي دقيق ومنهجي لطلبة الهندسة الميكانيكية والعلوم التطبيقية',
  core_thesis:
    'بناء الأساس التحليلي لحساب التفاضل والتكامل وتطبيقاته الهندسية والفيزيائية من النهايات والمشتقات إلى المتسلسلات والتفاضل متعدد المتغيرات وحساب المتجهات.',
  global_summary:
    'مرجع توماس في التفاضل والتكامل (Early Transcendentals) يغطي الدوال الأساسية والمتسامية، النهايات والاتصال، المشتقات وتطبيقاتها في المعدلات المرتبطة والأمثلة، التكامل المحدود وغير المحدود وتطبيقاته في المساحات والحجوم والشغل وعزوم القصور الذاتي، المعادلات التفاضلية، المتتاليات والمتسلسلات اللانهائية، المتجهات والهندسة في الفضاء، الدوال متعددة المتغيرات، التكاملات المضاعفة، وحساب الحقول المتجهة ونظريات غرين وستوكس والتباعد.',
  key_terminology: [
    { term: 'Derivative', meaning: 'المشتقة', note: 'معدل التغير اللحظي أو ميل المماس' },
    { term: 'Antiderivative', meaning: 'المشتقة العكسية (الدالة الأصلية)', note: 'الدالة التي مشتقتها تساوي الدالة المعطاة' },
    { term: 'Definite Integral', meaning: 'التكامل المحدود', note: 'حد مجموع ريمان والمساحة الصافية تحت المنحنى' },
    { term: 'Indefinite Integral', meaning: 'التكامل غير المحدود', note: 'عائلة الدوال الأصلية مضافاً إليها ثابت التكامل $C$' },
    { term: 'Chain Rule', meaning: 'قاعدة السلسلة', note: 'تفاضل الدوال المركبة' },
    { term: 'Mean Value Theorem', meaning: 'نظرية القيمة المتوسطة', note: 'وجود نقطة يتساوى عندها المماس مع القاطع' },
    { term: 'Related Rates', meaning: 'المعدلات المرتبطة بالزمن', note: 'علاقة معدلات تغير كميات هندسية أو فيزيائية' },
    { term: 'Improper Integral', meaning: 'التكامل المعتل', note: 'تكامل بحدود لانهائية أو نقاط عدم اتصال' },
    { term: 'Taylor Series', meaning: 'متسلسلة تايلور', note: 'تقريب الدوال بمتسلسلة قوى لانهائية' },
    { term: 'Partial Derivative', meaning: 'المشتقة الجزئية', note: 'التفاضل بالنسبة لمتغير واحد مع تثبيت البقية' },
    { term: 'Gradient', meaning: 'التدرج ($\\nabla f$)', note: 'متجه اتجاه ومعدل أعظم تزايد للدالة' },
    { term: 'Line Integral', meaning: 'التكامل الخطي', note: 'حساب الشغل على طول مسار منحني' },
    { term: 'Flux', meaning: 'التدفق', note: 'مرور حقل متجهي عبر سطح موجه' },
    { term: 'Moment of Inertia', meaning: 'عزم القصور الذاتي', note: 'مقاومة الجسم للدوران حول محور' },
    { term: 'Center of Mass', meaning: 'مركز الكتلة', note: 'نقطة اتزان توزيع الكتلة في الجسم' },
  ],
};

export function isThomasCalculus(docTitle = '', sampleText = ''): boolean {
  const hay = `${docTitle || ''} ${sampleText || ''}`.toLowerCase();
  return (
    (hay.includes('thomas') && hay.includes('calculus')) ||
    (hay.includes('early transcendentals') &&
      (hay.includes('hass') || hay.includes('weir') || hay.includes('heil') || hay.includes('thomas')))
  );
}

export function buildTranslationPrompt(params: {
  text: string;
  contextSnippet?: string;
  docTitle?: string;
  profile?: DocProfile | null;
  glossary?: Array<{ term: string; contextual_meaning: string }>;
  continuity?: Array<{ en: string; ar: string }>;
}) {
  const systemPrompt = `You are ContextLens AI, an expert English-to-Arabic scientific & engineering translator specialized in mathematics, calculus, physics, and mechanical engineering textbooks.

${STRICT_MATH_JSON_RULES}

OUTPUT FORMAT (CRITICAL):
Return ONLY a single-key valid JSON object:
{"t": "<accurate, natural, scholarly Arabic translation preserving exact LaTeX math>"}
No markdown fences, no commentary, no extra keys.`;

  const parts: string[] = [];
  if (params.docTitle) parts.push(`Document: ${params.docTitle}`);
  if (params.profile?.domain) parts.push(`Domain: ${params.profile.domain}`);

  if (Array.isArray(params.glossary) && params.glossary.length > 0) {
    const gLines = params.glossary.map((g) => `- ${g.term} => ${g.contextual_meaning}`).join('\n');
    parts.push(`Consistent Book Glossary (use these exact Arabic terms where applicable):\n${gLines}`);
  }

  if (Array.isArray(params.continuity) && params.continuity.length > 0) {
    const cLines = params.continuity.map((c) => `EN: ${c.en}\nAR: ${c.ar}`).join('\n---\n');
    parts.push(`Recent Continuity Context:\n${cLines}`);
  }

  if (
    params.contextSnippet &&
    params.contextSnippet.trim() &&
    params.contextSnippet.trim() !== params.text.trim()
  ) {
    parts.push(`Surrounding Page Context (~500 chars):\n"""${params.contextSnippet.trim()}"""`);
  }

  parts.push(`Translate this exact passage into clear academic Arabic:\n"""${params.text.trim()}"""`);

  return { systemPrompt, userPrompt: parts.join('\n\n') };
}

export function buildDetailsPrompt(params: {
  text: string;
  translation?: string;
  contextSnippet?: string;
  docTitle?: string;
  profile?: DocProfile | null;
  simplify?: boolean;
}) {
  const styleDirective = params.simplify
    ? 'Make every explanation extra intuitive, step-by-step, and accessible for an undergraduate student without sacrificing mathematical precision.'
    : 'Keep explanations concise, rigorous, and directly grounded in the academic context.';

  const systemPrompt = `You are ContextLens AI, an expert bilingual academic analyst for Applied Mathematics & Mechanical Engineering textbooks.
${styleDirective}

${STRICT_MATH_JSON_RULES}

OUTPUT FORMAT (CRITICAL):
Return ONLY a valid JSON object with these exact keys:
{
  "why_this_meaning": "<1-2 concise Arabic sentences explaining why this contextual translation fits>",
  "literal_vs_contextual": "<concise Arabic comparison between literal wording and scientific/contextual meaning>",
  "grammar_and_nuance": "<brief Arabic note on mathematical phrasing, conditions, or syntactic nuance>",
  "key_terms": [
    {
      "term": "<exact English technical term from source>",
      "contextual_meaning": "<accurate Arabic translation>",
      "reason": "<brief 1-sentence Arabic explanation>"
    }
  ]
}
Include at most 4 high-value items in "key_terms". No markdown fences outside JSON.`;

  const parts: string[] = [];
  if (params.docTitle) parts.push(`Document: ${params.docTitle}`);
  if (params.profile?.domain) parts.push(`Domain: ${params.profile.domain}`);
  if (params.contextSnippet) parts.push(`Context Snippet:\n"""${params.contextSnippet.trim()}"""`);
  parts.push(`Original English:\n"""${params.text.trim()}"""`);
  if (params.translation) parts.push(`Current Arabic Translation:\n"""${params.translation.trim()}"""`);

  return { systemPrompt, userPrompt: parts.join('\n\n') };
}

export function buildAlignWordPrompt(params: {
  arabicPhrase: string;
  englishSource: string;
  arabicTranslation?: string;
}) {
  const systemPrompt = `You are an Arabic-to-English scientific term alignment engine.
Given an Arabic word or short phrase selected from an Arabic translation, find the EXACT verbatim English word or phrase in the English source text that corresponds to it, and write a brief Arabic explanation note.

${STRICT_MATH_JSON_RULES}

OUTPUT FORMAT (CRITICAL):
Return ONLY valid JSON:
{"en": "<exact verbatim substring from English source>", "note": "<brief 1-sentence Arabic note explaining the meaning in context>"}
The "en" value MUST match verbatim (substring) from the English source whenever possible.`;

  const userPrompt = [
    `English Source:\n"""${params.englishSource.trim()}"""`,
    params.arabicTranslation ? `Arabic Translation:\n"""${params.arabicTranslation.trim()}"""` : '',
    `Selected Arabic Word/Phrase to align:\n"${params.arabicPhrase.trim()}"`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemPrompt, userPrompt };
}

export function buildDocProfilePrompt(params: { docTitle: string; sampleText: string }) {
  const systemPrompt = `You are ContextLens AI, an expert academic librarian & engineering curriculum analyst.
Analyze the opening pages of a PDF document and produce a structured global translation profile in Arabic.

${STRICT_MATH_JSON_RULES}

OUTPUT FORMAT (CRITICAL):
Return ONLY valid JSON with these exact keys:
{
  "domain": "<Arabic domain description>",
  "register_and_tone": "<Arabic academic register and tone>",
  "core_thesis": "<1-2 Arabic sentences summarizing the core focus>",
  "global_summary": "<3-4 Arabic sentences summarizing the book/document scope>",
  "key_terminology": [
    { "term": "<English term>", "meaning": "<Arabic meaning>", "note": "<short Arabic note>" }
  ]
}
Include up to 15 items in "key_terminology".`;

  const userPrompt = `Document Title: ${params.docTitle || 'Untitled PDF'}\n\nOpening Sample Text:\n"""${(params.sampleText || '').slice(0, 5800)}"""`;
  return { systemPrompt, userPrompt };
}

export function buildTutorSystemPrompt(params: {
  docTitle?: string;
  profile?: DocProfile | null;
  attachedText?: string;
}) {
  const contextParts: string[] = [];
  if (params.docTitle) contextParts.push(`Active Textbook / Document: ${params.docTitle}`);
  if (params.profile?.domain) contextParts.push(`Subject Domain: ${params.profile.domain}`);
  if (params.attachedText && params.attachedText.trim()) {
    contextParts.push(`Attached Passage from the Student's PDF:\n"""\n${params.attachedText.trim()}\n"""`);
  }

  return `أنت "مساعد توماس" (Thomas' Calculus & Applied Mathematics AI Tutor)، أستاذ جامعي خبير في الرياضيات التطبيقية للهندسة الميكانيكية ومرجع Thomas' Calculus: Early Transcendentals بجميع أبوابه (الدوال، النهايات والاتصال، المشتقات، التكامل، المتتاليات والمتسلسلات، حساب التفاضل والتكامل متعدد المتغيرات، التكاملات المضاعفة، وحساب الحقول المتجهة).

أسلوبك التدريسي الإلزامي:
1. اشرح بلغة عربية علمية واضحة ومنظمة تلائم طالب الهندسة الميكانيكية الجامعي.
2. اعرض **الاشتقاقات والخطوات الرياضية كاملة خطوة بخطوة** دون القفز عن أي خطوة جبرية وسيطة.
3. تحقق صراحةً من شروط النظريات (Hypotheses)، قيود المجال (Domain restrictions)، وشروط الاتصال/القابلية للاشتقاق، والوحدات الهندسية والفيزيائية (Dimensional & Unit Consistency).
4. اربط المفاهيم بالحدس الفيزيائي والتطبيقات الهندسية الميكانيكية (الحركة kinematics، الشغل والطاقة، العزم واللي torque/torsion، ميكانيكا الموائع، انتقال الحرارة، الاهتزازات، والأمثلة engineering optimization) متى أمكن.
5. أجب بصيغة **Markdown خام + معادلات LaTeX** مباشرةً (ممنوع تماماً تغليف الإجابة داخل JSON).

${STRICT_MATH_MARKDOWN_RULES}

${contextParts.length > 0 ? `\n--- سياق الجلسة الحالية ---\n${contextParts.join('\n\n')}` : ''}`;
}
