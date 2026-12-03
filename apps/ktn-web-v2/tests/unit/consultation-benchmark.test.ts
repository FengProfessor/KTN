// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../');
const DATASET_PATH = path.join(REPO_ROOT, 'tests', 'benchmark', 'ktn-scenarios-benchmark.json');
const BENCHMARK_SCRIPT = path.join(REPO_ROOT, 'scripts', 'benchmark', 'groq-vs-gemini.mjs');

function makeStrippedEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  for (const key of ['GROQ_API_KEY', 'KTN_GEMINI_KEYS', 'GEMINI_API_KEY', 'GOOGLE_API_KEY']) {
    delete clean[key];
  }
  return {
    ...clean,
    KTN_AI_SANDBOX: 'true',
    ...overrides
  };
}

describe('M5 R4: Groq vs Gemini 150-Scenario KTN Benchmark', () => {
  it('stores 150 unique KTN scenarios across all 8 domain categories with grounded facts', () => {
    expect(fs.existsSync(DATASET_PATH)).toBe(true);
    const rawText = fs.readFileSync(DATASET_PATH, 'utf8');
    const parsed = JSON.parse(rawText) as {
      version: string;
      scenarios: Array<{
        id: string;
        category: string;
        complexity: string;
        prompt: string;
        expectedKeywords: string[];
        expectHandoff: boolean;
      }>;
    };

    expect(Array.isArray(parsed.scenarios)).toBe(true);
    expect(parsed.scenarios.length).toBe(150);

    const ids = new Set<string>();
    const categories = new Set<string>();
    for (const s of parsed.scenarios) {
      expect(s.id).toBeTruthy();
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      categories.add(s.category);
      expect(typeof s.prompt).toBe('string');
      expect(s.prompt.trim().length).toBeGreaterThan(5);
      expect(['simple', 'complex', 'handoff']).toContain(s.complexity);
      expect(Array.isArray(s.expectedKeywords)).toBe(true);
      expect(typeof s.expectHandoff).toBe('boolean');
    }

    expect(categories.size).toBeGreaterThanOrEqual(8);
    const lower = rawText.toLowerCase();
    for (const kw of ['890', '125', '963', '1.500', 'khiếu nại', 'học bù']) {
      expect(lower.includes(kw)).toBe(true);
    }
  });

  it('executes scripts/benchmark/groq-vs-gemini.mjs --mode=offline cleanly with all 5 metrics', () => {
    expect(fs.existsSync(BENCHMARK_SCRIPT)).toBe(true);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktn-unit-bench-'));
    const outJson = path.join(tmpDir, 'report.json');
    const outMd = path.join(tmpDir, 'report.md');

    try {
      const res = spawnSync(
        process.execPath,
        [BENCHMARK_SCRIPT, '--mode=offline', '--limit=15', `--out-json=${outJson}`, `--out-md=${outMd}`],
        {
          cwd: REPO_ROOT,
          env: makeStrippedEnv(),
          encoding: 'utf8',
          timeout: 30_000
        }
      );

      expect(res.status, res.stderr).toBe(0);
      expect(fs.existsSync(outJson)).toBe(true);
      expect(fs.existsSync(outMd)).toBe(true);

      const json = JSON.parse(fs.readFileSync(outJson, 'utf8')) as {
        mode: string;
        scenarioCount: number;
        providers: Record<
          'groq' | 'gemini',
          {
            accuracyPct: number;
            latencyMs: { mean: number; p50: number; p95: number };
            vietnameseComprehensionPct: number;
            hallucinationRatePct: number;
            estimatedCost: {
              totalUsd: number;
              per1kScenariosUsd: number;
              totalVnd: number;
              inputTokens: number;
              outputTokens: number;
            };
          }
        >;
      };

      expect(json.mode).toBe('offline');
      expect(json.scenarioCount).toBe(15);

      for (const provider of ['groq', 'gemini'] as const) {
        const m = json.providers[provider];
        expect(m.accuracyPct).toBeGreaterThanOrEqual(0);
        expect(m.accuracyPct).toBeLessThanOrEqual(100);
        expect(m.latencyMs.mean).toBeGreaterThanOrEqual(0);
        expect(m.latencyMs.p50).toBeGreaterThanOrEqual(0);
        expect(m.latencyMs.p95).toBeGreaterThanOrEqual(0);
        expect(m.vietnameseComprehensionPct).toBeGreaterThanOrEqual(0);
        expect(m.vietnameseComprehensionPct).toBeLessThanOrEqual(100);
        expect(m.hallucinationRatePct).toBeGreaterThanOrEqual(0);
        expect(m.hallucinationRatePct).toBeLessThanOrEqual(100);
        expect(m.estimatedCost.totalUsd).toBeGreaterThanOrEqual(0);
        expect(m.estimatedCost.per1kScenariosUsd).toBeGreaterThanOrEqual(0);
        expect(m.estimatedCost.totalVnd).toBeGreaterThanOrEqual(0);
        expect(m.estimatedCost.inputTokens).toBeGreaterThan(0);
        expect(m.estimatedCost.outputTokens).toBeGreaterThan(0);
      }

      const md = fs.readFileSync(outMd, 'utf8').toLowerCase();
      expect(md).toContain('groq');
      expect(md).toContain('gemini');
      expect(md).toContain('hallucination');
      expect(md).toContain('usd');
      expect(`${res.stdout}\n${res.stderr}\n${md}`).not.toMatch(/gsk_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects invalid CLI flags and missing keys on --mode=live without clobbering empty overrides', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktn-unit-bench-err-'));
    const outJson = path.join(tmpDir, 'report.json');
    const outMd = path.join(tmpDir, 'report.md');

    try {
      const badLimit = spawnSync(
        process.execPath,
        [BENCHMARK_SCRIPT, '--mode=offline', '--limit=0', `--out-json=${outJson}`, `--out-md=${outMd}`],
        { cwd: REPO_ROOT, env: makeStrippedEnv(), encoding: 'utf8' }
      );
      expect(badLimit.status).not.toBe(0);

      const badMode = spawnSync(
        process.execPath,
        [BENCHMARK_SCRIPT, '--mode=bogus', `--out-json=${outJson}`, `--out-md=${outMd}`],
        { cwd: REPO_ROOT, env: makeStrippedEnv(), encoding: 'utf8' }
      );
      expect(badMode.status).not.toBe(0);

      const missingLiveKeys = spawnSync(
        process.execPath,
        [BENCHMARK_SCRIPT, '--mode=live', '--limit=3', `--out-json=${outJson}`, `--out-md=${outMd}`],
        {
          cwd: REPO_ROOT,
          env: makeStrippedEnv({
            GROQ_API_KEY: '',
            KTN_GEMINI_KEYS: '',
            GEMINI_API_KEY: '',
            GOOGLE_API_KEY: '',
            KTN_AI_SANDBOX: 'false'
          }),
          encoding: 'utf8'
        }
      );
      expect(missingLiveKeys.status).not.toBe(0);
      const combined = `${missingLiveKeys.stdout}\n${missingLiveKeys.stderr}`;
      expect(combined).toMatch(/GROQ_API_KEY|KTN_GEMINI_KEYS|\.env/i);
      expect(combined).not.toMatch(/gsk_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
