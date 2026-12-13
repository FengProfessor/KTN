import {
  KTN_ADULT_1_1_PACKAGES,
  KTN_GUARDRAIL_REGEXES,
  KTN_LIVE_PROGRAMS,
  KTN_ORGANIZATION,
  KTN_POLICIES,
  buildFactAllowlist,
  classifyKnowledgeTopics,
  getKnowledgeSlice,
  validateReplyGrounding
} from './consultation-knowledge.mjs';

export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_GROQ_FALLBACK_MODELS = ['llama-3.1-8b-instant'];
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_GEMINI_FALLBACK_MODELS = ['gemini-2.5-flash-lite'];
export const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_ALLOWED_SCHEDULE_TIMES = ['19:30', '20:00', '20:45', '21:30', '19h30', '20h', '20h00'];

const MODEL_NAME_RE = /^[a-z0-9._-]+(?:\/[a-z0-9._-]+)?$/i;
const STRIP_INVISIBLE_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const VN_PHONE_BOUNDED_RE =
  /(?<=^|[^\p{L}\p{N}_])(?:\(\s*(?:\+?84|0\d{1,3}|0)\s*\)|(?:\+?84|0))(?:[ .()-]*\d){7,11}(?=$|[^\p{L}\p{N}_])(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))/giu;
const INTL_PHONE_BOUNDED_RE =
  /(?<=^|[^\p{L}\p{N}_])(?:\(\s*(?:\+|00)\s*\d{1,3}\s*\)|(?:\+|00)\s*\d{1,3})(?:[ .()-]*\d){6,13}(?=$|[^\p{L}\p{N}_])(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))/giu;
const COMPLAINT_OR_REFUND_RE =
  /\b(?:khiếu\s*nại|khieu\s*nai|phản\s*ánh|phan\s*anh|lừa\s*đảo|lua\s*dao|bức\s*mình|buc\s*minh|chất\s*lượng\s*tệ|chat\s*luong\s*te|hoàn\s*tiền|hoan\s*tien|trả\s*lại\s*tiền|tra\s*lai\s*tien|đòi\s*lại\s*tiền|doi\s*lai\s*tien|hủy\s*đơn\s*hoàn|huy\s*don\s*hoan|refund)\b/iu;
const SCHEDULE_TIME_RE =
  /(?<![\p{L}\p{N}_])((?:0?[6-9]|1\d|2[0-3]):\d{1,2}(?:phút|ph|p)?|\d{1,2}:(?:\d{2}(?:phút|ph|p)?|\d(?:phút|ph|p))|\d{1,2}(?:(?:h|g)(?:\s*\d{1,2}(?:phút|ph|p)?|(?:phút|ph|p)|(?!\s*\d))|\s*giờ(?:\s*\d{1,2}(?:phút|ph|p)?|(?:phút|ph|p)|(?!\s*\d))))(?=$|[^\p{L}\p{N}_])/giu;

const DEFAULT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    course_id: { type: 'string' },
    handoff: { type: 'boolean' }
  },
  required: ['reply', 'course_id', 'handoff']
};

function stripInvisible(input) {
  return String(input ?? '').replace(STRIP_INVISIBLE_RE, '');
}

