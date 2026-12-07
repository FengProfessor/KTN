import type { KtnBlogFaqItem, KtnBlogRenderMode } from '@/types/ktn.types';
import { stripHtmlToPlainText } from './seoAnalyzer';

export interface ParsedImportedImage {
  placeholderId: string;
  originalSrc: string;
  alt: string;
  blob?: Blob;
  fileName?: string;
}

export interface ImportedBlogDocument {
  title: string;
  seoDescription: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  coverImageUrl: string;
  tags: string[];
  faqs: KtnBlogFaqItem[];
  contentHtml: string;
  customCss: string;
  renderMode: KtnBlogRenderMode;
  wordCount: number;
  warnings: string[];
  localImagesToUpload: ParsedImportedImage[];
  externalImageUrls: string[];
}

/**
 * Tự động nhận diện bảng mã UTF-8 / UTF-16 / Windows-1258 để mở file HTML không bị lỗi tiếng Việt.
 */
export function decodeTextBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1258').decode(bytes);
    } catch {
      return new TextDecoder('iso-8859-1').decode(bytes);
    }
  }
}

function escapeHtmlAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMd(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${escapeHtmlAttr(src)}" alt="${escapeHtmlAttr(alt)}" />`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, href) => `<a href="${escapeHtmlAttr(href)}">${txt}</a>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
}

/**
 * Chuyển văn bản Markdown (hỗ trợ YAML frontmatter ở đầu file) thành HTML sạch.
 */
