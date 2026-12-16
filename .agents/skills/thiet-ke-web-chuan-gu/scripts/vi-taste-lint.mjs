#!/usr/bin/env node
/**
 * vi-taste-lint.mjs — Bộ kiểm định văn phong 0% kỹ thuật & chống AI Slop cho tiếng Việt / Web VN.
 * Chạy trực tiếp bằng Node.js 22+ không cần cài thư viện ngoài.
 *
 * Cách dùng:
 *   node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <file-or-dir> [more...]
 *     [--mode landing|app|doc] [--allow-brand-violet] [--json]
 *
 * Mã thoát:
 *   0 = GATE: PASS (không có lỗi FAIL)
 *   1 = GATE: FAIL <số lỗi>
 *   2 = Sai tham số hoặc không đọc được file
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let mode = '';
let allowBrandViolet = false;
let asJson = false;
const targets = [];

function usage() {
  console.error(
    'Cách dùng: node vi-taste-lint.mjs <file|thư mục> [--mode landing|app|doc] [--allow-brand-violet] [--json]'
  );
  process.exit(2);
}

for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--mode') {
    mode = String(args[++i] || '').toLowerCase();
    if (!['landing', 'app', 'doc'].includes(mode)) {
      console.error('vi-taste-lint: --mode chỉ nhận landing, app hoặc doc');
      process.exit(2);
    }
  } else if (a === '--allow-brand-violet') {
    allowBrandViolet = true;
  } else if (a === '--json') {
    asJson = true;
  } else if (a === '-h' || a === '--help') {
    usage();
  } else if (a.startsWith('--')) {
    console.error(`vi-taste-lint: không hỗ trợ cờ ${a}`);
    process.exit(2);
  } else {
    targets.push(a);
  }
}

if (targets.length === 0) usage();

const ALLOWED_EXT = new Set(['.html', '.htm', '.md', '.txt', '.tsx', '.jsx', '.css']);
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.next', 'out', 'vendor']);

function collectFiles(entry) {
  const resolved = path.resolve(entry);
  if (!fs.existsSync(resolved)) {
    console.error(`vi-taste-lint: không tìm thấy ${entry}`);
    process.exit(2);
  }
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  const list = [];
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory()) {
        if (!SKIP_DIRS.has(item.name)) walk(path.join(dir, item.name));
      } else if (ALLOWED_EXT.has(path.extname(item.name).toLowerCase())) {
        list.push(path.join(dir, item.name));
      }
    }
  };
  walk(resolved);
  return list;
}

const files = [...new Set(targets.flatMap(collectFiles))];
if (files.length === 0) {
  console.error('vi-taste-lint: không có file phù hợp để kiểm tra');
  process.exit(2);
}

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–');
}

function extractSurfaceForProse(content, ext) {
  if (ext === '.css') return { prose: '', styleText: content, markup: '' };

  if (ext === '.md' || ext === '.txt') {
    const cleaned = content
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`[^`\n]+`/g, ' ');
    return { prose: cleaned, styleText: '', markup: content };
  }

  if (ext === '.html' || ext === '.htm') {
    const styles = [];
    for (const m of content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      styles.push(m[1]);
    }
    const stripped = content
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ');
    const attrTexts = [];
    for (const m of stripped.matchAll(/\b(?:alt|title|placeholder|aria-label)\s*=\s*["']([^"']+)["']/gi)) {
      attrTexts.push(m[1]);
    }
    const tagText = decodeEntities(stripped.replace(/<[^>]+>/g, ' '));
    return {
      prose: `${tagText}\n${attrTexts.join('\n')}`.replace(/\s+/g, ' ').trim(),
      styleText: styles.join('\n'),
      markup: content.replace(/<!--[\s\S]*?-->/g, ' '),
    };
  }

  // .tsx / .jsx: chỉ lấy JSX text nodes và prop/UI string an toàn, tránh bắt nhầm biến/import
  const withoutImportsAndComments = content
    .replace(/^\s*import\s+[\s\S]*?;?\s*$/gm, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');

  const snippets = [];
  for (const m of withoutImportsAndComments.matchAll(/>([^<>{}\n]+)</g)) {
    const txt = m[1].trim();
    if (txt) snippets.push(txt);
  }
  for (const m of withoutImportsAndComments.matchAll(
    /\b(?:placeholder|title|aria-label|alt|label|subtitle|emptyText|buttonLabel)\s*[:=]\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g
  )) {
    const txt = m[2].trim();
    if (txt) snippets.push(txt);
  }

  return {
    prose: decodeEntities(snippets.join('\n')),
    styleText: content,
    markup: withoutImportsAndComments,
  };
}

const JARGON_PATTERNS = [
  { re: /\bwebhook\b/gi, label: 'webhook' },
  { re: /\bWeb Push\b/gi, label: 'Web Push' },
  { re: /\b(API|KPI|LMS|CRM|SKU|CTA|JSON-LD|PostgreSQL|Supabase)\b/g, label: 'thuật ngữ kỹ thuật' },
  { re: /\b(backend|frontend|database)\b/gi, label: 'từ nội bộ phần mềm' },
];

const PLACEHOLDER_PATTERNS = [
  { re: /\blorem ipsum\b/gi, label: 'Lorem ipsum' },
  { re: /\[NEED\]/g, label: '[NEED]' },
  { re: /\bTODO:/g, label: 'TODO:' },
  { re: /\bto be added\b/gi, label: 'to be added' },
  { re: /\bcoming soon\b/gi, label: 'coming soon' },
  { re: /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/gi, label: 'đường dẫn localhost' },
];

const HEAVY_VI_SLOP = [
  /nâng tầm trải nghiệm/gi,
  /giải pháp toàn diện/gi,
  /đột phá vượt trội/gi,
  /hệ sinh thái khép kín/gi,
  /tối ưu hóa toàn diện/gi,
  /kiến tạo tương lai/gi,
  /trải nghiệm liền mạch đỉnh cao/gi,
  /chìa khóa thành công vượt bậc/gi,
];

const HEAVY_EN_SLOP = [
  /\belevate your\b/gi,
  /\bseamless experience\b/gi,
  /\bgame[- ]changer\b/gi,
  /\bunlock your potential\b/gi,
  /\bdelve into\b/gi,
  /\bcutting[- ]edge solution\b/gi,
];

const VAGUE_CTA_RE = /^(?:tìm hiểu thêm|xem thêm|nhấn vào đây|bấm vào đây|khám phá ngay|learn more|click here|read more)$/i;
const AI_VIOLET_RE = /#(?:7c3aed|8b5cf6|a855f7|6366f1|9333ea)\b|\b(?:bg|text|from|to|via|border)-(?:purple|violet|indigo)-(?:400|500|600|700)\b/gi;

function findLineNumber(haystack, needle) {
  if (!needle) return null;
  const idx = haystack.toLowerCase().indexOf(needle.toLowerCase());
  if (idx === -1) return null;
  return haystack.slice(0, idx).split('\n').length;
}

function lintFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const ext = path.extname(filePath).toLowerCase();
  const effectiveMode = mode || (ext === '.md' || ext === '.txt' ? 'doc' : 'landing');
  const { prose, styleText, markup } = extractSurfaceForProse(raw, ext);
  const findings = [];

  const pushFinding = (level, id, msg, matchText = '', fix = '') => {
    const line = matchText ? findLineNumber(raw, matchText) : null;
    findings.push({
      level,
      id,
      file: path.relative(process.cwd(), filePath) || filePath,
      line,
      match: matchText.slice(0, 80),
      msg,
      fix,
    });
  };

  // 1. Tech jargon & placeholders in visible prose
  if (prose) {
    for (const { re, label } of JARGON_PATTERNS) {
      for (const m of prose.matchAll(re)) {
        pushFinding(
          'FAIL',
          'tech-jargon',
          `Lộ ${label} ("${m[0]}") trong nội dung người dùng đọc.`,
          m[0],
          'Đổi sang tiếng Việt đời thường dễ hiểu.'
        );
      }
    }

    for (const { re, label } of PLACEHOLDER_PATTERNS) {
      for (const m of prose.matchAll(re)) {
        pushFinding(
          'FAIL',
          'placeholder-residue',
          `Còn sót nội dung tạm "${label}".`,
          m[0],
          'Thay bằng dữ kiện thật từ Fact Sheet hoặc xóa.'
        );
      }
    }

    if (effectiveMode !== 'doc') {
      for (const m of prose.matchAll(/\b[\w.+-]+@[\w-]+\.example\b/gi)) {
        pushFinding(
          'WARN',
          'sample-example-domain',
          `Đang dùng địa chỉ mẫu "${m[0]}".`,
          m[0],
          'Nếu bàn giao bản thật (Mode B), thay bằng thông tin thật của thương hiệu.'
        );
      }
    }

    // 2. AI Slop phrases
    for (const re of HEAVY_VI_SLOP) {
      for (const m of prose.matchAll(re)) {
        pushFinding(
          'FAIL',
          'vi-ai-slop',
          `Cụm sáo rỗng kiểu AI ("${m[0]}").`,
          m[0],
          'Viết lại bằng con số, quy trình hoặc lợi ích cụ thể từ Fact Sheet.'
        );
      }
    }
    for (const re of HEAVY_EN_SLOP) {
      for (const m of prose.matchAll(re)) {
        pushFinding(
          'FAIL',
          'en-ai-slop',
          `Cụm AI slop tiếng Anh ("${m[0]}").`,
          m[0],
          'Thay bằng diễn đạt thẳng, cụ thể.'
        );
      }
    }

    // Em-dash overuse & repetitive rhetorical structure
    const wordCount = Math.max(1, prose.split(/\s+/).filter(Boolean).length);
    const emDashes = (prose.match(/—/g) || []).length;
    if (emDashes > 8 && (emDashes * 1000) / wordCount > 6) {
      pushFinding(
        'WARN',
        'emdash-overuse',
        `Lạm dụng dấu gạch ngang dài "—" (${emDashes} lần trên ${wordCount} từ).`,
        '—',
        'Tách thành câu ngắn gọn hơn.'
      );
    }

    const notOnlyMatches = prose.match(/không chỉ[^.!?\n]{1,70}mà còn/gi) || [];
    if (notOnlyMatches.length >= 3) {
      pushFinding(
        'WARN',
        'formulaic-rhetoric',
        `Lặp cấu trúc "Không chỉ ... mà còn ..." ${notOnlyMatches.length} lần.`,
        notOnlyMatches[0],
        'Đổi sang câu khẳng định trực tiếp, đa dạng nhịp điệu.'
      );
    }
  }

  // 3. Markup, Vague CTA buttons & CSS anti-slop
  if ((ext === '.html' || ext === '.htm' || ext === '.tsx' || ext === '.jsx') && markup) {
    // Vague CTA on buttons or links
    for (const m of markup.matchAll(/<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi)) {
      const inner = decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (VAGUE_CTA_RE.test(inner)) {
        pushFinding(
          'WARN',
          'vague-cta',
          `Nút bấm chung chung "${inner}".`,
          inner,
          'Đặt nhãn dạng "Động từ + Đối tượng" (VD: "Đặt lịch học thử", "Xem lộ trình YCT").'
        );
      }
    }

    // Dead links
    for (const m of markup.matchAll(/<a\b[^>]*\bhref\s*=\s*(['"])(#|javascript:void\(0\)|javascript:;)\1[^>]*>/gi)) {
      pushFinding(
        'FAIL',
        'dead-hash-link',
        `Liên kết chết (${m[2]}).`,
        m[0],
        'Gắn đường dẫn thật hoặc đổi thành <button type="button"> nếu chỉ mở hộp thoại.'
      );
    }

    // Missing img alt
    for (const m of markup.matchAll(/<img\b([^>]*)>/gi)) {
      if (!/\balt\s*=/i.test(m[1])) {
        pushFinding(
          'FAIL',
          'missing-img-alt',
          'Thẻ <img> thiếu thuộc tính alt.',
          m[0],
          'Thêm alt mô tả ảnh tự nhiên (hoặc alt="" nếu thuần trang trí).'
        );
      }
    }
  }

  // CSS overflow-x: hidden hack on html/body
  if (styleText) {
    for (const m of styleText.matchAll(/(?:^|[},\s])(?:html|body)(?:\s*,\s*(?:html|body))?\s*\{[^}]*overflow-x\s*:\s*hidden/gi)) {
      pushFinding(
        'WARN',
        'overflow-x-hide-hack',
        'Đặt overflow-x: hidden trực tiếp lên html/body có thể che giấu lỗi tràn khung di động.',
        'overflow-x: hidden',
        'Kiểm tra và sửa kích thước lưới/flex (min-width: 0, flex-wrap) để scrollWidth <= clientWidth tự nhiên.'
      );
    }
  }

  // Default AI violet colors (skip doc mode or when explicitly allowed)
  if (!allowBrandViolet && effectiveMode !== 'doc') {
    const colorSurface =
      ext === '.html' || ext === '.htm'
        ? `${styleText}\n${markup.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')}`
        : ext === '.css'
          ? styleText
          : markup;
    for (const m of colorSurface.matchAll(AI_VIOLET_RE)) {
      pushFinding(
        effectiveMode === 'landing' ? 'FAIL' : 'WARN',
        'ai-violet-slop',
        `Phát hiện sắc tím/lavender mặc định kiểu AI (${m[0]}).`,
        m[0],
        'Đổi sang bảng màu thương hiệu thật (hoặc truyền --allow-brand-violet nếu đây là màu thương hiệu gốc).'
      );
    }
  }

  return findings;
}

const allFindings = files.flatMap(lintFile);
const failCount = allFindings.filter((f) => f.level === 'FAIL').length;
const warnCount = allFindings.filter((f) => f.level === 'WARN').length;

if (asJson) {
  console.log(
    JSON.stringify(
      {
        filesScanned: files.length,
        failCount,
        warnCount,
        gate: failCount === 0 ? 'PASS' : `FAIL ${failCount}`,
        findings: allFindings,
      },
      null,
      2
    )
  );
} else {
  console.log(`[vi-taste-lint] Đã quét ${files.length} tệp — FAIL: ${failCount} | WARN: ${warnCount}`);
  for (const f of allFindings) {
    const loc = f.line ? `${f.file}:${f.line}` : f.file;
    console.log(`  [${f.level}] (${f.id}) ${loc} — ${f.msg}${f.fix ? ` Gợi ý: ${f.fix}` : ''}`);
  }
  console.log(failCount === 0 ? 'GATE: PASS' : `GATE: FAIL ${failCount}`);
}

process.exit(failCount === 0 ? 0 : 1);
