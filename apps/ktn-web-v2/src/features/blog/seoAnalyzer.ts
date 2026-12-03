import type { KtnBlogFaqItem } from '@/types/ktn.types';

export function slugifyVietnamese(input: string): string {
  const s = String(input || '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  if (!s) return '';
  return s.slice(0, 96).replace(/-+$/g, '');
}

export function stripHtmlToPlainText(html: string): string {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SeoCheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
  points: number;
  maxPoints: number;
}

export interface SeoWarningItem {
  id: string;
  label: string;
  hint: string;
}

export interface SeoAnalysisResult {
  score: number;
  gradeLabel: string;
  gradeColor: 'green' | 'amber' | 'red';
  wordCount: number;
  readingTimeMinutes: number;
  checks: SeoCheckItem[];
  warnings: SeoWarningItem[];
}

function normalizeForMatch(s: string): string {
  return String(s || '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesKeywordSmart(text: string, keyword: string): boolean {
  const cleanKw = keyword.trim().toLowerCase();
  if (!cleanKw) return false;
  const hayRaw = text.toLowerCase();
  if (hayRaw.includes(cleanKw)) return true;

  const normKw = normalizeForMatch(cleanKw);
  const normHay = normalizeForMatch(hayRaw);
  if (!normKw || !normHay) return false;
  if (normHay.includes(normKw)) return true;

  const kwTokens = normKw.split(' ').filter((w) => w.length >= 2);
  if (kwTokens.length < 2) return false;
  const hayWords = new Set(normHay.split(' '));
  let matched = 0;
  for (const tok of kwTokens) {
    if (hayWords.has(tok)) matched += 1;
  }
  return matched / kwTokens.length >= 0.8;
}

function countKeywordOccurrences(plainText: string, keyword: string): number {
  const kw = keyword.trim().toLowerCase();
  if (!kw || kw.length < 3) return 0;
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = plainText.toLowerCase().match(new RegExp(escaped, 'g'));
  return matches ? matches.length : 0;
}

export function analyzeArticleSeo(draft: {
  title: string;
  seoTitle?: string;
  seoDescription?: string;
  slug?: string;
  focusKeyword?: string;
  tldrSummary?: string;
  category?: string;
  giftFileUrl?: string;
  coverImageUrl?: string;
  coverImageAlt?: string;
  contentHtml?: string;
  faqs?: KtnBlogFaqItem[];
}): SeoAnalysisResult {
  const title = String(draft.seoTitle || draft.title || '').trim();
  const desc = String(draft.seoDescription || '').trim();
  const slug = String(draft.slug || '').trim();
  const kw = String(draft.focusKeyword || '').trim();
  const kwLower = kw.toLowerCase();
  const kwSlug = slugifyVietnamese(kwLower);
  const tldr = String(draft.tldrSummary || '').trim();
  const html = String(draft.contentHtml || '');
  const plainText = stripHtmlToPlainText(html);
  const introText = plainText.slice(0, 700);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 220));
  const h2Count = (html.match(/<h2\b/gi) || []).length;
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgsMissingAlt = imgTags.filter((tag) => {
    const m = tag.match(/\balt="([^"]*)"/i);
    return !m || !m[1].trim();
  }).length;
  const hasInternalLink = /<a\b[^>]*href="(?:\/|https:\/\/khongtunhi\.com)/i.test(html);
  const hasExpertCallout = /data-ktn-callout="expert"/i.test(html);
  const validFaqsCount = Array.isArray(draft.faqs)
    ? draft.faqs.filter((f) => f?.question?.trim() && f?.answer?.trim()).length
    : 0;

  const checks: SeoCheckItem[] = [];

  // 1. Tiêu đề (15đ)
  const titleLenOk = title.length >= 35 && title.length <= 70;
  const titleHasKw = kw ? matchesKeywordSmart(title, kw) : false;
  const titlePts = (titleLenOk ? 8 : title.length >= 20 ? 4 : 0) + (titleHasKw ? 7 : 0);
  checks.push({
    id: 'title',
    label: 'Tiêu đề rõ ràng & có từ khóa chính',
    passed: titleLenOk && titleHasKw,
    hint: !titleLenOk
      ? `Hiện dài ${title.length} ký tự — nên giữ từ 35 đến 70 ký tự để không bị cắt trên Google.`
      : !kw
      ? 'Hãy điền ô "Từ khóa chính" bên dưới để kiểm tra tiêu đề khớp đúng ý khách tìm.'
      : !titleHasKw
      ? `Nên đưa cụm từ khóa "${draft.focusKeyword}" vào tiêu đề.`
      : `Rất đẹp (${title.length} ký tự).`,
    points: titlePts,
    maxPoints: 15,
  });

  // 2. Mô tả trên Google (15đ)
  const descLenOk = desc.length >= 110 && desc.length <= 165;
  const descHasKw = kw ? matchesKeywordSmart(desc, kw) : false;
  const descPts = (descLenOk ? 9 : desc.length >= 60 ? 4 : 0) + (descHasKw ? 6 : 0);
  checks.push({
    id: 'description',
    label: 'Đoạn mô tả ngắn hiển thị trên Google',
    passed: descLenOk && descHasKw,
    hint: !descLenOk
      ? `Hiện ${desc.length} ký tự — nên viết khoảng 110–160 ký tự tóm tắt lợi ích cho người đọc.`
      : !kw
      ? 'Hãy điền ô "Từ khóa chính" để chấm điểm độ khớp mô tả Google.'
      : !descHasKw
      ? `Hãy nhắc tự nhiên cụm từ khóa "${draft.focusKeyword}" trong đoạn mô tả.`
      : `Chuẩn độ dài (${desc.length} ký tự).`,
    points: descPts,
    maxPoints: 15,
  });

  // 3. Đường dẫn (10đ)
  const slugHasKw = Boolean(kwSlug && slug.includes(kwSlug));
  const slugLenOk = Boolean(slug && slug.length <= 96);
  const slugOk = Boolean(slugLenOk && slugHasKw);
  const slugPts = (slugLenOk ? 5 : 0) + (slugHasKw ? 5 : 0);
  checks.push({
    id: 'slug',
    label: 'Đường dẫn bài viết gọn, không dấu',
    passed: slugOk,
    hint: !slug
      ? 'Nhập tiêu đề để hệ thống tự tạo đường dẫn đẹp.'
      : !kw
      ? 'Điền ô "Từ khóa chính" để kiểm tra đường dẫn có chứa từ khóa chưa.'
      : !slugOk
      ? 'Nên để đường dẫn chứa từ khóa chính không dấu và ngắn gọn.'
      : 'Đường dẫn sạch đẹp, thân thiện tìm kiếm.',
    points: slugPts,
    maxPoints: 10,
  });

  // 4. Ảnh bìa (12đ)
  const hasCover = Boolean(String(draft.coverImageUrl || '').trim());
  const hasCoverAlt = Boolean(String(draft.coverImageAlt || '').trim());
  const coverPts = (hasCover ? 7 : 0) + (hasCover && hasCoverAlt ? 5 : 0);
  checks.push({
    id: 'cover',
    label: 'Có ảnh bìa kèm mô tả ảnh',
    passed: hasCover && hasCoverAlt,
    hint: !hasCover
      ? 'Hãy tải lên 1 ảnh bìa sắc nét (tỉ lệ ngang).'
      : !hasCoverAlt
      ? 'Điền thêm dòng mô tả nội dung ảnh bìa để Google hiểu hình ảnh.'
      : 'Ảnh bìa và mô tả ảnh đã đầy đủ.',
    points: coverPts,
    maxPoints: 12,
  });

  // 5. Đề mục lớn H2 (12đ)
  const headingsOk = h2Count >= 2;
  const headingsPts = h2Count >= 2 ? 12 : h2Count === 1 ? 6 : 0;
  checks.push({
    id: 'headings',
    label: 'Chia đề mục lớn rõ ràng (tối thiểu 2 mục)',
    passed: headingsOk,
    hint: headingsOk
      ? `Đã có ${h2Count} đề mục lớn giúp tự tạo mục lục cho bài.`
      : `Hiện mới có ${h2Count} đề mục lớn — hãy bôi đen dòng tiêu đề mục rồi bấm nút "Mục lớn" trên thanh công cụ.`,
    points: headingsPts,
    maxPoints: 12,
  });

  // 6. Độ sâu nội dung (12đ — linh hoạt 400 từ cho bài Tặng file)
  const minWords = draft.category === 'tai-lieu-mien-phi' ? 400 : 600;
  const depthOk = wordCount >= minWords;
  const depthPts = wordCount >= minWords ? 12 : wordCount >= Math.floor(minWords * 0.5) ? 6 : 0;
  checks.push({
    id: 'depth',
    label: `Độ dài bài đủ sâu (từ ${minWords} từ trở lên)`,
    passed: depthOk,
    hint: depthOk
      ? `Đạt ${wordCount} từ (~${readingTimeMinutes} phút đọc).`
      : `Hiện có ${wordCount} từ — nên viết tối thiểu ${minWords} từ (với bài cẩm nang chuẩn thường 800–1.200 từ).`,
    points: depthPts,
    maxPoints: 12,
  });

  // 7. Chuẩn AI Search & Trả lời thẳng GEO (10đ)
  const hasTldr = tldr.length >= 40;
  const hasTrustBlock = validFaqsCount >= 2 || hasExpertCallout;
  const geoPts = (hasTldr ? 5 : 0) + (hasTrustBlock ? 5 : 0);
  checks.push({
    id: 'geo_readiness',
    label: 'Có Tóm tắt nhanh & Hỏi – Đáp / Góc chuyên gia (dễ lên đề xuất AI)',
    passed: hasTldr && hasTrustBlock,
    hint: !hasTldr
      ? 'Hãy điền 2–3 câu trả lời thẳng ở ô "Tóm tắt nhanh ở đầu bài" để Google và trợ lý AI dễ trích dẫn.'
      : !hasTrustBlock
      ? 'Thêm ít nhất 2 câu Hỏi – Đáp cuối bài hoặc bấm nút "Góc chuyên gia" để tăng độ tin cậy.'
      : `Đã sẵn sàng cho Google & trợ lý AI (${validFaqsCount} câu Hỏi – Đáp).`,
    points: geoPts,
    maxPoints: 10,
  });

  // 8. Ảnh minh họa trong bài (4đ)
  const hasInlineImgWithAlt = imgTags.length > 0 && imgsMissingAlt === 0;
  const imgPts = imgsMissingAlt > 0 ? 0 : imgTags.length > 0 ? 4 : 2;
  checks.push({
    id: 'images_alt',
    label: 'Ảnh minh họa trong bài đều có mô tả ảnh',
    passed: hasInlineImgWithAlt,
    hint:
      imgsMissingAlt > 0
        ? `Có ${imgsMissingAlt} ảnh trong bài đang thiếu mô tả ảnh — bấm vào ảnh đó để điền nhanh.`
        : imgTags.length > 0
        ? `Tất cả ${imgTags.length} ảnh minh họa đều đã có mô tả.`
        : 'Nên dán thêm 1–2 ảnh lớp học hoặc trang tài liệu thật (hỗ trợ Ctrl+V trực tiếp).',
    points: imgPts,
    maxPoints: 4,
  });

  // 9. Liên kết nội bộ + mở bài (10đ)
  const introHasKw = kw ? matchesKeywordSmart(introText, kw) : false;
  const linkPts = (hasInternalLink ? 5 : 0) + (introHasKw ? 5 : 0);
  checks.push({
    id: 'links_intro',
    label: 'Có từ khóa ở mở bài & dẫn link nội bộ KTN',
    passed: hasInternalLink && introHasKw,
    hint: !hasInternalLink
      ? 'Bấm nút "Liên kết" trên thanh công cụ để dẫn người đọc tới trang Tư vấn, Khóa học hoặc Kho tài liệu 0đ.'
      : !kw
      ? 'Điền ô "Từ khóa chính" để kiểm tra từ khóa trong 2 đoạn đầu.'
      : !introHasKw
      ? `Nhắc tự nhiên từ khóa "${draft.focusKeyword}" trong 2 đoạn đầu bài.`
      : 'Đã có liên kết nội bộ và từ khóa xuất hiện tự nhiên ở đầu bài.',
    points: linkPts,
    maxPoints: 10,
  });

  // Rà lỗi thường gặp khi biên tập bài AI & kiểm soát chất lượng KTN (Warnings)
  const warnings: SeoWarningItem[] = [];
  const fullCombined = `${title}\n${desc}\n${tldr}\n${plainText}`;

  const leftoverPlaceholders = fullCombined.match(
    /(\[(?:Tên tài liệu|độ tuổi|Đối tượng|Thông điệp|Nhập [^\]]+|CẦN BỔ SUNG[^\]]*|Gợi ý[^\]]*|chủ đề|mục tiêu)[^\]]*\]|Viết 2–3 đoạn ngắn|Gợi ý 1\.\.\.)/i
  );
  if (leftoverPlaceholders) {
    warnings.push({
      id: 'placeholder_leftover',
      label: 'Còn sót chữ mẫu chưa thay',
      hint: `Phát hiện "${leftoverPlaceholders[0].slice(0, 60)}" trong bài — hãy thay bằng thông tin thật trước khi gửi duyệt.`,
    });
  }

  const bannedPhrases = [
    'nâng tầm trải nghiệm',
    'giải pháp toàn diện',
    'hàng đầu việt nam',
    '100% giỏi ngay',
    'cam kết giỏi ngay',
    'không thể phủ nhận rằng',
    'phản hồi trong 1 phút',
    'chìa khóa vàng',
    'hành trình chinh phục',
    'bứt phá vượt trội',
    'không ngừng nỗ lực',
    'cánh cửa tương lai',
  ];
  const foundBanned = bannedPhrases.filter((phrase) => fullCombined.toLowerCase().includes(phrase));
  if (foundBanned.length > 0) {
    warnings.push({
      id: 'ai_cliche',
      label: 'Phát hiện cụm từ sáo rỗng / cam kết quá đà',
      hint: `Nên viết lại tự nhiên, tránh dùng: "${foundBanned.slice(0, 2).join('", "')}".`,
    });
  }

  // Kiểm tra lệch học phí chuẩn KTN (Video >= 360.000đ/tháng, 1:1 >= 963.000đ/tháng, K12 >= 1.500.000đ/tháng)
  const priceRe = /(\d[\d.,]*)\s*(k|nghìn|ngàn|tr|triệu|đ|vnđ|vnd)?\s*\/\s*(tháng|buổi)/gi;
  let priceMatch: RegExpExecArray | null;
  let suspectPriceText = '';
  while ((priceMatch = priceRe.exec(fullCombined)) !== null) {
    const rawNum = priceMatch[1].replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const baseNum = Number.parseFloat(rawNum);
    if (!Number.isFinite(baseNum) || baseNum <= 0) continue;
    const unit = (priceMatch[2] || '').toLowerCase();
    const period = priceMatch[3].toLowerCase();
    const amountVnd =
      unit === 'k' || unit === 'nghìn' || unit === 'ngàn'
        ? baseNum * 1000
        : unit === 'tr' || unit === 'triệu'
        ? baseNum * 1_000_000
        : baseNum;
    if ((period === 'tháng' && amountVnd < 350_000) || (period === 'buổi' && amountVnd < 115_000)) {
      suspectPriceText = priceMatch[0].trim();
      break;
    }
  }
  if (suspectPriceText) {
    warnings.push({
      id: 'tuition_mismatch',
      label: 'Mức học phí khác với bảng giá chuẩn KTN',
      hint: `Phát hiện "${suspectPriceText}" — hãy đối chiếu lại bảng giá chuẩn (Video từ 360.000đ/tháng hoặc 1.080.000đ/3 tháng, Combo 6 khóa YCT 2.990.000đ, Người đi làm 1:1 963.000đ–1.500.000đ, Gia sư lớp 1–12 từ 115.000đ/buổi).`,
    });
  }

  const pMatches = html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
  const longPara = pMatches.some((p) => {
    const pWords = stripHtmlToPlainText(p).split(/\s+/).filter(Boolean).length;
    return pWords > 110;
  });
  if (longPara) {
    warnings.push({
      id: 'long_paragraph',
      label: 'Có đoạn văn hơi dài trên điện thoại',
      hint: 'Có đoạn vượt quá 110 từ — hãy tách thành 2–3 đoạn ngắn hoặc gạch đầu dòng để phụ huynh đọc trên điện thoại không bị mỏi mắt.',
    });
  }

  if (kw && wordCount >= 200) {
    const kwCount = countKeywordOccurrences(plainText, kw);
    const kwWords = kw.split(/\s+/).filter(Boolean).length;
    const density = (kwCount * kwWords) / wordCount;
    if (density > 0.028) {
      warnings.push({
        id: 'keyword_stuffing',
        label: 'Từ khóa chính lặp hơi dày',
        hint: `Từ khóa chính lặp ${kwCount} lần (~${(density * 100).toFixed(1)}%). Nên giảm bớt để bài tự nhiên với người đọc.`,
      });
    }
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      checks.reduce((sum, c) => sum + c.points, 0)
    )
  );
  const gradeColor: 'green' | 'amber' | 'red' =
    score >= 80 ? 'green' : score >= 55 ? 'amber' : 'red';
  const gradeLabel =
    score >= 80
      ? 'Sẵn sàng lên top Google & AI'
      : score >= 55
      ? 'Khá tốt — hoàn thiện thêm vài điểm'
      : 'Cần bổ sung thêm thông tin';

  return {
    score,
    gradeLabel,
    gradeColor,
    wordCount,
    readingTimeMinutes,
    checks,
    warnings,
  };
}