export function parseMarkdownToHtml(rawMd: string): {
  title: string;
  description: string;
  keywords: string[];
  bodyHtml: string;
} {
  let text = String(rawMd || '').replace(/\r\n/g, '\n');
  let title = '';
  let description = '';
  let keywords: string[] = [];

  if (text.startsWith('---\n')) {
    const endIdx = text.indexOf('\n---', 4);
    if (endIdx > 4) {
      const fm = text.slice(4, endIdx);
      text = text.slice(endIdx + 4).replace(/^\n+/, '');
      for (const line of fm.split('\n')) {
        const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
        if (!kv) continue;
        const k = kv[1].trim().toLowerCase();
        const v = kv[2].trim().replace(/^["']|["']$/g, '');
        if (k === 'title') title = v;
        else if (k === 'description' || k === 'excerpt') description = v;
        else if (k === 'keywords' || k === 'tags') {
          keywords = v
            .replace(/^\[|\]$/g, '')
            .split(',')
            .map((x) => x.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean);
        }
      }
    }
  }

  const lines = text.split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let inCode = false;
  let codeBuf: string[] = [];

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      closeLists();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        out.push(`<pre><code>${codeBuf.join('\n').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeLists();
      out.push('<hr />');
      continue;
    }
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = hMatch[1].length;
      const content = hMatch[2].trim();
      if (level === 1 && !title) {
        title = stripHtmlToPlainText(content);
      } else {
        const tag = `h${Math.min(4, Math.max(2, level === 1 ? 2 : level))}`;
        out.push(`<${tag}>${inlineMd(content)}</${tag}>`);
      }
      continue;
    }
    if (trimmed.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote><p>${inlineMd(trimmed.slice(2))}</p></blockquote>`);
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${inlineMd(trimmed.replace(/^[-*+]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${inlineMd(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }
    // Bảng Markdown đơn giản (| col | col |)
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      closeLists();
      const headerCells = trimmed.split('|').slice(1, -1).map((c) => `<th>${inlineMd(c.trim())}</th>`).join('');
      i += 1;
      const bodyRows: string[] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i += 1;
        const rowCells = lines[i].trim().split('|').slice(1, -1).map((c) => `<td>${inlineMd(c.trim())}</td>`).join('');
        bodyRows.push(`<tr>${rowCells}</tr>`);
      }
      out.push(`<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows.join('')}</tbody></table>`);
      continue;
    }

    closeLists();
    out.push(`<p>${inlineMd(trimmed)}</p>`);
  }
  closeLists();
  if (inCode) {
    out.push(`<pre><code>${codeBuf.join('\n').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`);
  }

  return { title, description, keywords, bodyHtml: out.join('\n') };
}

function prefixSingleSelectorForPreview(sel: string, scope: string): string {
  const t = sel.trim();
  if (!t) return t;
  if (/^(from|to|\d+(?:\.\d+)?%)$/i.test(t)) return t;
  if (/^(:root|html|body|\*)$/i.test(t)) return scope;
  const replaced = t.replace(/^(html|body|:root)\b(\s*[>+~]?\s*)?/i, `${scope} `).trim();
  if (replaced === scope || replaced.startsWith(`${scope} `) || replaced.startsWith(`${scope}:`) || replaced.startsWith(`${scope}.`)) {
    return replaced;
  }
  return `${scope} ${replaced}`;
}

function splitCssTopLevelSelectors(selList: string): string[] {
  const res: string[] = [];
  let buf = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < selList.length; i += 1) {
    const ch = selList[i];
    if (quote) {
      buf += ch;
      if (ch === quote && selList[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      res.push(buf);
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) res.push(buf);
  return res;
}

function sanitizeDeclarationsPreview(decl: string): string {
  return String(decl || '')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/behavior\s*:[^;]+;?/gi, '')
    .replace(/position\s*:\s*fixed\b/gi, 'position: relative');
}

function scopeCssBlockPreview(css: string, scope: string): string {
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    while (i < n && /\s/.test(css[i])) {
      out += css[i];
      i += 1;
    }
    if (i >= n) break;
    const openBrace = css.indexOf('{', i);
    if (openBrace < 0) break;
    const prelude = css.slice(i, openBrace).trim();
    let depth = 1;
    let j = openBrace + 1;
    let quote = '';
    while (j < n && depth > 0) {
      const ch = css[j];
      if (quote) {
        if (ch === quote && css[j - 1] !== '\\') quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      j += 1;
    }
    const inner = css.slice(openBrace + 1, depth === 0 ? j - 1 : j);
    i = j;
    if (!prelude) continue;
    if (prelude.startsWith('@')) {
      const low = prelude.toLowerCase();
      if (low.startsWith('@import') || low.startsWith('@charset')) continue;
      if (low.startsWith('@keyframes') || low.startsWith('@-webkit-keyframes')) {
        out += `${prelude}{${sanitizeDeclarationsPreview(inner)}}\n`;
      } else {
        out += `${prelude}{\n${scopeCssBlockPreview(inner, scope)}}\n`;
      }
    } else {
      const scoped = splitCssTopLevelSelectors(prelude)
        .map((s) => prefixSingleSelectorForPreview(s, scope))
        .filter(Boolean)
        .join(', ');
      if (scoped) {
        out += `${scoped} { ${sanitizeDeclarationsPreview(inner)} }\n`;
      }
    }
  }
  return out;
}

/**
 * Đóng khung CSS khi xem trước trong CMS sao cho khớp 100% với trang công khai.
 */
export function scopeCssForPreview(rawCss: string, scope = '.ktn-scoped-article'): string {
  const clean = String(rawCss || '')
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[^;]*;?/gi, '')
    .trim();
  if (!clean) return '';
  return scopeCssBlockPreview(clean, scope);
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/i);
    if (!match) return null;
    const mime = match[1];
    const bin = atob(match[2].replace(/\s+/g, ''));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch {
    return null;
  }
}

function isAllowedYoutubeEmbedSrc(rawSrc: string): string {
  try {
    const parsed = new URL(String(rawSrc || '').trim());
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    const isYt =
      host === 'www.youtube.com' ||
      host === 'youtube.com' ||
      host === 'www.youtube-nocookie.com' ||
      host === 'youtube-nocookie.com';
    if (!isYt || !parsed.pathname.startsWith('/embed/')) return '';
    return `https://www.youtube-nocookie.com${parsed.pathname}`;
  } catch {
    return '';
  }
}

function enforceIframeAllowlistOnHtml(html: string): string {
  if (!html || !/<iframe\b/i.test(html)) return html;
  if (typeof DOMParser === 'undefined') return html.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '');
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return html;
  root.querySelectorAll('iframe').forEach((node) => {
    const safeSrc = isAllowedYoutubeEmbedSrc(node.getAttribute('src') || '');
    if (!safeSrc) {
      node.remove();
      return;
    }
    node.setAttribute('src', safeSrc);
    node.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
  });
  return root.innerHTML;
}

export async function sanitizeClientHtml(
  dirtyHtml: string,
  mode: KtnBlogRenderMode
): Promise<string> {
  const DOMPurifyMod = await import('dompurify');
  const DOMPurify = DOMPurifyMod.default || DOMPurifyMod;
  const cleaned =
    mode === 'editorial'
      ? DOMPurify.sanitize(dirtyHtml, {
          ALLOWED_TAGS: [
            'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'mark',
            'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'a', 'img', 'figure',
            'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'details',
            'summary', 'span', 'div', 'iframe',
          ],
          ALLOWED_ATTR: [
            'href', 'target', 'rel', 'src', 'alt', 'title', 'width', 'height',
            'loading', 'decoding', 'colspan', 'rowspan', 'open', 'frameborder',
            'allow', 'allowfullscreen', 'sandbox', 'class', 'data-ktn-callout', 'data-ktn-cta',
            'data-ktn-width', 'data-ktn-layout', 'data-ktn-media-text', 'data-ktn-ratio', 'data-ktn-media-slot',
          ],
          FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form', 'input'],
        })
      : DOMPurify.sanitize(dirtyHtml, {
          ADD_TAGS: ['section', 'article', 'figure', 'figcaption', 'details', 'summary', 'iframe'],
          ADD_ATTR: ['target', 'rel', 'loading', 'decoding', 'open', 'allow', 'allowfullscreen', 'sandbox'],
          FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form', 'input', 'textarea', 'select'],
        });
  return enforceIframeAllowlistOnHtml(cleaned);
}

function extractFaqJsonLd(doc: Document): KtnBlogFaqItem[] {
  const out: KtnBlogFaqItem[] = [];
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const s of scripts) {
    try {
      const parsed = JSON.parse(s.textContent || '{}');
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const obj of items) {
        if (obj && obj['@type'] === 'FAQPage' && Array.isArray(obj.mainEntity)) {
          for (const q of obj.mainEntity) {
            const question = String(q?.name || '').trim();
            const answer = stripHtmlToPlainText(String(q?.acceptedAnswer?.text || ''));
            if (question && answer) {
              out.push({ question, answer });
            }
          }
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return out;
}

/**
 * Phân tích & làm sạch file HTML hoàn chỉnh (tách tiêu đề, SEO, FAQ, ảnh nhúng, CSS).
 */
export async function parseHtmlDocumentForBlog(
  rawHtml: string,
  options: {
    mode: KtnBlogRenderMode;
    assetMap?: Map<string, Blob>;
  }
): Promise<ImportedBlogDocument> {
  const warnings: string[] = [];
  const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');

  // Cảnh báo các tài nguyên ngoài sẽ bị lược bỏ để đảm bảo an toàn
  const externalScripts = Array.from(doc.querySelectorAll('script[src]'));
  if (externalScripts.some((el) => /tailwind|cdn\.jsdelivr|unpkg/i.test(el.getAttribute('src') || ''))) {
    warnings.push(
      'File nguồn đang dùng bộ CSS ngoài từ CDN (ví dụ Tailwind CDN). Hệ thống sẽ không chạy script từ ngoài; nếu bài bị thiếu khung, hãy xuất kèm CSS nội tuyến hoặc chọn "Chuẩn bài viết KTN".'
    );
  }
  const allNonJsonScripts = Array.from(doc.querySelectorAll('script')).filter(
    (s) => (s.getAttribute('type') || '').toLowerCase() !== 'application/ld+json'
  );
  if (allNonJsonScripts.length > 0) {
    warnings.push(`Đã tự động loại bỏ ${allNonJsonScripts.length} đoạn mã kịch bản (<script>) để giữ an toàn trang web.`);
  }

  const faqs = extractFaqJsonLd(doc);
  let title = (doc.querySelector('title')?.textContent || '').trim();
  const seoDescription =
    (doc.querySelector('meta[name="description"]')?.getAttribute('content') ||
      doc.querySelector('meta[property="og:description"]')?.getAttribute('content') ||
      '').trim();
  let coverImageUrl =
    (doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '').trim();
  const rawKeywords = (doc.querySelector('meta[name="keywords"]')?.getAttribute('content') || '').trim();
  const keywordParts = rawKeywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  // Gom CSS từ <style> nếu chọn chế độ giữ thiết kế riêng
  let customCss = '';
  if (options.mode === 'scoped_html') {
    const cssChunks = Array.from(doc.querySelectorAll('style'))
      .map((s) => s.textContent || '')
      .filter(Boolean);
    customCss = cssChunks.join('\n\n').trim();
  }

  // Chọn vùng nội dung chính: <article> -> <main> -> <body>
  const rootEl = (doc.querySelector('article') || doc.querySelector('main') || doc.body || doc.documentElement) as HTMLElement;
  const clone = rootEl.cloneNode(true) as HTMLElement;

  // Xóa vùng điều hướng / chân trang / mã độc thừa trong bản sao
  clone.querySelectorAll('header, nav, footer, script, style, noscript, form').forEach((el) => el.remove());

  // Xử lý thẻ H1: ưu tiên H1 đầu tiên làm tiêu đề chính nếu <title> trống, các H1 còn lại hạ xuống H2
  const h1List = Array.from(clone.querySelectorAll('h1'));
  h1List.forEach((h1, idx) => {
    const txt = (h1.textContent || '').trim();
    if (idx === 0) {
      if (!title && txt) title = txt;
      h1.remove();
    } else {
      const h2 = doc.createElement('h2');
      h2.innerHTML = h1.innerHTML;
      h1.replaceWith(h2);
    }
  });

  // Kiểm tra danh sách ảnh để chuẩn bị tải Base64 / ảnh đính kèm .zip lên máy chủ KTN
  const localImagesToUpload: ParsedImportedImage[] = [];
  const externalImageUrls: string[] = [];
  const imgs = Array.from(clone.querySelectorAll('img'));
  imgs.forEach((img, idx) => {
    const src = (img.getAttribute('src') || '').trim();
    if (!src) return;
    const alt = (img.getAttribute('alt') || title || `Hình minh họa ${idx + 1}`).trim();
    if (/^data:image\//i.test(src)) {
      const blob = dataUrlToBlob(src);
      if (blob) {
        const placeholderId = `https://ktn-pending-upload.local/img-${idx}`;
        img.setAttribute('src', placeholderId);
        localImagesToUpload.push({
          placeholderId,
          originalSrc: src,
          alt,
          blob,
          fileName: `anh-bai-viet-${idx + 1}.png`,
        });
      }
      return;
    }
    if (!/^https?:\/\//i.test(src) && options.assetMap) {
      const cleanRel = src.replace(/^\.?\//, '').split(/[?#]/)[0].toLowerCase();
      const matchedEntry = Array.from(options.assetMap.entries()).find(
        ([k]) => k.toLowerCase() === cleanRel || k.toLowerCase().endsWith(`/${cleanRel}`)
      );
      if (matchedEntry) {
        const placeholderId = `https://ktn-pending-upload.local/zip-${idx}`;
        img.setAttribute('src', placeholderId);
        localImagesToUpload.push({
          placeholderId,
          originalSrc: src,
          alt,
          blob: matchedEntry[1],
          fileName: cleanRel.split('/').pop() || `zip-image-${idx + 1}.png`,
        });
        return;
      }
    }
    if (/^https?:\/\//i.test(src)) {
      if (!coverImageUrl) coverImageUrl = src;
      if (!/khongtunhi\.com|cloudfront\.net/i.test(src)) {
        externalImageUrls.push(src);
      }
    }
  });

  const cleanHtml = await sanitizeClientHtml(clone.innerHTML, options.mode);
  const plainText = stripHtmlToPlainText(cleanHtml);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return {
    title: title || 'Bài viết nhập từ tệp',
    seoDescription,
    focusKeyword: keywordParts[0] || '',
    secondaryKeywords: keywordParts.slice(1, 8),
    coverImageUrl,
    tags: keywordParts.slice(0, 6),
    faqs,
    contentHtml: cleanHtml,
    customCss,
    renderMode: options.mode,
    wordCount,
    warnings,
    localImagesToUpload,
    externalImageUrls: Array.from(new Set(externalImageUrls)),
  };
}

/**
 * Nhập tệp .html / .zip / .docx / .md về cấu trúc bài viết chuẩn KTN.
 */
export async function importBlogFile(
  file: File,
  mode: KtnBlogRenderMode,
  onProgress?: (msg: string) => void
): Promise<ImportedBlogDocument> {
  const name = String(file.name || '').toLowerCase();

  if (name.endsWith('.zip')) {
    onProgress?.('Đang giải nén tệp .zip...');
    const JSZipMod = await import('jszip');
    const JSZip = JSZipMod.default || JSZipMod;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const entries = Object.values(zip.files).filter((f) => !f.dir);
    const htmlEntry =
      entries.find((e) => /(^|\/)index\.html?$/i.test(e.name)) ||
      entries.find((e) => /\.html?$/i.test(e.name));
    if (!htmlEntry) {
      throw new Error('Không tìm thấy tệp .html nào bên trong gói .zip.');
    }
    const htmlBuf = await htmlEntry.async('arraybuffer');
    let rawHtml = decodeTextBuffer(htmlBuf);

    const assetMap = new Map<string, Blob>();
    let extraCss = '';
    for (const entry of entries) {
      const low = entry.name.toLowerCase();
      if (/\.(png|jpe?g|webp|gif|svg)$/i.test(low)) {
        assetMap.set(entry.name, await entry.async('blob'));
      } else if (low.endsWith('.css') && mode === 'scoped_html') {
        extraCss += `\n${decodeTextBuffer(await entry.async('arraybuffer'))}`;
      }
    }
    if (extraCss.trim()) {
      rawHtml = `<style>${extraCss}</style>\n${rawHtml}`;
    }
    return parseHtmlDocumentForBlog(rawHtml, { mode, assetMap });
  }

  if (name.endsWith('.docx')) {
    onProgress?.('Đang đọc tài liệu Word (.docx)...');
    const mammothMod = await import('mammoth');
    const mammoth = mammothMod.default || mammothMod;
    const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    const fallbackTitle = file.name.replace(/\.docx$/i, '').replace(/[-_]+/g, ' ').trim();
    const doc = await parseHtmlDocumentForBlog(
      `<!doctype html><html><head><title>${fallbackTitle}</title></head><body>${res.value || ''}</body></html>`,
      { mode: 'editorial' }
    );
    return doc;
  }

  if (name.endsWith('.md') || name.endsWith('.markdown') || name.endsWith('.txt')) {
    onProgress?.('Đang chuyển đổi tệp Markdown...');
    const text = decodeTextBuffer(await file.arrayBuffer());
    const parsed = parseMarkdownToHtml(text);
    const cleanHtml = await sanitizeClientHtml(parsed.bodyHtml, 'editorial');
    const plain = stripHtmlToPlainText(cleanHtml);
    return {
      title: parsed.title || file.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ').trim(),
      seoDescription: parsed.description,
      focusKeyword: parsed.keywords[0] || '',
      secondaryKeywords: parsed.keywords.slice(1, 8),
      coverImageUrl: '',
      tags: parsed.keywords.slice(0, 6),
      faqs: [],
      contentHtml: cleanHtml,
      customCss: '',
      renderMode: 'editorial',
      wordCount: plain ? plain.split(/\s+/).filter(Boolean).length : 0,
      warnings: [],
      localImagesToUpload: [],
      externalImageUrls: [],
    };
  }

  onProgress?.('Đang phân tích mã HTML...');
  const rawHtml = decodeTextBuffer(await file.arrayBuffer());
  return parseHtmlDocumentForBlog(rawHtml, { mode });
}
