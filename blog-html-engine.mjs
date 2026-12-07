// ============================================================================
// KHỔNG TỬ NHÍ — BỘ MÁY LỌC HTML5, ĐÓNG HỘP CSS SCOPED & AUTO-TAG LINK TRAFFIC
// 100% Zero-dependency ESM: chạy đồng nhất trên Cloudflare Workers & Node Vitest.
// ============================================================================

export const KTN_HTML_ENGINE_ORIGIN = 'https://khongtunhi.com';

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  colon: ':',
  sol: '/',
  tab: '\t',
  newline: '\n',
};

export function decodeHtmlEntitiesFull(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex) => {
      const cp = Number.parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return '';
      try {
        return String.fromCodePoint(cp);
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);?/g, (_m, dec) => {
      const cp = Number.parseInt(dec, 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return '';
      try {
        return String.fromCodePoint(cp);
      } catch {
        return '';
      }
    })
    .replace(/&([a-zA-Z0-9]+);/g, (full, name) => {
      const mapped = NAMED_ENTITIES[String(name).toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

export function escapeHtmlAttrValue(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeBlogUrl(rawUrl, options = {}) {
  const { allowRelative = true, youtubeOnly = false } = options;
  const decoded = decodeHtmlEntitiesFull(String(rawUrl || ''))
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim();
  if (!decoded) return '';

  const compact = decoded.replace(/\s+/g, '');
  if (/^(javascript|vbscript|file|filesystem|blob):/i.test(compact)) {
    return '';
  }
  if (/^data:/i.test(compact)) {
    // Chỉ cho phép data:image tĩnh không phải svg
    if (!/^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(compact)) {
      return '';
    }
    return compact;
  }

  if (allowRelative && (decoded.startsWith('/') || decoded.startsWith('#')) && !decoded.startsWith('//')) {
    return decoded;
  }

  if (/^tel:[0-9+.\-\s]{6,24}$/i.test(decoded)) {
    return decoded;
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(decoded)) {
    return decoded;
  }

  try {
    const parsed = new URL(decoded);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (youtubeOnly) {
      const host = parsed.hostname.toLowerCase();
      const allowedHost =
        host === 'www.youtube.com' ||
        host === 'youtube.com' ||
        host === 'www.youtube-nocookie.com' ||
        host === 'youtube-nocookie.com';
      if (!allowedHost || !parsed.pathname.startsWith('/embed/')) {
        return '';
      }
      return `https://www.youtube-nocookie.com${parsed.pathname}`;
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const STRIP_SUBTREE_TAGS = new Set([
  'script',
  'style',
  'svg',
  'math',
  'template',
  'noscript',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'base',
  'meta',
  'link',
  'title',
  'head',
]);

const EDITORIAL_ALLOWED_TAGS = new Set([
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'mark',
  'sup',
  'sub',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'blockquote',
  'a',
  'img',
  'figure',
  'figcaption',
  'table',
  'caption',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'details',
  'summary',
  'div',
  'span',
  'iframe',
]);

const SCOPED_ALLOWED_TAGS = new Set([
  ...EDITORIAL_ALLOWED_TAGS,
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'nav',
  'main',
  'small',
  'time',
  'abbr',
  'meter',
  'progress',
  'picture',
  'source',
  'kbd',
  'var',
]);

const ALLOWED_CTA_IDS = new Set([
  'kids_chinese',
  'adult_chinese',
  'k12_tutor',
  'free_library',
  'none',
]);

const ALLOWED_IMG_LAYOUTS = new Set(['center', 'left', 'right', 'wrap-left', 'wrap-right']);
const ALLOWED_MEDIA_TEXT_RATIOS = new Set(['35', '50', '60']);

const SAFE_INLINE_STYLE_PROPS = new Set([
  'color',
  'background',
  'background-color',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-radius',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'text-align',
  'text-decoration',
  'letter-spacing',
  'display',
  'flex',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'justify-content',
  'gap',
  'grid-template-columns',
  'width',
  'max-width',
  'min-width',
  'height',
  'max-height',
  'box-shadow',
  'overflow-x',
]);

function sanitizeInlineStyle(rawStyle) {
  const decoded = decodeHtmlEntitiesFull(String(rawStyle || ''))
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!decoded) return '';
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|behavior:|@import|-moz-binding/i.test(decoded)) {
    return '';
  }
  const parts = decoded.split(';');
  const safe = [];
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!prop || !val) continue;
    if (!SAFE_INLINE_STYLE_PROPS.has(prop)) continue;
    if (/[<>]/.test(val)) continue;
    safe.push(`${prop}: ${val}`);
  }
  return safe.join('; ');
}

function sanitizeSafeClasses(rawClass) {
  const tokens = String(rawClass || '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => /^[a-zA-Z_][a-zA-Z0-9_:-]{0,63}$/.test(t));
  return tokens.join(' ');
}

function sanitizeSafeId(rawId) {
  const clean = String(rawId || '').trim();
  return /^[a-zA-Z_][a-zA-Z0-9_:-]{0,80}$/.test(clean) ? clean : '';
}

function sanitizeRelTokens(rawRel, isExternal) {
  const allowed = new Set(['nofollow', 'sponsored', 'ugc', 'noopener', 'noreferrer']);
  const tokens = String(rawRel || '')
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => allowed.has(t));
  const out = new Set(tokens);
  if (isExternal) {
    out.add('noopener');
    out.add('noreferrer');
  }
  return Array.from(out).join(' ');
}

/**
 * State-machine HTML5 tokenizer: xử lý chính xác dấu '>' bên trong giá trị chuỗi thuộc tính,
 * không bị regex phá khi alt="2 > 1" hay title="a < b > c".
 */
function tokenizeHtml(html) {
  const s = String(html || '');
  const len = s.length;
  const tokens = [];
  let i = 0;
  let textStart = 0;

  while (i < len) {
    if (s[i] !== '<') {
      i += 1;
      continue;
    }

    // Comment <!-- ... -->
    if (s.startsWith('<!--', i)) {
      if (i > textStart) tokens.push({ type: 'text', value: s.slice(textStart, i) });
      const endIdx = s.indexOf('-->', i + 4);
      i = endIdx >= 0 ? endIdx + 3 : len;
      textStart = i;
      continue;
    }

    // Doctype / PI / XML decl
    if (s[i + 1] === '!' || s[i + 1] === '?') {
      if (i > textStart) tokens.push({ type: 'text', value: s.slice(textStart, i) });
      const endGt = s.indexOf('>', i + 2);
      i = endGt >= 0 ? endGt + 1 : len;
      textStart = i;
      continue;
    }

    const isClose = s[i + 1] === '/';
    let nameStart = isClose ? i + 2 : i + 1;
    while (nameStart < len && /\s/.test(s[nameStart])) nameStart += 1;

    if (nameStart >= len || !/[a-zA-Z]/.test(s[nameStart])) {
      i += 1;
      continue;
    }

    let nameEnd = nameStart + 1;
    while (nameEnd < len && /[a-zA-Z0-9:-]/.test(s[nameEnd])) nameEnd += 1;
    const tagName = s.slice(nameStart, nameEnd).toLowerCase();

    if (i > textStart) {
      tokens.push({ type: 'text', value: s.slice(textStart, i) });
    }

    let pos = nameEnd;
    const attrs = {};
    let selfClosing = false;

    while (pos < len) {
      while (pos < len && /\s/.test(s[pos])) pos += 1;
      if (pos >= len) break;

      if (s[pos] === '/' && s[pos + 1] === '>') {
        selfClosing = true;
        pos += 2;
        break;
      }
      if (s[pos] === '>') {
        pos += 1;
        break;
      }

      const attrNameStart = pos;
      while (pos < len && !/[\s=/>]/.test(s[pos])) pos += 1;
      const attrName = s.slice(attrNameStart, pos).toLowerCase().replace(/[^a-z0-9:-]/g, '');

      while (pos < len && /\s/.test(s[pos])) pos += 1;
      let attrVal = '';
      if (s[pos] === '=') {
        pos += 1;
        while (pos < len && /\s/.test(s[pos])) pos += 1;
        if (s[pos] === '"' || s[pos] === "'") {
          const quote = s[pos];
          pos += 1;
          const valStart = pos;
          while (pos < len && s[pos] !== quote) pos += 1;
          attrVal = s.slice(valStart, pos);
          if (s[pos] === quote) pos += 1;
        } else {
          const valStart = pos;
          while (pos < len && !/[\s>]/.test(s[pos])) pos += 1;
          attrVal = s.slice(valStart, pos);
        }
      }
      if (attrName && !attrName.startsWith('on')) {
        attrs[attrName] = attrVal;
      }
    }

    tokens.push({ type: 'tag', isClose, tagName, attrs, selfClosing });

    // Nếu gặp raw-text tag nguy hiểm mở, nhảy qua toàn bộ phần thân đến thẻ đóng
    if (!isClose && !selfClosing && (tagName === 'script' || tagName === 'style' || tagName === 'textarea' || tagName === 'title')) {
      const closeRe = new RegExp(`<\\/${tagName}\\b[^>]*>`, 'i');
      const rest = s.slice(pos);
      const m = closeRe.exec(rest);
      if (m) {
        pos = pos + m.index + m[0].length;
        tokens.push({ type: 'tag', isClose: true, tagName, attrs: {}, selfClosing: false });
      } else {
        pos = len;
      }
    }

    i = pos;
    textStart = pos;
  }

  if (textStart < len) {
    tokens.push({ type: 'text', value: s.slice(textStart) });
  }
  return tokens;
}

export function sanitizeBlogHtmlV2(rawHtml, { mode = 'editorial' } = {}) {
  const isScopedMode = mode === 'scoped_html';
  const allowedTags = isScopedMode ? SCOPED_ALLOWED_TAGS : EDITORIAL_ALLOWED_TAGS;
  const tokens = tokenizeHtml(rawHtml);

  const out = [];
  const openStack = [];
  let stripDepth = 0;

  for (const tok of tokens) {
    if (tok.type === 'text') {
      if (stripDepth === 0) {
        out.push(escapeHtmlAttrValue(decodeHtmlEntitiesFull(tok.value)));
      }
      continue;
    }

    let tag = tok.tagName;

    if (STRIP_SUBTREE_TAGS.has(tag)) {
      if (VOID_TAGS.has(tag) || tok.selfClosing) continue;
      if (!tok.isClose) stripDepth += 1;
      else if (stripDepth > 0) stripDepth -= 1;
      continue;
    }

    if (stripDepth > 0) continue;

    // Luôn hạ H1 bên trong nội dung bài xuống H2 để chuẩn duy nhất 1 H1 tiêu đề bài
    if (tag === 'h1') tag = 'h2';

    if (!allowedTags.has(tag)) {
      continue;
    }

    if (tok.isClose) {
      if (VOID_TAGS.has(tag)) continue;
      const stackIdx = openStack.lastIndexOf(tag);
      if (stackIdx === -1) continue;
      // Tự đóng cân bằng mọi thẻ con chưa đóng trước khi đóng thẻ cha
      while (openStack.length - 1 >= stackIdx) {
        const popped = openStack.pop();
        out.push(`</${popped}>`);
      }
      continue;
    }

    const attrs = tok.attrs || {};

    if (tag === 'a') {
      const safeHref = isSafeBlogUrl(attrs.href, { allowRelative: true });
      if (!safeHref) continue;
      const isExternal = /^https?:\/\//i.test(safeHref) && !safeHref.startsWith(KTN_HTML_ENGINE_ORIGIN);
      const relAttr = sanitizeRelTokens(attrs.rel, isExternal);
      const cls = isScopedMode ? sanitizeSafeClasses(attrs.class) : '';
      const styleAttr = isScopedMode ? sanitizeInlineStyle(attrs.style) : '';
      const trackAttr = /^(gift_click|consult_click|cta_click|outbound_click)$/.test(
        String(attrs['data-ktn-track'] || '')
      )
        ? String(attrs['data-ktn-track'])
        : '';

      const attrParts = [`href="${escapeHtmlAttrValue(safeHref)}"`];
      if (isExternal) attrParts.push('target="_blank"');
      if (relAttr) attrParts.push(`rel="${escapeHtmlAttrValue(relAttr)}"`);
      if (cls) attrParts.push(`class="${escapeHtmlAttrValue(cls)}"`);
      if (styleAttr) attrParts.push(`style="${escapeHtmlAttrValue(styleAttr)}"`);
      if (trackAttr) attrParts.push(`data-ktn-track="${escapeHtmlAttrValue(trackAttr)}"`);
      out.push(`<a ${attrParts.join(' ')}>`);
      if (!tok.selfClosing) openStack.push('a');
      continue;
    }

    if (tag === 'img') {
      const safeSrc = isSafeBlogUrl(attrs.src, { allowRelative: true });
      if (!safeSrc) continue;
      const alt = escapeHtmlAttrValue(decodeHtmlEntitiesFull(attrs.alt || ''));
      const titleAttr = attrs.title ? ` title="${escapeHtmlAttrValue(decodeHtmlEntitiesFull(attrs.title))}"` : '';
      const wNum = Number.parseInt(attrs.width, 10);
      const hNum = Number.parseInt(attrs.height, 10);
      const dimAttrs =
        (Number.isFinite(wNum) && wNum > 0 && wNum <= 4000 ? ` width="${wNum}"` : '') +
        (Number.isFinite(hNum) && hNum > 0 && hNum <= 4000 ? ` height="${hNum}"` : '');

      const rawLayout = String(attrs['data-ktn-layout'] || '').trim().toLowerCase();
      const safeLayout = ALLOWED_IMG_LAYOUTS.has(rawLayout) ? rawLayout : '';
      const rawPct = Number.parseInt(attrs['data-ktn-width'], 10);
      const snappedPct =
        Number.isFinite(rawPct) && rawPct >= 20 && rawPct <= 100
          ? Math.min(100, Math.max(20, Math.round(rawPct / 5) * 5))
          : null;
      const widthPctAttr = snappedPct !== null ? ` data-ktn-width="${snappedPct}"` : '';
      const layoutAttr = safeLayout ? ` data-ktn-layout="${safeLayout}"` : '';

      let cls = '';
      if (isScopedMode) {
        cls = sanitizeSafeClasses(attrs.class);
      } else if (safeLayout || snappedPct !== null) {
        cls = safeLayout ? `ktn-img ktn-img-${safeLayout}` : 'ktn-img';
      }
      const clsAttr = cls ? ` class="${escapeHtmlAttrValue(cls)}"` : '';
      const styleSafe = isScopedMode ? sanitizeInlineStyle(attrs.style) : '';
      const styleAttr = styleSafe ? ` style="${escapeHtmlAttrValue(styleSafe)}"` : '';
      out.push(
        `<img src="${escapeHtmlAttrValue(safeSrc)}" alt="${alt}"${titleAttr}${dimAttrs}${widthPctAttr}${layoutAttr}${clsAttr}${styleAttr} loading="lazy" decoding="async">`
      );
      continue;
    }

    if (tag === 'iframe') {
      const safeEmbed = isSafeBlogUrl(attrs.src, { allowRelative: false, youtubeOnly: true });
      if (!safeEmbed) continue;
      const title = escapeHtmlAttrValue(decodeHtmlEntitiesFull(attrs.title || 'Video minh họa bài học'));
      out.push(
        `<iframe src="${escapeHtmlAttrValue(safeEmbed)}" title="${title}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen>`
      );
      if (!tok.selfClosing) openStack.push('iframe');
      continue;
    }

    if (tag === 'source') {
      const safeSrcset = isSafeBlogUrl(attrs.srcset || attrs.src, { allowRelative: true });
      if (!safeSrcset) continue;
      const typeAttr = /^(image\/(webp|avif|png|jpeg|jpg|gif))$/i.test(String(attrs.type || '').trim())
        ? ` type="${escapeHtmlAttrValue(String(attrs.type).trim().toLowerCase())}"`
        : '';
      out.push(`<source srcset="${escapeHtmlAttrValue(safeSrcset)}"${typeAttr}>`);
      continue;
    }

    const attrParts = [];

    if (tag === 'div') {
      const calloutType = String(attrs['data-ktn-callout'] || '').toLowerCase();
      const ctaType = String(attrs['data-ktn-cta'] || '').toLowerCase();
      const mediaTextPosRaw = String(attrs['data-ktn-media-text'] || '').toLowerCase();
      const mediaSlotRaw = String(attrs['data-ktn-media-slot'] || '').toLowerCase();
      if (calloutType === 'tip' || calloutType === 'note' || calloutType === 'expert') {
        attrParts.push(`data-ktn-callout="${calloutType}"`, `class="ktn-callout ktn-callout-${calloutType}"`);
      } else if (ctaType && ALLOWED_CTA_IDS.has(ctaType) && ctaType !== 'none') {
        attrParts.push(`data-ktn-cta="${escapeHtmlAttrValue(ctaType)}"`, 'class="ktn-inline-cta"');
      } else if (mediaTextPosRaw === 'left' || mediaTextPosRaw === 'right') {
        const rawRatio = String(attrs['data-ktn-ratio'] || '50').trim();
        const safeRatio = ALLOWED_MEDIA_TEXT_RATIOS.has(rawRatio) ? rawRatio : '50';
        attrParts.push(
          `data-ktn-media-text="${mediaTextPosRaw}"`,
          `data-ktn-ratio="${safeRatio}"`,
          `class="ktn-media-text ktn-media-text-${mediaTextPosRaw} ktn-media-ratio-${safeRatio}"`
        );
      } else if (mediaSlotRaw === 'image' || mediaSlotRaw === 'body') {
        attrParts.push(
          `data-ktn-media-slot="${mediaSlotRaw}"`,
          `class="ktn-media-text-${mediaSlotRaw === 'image' ? 'media' : 'body'}"`
        );
      } else if (attrs.class && String(attrs.class).includes('ktn-table-wrap') && !isScopedMode) {
        attrParts.push('class="ktn-table-wrap"');
      }
    }

    if (tag === 'th' || tag === 'td') {
      const colspan = Number.parseInt(attrs.colspan, 10);
      const rowspan = Number.parseInt(attrs.rowspan, 10);
      if (Number.isFinite(colspan) && colspan > 1 && colspan <= 12) attrParts.push(`colspan="${colspan}"`);
      if (Number.isFinite(rowspan) && rowspan > 1 && rowspan <= 12) attrParts.push(`rowspan="${rowspan}"`);
      if (tag === 'th' && (attrs.scope === 'col' || attrs.scope === 'row')) {
        attrParts.push(`scope="${attrs.scope}"`);
      }
    }

    if (tag === 'details' && Object.prototype.hasOwnProperty.call(attrs, 'open')) {
      attrParts.push('open');
    }

    if (tag === 'span' && !isScopedMode) {
      // Cho phép inline highlight span hoặc style màu nhẹ trong editorial
      const styleSafe = sanitizeInlineStyle(attrs.style);
      if (styleSafe) attrParts.push(`style="${escapeHtmlAttrValue(styleSafe)}"`);
    }

    if (isScopedMode) {
      const hasKtnClass = attrParts.some((p) => p.startsWith('class='));
      if (!hasKtnClass) {
        const cls = sanitizeSafeClasses(attrs.class);
        if (cls) attrParts.push(`class="${escapeHtmlAttrValue(cls)}"`);
      }
      const idVal = sanitizeSafeId(attrs.id);
      if (idVal) attrParts.push(`id="${escapeHtmlAttrValue(idVal)}"`);
      const styleSafe = sanitizeInlineStyle(attrs.style);
      if (styleSafe) attrParts.push(`style="${escapeHtmlAttrValue(styleSafe)}"`);
      if (attrs.role && /^[a-z-]{2,24}$/i.test(attrs.role)) {
        attrParts.push(`role="${escapeHtmlAttrValue(attrs.role.toLowerCase())}"`);
      }
      if (attrs['aria-label']) {
        attrParts.push(`aria-label="${escapeHtmlAttrValue(decodeHtmlEntitiesFull(attrs['aria-label']).slice(0, 160))}"`);
      }
    } else if (tag === 'p' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      // Giữ căn lề từ @tiptap/extension-text-align trong editorial
      const styleSafe = sanitizeInlineStyle(attrs.style);
      if (styleSafe) attrParts.push(`style="${escapeHtmlAttrValue(styleSafe)}"`);
    }

    if (VOID_TAGS.has(tag)) {
      out.push(`<${tag}${attrParts.length ? ' ' + attrParts.join(' ') : ''}>`);
      continue;
    }

    out.push(`<${tag}${attrParts.length ? ' ' + attrParts.join(' ') : ''}>`);
    if (!tok.selfClosing) openStack.push(tag);
  }

  // Đóng toàn bộ thẻ mở còn sót
  while (openStack.length > 0) {
    const popped = openStack.pop();
    out.push(`</${popped}>`);
  }

  let cleaned = out.join('');
  if (!isScopedMode) {
    cleaned = cleaned
      .replace(/<div class="ktn-table-wrap">\s*(<table[\s\S]*?<\/table>)\s*<\/div>/gi, '$1')
      .replace(/<table>([\s\S]*?)<\/table>/gi, '<div class="ktn-table-wrap"><table>$1</table></div>');
  }
  return cleaned.trim();
}

function prefixCssSelectorList(selectorText, scopeSelector) {
  return selectorText
    .split(',')
    .map((part) => {
      let s = part.trim();
      if (!s) return '';
      if (/^from\b|^to\b|^\d+(?:\.\d+)?%$/i.test(s)) return s;
      // Quy đổi html, body, :root thành chính scopeSelector
      s = s.replace(/\b(?:html|body)\b|:root\b/gi, scopeSelector);
      if (s === scopeSelector || s.startsWith(`${scopeSelector} `) || s.startsWith(`${scopeSelector}.`) || s.startsWith(`${scopeSelector}:`) || s.startsWith(`${scopeSelector}[`) || s.startsWith(`${scopeSelector}>`)) {
        return s;
      }
      return `${scopeSelector} ${s}`;
    })
    .filter(Boolean)
    .join(', ');
}

export function stripStyleBreakout(rawCssText) {
  let s = String(rawCssText ?? '');
  let prev;
  do {
    prev = s;
    s = s
      .replace(/<\/?\s*style\b[^>]*>?/gi, '')
      .replace(/<\/style/gi, '')
      .replace(/<!--/g, '');
  } while (s !== prev);
  // Không bao giờ cho ký tự '<' lọt vào bên trong thẻ <style> (vẫn giữ '>' cho CSS child combinator '.a > .b')
  return s.replace(/</g, '');
}

function sanitizeCssDeclarations(declBlock) {
  let cleaned = stripStyleBreakout(declBlock)
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/behavior\s*:[^;]+;?/gi, '')
    .replace(/-moz-binding\s*:[^;]+;?/gi, '');

  // Chặn position: fixed (kể cả qua CSS custom property var()) để không che Header / nút Chat nổi
  cleaned = cleaned.replace(/\bposition\s*:\s*(?:fixed|var\s*\([^)]*\))/gi, 'position: relative');
  // Giới hạn z-index trong bài viết tối đa 20 (Header web z-index: 40, Progress z-index: 60)
  cleaned = cleaned.replace(/\bz-index\s*:\s*var\s*\([^)]*\)/gi, 'z-index: 20');
  cleaned = cleaned.replace(/\bz-index\s*:\s*(\d+)/gi, (_m, n) => {
    const num = Math.min(20, Math.max(0, Number.parseInt(n, 10) || 1));
    return `z-index: ${num}`;
  });
  // Chặn url(data:...) chứa script/svg
  cleaned = cleaned.replace(/url\(\s*['"]?\s*(?:javascript:|vbscript:|data:text\/html|data:image\/svg\+xml)[^)]*\)/gi, 'none');
  return stripStyleBreakout(cleaned).trim();
}

/**
 * Balanced-brace CSS walker: xử lý chuẩn cả @media / @supports / @container / @keyframes
 * và đóng hộp hoàn toàn trong scopeSelector (.ktn-scoped-article).
 */
export function sanitizeAndScopeCss(rawCss, scopeSelector = '.ktn-scoped-article') {
  let src = stripStyleBreakout(
    String(rawCss || '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@import\b[^;]*;?/gi, '')
      .replace(/@charset\b[^;]*;?/gi, '')
  );

  src = src.trim();
  if (!src) return '';

  function walkBlock(text, preserveRawSelector = false) {
    const out = [];
    let i = 0;
    const len = text.length;

    while (i < len) {
      while (i < len && /\s/.test(text[i])) i += 1;
      if (i >= len) break;

      const braceOpen = text.indexOf('{', i);
      const semi = text.indexOf(';', i);

      // Lệnh không có ngoặc (vd thừa dấu ;)
      if (semi !== -1 && (braceOpen === -1 || semi < braceOpen)) {
        const stmt = sanitizeCssDeclarations(text.slice(i, semi));
        if (stmt && preserveRawSelector) out.push(`${stmt};`);
        i = semi + 1;
        continue;
      }

      if (braceOpen === -1) break;

      const header = stripStyleBreakout(text.slice(i, braceOpen)).trim();
      let depth = 1;
      let pos = braceOpen + 1;
      while (pos < len && depth > 0) {
        if (text[pos] === '{') depth += 1;
        else if (text[pos] === '}') depth -= 1;
        pos += 1;
      }
      const body = text.slice(braceOpen + 1, depth === 0 ? pos - 1 : pos);
      i = pos;

      if (!header) continue;

      if (header.startsWith('@')) {
        const lowerHdr = header.toLowerCase();
        if (lowerHdr.startsWith('@keyframes') || lowerHdr.startsWith('@-webkit-keyframes')) {
          out.push(`${header} { ${walkBlock(body, true)} }`);
        } else if (lowerHdr.startsWith('@media') || lowerHdr.startsWith('@supports') || lowerHdr.startsWith('@container') || lowerHdr.startsWith('@layer')) {
          out.push(`${header} { ${walkBlock(body, false)} }`);
        } else if (lowerHdr.startsWith('@scope')) {
          out.push(`${walkBlock(body, false)}`);
        }
        continue;
      }

      const finalSelector = stripStyleBreakout(
        preserveRawSelector ? header : prefixCssSelectorList(header, scopeSelector)
      );
      if (!finalSelector) continue;

      // Kiểm tra xem thân block có rule lồng nhau không (CSS Nesting hoặc keyframes %)
      const hasNestedRules = body.includes('{');
      if (hasNestedRules) {
        out.push(`${finalSelector} { ${walkBlock(body, true)} }`);
      } else {
        const safeDecls = sanitizeCssDeclarations(body);
        if (safeDecls) out.push(`${finalSelector} { ${safeDecls} }`);
      }
    }
    return out.join('\n');
  }

  const scopedRules = stripStyleBreakout(walkBlock(src, false)).trim();
  if (!scopedRules) return '';

  // Lớp bảo vệ an toàn chống tràn ngang + cô lập layout
  const safetyGuard = `${scopeSelector} { max-width: 100%; overflow-wrap: anywhere; contain: layout style; }\n${scopeSelector} img, ${scopeSelector} video, ${scopeSelector} iframe { max-width: 100%; height: auto; }`;
  return stripStyleBreakout(`${safetyGuard}\n${scopedRules}`);
}

const CONVERSION_INTERNAL_PREFIXES = [
  '/tu-van',
  '/course-online',
  '/gia-su',
  '/giao-vien/gia-su',
  '/book-list',
  '/flashcards',
  '/bo-thu',
];

/**
 * Tự động gắn nguồn bài viết (?nguon=blog&bai=<slug>) cho mọi link chuyển đổi nội bộ
 * và data-ktn-track="outbound_click" cho mọi link trỏ ra ngoài trên cả Editorial lẫn Scoped HTML.
 */
export function autoTagArticleLinks(html, { slug = '', siteOrigin = KTN_HTML_ENGINE_ORIGIN } = {}) {
  const cleanOrigin = String(siteOrigin || KTN_HTML_ENGINE_ORIGIN).replace(/\/$/, '');
  let siteHost = 'khongtunhi.com';
  try {
    siteHost = new URL(cleanOrigin).hostname.toLowerCase();
  } catch {
    // ignore
  }

  return String(html || '').replace(/<a\b([^>]*)>/gi, (full, rawAttrStr) => {
    const hrefMatch = rawAttrStr.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!hrefMatch) return full;
    const rawHref = decodeHtmlEntitiesFull(hrefMatch[1] ?? hrefMatch[2] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^(tel|mailto):/i.test(rawHref)) {
      return full;
    }

    let updatedAttrStr = rawAttrStr;
    let nextHref = rawHref;
    const isInternalPath = rawHref.startsWith('/') && !rawHref.startsWith('//');
    let parsedUrl = null;
    try {
      parsedUrl = new URL(rawHref, cleanOrigin);
    } catch {
      parsedUrl = null;
    }

    const targetHost = parsedUrl ? parsedUrl.hostname.toLowerCase() : '';
    const isSameOrigin = isInternalPath || (targetHost && (targetHost === siteHost || targetHost.endsWith(`.${siteHost}`)));

    if (isSameOrigin && parsedUrl) {
      const p = parsedUrl.pathname;
      const isConvTarget =
        CONVERSION_INTERNAL_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`)) ||
        (p === '/' && parsedUrl.hash === '#khoa-hoc');
      if (isConvTarget && slug) {
        if (!parsedUrl.searchParams.has('nguon')) {
          parsedUrl.searchParams.set('nguon', 'blog');
        }
        if (!parsedUrl.searchParams.has('bai')) {
          parsedUrl.searchParams.set('bai', slug);
        }
        nextHref = isInternalPath
          ? `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`
          : parsedUrl.toString();
        if (!/\bdata-ktn-track\s*=/i.test(updatedAttrStr)) {
          const trackType =
            p.startsWith('/book-list') || p.startsWith('/bo-thu') || /\.pdf$/i.test(p)
              ? 'gift_click'
              : 'consult_click';
          updatedAttrStr += ` data-ktn-track="${trackType}"`;
        }
      }
    } else if (parsedUrl && (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:')) {
      if (!/\btarget\s*=/i.test(updatedAttrStr)) {
        updatedAttrStr += ' target="_blank"';
      }
      if (!/\brel\s*=/i.test(updatedAttrStr)) {
        updatedAttrStr += ' rel="noopener noreferrer"';
      } else {
        updatedAttrStr = updatedAttrStr.replace(/\brel\s*=\s*"([^"]*)"/i, (_rm, rv) => {
          const merged = sanitizeRelTokens(rv, true);
          return `rel="${escapeHtmlAttrValue(merged)}"`;
        });
      }
      if (!/\bdata-ktn-track\s*=/i.test(updatedAttrStr)) {
        updatedAttrStr += ' data-ktn-track="outbound_click"';
      }
    }

    if (nextHref !== rawHref) {
      updatedAttrStr = updatedAttrStr.replace(
        /\bhref\s*=\s*(?:"[^"]*"|'[^']*')/i,
        `href="${escapeHtmlAttrValue(nextHref)}"`
      );
    }
    return `<a${updatedAttrStr}>`;
  });
}