function escapeTxt(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMd(raw: string): string {
  let s = escapeTxt(raw);
  // Links [label](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, (_m, text, url) => {
    return `<a href="${url}">${text}</a>`;
  });
  // Inline code `code`
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Bold + Italic ***text***
  s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold **text** or __text__
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  // Italic *text* or _text_
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  return s;
}

function stripLeadingDecorEmoji(s: string): string {
  return String(s || '')
    .replace(/^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F\u200D]+\s*)+/gu, '')
    .trim();
}

function extractYoutubeEmbedSrc(rawLine: string): string | null {
  const s = rawLine.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(s)) return null;
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    let vid = '';
    if (host === 'youtu.be') {
      vid = u.pathname.replace(/^\/+/, '').split('/')[0];
    } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (u.pathname.startsWith('/embed/')) vid = u.pathname.slice('/embed/'.length).split('/')[0];
      else if (u.pathname.startsWith('/shorts/')) vid = u.pathname.slice('/shorts/'.length).split('/')[0];
      else vid = u.searchParams.get('v') || '';
    }
    if (!vid || !/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) return null;
    return `https://www.youtube-nocookie.com/embed/${vid}`;
  } catch {
    return null;
  }
}

function parseRawPipeCols(line: string): number {
  const t = line.trim();
  if (!t.includes('|') || /^(?:https?:\/\/|>|#{1,5}\s|[-*•]\s|\d+\.\s)/.test(t)) return 0;
  if (isTableSeparatorLine(t)) return 0;
  const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.length >= 2 && cells.length <= 6 && cells.some((c) => c.trim().length > 0)
    ? cells.length
    : 0;
}

function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || !t.includes('-')) return false;
  return /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(t);
}

function parseTableRowCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => formatInlineMd(c.trim()));
}

function buildQuoteOrCalloutHtml(quoteRawLines: string[]): string {
  const joinedRaw = quoteRawLines.join(' ').trim();
  const inlineHtml = quoteRawLines.map((l) => formatInlineMd(l)).join(' ');
  const plainCheck = joinedRaw.replace(/^\*\*|\*\*$/g, '').trim();

  if (/^(?:\*\*)?(?:Góc chuyên gia|Nhận định chuyên gia|Lời khuyên chuyên gia)/i.test(plainCheck)) {
    return `<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p>${inlineHtml}</p></div>`;
  }
  if (/^(?:\*\*)?(?:Mẹo hay|Mẹo nhỏ|Lưu ý quan trọng|Lưu ý\s*[:：])/i.test(plainCheck)) {
    return `<div data-ktn-callout="tip" class="ktn-callout ktn-callout-tip"><p>${inlineHtml}</p></div>`;
  }
  return `<blockquote><p>${inlineHtml}</p></blockquote>`;
}

/**
 * Chuyển văn bản có định dạng Markdown phổ biến (copy từ ChatGPT / Gemini / Claude / Notion)
 * thành HTML sạch cho trình soạn thảo TipTap. Trả về null nếu không phải dạng Markdown nhiều dòng.
 */
