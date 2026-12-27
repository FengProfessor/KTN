#!/usr/bin/env node
/**
 * KTN Evolution, Rule Size Budget & PR Learn Gate (0-token, zero external deps).
 *
 * Enforces:
 *   1. Size ceiling (<= 18,000 bytes) on GEMINI.md, AGENTS.md, and .agents/skills/*\/SKILL.md.
 *   2. Valid Rule-of-Two table in docs/lessons.md (detects watching items with count >= 2).
 *   3. Optional PR body Learn/Retro check when --pr-body-file or PR_BODY env is provided.
 *   4. Optional --emit-promotions-json <path> for event-driven GitHub Issue creation.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const MAX_RULE_BYTES = 18_000;
const VALID_STATUSES = new Set(['watching', 'promoted', 'retired']);

function parseArgs(argv) {
  const out = { prBodyFile: '', emitPromotionsJson: '' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pr-body-file' && argv[i + 1]) {
      out.prBodyFile = argv[++i];
    } else if (a.startsWith('--pr-body-file=')) {
      out.prBodyFile = a.slice('--pr-body-file='.length);
    } else if (a === '--emit-promotions-json' && argv[i + 1]) {
      out.emitPromotionsJson = argv[++i];
    } else if (a.startsWith('--emit-promotions-json=')) {
      out.emitPromotionsJson = a.slice('--emit-promotions-json='.length);
    }
  }
  return out;
}

function listCheckedRuleFiles() {
  const files = ['GEMINI.md', 'AGENTS.md'];
  const skillsDir = path.join(ROOT_DIR, '.agents', 'skills');
  if (fs.existsSync(skillsDir)) {
    for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const skillMd = path.join('.agents', 'skills', ent.name, 'SKILL.md');
      if (fs.existsSync(path.join(ROOT_DIR, skillMd))) {
        files.push(skillMd.replace(/\\/g, '/'));
      }
    }
  }
  return files;
}

function checkFileBudgets(errors) {
  const checkedFiles = [];
  for (const rel of listCheckedRuleFiles()) {
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required rule file: ${rel}`);
      continue;
    }
    const bytes = fs.statSync(full).size;
    checkedFiles.push({ file: rel, bytes });
    if (bytes > MAX_RULE_BYTES) {
      errors.push(
        `Rule/Skill file exceeds ${MAX_RULE_BYTES} bytes budget: ${rel} (${bytes} bytes). Trim or move details into scripts/references.`
      );
    } else {
      console.log(`[Evolution Gate] [OK] Size ${rel}: ${bytes} / ${MAX_RULE_BYTES} bytes`);
    }
  }
  return checkedFiles;
}

function parseLessonsRegistry(errors) {
  const rel = 'docs/lessons.md';
  const full = path.join(ROOT_DIR, rel);
  if (!fs.existsSync(full)) {
    errors.push(`Missing required lessons registry: ${rel}`);
    return { total: 0, pendingPromotions: [] };
  }
  const text = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const seenIds = new Set();
  const pendingPromotions = [];
  let total = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line.startsWith('| L-')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((_, i, arr) => i > 0 && i < arr.length - 1);
    if (cols.length < 6) {
      errors.push(`docs/lessons.md:${idx + 1} has ${cols.length} columns (expected 6).`);
      continue;
    }
    const [id, pattern, countRaw, statusRaw, action, ref] = cols;
    if (!/^L-\d{3}$/.test(id)) {
      errors.push(`docs/lessons.md:${idx + 1} invalid lesson ID "${id}" (expected L-001 format).`);
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`docs/lessons.md:${idx + 1} duplicate lesson ID "${id}".`);
      continue;
    }
    seenIds.add(id);
    const count = Number(countRaw);
    if (!Number.isInteger(count) || count < 1) {
      errors.push(`docs/lessons.md:${idx + 1} (${id}) invalid count "${countRaw}" (expected integer >= 1).`);
      continue;
    }
    const status = statusRaw.toLowerCase();
    if (!VALID_STATUSES.has(status)) {
      errors.push(`docs/lessons.md:${idx + 1} (${id}) invalid status "${statusRaw}" (allowed: watching, promoted, retired).`);
      continue;
    }
    total++;
    if (status === 'watching' && count >= 2) {
      pendingPromotions.push({ id, pattern, count, status, action, ref });
    }
  }

  if (total === 0) {
    errors.push('docs/lessons.md contains 0 valid lesson rows (expected at least 1 | L-001 | ... row).');
  } else {
    console.log(
      `[Evolution Gate] [OK] docs/lessons.md valid: ${total} entries, ${pendingPromotions.length} pending promotion(s) (watching & count >= 2)`
    );
  }
  return { total, pendingPromotions };
}

function checkPrBodyLearnSection(prBody, errors) {
  const normalized = String(prBody || '').replace(/\r\n/g, '\n');
  const headingMatch = normalized.match(/^##\s+(?:Bài học tiến hóa|Learn|Retro)[^\n]*$/im);
  if (!headingMatch) {
    errors.push(
      'PR body is missing required "## Bài học tiến hóa (Learn / Retro)" section. Add a lesson or explicitly write "None — không phát sinh mẫu mới".'
    );
    return;
  }
  const afterHeading = normalized.slice(headingMatch.index + headingMatch[0].length);
  const nextHeadingIdx = afterHeading.search(/^##\s+/m);
  const sectionBody = (nextHeadingIdx >= 0 ? afterHeading.slice(0, nextHeadingIdx) : afterHeading)
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => {
      if (!l) return false;
      // Ignore unfilled template bullets like "- Bài học mới / mẫu lặp:"
      if (/^-\s*(Bài học mới\s*\/\s*mẫu lặp|Đã cập nhật `docs\/lessons\.md`[^:]*):\s*$/i.test(l)) {
        return false;
      }
      return l.replace(/^[-*]\s*/, '').trim().length >= 3;
    });

  if (sectionBody.length === 0) {
    errors.push(
      'PR body "## Bài học tiến hóa (Learn / Retro)" section is empty. Record a lesson or explicitly write "None — không phát sinh mẫu mới".'
    );
    return;
  }
  console.log(`[Evolution Gate] [OK] PR Learn/Retro section verified (${sectionBody.length} line(s)).`);
}

function main() {
  const args = parseArgs(process.argv);
  const errors = [];

  const checkedFiles = checkFileBudgets(errors);
  const { total, pendingPromotions } = parseLessonsRegistry(errors);

  let prBody = '';
  let shouldCheckPr = false;
  if (args.prBodyFile) {
    shouldCheckPr = true;
    prBody = fs.readFileSync(args.prBodyFile, 'utf8');
  } else if (process.env.ENFORCE_PR_LEARN_GATE === 'true' || process.env.PR_BODY !== undefined) {
    shouldCheckPr = true;
    prBody = process.env.PR_BODY || '';
  }
  if (shouldCheckPr) {
    checkPrBodyLearnSection(prBody, errors);
  }

  if (errors.length > 0) {
    console.error('\n[Evolution Gate] FAILED:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  if (args.emitPromotionsJson) {
    const outPath = path.resolve(args.emitPromotionsJson);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify({ ok: true, totalLessons: total, pendingPromotions, checkedFiles }, null, 2) + '\n',
      'utf8'
    );
    console.log(`[Evolution Gate] Wrote promotion report to ${outPath}`);
  }

  console.log('[Evolution Gate] PASS');
}

main();
