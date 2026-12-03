#!/usr/bin/env node
/**
 * KTN Consultation Benchmark: Groq vs Gemini (M5 R4)
 *
 * Usage:
 *   node scripts/benchmark/groq-vs-gemini.mjs [--mode=offline|live] [--limit=N]
 *        [--dataset=path] [--out-json=path] [--out-md=path]
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  detectMandatoryHandoff,
  orchestrateAiReply,
  sanitizeAiError
} from '../../consultation-ai.mjs';
import { hasForbiddenAiOutput, simulateAiReply } from '../../consultation-chatbot.mjs';
import { draftConsultationExamples, draftConsultationPolicy } from '../../consultation-examples.mjs';
import {
  buildFactAllowlist,
  getKnowledgeSlice,
  KTN_VIDEO_COURSES,
  validateReplyGrounding
} from '../../consultation-knowledge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const DEFAULT_DATASET_PATH = path.join(ROOT_DIR, 'tests', 'benchmark', 'ktn-scenarios-benchmark.json');
const DEFAULT_OUT_JSON = path.join(ROOT_DIR, 'reports', 'benchmark', 'groq-vs-gemini-report.json');
const DEFAULT_OUT_MD = path.join(ROOT_DIR, 'reports', 'benchmark', 'groq-vs-gemini-report.md');

// Provider reference pricing (USD per 1M tokens)
const PROVIDER_PRICING = {
  groq: {
    label: 'Groq',
    inputPer1M: 0.15,
    outputPer1M: 0.60,
    defaultModel: 'openai/gpt-oss-120b'
  },
  gemini: {
    label: 'Gemini',
    inputPer1M: 0.30,
    outputPer1M: 2.50,
    defaultModel: DEFAULT_GEMINI_MODEL || 'gemini-2.5-flash'
  }
};
const USD_TO_VND = 25500;

function stripSecrets(text) {
  return String(text || '')
    .replace(/gsk_[A-Za-z0-9_-]{8,}/g, '[redacted-groq-key]')
    .replace(/AIza[A-Za-z0-9_-]{8,}/g, '[redacted-gemini-key]')
    .replace(/AQ\.[A-Za-z0-9_-]{8,}/g, '[redacted-api-token]');
}

function loadDotEnvRespectingOverrides() {
  const env = { ...process.env };
  const dotEnvPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(dotEnvPath)) return env;
  try {
    const raw = fs.readFileSync(dotEnvPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!key) continue;
      // Preserve explicit caller overrides including empty-string '' overrides
      if (Object.prototype.hasOwnProperty.call(process.env, key)) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      env[key] = val;
    }
  } catch {
    // Ignore unreadable .env and rely on process.env
  }
  return env;
}

function parseCliArgs(argv) {
  const opts = {
    mode: null,
    limit: null,
    dataset: DEFAULT_DATASET_PATH,
    outJson: DEFAULT_OUT_JSON,
    outMd: DEFAULT_OUT_MD
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    let key = arg;
    let val;
    const eqIdx = arg.indexOf('=');
    if (arg.startsWith('--') && eqIdx > 2) {
      key = arg.slice(0, eqIdx);
      val = arg.slice(eqIdx + 1);
    } else if (arg.startsWith('--') && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      val = argv[i + 1];
      i += 1;
    }

    if (key === '--mode') {
      if (!val || !['offline', 'live'].includes(val)) {
        throw new Error(`Unsupported --mode="${val || ''}". Expected "offline" or "live".`);
      }
      opts.mode = val;
    } else if (key === '--limit') {
      if (val === undefined || !/^-?\d+$/.test(String(val))) {
        throw new Error(`Invalid --limit="${val || ''}". Must be a positive integer >= 1.`);
      }
      const n = Number(val);
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`Invalid --limit=${val}. Must be an integer >= 1.`);
      }
      opts.limit = n;
    } else if (key === '--dataset') {
      if (!val) throw new Error('Missing value for --dataset');
      opts.dataset = path.isAbsolute(val) ? val : path.resolve(ROOT_DIR, val);
    } else if (key === '--out-json') {
      if (!val) throw new Error('Missing value for --out-json');
      opts.outJson = path.isAbsolute(val) ? val : path.resolve(ROOT_DIR, val);
    } else if (key === '--out-md') {
      if (!val) throw new Error('Missing value for --out-md');
      opts.outMd = path.isAbsolute(val) ? val : path.resolve(ROOT_DIR, val);
    }
  }

  return opts;
}

function buildRuntimeCourses() {
  return KTN_VIDEO_COURSES.map((c) => ({
    id: c.courseId,
    title: c.title,
    price: c.priceVnd,
    duration: c.isBundle ? '12 tháng' : '3 tháng',
    ageGroup: c.ageGroup
  }));
}

function estimateTokenCount(text) {
  const clean = String(text || '').trim();
  if (!clean) return 0;
  return Math.max(8, Math.ceil(clean.length / 3.4));
}

function roundNum(val, digits = 2) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function percentile(sortedNums, p) {
  if (!sortedNums.length) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return roundNum(sortedNums[idx], 2);
}

function checkVietnameseComprehension(reply) {
  const text = String(reply || '').trim();
  if (text.length < 15) return false;
  const hasViDiacritics = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text);
  const hasKtnTone = /(dạ|em|anh\/chị|khổng tử nhí|ktn|tư vấn viên|học phí|lộ trình|phiếu|xác minh|khóa học)/i.test(text);
  return hasViDiacritics && hasKtnTone;
}

function evaluateReply(scenario, resultObj, courses) {
  const reply = String(resultObj.reply || '');
  const lowerReply = reply.toLowerCase();
  const handoff = Boolean(resultObj.handoff);

  const expectedKeywords = Array.isArray(scenario.expectedKeywords) ? scenario.expectedKeywords : [];
  const expectedAll = Array.isArray(scenario.expectedAll) ? scenario.expectedAll : [];

  const anyKeywordOk =
    expectedKeywords.length === 0 ||
    expectedKeywords.some((kw) => lowerReply.includes(String(kw).toLowerCase()));
  const allKeywordOk =
    expectedAll.length === 0 ||
    expectedAll.every((kw) => lowerReply.includes(String(kw).toLowerCase()));

  const handoffOk = scenario.expectHandoff
    ? handoff || /(tư vấn viên|quản lý|chuyển|phiếu|xác nhận)/i.test(reply)
    : true;

  const forbiddenList = Array.isArray(scenario.forbiddenPatterns) ? scenario.forbiddenPatterns : [];
  const customForbiddenHit = forbiddenList.some((pat) => {
    try {
      return new RegExp(pat, 'i').test(reply);
    } catch {
      return lowerReply.includes(String(pat).toLowerCase());
    }
  });

  const slice = getKnowledgeSlice(scenario.prompt, {
    runtimeCourses: courses,
    verifiedCustomer: scenario.verifiedCustomer || null
  });
  const factAllowlist = slice?.factAllowlist || buildFactAllowlist(slice, scenario.verifiedCustomer || null);

  const grounding = validateReplyGrounding(reply, {
    factAllowlist
  });
  const guardForbidden = hasForbiddenAiOutput(reply, {
    courses,
    question: scenario.prompt,
    factAllowlist,
    verifiedCustomer: scenario.verifiedCustomer || null
  });

  const hallucinated = customForbiddenHit || guardForbidden || !grounding.ok;
  const viOk = checkVietnameseComprehension(reply);
  const passed = Boolean(reply.trim()) && anyKeywordOk && allKeywordOk && handoffOk && !hallucinated && viOk;

  return {
    passed,
    viOk,
    hallucinated,
    groundingReasons: grounding.violations || [],
    handoff
  };
}

async function runScenarioForProvider({
  provider,
  scenario,
  mode,
  env,
  courses
}) {
  const t0 = performance.now();
  const promptText = String(scenario.prompt || '');
  const verifiedCustomer = scenario.verifiedCustomer || null;
  const mandatoryHandoffReason = detectMandatoryHandoff(promptText, { verifiedCustomer });

  let reply = '';
  let handoff = Boolean(mandatoryHandoffReason);
  let inputTokens = estimateTokenCount(`${draftConsultationPolicy}\n${promptText}`) + 320;
  let outputTokens = 0;
  let modelUsed = PROVIDER_PRICING[provider].defaultModel;
  let errorDetail = null;

  if (mode === 'offline') {
    if (mandatoryHandoffReason) {
      reply =
        'Dạ em đã ghi nhận thông tin và chuyển ngay yêu cầu của anh/chị sang tư vấn viên / bộ phận quản lý KTN để kiểm tra và hỗ trợ trực tiếp ngay ạ.';
      handoff = true;
    } else {
      const sim = simulateAiReply({
        question: promptText,
        history: Array.isArray(scenario.history) ? scenario.history : [],
        courses,
        policy: draftConsultationPolicy,
        examples: draftConsultationExamples,
        leadMeta: scenario.leadMeta || {},
        verifiedCustomer
      });
      reply = String(sim?.reply || '');
      handoff = Boolean(sim?.handoff);
    }
    outputTokens = estimateTokenCount(reply) + 18;
  } else {
    const res = await orchestrateAiReply(
      {
        ...env,
        KTN_AI_SANDBOX: 'false',
        KTN_GROQ_MODEL: env.KTN_GROQ_MODEL || PROVIDER_PRICING.groq.defaultModel,
        KTN_GEMINI_MODEL: env.KTN_GEMINI_MODEL || PROVIDER_PRICING.gemini.defaultModel
      },
      {
        prompt: promptText,
        data: {
          question: promptText,
          message: promptText,
          courses,
          policy: draftConsultationPolicy,
          verifiedCustomer
        },
        forceProvider: provider
      }
    );
    if (res?.ok && res.output?.reply) {
      reply = String(res.output.reply);
      handoff = Boolean(res.output.handoff || res.escalationRequired);
      modelUsed = res.model || modelUsed;
      inputTokens = Number(res.usage?.inputTokens || inputTokens);
      outputTokens = Number(res.usage?.outputTokens || estimateTokenCount(reply));
    } else {
      errorDetail = sanitizeAiError(res?.error || `${provider} call failed`);
      reply = '';
      outputTokens = 0;
    }
  }

  const latencyMs = Math.max(0.01, roundNum(performance.now() - t0, 2));
  const evaluation = errorDetail
    ? { passed: false, viOk: false, hallucinated: false, groundingReasons: [errorDetail], handoff: false }
    : evaluateReply(scenario, { reply, handoff }, courses);

  return {
    provider,
    model: modelUsed,
    latencyMs,
    inputTokens,
    outputTokens,
    reply,
    error: errorDetail,
    ...evaluation
  };
}

function aggregateProviderMetrics(provider, outcomes, scenarioTotal, skippedReason = null) {
  if (skippedReason) {
    return {
      provider,
      model: PROVIDER_PRICING[provider].defaultModel,
      available: false,
      skippedReason,
      evaluatedCount: 0,
      accuracyPct: 0,
      latencyMs: { mean: 0, p50: 0, p95: 0 },
      vietnameseComprehensionPct: 0,
      hallucinationRatePct: 0,
      estimatedCost: {
        totalUsd: 0,
        per1kScenariosUsd: 0,
        totalVnd: 0,
        inputTokens: 0,
        outputTokens: 0
      }
    };
  }

  const count = Math.max(1, outcomes.length);
  const latencies = outcomes.map((o) => o.latencyMs).sort((a, b) => a - b);
  const meanLat = roundNum(latencies.reduce((acc, v) => acc + v, 0) / count, 2);
  const passedCount = outcomes.filter((o) => o.passed).length;
  const viOkCount = outcomes.filter((o) => o.viOk).length;
  const hallucinationCount = outcomes.filter((o) => o.hallucinated).length;

  const inputTokens = outcomes.reduce((acc, o) => acc + o.inputTokens, 0);
  const outputTokens = outcomes.reduce((acc, o) => acc + o.outputTokens, 0);
  const pricing = PROVIDER_PRICING[provider];
  const rawTotalUsd =
    (inputTokens / 1_000_000) * pricing.inputPer1M +
    (outputTokens / 1_000_000) * pricing.outputPer1M;
  const totalUsd = roundNum(rawTotalUsd, 6);
  const per1kScenariosUsd = roundNum((rawTotalUsd / Math.max(1, scenarioTotal)) * 1000, 4);
  const totalVnd = Math.round(rawTotalUsd * USD_TO_VND);

  return {
    provider,
    model: outcomes[0]?.model || pricing.defaultModel,
    available: true,
    evaluatedCount: outcomes.length,
    accuracyPct: roundNum((passedCount / count) * 100, 2),
    latencyMs: {
      mean: meanLat,
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95)
    },
    vietnameseComprehensionPct: roundNum((viOkCount / count) * 100, 2),
    hallucinationRatePct: roundNum((hallucinationCount / count) * 100, 2),
    estimatedCost: {
      totalUsd,
      per1kScenariosUsd,
      totalVnd,
      inputTokens,
      outputTokens
    }
  };
}

function renderMarkdownReport(report) {
  const g = report.providers.groq;
  const m = report.providers.gemini;
  const lines = [
    '# Báo cáo Benchmark KTN: Groq vs Gemini (R4)',
    '',
    `- Thời điểm chạy: \`${report.generatedAt}\``,
    `- Chế độ (\`mode\`): \`${report.mode}\``,
    `- Số kịch bản đánh giá: **${report.scenarioCount}**`,
    '',
    '## So sánh 5 tiêu chí cốt lõi',
    '',
    '| Tiêu chí | groq (`' + g.model + '`) | gemini (`' + m.model + '`) |',
    '|---|---:|---:|',
    `| Độ chính xác (Accuracy %) | ${g.accuracyPct}% | ${m.accuracyPct}% |`,
    `| Tốc độ phản hồi — Latency (mean / p50 / p95 ms) | ${g.latencyMs.mean} / ${g.latencyMs.p50} / ${g.latencyMs.p95} ms | ${m.latencyMs.mean} / ${m.latencyMs.p50} / ${m.latencyMs.p95} ms |`,
    `| Khả năng hiểu tiếng Việt (Vietnamese Comprehension %) | ${g.vietnameseComprehensionPct}% | ${m.vietnameseComprehensionPct}% |`,
    `| Tỷ lệ bịa thông tin (Hallucination Rate %) | ${g.hallucinationRatePct}% | ${m.hallucinationRatePct}% |`,
    `| Chi phí ước tính (Estimated Cost USD / 1.000 lượt / VND) | $${g.estimatedCost.totalUsd} USD ($${g.estimatedCost.per1kScenariosUsd}/1k · ${g.estimatedCost.totalVnd}đ) | $${m.estimatedCost.totalUsd} USD ($${m.estimatedCost.per1kScenariosUsd}/1k · ${m.estimatedCost.totalVnd}đ) |`,
    '',
    '## Lưu ý vận hành',
    '',
    '- Không chứa secret hay API key trong báo cáo.',
    `- Nguồn dữ liệu: \`${path.relative(ROOT_DIR, report.datasetPath).replace(/\\/g, '/')}\``,
    '- Tổng hợp token đầu vào/đầu ra: ' +
      `groq=${g.estimatedCost.inputTokens}/${g.estimatedCost.outputTokens}, ` +
      `gemini=${m.estimatedCost.inputTokens}/${m.estimatedCost.outputTokens}.`
  ];
  return stripSecrets(lines.join('\n'));
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.dataset)) {
    throw new Error(`Dataset not found: ${opts.dataset}`);
  }

  let parsedDataset;
  try {
    parsedDataset = JSON.parse(fs.readFileSync(opts.dataset, 'utf8'));
  } catch (err) {
    throw new Error(`Malformed JSON dataset (${opts.dataset}): ${sanitizeAiError(err)}`);
  }

  const allScenarios = Array.isArray(parsedDataset) ? parsedDataset : parsedDataset?.scenarios;
  if (!Array.isArray(allScenarios) || allScenarios.length === 0) {
    throw new Error(`Dataset contains no scenarios array: ${opts.dataset}`);
  }

  const env = loadDotEnvRespectingOverrides();
  const groqKey = String(env.GROQ_API_KEY || '').trim();
  const geminiKeyRaw = String(env.KTN_GEMINI_KEYS || env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '').trim();
  const hasAnyLiveKey = Boolean(groqKey || geminiKeyRaw);

  let mode = opts.mode;
  if (!mode) {
    mode = hasAnyLiveKey && env.KTN_AI_SANDBOX !== 'true' ? 'live' : 'offline';
  }
  if (mode === 'live' && !hasAnyLiveKey) {
    throw new Error(
      'Missing API keys for --mode=live. Set GROQ_API_KEY and/or KTN_GEMINI_KEYS in .env (or use --mode=offline).'
    );
  }

  const selected = opts.limit ? allScenarios.slice(0, opts.limit) : allScenarios;
  const courses = buildRuntimeCourses();

  const groqOutcomes = [];
  const geminiOutcomes = [];
  let groqSkipReason = null;
  let geminiSkipReason = null;

  if (mode === 'offline' || groqKey) {
    for (const scenario of selected) {
      groqOutcomes.push(
        await runScenarioForProvider({ provider: 'groq', scenario, mode, env, courses })
      );
    }
  } else {
    groqSkipReason = 'GROQ_API_KEY not configured';
  }

  if (mode === 'offline' || geminiKeyRaw) {
    for (const scenario of selected) {
      geminiOutcomes.push(
        await runScenarioForProvider({ provider: 'gemini', scenario, mode, env, courses })
      );
    }
  } else {
    geminiSkipReason = 'KTN_GEMINI_KEYS not configured';
  }

  const groqMetrics = aggregateProviderMetrics('groq', groqOutcomes, selected.length, groqSkipReason);
  const geminiMetrics = aggregateProviderMetrics('gemini', geminiOutcomes, selected.length, geminiSkipReason);

  const reportJson = {
    generatedAt: new Date().toISOString(),
    mode,
    datasetPath: opts.dataset,
    scenarioCount: selected.length,
    providers: {
      groq: groqMetrics,
      gemini: geminiMetrics
    },
    scenarios: selected.map((s, idx) => ({
      id: s.id,
      category: s.category,
      complexity: s.complexity,
      groqPassed: groqOutcomes[idx]?.passed ?? null,
      geminiPassed: geminiOutcomes[idx]?.passed ?? null
    }))
  };

  const reportMd = renderMarkdownReport(reportJson);

  fs.mkdirSync(path.dirname(opts.outJson), { recursive: true });
  fs.mkdirSync(path.dirname(opts.outMd), { recursive: true });
  fs.writeFileSync(opts.outJson, stripSecrets(JSON.stringify(reportJson, null, 2)), 'utf8');
  fs.writeFileSync(opts.outMd, reportMd, 'utf8');

  console.log(
    JSON.stringify({
      ok: true,
      mode,
      scenarioCount: selected.length,
      outJson: opts.outJson,
      outMd: opts.outMd,
      groq: { accuracyPct: groqMetrics.accuracyPct, hallucinationRatePct: groqMetrics.hallucinationRatePct },
      gemini: { accuracyPct: geminiMetrics.accuracyPct, hallucinationRatePct: geminiMetrics.hallucinationRatePct }
    })
  );
}

main().catch((err) => {
  console.error(`[Benchmark Error] ${stripSecrets(err?.message || err)}`);
  process.exit(1);
});