export function convertMarkdownToSafeHtml(rawText: string): string | null {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  const hasMdSignals =
    /^#{1,5}\s+/m.test(normalized) ||
    /^[-*•]\s+/m.test(normalized) ||
    /^\d+\.\s+/m.test(normalized) ||
    /^>\s?/m.test(normalized) ||
    /^(?:---|\*\*\*|___)\s*$/m.test(normalized) ||
    /\*\*[^*]+\*\*/.test(normalized) ||
    /\|.+\|/m.test(normalized) ||
    /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S+$/m.test(normalized);
  if (!hasMdSignals) return null;

  const lines = normalized.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule --- / *** / ___
    if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // Standalone YouTube URL -> responsive iframe (compatible with TipTap & SSR)
    const ytEmbedUrl = extractYoutubeEmbedSrc(trimmed);
    if (ytEmbedUrl) {
      out.push(
        `<iframe src="${escapeTxt(ytEmbedUrl)}" title="Video hướng dẫn Học Viện Khổng Tử Nhí" loading="lazy" allowfullscreen></iframe>`
      );
      i += 1;
      continue;
    }

    // Markdown table (có hoặc không có | ở 2 mép)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = parseTableRowCells(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !isTableSeparatorLine(lines[i])) {
        bodyRows.push(parseTableRowCells(lines[i]));
        i += 1;
      }
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows
          .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    // ChatGPT borderless pipe table KHÔNG có dòng phân cách --- | ---
    const colCount = parseRawPipeCols(trimmed);
    if (colCount >= 2 && i + 1 < lines.length && parseRawPipeCols(lines[i + 1]) === colCount) {
      const headers = parseTableRowCells(trimmed);
      i += 1;
      const bodyRows: string[][] = [];
      while (i < lines.length && parseRawPipeCols(lines[i]) === colCount) {
        bodyRows.push(parseTableRowCells(lines[i]));
        i += 1;
      }
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows
          .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    // Headings # .. ##### (gỡ emoji trang trí ở đầu tiêu đề)
    const hMatch = trimmed.match(/^(#{1,5})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length <= 2 ? 2 : 3;
      const cleanHeading = stripLeadingDecorEmoji(hMatch[2].trim()) || hMatch[2].trim();
      out.push(`<h${level}>${formatInlineMd(cleanHeading)}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquote & KTN Callout (> **Góc chuyên gia...** / > **Mẹo hay...**)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(buildQuoteOrCalloutHtml(quoteLines));
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineMd(lines[i].trim().replace(/^[-*•]\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineMd(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Regular paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,5}\s+|[-*•]\s+|\d+\.\s+|>\s?|(?:---|\*\*\*|___)\s*$)/.test(lines[i].trim()) &&
      !extractYoutubeEmbedSrc(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) &&
      !(parseRawPipeCols(lines[i].trim()) >= 2 && i + 1 < lines.length && parseRawPipeCols(lines[i + 1]) === parseRawPipeCols(lines[i].trim()))
    ) {
      paraLines.push(formatInlineMd(lines[i].trim()));
      i += 1;
    }
    if (paraLines.length > 0) {
      out.push(`<p>${paraLines.join(' ')}</p>`);
    }
  }

  return out.join('');
}

/**
 * Làm sạch HTML khi dán trực tiếp từ Google Docs hoặc Microsoft Word
 * giữ nguyên tiêu đề H2/H3, bảng, danh sách, liên kết, in đậm/nghiêng và loại bỏ rác CSS.
 */
export function extractCleanHtmlFromWordOrDocs(rawHtml: string): string {
  const input = String(rawHtml || '').trim();
  if (!input) return '';

  // Lấy nội dung trong <body> nếu có
  const bodyMatch = input.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let html = bodyMatch ? bodyMatch[1] : input;

  // Bỏ head, style, script, meta, link, comment Microsoft Office
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|meta|link|title|xml|object|iframe)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(meta|link)[^>]*\/?>/gi, '');

  // Google Docs thường bọc toàn bộ văn bản trong <b style="font-weight:normal">...</b>
  html = html.replace(/<b\b[^>]*font-weight\s*:\s*normal[^>]*>([\s\S]*?)<\/b>/gi, '$1');

  // Bỏ span/font chỉ để style chữ từ Word/Docs
  html = html.replace(/<\/?(span|font|o:p|v:[^>]+)[^>]*>/gi, '');

  // Chuẩn hóa h1 -> h2, h4-h6 -> h3
  html = html
    .replace(/<h1(\b[^>]*)>/gi, '<h2$1>')
    .replace(/<\/h1>/gi, '</h2>')
    .replace(/<h[4-6](\b[^>]*)>/gi, '<h3$1>')
    .replace(/<\/h[4-6]>/gi, '</h3>');

  // Chuyển <b> -> <strong>, <i> -> <em>
  html = html
    .replace(/<b(\b[^>]*)>/gi, '<strong>')
    .replace(/<\/b>/gi, '</strong>')
    .replace(/<i(\b[^>]*)>/gi, '<em>')
    .replace(/<\/i>/gi, '</em>');

  // Giữ thẻ sạch và bỏ toàn bộ attribute rác (trừ href trên a, src/alt trên img)
  html = html.replace(/<([a-zA-Z0-9]+)(\s+[^>]*)?>/g, (full, tagName, attrs = '') => {
    const tag = String(tagName).toLowerCase();
    const allowed = new Set([
      'p', 'br', 'hr', 'h2', 'h3', 'strong', 'em', 'u',
      'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img',
    ]);
    if (!allowed.has(tag)) return '';
    if (tag === 'a') {
      const hrefM = String(attrs).match(/\bhref=(?:"([^"]*)"|'([^']*)')/i);
      const href = (hrefM?.[1] || hrefM?.[2] || '').trim();
      if (!href || /^(?:javascript|data):/i.test(href)) return '<a>';
      return `<a href="${escapeTxt(href)}">`;
    }
    if (tag === 'img') {
      const srcM = String(attrs).match(/\bsrc=(?:"([^"]*)"|'([^']*)')/i);
      const src = (srcM?.[1] || srcM?.[2] || '').trim();
      if (!src || src.startsWith('data:') || src.startsWith('file:')) return '';
      const altM = String(attrs).match(/\balt=(?:"([^"]*)"|'([^']*)')/i);
      const alt = altM?.[1] || altM?.[2] || '';
      return `<img src="${escapeTxt(src)}" alt="${escapeTxt(alt)}" />`;
    }
    if (tag === 'br' || tag === 'hr') return `<${tag} />`;
    return `<${tag}>`;
  });

  // Bỏ closing tag không nằm trong allowed
  html = html.replace(/<\/([a-zA-Z0-9]+)>/g, (_m, tagName) => {
    const tag = String(tagName).toLowerCase();
    const allowedClose = new Set([
      'p', 'h2', 'h3', 'strong', 'em', 'u',
      'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a',
    ]);
    return allowedClose.has(tag) ? `</${tag}>` : '';
  });

  // Dọn thẻ rỗng
  html = html
    .replace(/<(strong|em|u)>\s*<\/\1>/gi, '')
    .replace(/<p>\s*(?:&nbsp;|\s)*<\/p>/gi, '')
    .trim();

  return html;
}

export interface ParsedPastedArticle {
  title: string;
  seoTitle: string;
  seoDescription: string;
  focusKeyword: string;
  tags: string[];
  coverImageAlt: string;
  tldrSummary: string;
  contentHtml: string;
  faqs: KtnBlogFaqItem[];
}

const AI_CHATTER_LINE_RE =
  /^(?:Dưới đây là|Chắc chắn rồi|Tuyệt vời|Đây là bài viết|Rất vui được|Mình đã|Tôi đã|Ok,?\s*dưới đây|Vâng,?\s*dưới đây)/i;

const AI_OUTRO_LINE_RE =
  /^(?:(?:Bạn có muốn (?:mình|tôi)|Nếu bạn cần (?:mình|tôi|thêm)|Nếu cần điều chỉnh|Hãy cho mình biết nếu|Chúc bạn\s+(?:viết bài|thành công)|Hy vọng bài viết(?: trên| này)? (?:sẽ )?(?:giúp ích|hữu ích|giúp bạn))\b|.*\b(?:viết thêm bài đăng|kịch bản video TikTok|cứ nhắn mình nhé|điều chỉnh giọng văn)\b)/i;

const FAQ_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:\d+\.\s*)?(?:\*\*)?(?:Câu hỏi thường gặp|Hỏi\s*[–-]\s*Đáp|Giải đáp thắc mắc|FAQ)(?:\s+(?:của|về|khi|thường|cho|dành)[^.\n]{0,80})?(?:\*\*)?[:：]?$/i;

function isFaqHeadingLine(line: string): boolean {
  const withoutHashes = line.trim().replace(/^(#{1,4})\s+/, '$1 ');
  const hashPrefix = withoutHashes.match(/^(#{1,4}\s+)/)?.[1] || '';
  const body = stripLeadingDecorEmoji(withoutHashes.slice(hashPrefix.length));
  return FAQ_HEADING_RE.test(`${hashPrefix}${body}`);
}

function stripTrailingAiOutros(lines: string[]): string[] {
  const out = [...lines];
  while (out.length > 0) {
    const last = out[out.length - 1].trim();
    if (!last || /^(?:---|\*\*\*|___)\s*$/.test(last) || AI_OUTRO_LINE_RE.test(last)) {
      if (!last || AI_OUTRO_LINE_RE.test(last)) {
        out.pop();
        continue;
      }
      // Chỉ xóa --- / *** ở cuối nếu trước đó vừa cắt outro hoặc nằm trơ trọi cuối bài
      out.pop();
      continue;
    }
    break;
  }
  return out;
}

function cleanMetaValue(val: string): string {
  return val
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^["'“”]|["'“”]$/g, '')
    .replace(/\*\*/g, '')
    .trim();
}

/**
 * Tách thông minh bài viết copy nguyên khối từ Word, Google Docs hoặc ChatGPT/Gemini/Claude
 * thành đầy đủ Tiêu đề, Từ khóa, Tiêu đề Google, Mô tả Google, Thẻ chủ đề, Mô tả ảnh bìa,
 * Tóm tắt nhanh (Answer-First), Nội dung sạch (bao gồm Hộp chuyên gia) và danh sách FAQ.
 */
export function parseSmartPastedArticle(
  rawText: string,
  rawHtml?: string
): ParsedPastedArticle {
  const emptyResult: ParsedPastedArticle = {
    title: '',
    seoTitle: '',
    seoDescription: '',
    focusKeyword: '',
    tags: [],
    coverImageAlt: '',
    tldrSummary: '',
    contentHtml: '<p></p>',
    faqs: [],
  };

  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  const hasMarkdownHeadings = /^#{1,4}\s+/m.test(normalized);
  const richHtmlInput = String(rawHtml || '').trim();
  const hasRichStructure =
    richHtmlInput.length > 0 &&
    /<(h[1-4]|table|ul|ol)\b/i.test(richHtmlInput) &&
    !hasMarkdownHeadings;

  if (!normalized && !hasRichStructure) {
    return emptyResult;
  }

  // Nếu dán từ Google Docs / Word hoặc bôi đen copy trực tiếp từ ChatGPT/Gemini giữ rich HTML
  if (hasRichStructure) {
    let cleanedHtml = extractCleanHtmlFromWordOrDocs(richHtmlInput);
    // Chuyển blockquote "Góc chuyên gia" / "Mẹo hay" từ rich HTML sang hộp nổi bật KTN
    cleanedHtml = cleanedHtml.replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
      const checkTxt = stripHtmlToPlainText(inner);
      if (/^(?:Góc chuyên gia|Nhận định chuyên gia|Lời khuyên chuyên gia)/i.test(checkTxt)) {
        return `<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert">${inner}</div>`;
      }
      if (/^(?:Mẹo hay|Mẹo nhỏ|Lưu ý quan trọng|Lưu ý\s*[:：])/i.test(checkTxt)) {
        return `<div data-ktn-callout="tip" class="ktn-callout ktn-callout-tip">${inner}</div>`;
      }
      return `<blockquote>${inner}</blockquote>`;
    });

    // Bỏ lời chào mở đầu của AI nếu đứng đầu cleanedHtml
    cleanedHtml = cleanedHtml
      .replace(/^(?:\s*<p>([\s\S]*?)<\/p>)+/i, (fullPBlock) => {
        const kept = (fullPBlock.match(/<p>[\s\S]*?<\/p>/gi) || []).filter(
          (p) => !AI_CHATTER_LINE_RE.test(stripHtmlToPlainText(p))
        );
        return kept.join('');
      })
      .trim();

    let title = '';
    const firstH2 = cleanedHtml.match(/^<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    if (firstH2) {
      const h2Text = stripLeadingDecorEmoji(stripHtmlToPlainText(firstH2[1])) || stripHtmlToPlainText(firstH2[1]);
      if (h2Text.length >= 10 && h2Text.length <= 130) {
        title = h2Text;
        cleanedHtml = cleanedHtml.slice(firstH2[0].length).trim();
      }
    }

    const textParsed = normalized
      ? parseSmartPastedArticle(normalized)
      : emptyResult;

    // Loại các <p> dòng thông số KTN (Từ khóa chính, Tiêu đề Google, Mô tả Google, Thẻ chủ đề, Tóm tắt nhanh) ở phần đầu
    cleanedHtml = cleanedHtml.replace(
      /<p>(?:\s|&nbsp;)*(?:<strong>)?(?:Từ khóa chính|Tiêu đề bài viết|Tiêu đề Google|Tiêu đề SEO|SEO Title|Mô tả Google|Mô tả ngắn|Meta description|Mô tả SEO|Thẻ chủ đề|Từ khóa phụ|Tags|Mô tả ảnh bìa|Alt ảnh bìa|Tóm tắt nhanh|Trả lời nhanh)(?:<\/strong>)?\s*[:：][\s\S]*?<\/p>/gi,
      ''
    );

    // Loại bỏ lời mời thừa của AI ở cuối rich HTML
    let trimmedPrev = '';
    while (trimmedPrev !== cleanedHtml) {
      trimmedPrev = cleanedHtml;
      cleanedHtml = cleanedHtml
        .replace(/(?:<hr\s*\/?>\s*)*<p>((?:(?!<\/?p\b)[\s\S])*?)<\/p>\s*$/i, (m, inner) => {
          const txt = stripHtmlToPlainText(inner);
          return !txt || AI_OUTRO_LINE_RE.test(txt) ? '' : m;
        })
        .replace(/<hr\s*\/?>\s*$/i, '')
        .trim();
    }

    // Nếu đã tách được FAQ sang khung riêng thì bỏ mục FAQ trùng trong thân bài (giữ nguyên phần Kết bài sau FAQ nếu có)
    if (textParsed.faqs.length > 0) {
      const faqHeaderPattern = /<(h2|h3)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let matchFaq: RegExpExecArray | null;
      while ((matchFaq = faqHeaderPattern.exec(cleanedHtml)) !== null) {
        if (isFaqHeadingLine(stripHtmlToPlainText(matchFaq[2]))) {
          const beforeFaq = cleanedHtml.slice(0, matchFaq.index).trim();
          const afterFaqHeading = cleanedHtml.slice(matchFaq.index + matchFaq[0].length);
          const nextMajorMatch = afterFaqHeading.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
          const trailingHtml =
            nextMajorMatch && nextMajorMatch.index !== undefined
              ? afterFaqHeading.slice(nextMajorMatch.index).trim()
              : '';
          cleanedHtml = trailingHtml ? `${beforeFaq}${trailingHtml}` : beforeFaq;
          break;
        }
      }
    }

    return {
      ...textParsed,
      title: textParsed.title || title,
      contentHtml: cleanedHtml || textParsed.contentHtml,
    };
  }

  let lines = normalized.split('\n');

  // Bỏ tối đa 3 dòng lời chào thừa của ChatGPT/Gemini đứng trước dấu # hoặc Tiêu đề:
  while (lines.length > 1) {
    const firstNonEmpty = lines.findIndex((l) => l.trim().length > 0);
    if (firstNonEmpty === -1) break;
    const candidate = lines[firstNonEmpty].trim();
    if (
      AI_CHATTER_LINE_RE.test(candidate) &&
      firstNonEmpty < 3 &&
      lines
        .slice(firstNonEmpty + 1)
        .some((l) =>
          /^(?:#\s+|Tiêu đề(?:\s+bài viết|\s+Google|\s+SEO)?\s*[:：]|Từ khóa chính\s*[:：])/i.test(
            l.trim()
          )
        )
    ) {
      lines = lines.slice(firstNonEmpty + 1);
      continue;
    }
    break;
  }

  let title = '';
  let seoTitle = '';
  let seoDescription = '';
  let focusKeyword = '';
  let tags: string[] = [];
  let coverImageAlt = '';
  let tldrSummary = '';

  // Lấy tiêu đề nếu dòng đầu là # ... hoặc "Tiêu đề:" hoặc dòng ngắn đứng riêng
  const firstIdx = lines.findIndex((l) => l.trim().length > 0);
  if (firstIdx !== -1) {
    const firstLine = lines[firstIdx].trim();
    const h1Match = firstLine.match(/^#\s+(.+)$/);
    if (h1Match) {
      title = stripLeadingDecorEmoji(cleanMetaValue(h1Match[1])) || cleanMetaValue(h1Match[1]);
      lines = lines.slice(firstIdx + 1);
    } else if (/^(?:[-*•]\s*)?(?:\*\*)?Tiêu đề(?:\s+bài viết)?(?:\*\*)?\s*[:：]\s*(.+)$/i.test(firstLine)) {
      const rawTitle = cleanMetaValue(
        firstLine.replace(/^(?:[-*•]\s*)?(?:\*\*)?Tiêu đề(?:\s+bài viết)?(?:\*\*)?\s*[:：]\s*/i, '')
      );
      title = stripLeadingDecorEmoji(rawTitle) || rawTitle;
      lines = lines.slice(firstIdx + 1);
    } else if (
      firstLine.length >= 12 &&
      firstLine.length <= 120 &&
      !/^[-*•\d>|#]/.test(firstLine) &&
      !AI_CHATTER_LINE_RE.test(firstLine) &&
      !/^(?:Từ khóa|Tiêu đề|Mô tả|Thẻ|Tags|Tóm tắt)/i.test(firstLine) &&
      ((lines[firstIdx + 1] || '').trim() === '' ||
        /^(?:[-*•]\s*)?(?:\*\*)?(?:Từ khóa|Tiêu đề|Mô tả|Thẻ|Tags|Tóm tắt)/i.test(
          (lines[firstIdx + 1] || '').trim()
        ))
    ) {
      const rawTitle = cleanMetaValue(firstLine);
      title = stripLeadingDecorEmoji(rawTitle) || rawTitle;
      lines = lines.slice(firstIdx + 1);
    }
  }

  // Quét các dòng metadata ở đầu bài (trước heading ## đầu tiên hoặc tối đa 22 dòng đầu)
  const remainingAfterMeta: string[] = [];
  let passedMetaZone = false;
  let scanningMetaCount = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawL = lines[idx];
    const t = rawL.trim();

    if (!passedMetaZone) {
      scanningMetaCount += 1;
      if (scanningMetaCount > 24 || /^#{2,4}\s+/.test(t)) {
        // Riêng ## Tóm tắt nhanh vẫn tách như TL;DR
        if (/^#{2,4}\s+(?:Tóm tắt nhanh|Tóm tắt|Trả lời nhanh)\s*[:：]?$/i.test(t)) {
          const collected: string[] = [];
          let j = idx + 1;
          while (
            j < lines.length &&
            lines[j].trim() &&
            !/^#{1,5}\s+/.test(lines[j].trim()) &&
            !/^(?:---|\*\*\*)\s*$/.test(lines[j].trim())
          ) {
            collected.push(cleanMetaValue(lines[j].trim().replace(/^[-*•]\s+/, '')));
            j += 1;
          }
          if (collected.length > 0 && !tldrSummary) {
            tldrSummary = collected.join(' ').slice(0, 500);
            idx = j - 1;
            continue;
          }
        }
        passedMetaZone = true;
        remainingAfterMeta.push(rawL);
        continue;
      }

      if (!t || /^(?:---|\*\*\*)\s*$/.test(t)) {
        if (remainingAfterMeta.length > 0) remainingAfterMeta.push(rawL);
        continue;
      }

      const strippedBullet = t.replace(/^[-*•]\s+/, '').trim();
      const kwM = strippedBullet.match(/^(?:\*\*)?Từ khóa chính(?:\*\*)?\s*[:：]\s*(.+)$/i);
      const seoTitleM = strippedBullet.match(
        /^(?:\*\*)?(?:Tiêu đề Google|Tiêu đề SEO|SEO Title)(?:\*\*)?\s*[:：]\s*(.+)$/i
      );
      const seoDescM = strippedBullet.match(
        /^(?:\*\*)?(?:Mô tả Google|Mô tả ngắn|Meta description|Mô tả SEO)(?:\*\*)?\s*[:：]\s*(.+)$/i
      );
      const tagsM = strippedBullet.match(
        /^(?:\*\*)?(?:Thẻ chủ đề|Từ khóa phụ|Tags)(?:\*\*)?\s*[:：]\s*(.+)$/i
      );
      const altM = strippedBullet.match(
        /^(?:\*\*)?(?:Mô tả ảnh bìa|Alt ảnh bìa)(?:\*\*)?\s*[:：]\s*(.+)$/i
      );
      const tldrM = strippedBullet.match(
        /^(?:#{1,3}\s*)?(?:\*\*)?(?:Tóm tắt nhanh|Tóm tắt|Trả lời nhanh)(?:\*\*)?\s*[:：]\s*(.*)$/i
      );

      if (kwM && !focusKeyword) {
        focusKeyword = cleanMetaValue(kwM[1]).slice(0, 120);
        continue;
      }
      if (seoTitleM && !seoTitle) {
        seoTitle = cleanMetaValue(seoTitleM[1]).slice(0, 120);
        continue;
      }
      if (seoDescM && !seoDescription) {
        seoDescription = cleanMetaValue(seoDescM[1]).slice(0, 220);
        continue;
      }
      if (tagsM && tags.length === 0) {
        tags = cleanMetaValue(tagsM[1])
          .split(/[,;|]/)
          .map((item) => item.trim().replace(/^#/, ''))
          .filter(Boolean)
          .slice(0, 8);
        continue;
      }
      if (altM && !coverImageAlt) {
        coverImageAlt = cleanMetaValue(altM[1]).slice(0, 200);
        continue;
      }
      if (tldrM && !tldrSummary) {
        const collected: string[] = [];
        const inlineRest = cleanMetaValue(tldrM[1]);
        if (inlineRest) collected.push(inlineRest);
        let j = idx + 1;
        while (
          j < lines.length &&
          lines[j].trim() &&
          !/^#{1,5}\s+/.test(lines[j].trim()) &&
          !/^(?:---|\*\*\*)\s*$/.test(lines[j].trim()) &&
          !/^(?:\*\*)?(?:Từ khóa|Tiêu đề|Mô tả|Thẻ|Tags)/i.test(lines[j].trim()) &&
          !isFaqHeadingLine(lines[j].trim()) &&
          (!inlineRest || /^[-*•]\s+/.test(lines[j].trim()))
        ) {
          collected.push(cleanMetaValue(lines[j].trim().replace(/^[-*•]\s+/, '')));
          j += 1;
        }
        tldrSummary = collected.join(' ').slice(0, 500);
        idx = j - 1;
        continue;
      }

      // Gặp dòng đoạn văn bình thường đầu tiên thì kết thúc vùng metadata
      passedMetaZone = true;
    }

    remainingAfterMeta.push(rawL);
  }

  lines = stripTrailingAiOutros(remainingAfterMeta);

  // Tách Tóm tắt nhanh nếu nó nằm sâu hơn trong bài (dạng Tóm tắt nhanh: ...)
  if (!tldrSummary) {
    const tldrIdx = lines.findIndex((l) =>
      /^(?:#{1,3}\s*)?(?:\*\*)?(?:Tóm tắt nhanh|Tóm tắt|Trả lời nhanh)\s*[:：]/i.test(l.trim())
    );
    if (tldrIdx !== -1) {
      const firstPart = cleanMetaValue(
        lines[tldrIdx]
          .trim()
          .replace(/^(?:#{1,3}\s*)?(?:\*\*)?(?:Tóm tắt nhanh|Tóm tắt|Trả lời nhanh)\s*[:：]\s*/i, '')
      );
      const collected: string[] = firstPart ? [firstPart] : [];
      let endIdx = tldrIdx + 1;
      while (
        endIdx < lines.length &&
        lines[endIdx].trim() &&
        !/^#{1,5}\s+/.test(lines[endIdx].trim())
      ) {
        collected.push(cleanMetaValue(lines[endIdx].trim().replace(/^[-*•]\s+/, '')));
        endIdx += 1;
      }
      tldrSummary = collected.join(' ').slice(0, 500);
      lines.splice(tldrIdx, endIdx - tldrIdx);
    }
  }

  // Tách mục Câu hỏi thường gặp / FAQ nhưng BẢO TOÀN phần Kết bài đứng sau FAQ
  const faqs: KtnBlogFaqItem[] = [];
  const faqHeadingIdx = lines.findIndex((l) => isFaqHeadingLine(l));
  let bodyLines = lines;

  if (faqHeadingIdx !== -1) {
    const faqSectionLines = lines.slice(faqHeadingIdx + 1);
    bodyLines = lines.slice(0, faqHeadingIdx);
    const trailingAfterFaq: string[] = [];

    let currentQ = '';
    let currentA: string[] = [];
    const flushFaq = () => {
      if (currentQ && currentA.length > 0) {
        faqs.push({
          question: cleanMetaValue(currentQ),
          answer: cleanMetaValue(currentA.join(' ')),
        });
      }
      currentQ = '';
      currentA = [];
    };

    for (let k = 0; k < faqSectionLines.length; k += 1) {
      const rawL = faqSectionLines[k];
      const t = rawL.trim();
      if (!t) continue;

      // Nếu gặp heading mới (Kết bài / Tổng kết / Lời khuyên...) hoặc dấu --- sau khi đã thu FAQ -> phần còn lại là Kết bài
      const noEmojiHeading = stripLeadingDecorEmoji(t.replace(/^(#{1,4}\s+)/, ''));
      const isNextMajorHeading =
        (/^#{1,4}\s+/.test(t) || /^(?:---|\*\*\*)\s*$/.test(t)) &&
        !/^(?:\d+\.\s*)?(?:\*\*)?(?:Câu hỏi|Hỏi)/i.test(noEmojiHeading) &&
        (faqs.length > 0 || currentQ);
      if (isNextMajorHeading) {
        flushFaq();
        for (let m = k; m < faqSectionLines.length; m += 1) {
          if (!/^(?:---|\*\*\*)\s*$/.test(faqSectionLines[m].trim())) {
            trailingAfterFaq.push(faqSectionLines[m]);
          }
        }
        break;
      }

      const normalizedQLine = t
        .replace(/^#{1,4}\s*/, '')
        .replace(/\*\*/g, '')
        .replace(/^(?:[-•]\s*|\*\s+)/, '')
        .replace(/^\d+\.\s*/, '')
        .trim();

      const explicitQ = normalizedQLine.match(/^(?:Câu\s*\d+\s*[:：]|Hỏi\s*[:：]|Q\s*[:：])\s*(.+)$/i);
      const endsWithQuestion =
        normalizedQLine.endsWith('?') &&
        !/^(?:Trả lời|Đáp|A)\s*[:：]/i.test(normalizedQLine);

      if (explicitQ || endsWithQuestion) {
        flushFaq();
        currentQ = (explicitQ ? explicitQ[1] : normalizedQLine).trim();
      } else if (currentQ) {
        const cleanedA = t
          .replace(/^[-*•]\s*/, '')
          .replace(/^(?:\*\*)?(?:Trả lời|Đáp|A)\s*[:：]\s*(?:\*\*)?/i, '')
          .trim();
        if (cleanedA) currentA.push(cleanedA);
      } else {
        trailingAfterFaq.push(rawL);
      }
    }
    flushFaq();

    if (trailingAfterFaq.length > 0) {
      bodyLines = [...bodyLines, '', ...trailingAfterFaq];
    }
  }

  const bodyText = bodyLines.join('\n').trim();
  const converted = convertMarkdownToSafeHtml(bodyText);
  const contentHtml =
    converted ||
    bodyLines
      .map((l) => l.trim())
      .filter(Boolean)
      .map((p) => `<p>${escapeTxt(p)}</p>`)
      .join('') ||
    '<p></p>';

  return {
    title,
    seoTitle,
    seoDescription,
    focusKeyword,
    tags,
    coverImageAlt,
    tldrSummary,
    contentHtml,
    faqs: faqs.slice(0, 10),
  };
}