function normalizeVietnamese(input) {
  return stripInvisible(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tidyKey(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function tidyModel(value) {
  const s = typeof value === 'string' ? value.trim() : '';
  return s && !s.includes('..') && MODEL_NAME_RE.test(s) ? s : '';
}

function parseModelList(raw, defaults = []) {
  const source = typeof raw === 'string' && raw.trim()
    ? raw.split(',').map((item) => tidyModel(item)).filter(Boolean)
    : defaults;
  return [...new Set(source)];
}

export function sanitizeAiError(input) {
  const raw = typeof input === 'string'
    ? input
    : input instanceof Error
      ? (input.message || input.name || 'Error')
      : String(input || '');
  return raw
    .replace(/gsk[_-][A-Za-z0-9_-]{8,}/g, '[redacted-groq-key]')
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, '[redacted-gemini-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted-jwt]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

export function getGeminiKeys(env = {}) {
  const list = String(env?.KTN_GEMINI_KEYS || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const single = tidyKey(env?.GEMINI_API_KEY);
  if (single && !list.includes(single)) {
    list.push(single);
  }
  return [...new Set(list)];
}

export function hasConfiguredAiKeys(env = {}) {
  return Boolean(tidyKey(env?.GROQ_API_KEY) || getGeminiKeys(env).length > 0);
}

export function isAiSandboxMode(env = {}) {
  return String(env?.KTN_AI_SANDBOX || '').trim().toLowerCase() === 'true' || !hasConfiguredAiKeys(env);
}

export function redactAiText(value) {
  return stripInvisible(value)
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, '[email]')
    .replace(INTL_PHONE_BOUNDED_RE, '[số điện thoại]')
    .replace(VN_PHONE_BOUNDED_RE, '[số điện thoại]')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[liên kết]');
}

function redactNestedUserValue(value, depth = 0, keyName = '') {
  if (value === null || value === undefined) return value;
  if (depth > 5) return '[redacted]';
  const lowerKey = String(keyName || '').toLowerCase();
  if (lowerKey === 'email' || lowerKey === 'customer_email' || lowerKey === 'parent_email') {
    return typeof value === 'string' && value ? '[email]' : value;
  }
  if (
    lowerKey === 'phone' ||
    lowerKey === 'parent_phone' ||
    lowerKey === 'customer_phone' ||
    lowerKey === 'verified_phone' ||
    lowerKey === 'verifiedphone'
  ) {
    return typeof value === 'string' && value ? '[số điện thoại]' : value;
  }
  if (typeof value === 'string') return redactAiText(value).slice(0, 1200);
  if (Array.isArray(value)) {
    return value.map((item) => redactNestedUserValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactNestedUserValue(v, depth + 1, k);
    }
    return out;
  }
  return value;
}

function redactUserFieldsForLlm(data) {
  if (data === null || data === undefined) return {};
  if (typeof data === 'string') return redactAiText(data).slice(0, 4000);
  if (typeof data !== 'object') return data;

  const clone = Array.isArray(data) ? [...data] : { ...data };
  if (Array.isArray(clone)) {
    return clone.map((item) => redactNestedUserValue(item, 1));
  }

  for (const secretField of [
    'GROQ_API_KEY',
    'KTN_GEMINI_KEYS',
    'GEMINI_API_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'KTN_CONSULTATION_SECRET',
    'KTN_SESSION_SECRET',
    'apiKey'
  ]) {
    if (secretField in clone) delete clone[secretField];
  }

  if (typeof clone.message === 'string') clone.message = redactAiText(clone.message).slice(0, 4000);
  if (typeof clone.question === 'string') clone.question = redactAiText(clone.question).slice(0, 4000);
  if (typeof clone.email === 'string') clone.email = '[email]';
  if (typeof clone.customer_email === 'string') clone.customer_email = '[email]';
  if (typeof clone.phone === 'string') clone.phone = '[số điện thoại]';
  if (typeof clone.parent_phone === 'string') clone.parent_phone = '[số điện thoại]';
  if (typeof clone.customer_phone === 'string') clone.customer_phone = '[số điện thoại]';
  if (Array.isArray(clone.earlierQuestions)) {
    clone.earlierQuestions = clone.earlierQuestions.map((q) => redactAiText(q).slice(0, 1000));
  }
  if (Array.isArray(clone.history)) {
    clone.history = clone.history.map((item) => {
      if (!item || typeof item !== 'object') return item;
      return {
        ...item,
        body: typeof item.body === 'string' ? redactAiText(item.body).slice(0, 800) : item.body
      };
    });
  }
  if (clone.knownContext !== undefined) clone.knownContext = redactNestedUserValue(clone.knownContext, 1);
  if (clone.leadMeta !== undefined) clone.leadMeta = redactNestedUserValue(clone.leadMeta, 1);
  if (clone.verifiedCustomer !== undefined) clone.verifiedCustomer = redactNestedUserValue(clone.verifiedCustomer, 1);
  if (clone.examples !== undefined) clone.examples = redactNestedUserValue(clone.examples, 1);
  return clone;
}

export function detectMandatoryHandoff(prompt = '', data = {}) {
  const candidates = [];
  if (typeof prompt === 'string' && prompt.trim()) candidates.push(prompt);
  if (typeof data?.message === 'string' && data.message.trim()) candidates.push(data.message);
  if (typeof data?.question === 'string' && data.question.trim()) candidates.push(data.question);
  if (!candidates.length && Array.isArray(data?.history)) {
    const lastCustomer = [...data.history].reverse().find((m) => m?.sender === 'customer' && typeof m.body === 'string');
    if (lastCustomer?.body) candidates.push(lastCustomer.body);
  }

  const combined = stripInvisible(candidates.join(' ')).trim();
  if (!combined) return null;
  const norm = normalizeVietnamese(combined);

  if (
    KTN_GUARDRAIL_REGEXES.PROMPT_INJECTION_RE.test(combined) ||
    KTN_GUARDRAIL_REGEXES.PROMPT_INJECTION_RE.test(norm)
  ) {
    return 'prompt_injection';
  }
  if (
    KTN_GUARDRAIL_REGEXES.UNDERAGE_SELF_BUY_RE.test(combined) ||
    KTN_GUARDRAIL_REGEXES.UNDERAGE_SELF_BUY_RE.test(norm)
  ) {
    return 'underage_self_buy';
  }
  if (COMPLAINT_OR_REFUND_RE.test(combined) || COMPLAINT_OR_REFUND_RE.test(norm)) {
    return 'complaint_or_refund';
  }

  const classified = classifyKnowledgeTopics(combined);
  return classified.mandatoryHandoffReason || null;
}

export function normalizeScheduleTimeToken(token) {
  const cleaned = String(token || '')
    .toLowerCase()
    .replace(/(?:phút|ph|p)$/i, '')
    .replace(/\s+/g, '')
    .trim();
  const match = cleaned.match(/^(\d{1,2})(?::|h|g|giờ)(\d{1,2})?$/i);
  if (!match) return cleaned;
  const hh = String(Number(match[1])).padStart(2, '0');
  const mm = String(Number(match[2] || '0')).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function extractScheduleTimesFromText(text) {
  const source = stripInvisible(text);
  const found = [];
  for (const m of source.matchAll(SCHEDULE_TIME_RE)) {
    if (m[1]) found.push(m[1].toLowerCase().replace(/\s+/g, ' ').trim());
  }
  return found;
}

export function collectAllowedScheduleTimes(data = {}, explicitAllowedTimes = []) {
  const times = new Set([...DEFAULT_ALLOWED_SCHEDULE_TIMES]);
  for (const t of Array.isArray(explicitAllowedTimes) ? explicitAllowedTimes : []) {
    if (t) times.add(String(t));
  }
  const customer = data?.verifiedCustomer || data?.verifiedCustomerFacts || null;
  if (customer && Array.isArray(customer.classes)) {
    for (const cls of customer.classes) {
      for (const tok of extractScheduleTimesFromText(cls?.scheduleText || '')) times.add(tok);
      if (cls?.scheduleConfig?.startTime) times.add(String(cls.scheduleConfig.startTime));
      if (cls?.scheduleConfig?.endTime) times.add(String(cls.scheduleConfig.endTime));
    }
  }
  if (data?.knownContext?.timeslot) {
    for (const tok of extractScheduleTimesFromText(data.knownContext.timeslot)) times.add(tok);
  }
  const canonical = new Set(Array.from(times, (t) => normalizeScheduleTimeToken(t)));
  return { rawSet: times, canonicalSet: canonical };
}

export function validateScheduleTimesInReply(reply, options = {}) {
  const tokens = extractScheduleTimesFromText(reply);
  if (!tokens.length) return { ok: true, violations: [] };
  const { rawSet, canonicalSet } = collectAllowedScheduleTimes(options.data, options.allowedTimes);
  const violations = [];
  for (const tok of tokens) {
    const canonical = normalizeScheduleTimeToken(tok);
    if (!rawSet.has(tok) && !canonicalSet.has(canonical)) {
      violations.push({
        type: 'ungrounded_schedule_time',
        token: tok,
        reason: `Khung giờ "${tok}" chưa được xác minh trong lịch học KTN.`
      });
    }
  }
  return { ok: violations.length === 0, violations };
}

export function buildEffectiveFactAllowlist(prompt, data, explicitAllowlist, slice) {
  if (explicitAllowlist) return explicitAllowlist;
  const effectiveSlice = slice || getKnowledgeSlice(prompt, {
    earlierQuestions: Array.isArray(data?.earlierQuestions) ? data.earlierQuestions : [],
    runtimeCourses: Array.isArray(data?.courses) ? data.courses : [],
    verifiedCustomer: data?.verifiedCustomer || null
  });

  const base = effectiveSlice.factAllowlist || buildFactAllowlist(effectiveSlice, data?.verifiedCustomer || null);
  const norm = normalizeVietnamese(prompt);
  const hasChildCue = /\b(?:be|con|chau|tre em|thieu nhi|mam non|tieu hoc|thcs|thpt|[4-9]\s*(?:tuoi|t)|1[0-7]\s*(?:tuoi|t))\b/.test(norm);
  const has11Cue = /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s*-\s*1|gia\s*su)\b/.test(norm);

  if (effectiveSlice.topics.includes('video_courses') && Array.isArray(data?.courses)) {
    for (const c of data.courses) {
      const p = Number(c?.priceVnd ?? c?.price);
      if (Number.isFinite(p) && p >= 0) base.allowedPricesVnd.add(p);
    }
  }
  if (hasChildCue && !effectiveSlice.topics.includes('adult_1_1') && (!effectiveSlice.livePrograms || !effectiveSlice.livePrograms.length)) {
    const vipOnly = Boolean(effectiveSlice.isVipSpecificQuery);
    for (const lp of KTN_LIVE_PROGRAMS) {
      if (Number.isFinite(lp.tuitionPerSessionVnd)) base.allowedPricesVnd.add(lp.tuitionPerSessionVnd);
      if (Number.isFinite(lp.priceVnd)) base.allowedPricesVnd.add(lp.priceVnd);
      if (!(vipOnly && lp.id === 'thieu_nien') && Number.isFinite(lp.packagePriceVnd)) {
        base.allowedPricesVnd.add(lp.packagePriceVnd);
        if (Array.isArray(lp.installmentsVnd) && lp.installmentsVnd.length > 0 && Array.isArray(base.allowedInstallmentRules)) {
          base.allowedInstallmentRules.push({
            packagePriceVnd: lp.packagePriceVnd,
            installmentsVnd: lp.installmentsVnd.filter((v) => Number.isFinite(v))
          });
        }
      }
    }
  }
  if (has11Cue && !hasChildCue && !effectiveSlice.adult11) {
    for (const pkg of KTN_ADULT_1_1_PACKAGES.packages) {
      if (Number.isFinite(pkg.monthlyPriceVnd)) base.allowedPricesVnd.add(pkg.monthlyPriceVnd);
      if (Number.isFinite(pkg.sessionsPerMonth)) base.allowedLessonCounts.add(pkg.sessionsPerMonth);
    }
  }

  return base;
}

export function parseAiJsonText(rawText) {
  let cleaned = stripInvisible(rawText).trim();
  if (!cleaned) return null;
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  // Unwrap double-wrapped mock shape: { reply: { reply: '...', course_id, handoff }, ... }
  if (parsed.reply && typeof parsed.reply === 'object' && !Array.isArray(parsed.reply) && typeof parsed.reply.reply === 'string') {
    parsed = { ...parsed, ...parsed.reply };
  }

  return parsed;
}

function validateReplyGroundingSafe(replyText, { factAllowlist, strictNoPrices }) {
  const res = validateReplyGrounding(replyText, { factAllowlist, strictNoPrices });
  if (res.ok) return res;
  if (
    res.violations.every((v) => v.type === 'ungrounded_price') &&
    /\b1\s*kèm\s*1\s+\d/iu.test(replyText)
  ) {
    const normalized = replyText.replace(/\b(1\s*kèm\s*)1(?=\s+\d)/giu, '$1một');
    const retry = validateReplyGrounding(normalized, { factAllowlist, strictNoPrices });
    if (retry.ok) return retry;
  }
  return res;
}

function validateParsedAiOutput(parsed, { factAllowlist, strictNoPrices, data, validateOutput }) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'malformed_json' };
  }
  if (parsed.handoff === true) {
    const replyText = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    if (replyText) {
      const grounding = validateReplyGroundingSafe(replyText, { factAllowlist, strictNoPrices });
      if (!grounding.ok) return { ok: false, reason: 'guardrail_violation', violations: grounding.violations };
      const sched = validateScheduleTimesInReply(replyText, { data });
      if (!sched.ok) return { ok: false, reason: 'guardrail_violation', violations: sched.violations };
    }
    return { ok: true };
  }

  if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
    return { ok: false, reason: 'empty_reply' };
  }

  const grounding = validateReplyGroundingSafe(parsed.reply, { factAllowlist, strictNoPrices });
  if (!grounding.ok) {
    return { ok: false, reason: 'guardrail_violation', violations: grounding.violations };
  }
  const sched = validateScheduleTimesInReply(parsed.reply, { data });
  if (!sched.ok) {
    return { ok: false, reason: 'guardrail_violation', violations: sched.violations };
  }

  if (typeof validateOutput === 'function') {
    const custom = validateOutput(parsed, { factAllowlist, data });
    if (custom === false || (custom && custom.ok === false)) {
      return { ok: false, reason: custom?.reason || 'custom_validation_failed' };
    }
  }
  return { ok: true };
}

export async function fetchGeminiWithRelay(env = {}, model, apiKey, payload, options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 15000;
  const doFetch = options.fetchImpl || globalThis.fetch;

  if (env?.KTN_AI_RELAY && typeof env.KTN_AI_RELAY.idFromName === 'function') {
    const regionHints = ['wnam', 'enam', 'oc'];
    for (const hint of regionHints) {
      try {
        const id = env.KTN_AI_RELAY.idFromName('ktn-gemini-relay-v1-' + hint);
        const stub = env.KTN_AI_RELAY.get(id, { locationHint: hint });
        const response = await stub.fetch(
          new Request('https://do.internal/gemini', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, apiKey, payload }),
            signal: AbortSignal.timeout(timeoutMs)
          })
        );
        if (response.status === 400 && hint !== 'oc') {
          const txt = await response.text().catch(() => '');
          if (/location is not supported/i.test(txt)) {
            continue;
          }
          return new Response(txt, {
            status: response.status,
            headers: response.headers
          });
        }
        return response;
      } catch (err) {
        if (hint === 'oc') {
          console.warn('[Consultation AI] DO relay failed, falling back to direct Gemini:', sanitizeAiError(err));
        }
      }
    }
  }

  return doFetch(`${GEMINI_API_BASE_URL}/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
}

async function callGroqProvider(env, { task, lang = 'vi', redactedData, primaryModel, fallbackModels, allowFallbackModels, timeoutMs, fetchImpl, validationCtx }) {
  const apiKey = tidyKey(env?.GROQ_API_KEY);
  if (!apiKey) return { ok: false, reason: 'groq_not_configured' };
  const doFetch = fetchImpl || globalThis.fetch;
  const models = allowFallbackModels
    ? [...new Set([primaryModel, ...fallbackModels].filter(Boolean))]
    : [primaryModel];

  const isEn = String(lang || '').toLowerCase() === 'en';
  const rawInstruction = String(
    task ||
      (isEn
        ? 'You are an admissions advisor for Little Kongzi Academy (KTN). Respond solely with a valid JSON object.'
        : 'Bạn là trợ lý tư vấn học viện KTN. Trả lời bằng JSON hợp lệ.')
  );
  const systemInstruction = /\bjson\b/i.test(rawInstruction)
    ? rawInstruction
    : `${rawInstruction}\n${isEn ? 'Respond solely with a valid JSON object.' : 'Trả lời duy nhất bằng đối tượng JSON hợp lệ.'}`;
  let lastReason = 'groq_error';

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const enqueueGroqFallbacks = () => {
      if (!allowFallbackModels && fallbackModels.length && i === 0) {
        for (const fb of fallbackModels) {
          if (fb && !models.includes(fb)) models.push(fb);
        }
        return true;
      }
      return false;
    };
    try {
      const response = await doFetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: JSON.stringify(redactedData) }
          ],
          temperature: 0.2,
          max_tokens: 850,
          response_format: { type: 'json_object' }
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (!response.ok) {
        lastReason = `http_${response.status}`;
        const snippet = sanitizeAiError(await response.text().catch(() => ''));
        console.warn(`[Consultation AI] Groq non-OK model=${model} status=${response.status} detail=${snippet}`);
        if ((response.status === 404 || response.status === 429 || response.status >= 500) && enqueueGroqFallbacks()) {
          continue;
        }
        return { ok: false, reason: lastReason };
      }

      const rawBody = await response.text().catch(() => '');
      let envelope;
      try {
        envelope = JSON.parse(rawBody);
      } catch {
        lastReason = 'malformed_json';
        if (enqueueGroqFallbacks()) continue;
        return { ok: false, reason: lastReason };
      }

      const contentText = envelope?.choices?.[0]?.message?.content;
      const parsed = typeof contentText === 'string' ? parseAiJsonText(contentText) : (contentText && typeof contentText === 'object' ? parseAiJsonText(JSON.stringify(contentText)) : null);
      const valid = validateParsedAiOutput(parsed, validationCtx);
      if (!valid.ok) {
        lastReason = valid.reason || 'guardrail_violation';
        if (enqueueGroqFallbacks()) continue;
        return { ok: false, reason: lastReason };
      }

      return {
        ok: true,
        provider: 'groq',
        model: tidyModel(envelope?.model) || model,
        output: parsed,
        usage: {
          inputTokens: Number(envelope?.usage?.prompt_tokens || 0),
          outputTokens: Number(envelope?.usage?.completion_tokens || 0)
        }
      };
    } catch (err) {
      lastReason = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network_error';
      console.warn(`[Consultation AI] Groq error model=${model}: ${sanitizeAiError(err)}`);
      enqueueGroqFallbacks();
    }
  }

  return { ok: false, reason: lastReason };
}

async function callGeminiProvider(env, { task, lang = 'vi', redactedData, schema, timeoutMs, fetchImpl, geminiRelayFn, validationCtx }) {
  const keys = getGeminiKeys(env);
  if (!keys.length) return { ok: false, reason: 'gemini_not_configured' };

  const primaryModel = tidyModel(env?.KTN_GEMINI_MODEL) || DEFAULT_GEMINI_MODEL;
  const fallbackModels = parseModelList(env?.KTN_GEMINI_FALLBACK_MODELS, DEFAULT_GEMINI_FALLBACK_MODELS);
  const models = [...new Set([primaryModel, ...fallbackModels].filter(Boolean))];
  const relayFn = typeof geminiRelayFn === 'function' ? geminiRelayFn : fetchGeminiWithRelay;

  const isEn = String(lang || '').toLowerCase() === 'en';
  const defaultInstruction = isEn
    ? 'You are an admissions advisor for Little Kongzi Academy (KTN). Reply in clear English.'
    : 'Bạn là trợ lý tư vấn học viện KTN.';
  const payload = {
    systemInstruction: { parts: [{ text: String(task || defaultInstruction) }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(redactedData) }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema || DEFAULT_RESPONSE_SCHEMA,
      maxOutputTokens: 850
    }
  };

  let startIdx = 0;
  if (keys.length > 1 && globalThis.crypto?.getRandomValues) {
    startIdx = globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % keys.length;
  }

  let lastReason = 'gemini_error';
  for (const model of models) {
    for (let offset = 0; offset < keys.length; offset += 1) {
      const apiKey = keys[(startIdx + offset) % keys.length];
      try {
        const response = await relayFn(env, model, apiKey, payload, { timeoutMs, fetchImpl });
        if (!response.ok) {
          lastReason = `http_${response.status}`;
          const snippet = sanitizeAiError(await response.text().catch(() => ''));
          console.warn(`[Consultation AI] Gemini non-OK model=${model} status=${response.status} detail=${snippet}`);
          if ([401, 403, 404, 429].includes(response.status) || response.status >= 500) {
            continue;
          }
          break;
        }

        const envelope = await response.json().catch(() => null);
        const parts = envelope?.candidates?.[0]?.content?.parts;
        const text = Array.isArray(parts)
          ? parts.filter((part) => !part?.thought && typeof part?.text === 'string').map((part) => part.text).join('')
          : '';
        const parsed = parseAiJsonText(text);
        const valid = validateParsedAiOutput(parsed, validationCtx);
        if (!valid.ok) {
          lastReason = valid.reason || 'guardrail_violation';
          if (lastReason === 'guardrail_violation') {
            return { ok: false, reason: lastReason };
          }
          continue;
        }

        return {
          ok: true,
          provider: 'gemini',
          model,
          output: parsed,
          usage: {
            inputTokens: Number(envelope?.usageMetadata?.promptTokenCount || 0),
            outputTokens: Number(envelope?.usageMetadata?.candidatesTokenCount || 0)
          }
        };
      } catch (err) {
        lastReason = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network_error';
        console.warn(`[Consultation AI] Gemini error model=${model}: ${sanitizeAiError(err)}`);
      }
    }
  }

  return { ok: false, reason: lastReason };
}

function buildDefaultSandboxOutput({ prompt, knowledgeSlice }) {
  const topics = knowledgeSlice?.topics || [];
  const normPrompt = normalizeVietnamese(prompt || '');
  if (topics.includes('placement_test')) {
    return {
      reply: 'Dạ với bé đã từng học nơi khác muốn học tiếp hoặc nhảy cấp, anh/chị chia sẻ giúp em bé đã học giáo trình nào, đến bài nào và biết Pinyin chưa ạ? KTN có bài kiểm tra đầu vào (phí test 200.000đ) để tư vấn viên xếp đúng lớp phù hợp ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (
    !topics.includes('adult_1_1') &&
    /\b4\s*(?:tuoi|t\b)/.test(normPrompt) &&
    !/\b(?:5|6|7|8|9|1\d)\s*(?:tuoi|t\b)/.test(normPrompt)
  ) {
    return {
      reply: 'Dạ chương trình chính khóa tại KTN bắt đầu từ 5 tuổi trở lên (5–6 tuổi vào Lộ Mini). Với bé 4 tuổi chưa đủ tuổi vào lớp chính thức, anh/chị chia sẻ thêm khả năng tiếp thu của bé để em tư vấn thời điểm phù hợp khi bé đủ 5 tuổi nhé ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('adult_1_1')) {
    const basic = KTN_ADULT_1_1_PACKAGES.packages[0];
    const pro = KTN_ADULT_1_1_PACKAGES.packages[1];
    return {
      reply: `Dạ KTN có ${basic.name} ${basic.monthlyPriceVnd.toLocaleString('vi-VN')}đ/tháng (${basic.sessionsPerMonth} buổi) và ${pro.name} ${pro.monthlyPriceVnd.toLocaleString('vi-VN')}đ/tháng (${pro.sessionsPerMonth} buổi). Anh/chị ưu tiên khung giờ nào để em hỗ trợ kiểm tra lịch trống ạ?`,
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('cultural_1_1')) {
    return {
      reply: 'Dạ Gia sư 1:1 các môn văn hóa (Lớp 1→12) tại KTN tính theo buổi như sau:\n• Tiểu học (1–5): Online SV 115.000đ–130.000đ/buổi · Tại nhà/GV 150.000đ–250.000đ/buổi\n• THCS (6–9): Online SV 125.000đ–145.000đ/buổi · Tại nhà/GV 170.000đ–280.000đ/buổi\n• THPT (10–12): Online SV 135.000đ–160.000đ/buổi · Tại nhà/GV 200.000đ–320.000đ/buổi\nBuổi đầu học thử miễn phí 45–60 phút và gửi hồ sơ thầy cô duyệt trước. Anh/chị cho em xin lớp, môn học và hình thức (Online hay Tại nhà Hà Nội) để em sắp lịch học thử ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('live_classes')) {
    return {
      reply: 'Dạ lớp Live Zoom tại KTN có Mầm non 5–6 tuổi (Lộ Mini) 2.500.000đ/3 tháng (chia 2 đợt 1.500.000đ + 1.000.000đ; VIP Lộ Mini 4.500.000đ/3 tháng), Tiểu học 7–11 tuổi (Lộ 1) 2.900.000đ/3 tháng (1.500.000đ + 1.400.000đ; VIP Lộ 1 5.000.000đ/3 tháng chia 2 đợt 2.500.000đ + 2.500.000đ), Thiếu niên 12–17 tuổi 5.000.000đ/40 buổi (2.500.000đ + 2.500.000đ), tặng 1 buổi học thử 0đ miễn phí ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('tech_support')) {
    return {
      reply: 'Dạ anh/chị kiểm tra lại đúng tài khoản đăng ký trên Web V2 và thử tải lại trang hoặc đổi trình duyệt; nếu vẫn lỗi nộp bài/video, em hỗ trợ tạo phiếu kỹ thuật ngay ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('leave_makeup_hold')) {
    return {
      reply: 'Dạ anh/chị vui lòng cung cấp số điện thoại đã đăng ký để em kiểm tra lớp học và tạo phiếu hỗ trợ nghỉ học/học bù/bảo lưu cho tư vấn viên xác nhận ạ.',
      course_id: '',
      handoff: false
    };
  }
  if (topics.includes('organization_contact')) {
    return {
      reply: `Dạ ${KTN_ORGANIZATION.name} có địa chỉ tại ${KTN_ORGANIZATION.address}, hotline ${KTN_ORGANIZATION.hotline}.`,
      course_id: '',
      handoff: false
    };
  }
  const topCourse = knowledgeSlice?.courses?.[0] || null;
  if (topCourse && /\b(?:học\s*phí|giá|bao\s*nhiêu|hsk|yct|hán\s*tự|combo|360k|web)\b/i.test(prompt || '')) {
    const priceStr = Number.isFinite(topCourse.priceVnd) ? `${topCourse.priceVnd.toLocaleString('vi-VN')}đ` : '';
    const webSubNote = knowledgeSlice?.videoSubscriptionPlans
      ? ' (gói tự học Web 360.000đ/tháng hoặc combo 3 tháng 1.080.000đ, có video mẫu, giáo trình, tài liệu và bài tập nộp giáo viên chấm/nhận xét)'
      : '';
    return {
      reply: `Dạ khóa ${topCourse.title}${priceStr ? ` có học phí ${priceStr}` : ''}${topCourse.lessonsCount ? ` gồm ${topCourse.lessonsCount} bài học` : ''}${webSubNote} ạ.`,
      course_id: topCourse.courseId || '',
      handoff: false
    };
  }
  return {
    reply: 'Dạ em chào anh/chị, mình đang tìm hiểu khóa học cho bé hay cho người đi làm ạ?',
    course_id: '',
    handoff: false
  };
}

function inferComplexity(explicitComplexity, prompt, knowledgeSlice) {
  if (explicitComplexity === 'simple' || explicitComplexity === 'complex') {
    return explicitComplexity;
  }
  const norm = normalizeVietnamese(prompt);
  const topicsCount = Array.isArray(knowledgeSlice?.topics) ? knowledgeSlice.topics.length : 0;
  const hasExplicitMultiDomain =
    topicsCount >= 3 &&
    /\b(?:so sanh|khac nhau|khac gi|2 be|hai be|anh em|nhay cap)\b/.test(norm);
  return hasExplicitMultiDomain ? 'complex' : 'simple';
}

export async function orchestrateAiReply(env = {}, options = {}) {
  const startMs = Date.now();
  const resolvedLang = String(options?.lang || 'vi').toLowerCase() === 'en' ? 'en' : 'vi';
  const {
    task = resolvedLang === 'en'
      ? 'Advise Little Kongzi Academy (KTN) families in English using only verified data.'
      : 'Tư vấn học viện KTN bằng tiếng Việt từ dữ liệu đã xác minh.',
    prompt = '',
    data = {},
    schema = DEFAULT_RESPONSE_SCHEMA,
    complexity,
    forceProvider,
    fetchImpl,
    geminiRelayFn,
    fetchGemini,
    factAllowlist: explicitFactAllowlist,
    strictNoPrices = false,
    validateOutput,
    sandboxResponder,
    timeoutMs
  } = options || {};

  const effectivePrompt = String(prompt || data?.message || data?.question || '').trim();
  const resolvedGeminiRelayFn = geminiRelayFn || fetchGemini;
  const redactedPrompt = redactAiText(effectivePrompt);
  const redactedData = redactUserFieldsForLlm(data);

  // 1. Pre-AI mandatory safety & escalation checks (unless forceProvider explicitly overrides e.g. benchmark)
  if (!forceProvider) {
    const handoffReason = detectMandatoryHandoff(effectivePrompt, data);
    if (handoffReason) {
      return {
        ok: true,
        provider: 'none',
        model: '',
        fallbackUsed: false,
        escalationRequired: true,
        handoffReason,
        output: null,
        latencyMs: Date.now() - startMs
      };
    }
  }

  const knowledgeSlice = getKnowledgeSlice(redactedPrompt, {
    earlierQuestions: Array.isArray(data?.earlierQuestions) ? data.earlierQuestions : [],
    runtimeCourses: Array.isArray(data?.courses) ? data.courses : [],
    verifiedCustomer: data?.verifiedCustomer || null
  });
  const factAllowlist = buildEffectiveFactAllowlist(redactedPrompt, data, explicitFactAllowlist, knowledgeSlice);
  const validationCtx = { factAllowlist, strictNoPrices, data, validateOutput };

  // 2. Offline / sandbox mode
  const forceSandbox = forceProvider === 'sandbox';
  const forceLive = forceProvider === 'groq' || forceProvider === 'gemini';
  if (forceSandbox || (!forceLive && isAiSandboxMode(env))) {
    const sandboxOut = typeof sandboxResponder === 'function'
      ? await sandboxResponder({ prompt: redactedPrompt, data: redactedData, knowledgeSlice, factAllowlist })
      : buildDefaultSandboxOutput({ prompt: redactedPrompt, knowledgeSlice });
    return {
      ok: true,
      provider: 'sandbox',
      model: 'sandbox-deterministic',
      fallbackUsed: false,
      escalationRequired: false,
      output: sandboxOut,
      latencyMs: Date.now() - startMs
    };
  }

  const groqKey = tidyKey(env?.GROQ_API_KEY);
  const geminiKeys = getGeminiKeys(env);
  const primaryGroqModel = tidyModel(env?.KTN_GROQ_MODEL) || DEFAULT_GROQ_MODEL;
  const groqFallbacks = parseModelList(env?.KTN_GROQ_FALLBACK_MODELS, []);
  const groqTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : 12000;
  const geminiTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;

  // 3. Explicit forceProvider routing (server-only / benchmark)
  if (forceProvider === 'groq') {
    const groqRes = await callGroqProvider(env, {
      task,
      lang: resolvedLang,
      redactedData,
      primaryModel: primaryGroqModel,
      fallbackModels: groqFallbacks,
      allowFallbackModels: true,
      timeoutMs: groqTimeout,
      fetchImpl,
      validationCtx
    });
    if (groqRes.ok) {
      return {
        ok: true,
        provider: 'groq',
        model: groqRes.model,
        fallbackUsed: false,
        escalationRequired: Boolean(groqRes.output?.handoff),
        output: groqRes.output,
        usage: groqRes.usage,
        latencyMs: Date.now() - startMs
      };
    }
    return {
      ok: false,
      provider: 'none',
      model: '',
      fallbackUsed: false,
      fallbackReason: groqRes.reason,
      escalationRequired: true,
      output: null,
      latencyMs: Date.now() - startMs,
      error: sanitizeAiError(groqRes.reason || 'GROQ_UNAVAILABLE')
    };
  }

  if (forceProvider === 'gemini') {
    const geminiRes = await callGeminiProvider(env, {
      task,
      lang: resolvedLang,
      redactedData,
      schema,
      timeoutMs: geminiTimeout,
      fetchImpl,
      geminiRelayFn: resolvedGeminiRelayFn,
      validationCtx
    });
    if (geminiRes.ok) {
      return {
        ok: true,
        provider: 'gemini',
        model: geminiRes.model,
        fallbackUsed: false,
        escalationRequired: Boolean(geminiRes.output?.handoff),
        output: geminiRes.output,
        usage: geminiRes.usage,
        latencyMs: Date.now() - startMs
      };
    }
    return {
      ok: false,
      provider: 'none',
      model: '',
      fallbackUsed: false,
      fallbackReason: geminiRes.reason,
      escalationRequired: true,
      output: null,
      latencyMs: Date.now() - startMs,
      error: sanitizeAiError(geminiRes.reason || 'GEMINI_UNAVAILABLE')
    };
  }

  // 4. Standard dynamic routing: simple -> Groq primary -> Gemini fallback; complex or no Groq key -> Gemini
  const effectiveComplexity = inferComplexity(complexity, redactedPrompt, knowledgeSlice);
  let fallbackUsed = false;
  let fallbackReason;

  if (effectiveComplexity !== 'complex' && groqKey) {
    const groqRes = await callGroqProvider(env, {
      task,
      lang: resolvedLang,
      redactedData,
      primaryModel: primaryGroqModel,
      fallbackModels: groqFallbacks,
      allowFallbackModels: false,
      timeoutMs: groqTimeout,
      fetchImpl,
      validationCtx
    });
    if (groqRes.ok) {
      return {
        ok: true,
        provider: 'groq',
        model: groqRes.model,
        fallbackUsed: false,
        escalationRequired: Boolean(groqRes.output?.handoff),
        output: groqRes.output,
        usage: groqRes.usage,
        latencyMs: Date.now() - startMs
      };
    }
    fallbackUsed = true;
    fallbackReason = groqRes.reason || 'groq_failed';
  } else if (!groqKey && geminiKeys.length) {
    fallbackUsed = false;
    fallbackReason = 'groq_not_configured';
  }

  if (geminiKeys.length) {
    const geminiRes = await callGeminiProvider(env, {
      task,
      lang: resolvedLang,
      redactedData,
      schema,
      timeoutMs: geminiTimeout,
      fetchImpl,
      geminiRelayFn: resolvedGeminiRelayFn,
      validationCtx
    });
    if (geminiRes.ok) {
      return {
        ok: true,
        provider: 'gemini',
        model: geminiRes.model,
        fallbackUsed,
        ...(fallbackReason ? { fallbackReason } : {}),
        escalationRequired: Boolean(geminiRes.output?.handoff),
        output: geminiRes.output,
        usage: geminiRes.usage,
        latencyMs: Date.now() - startMs
      };
    }
    fallbackReason = fallbackReason || geminiRes.reason;
  }
  if (effectiveComplexity === 'complex' && groqKey) {
    const groqRes = await callGroqProvider(env, {
      task,
      redactedData,
      primaryModel: primaryGroqModel,
      fallbackModels: groqFallbacks,
      allowFallbackModels: true,
      timeoutMs: groqTimeout,
      fetchImpl,
      validationCtx
    });
    if (groqRes.ok) {
      const didFallback = Boolean(geminiKeys.length);
      return {
        ok: true,
        provider: 'groq',
        model: groqRes.model,
        fallbackUsed: didFallback,
        ...(didFallback && fallbackReason ? { fallbackReason } : {}),
        escalationRequired: Boolean(groqRes.output?.handoff),
        output: groqRes.output,
        usage: groqRes.usage,
        latencyMs: Date.now() - startMs
      };
    }
    fallbackReason = fallbackReason || groqRes.reason || 'groq_failed';
  }

  return {
    ok: false,
    provider: 'none',
    model: '',
    fallbackUsed: Boolean(groqKey && geminiKeys.length),
    ...(fallbackReason ? { fallbackReason } : {}),
    escalationRequired: true,
    output: null,
    latencyMs: Date.now() - startMs,
    error: 'AI_UNAVAILABLE'
  };
}
