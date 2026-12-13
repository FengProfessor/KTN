import {
  NATIVE_PINYIN_SYLLABLE_SET,
  NATIVE_RADICAL_SYLLABLE_MAP,
  NATIVE_WORD_AUDIO_SET,
} from './nativeAudioManifest';

const TONE_MAP: Record<string, [string, number]> = {
  ā: ['a', 1], á: ['a', 2], ǎ: ['a', 3], à: ['a', 4],
  ē: ['e', 1], é: ['e', 2], ě: ['e', 3], è: ['e', 4],
  ī: ['i', 1], í: ['i', 2], ǐ: ['i', 3], ì: ['i', 4],
  ō: ['o', 1], ó: ['o', 2], ǒ: ['o', 3], ò: ['o', 4],
  ū: ['u', 1], ú: ['u', 2], ǔ: ['u', 3], ù: ['u', 4],
  ǖ: ['v', 1], ǘ: ['v', 2], ǚ: ['v', 3], ǜ: ['v', 4],
  ü: ['v', 0],
};

export function resolveNativeAssetBase(): string {
  if (typeof window !== 'undefined') {
    const winBase = (window as unknown as { __KTN_FLASHCARD_ASSET_BASE__?: string })
      .__KTN_FLASHCARD_ASSET_BASE__;
    if (
      typeof winBase === 'string' &&
      winBase.trim().length > 0 &&
      !winBase.includes('github.io')
    ) {
      return winBase.trim().replace(/\/+$/, '');
    }
  }
  return '/flashcards';
}

export function cleanChineseSpeechText(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[？?！!。.,，、；;：“”"'‘’（）()【】\[\]\s]+/g, '');
}

export function normalizePinyinToSyllableKey(rawPinyin: string): string {
  const cleaned = String(rawPinyin || '')
    .trim()
    .toLowerCase()
    .split(/[\/,;]+/)[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/['’\s-]+/g, '')
    .trim();
  if (!cleaned) return '';

  let tone = 0;
  let base = '';
  for (const ch of cleaned) {
    if (TONE_MAP[ch]) {
      const [ascii, t] = TONE_MAP[ch];
      base += ascii;
      if (t > 0) tone = t;
    } else if (/[a-z]/.test(ch)) {
      base += ch === 'v' ? 'v' : ch;
    } else if (/[1-5]/.test(ch)) {
      tone = Number(ch);
    }
  }
  base = base.replace(/^_+/, '');
  if (!base) return '';

  const tonesToTry = tone > 0 ? [String(tone)] : ['5', '1', '4', '2', '3'];
  for (const t of tonesToTry) {
    const candidates = [
      `${base}${t}`,
      ...(base.includes('v') ? [`${base.replace(/v/g, 'u')}${t}`] : []),
    ];
    for (const c of candidates) {
      if (NATIVE_PINYIN_SYLLABLE_SET.has(c)) return c;
    }
  }
  return '';
}

export function resolveNativeChineseAudioUrl(
  text: string,
  options?: {
    pinyin?: string;
    explicitAudioFile?: string;
    audioApproved?: boolean;
  }
): string | null {
  const base = resolveNativeAssetBase();

  if (options?.audioApproved && options?.explicitAudioFile) {
    const cleanRel = options.explicitAudioFile.replace(/^\/+/, '');
    return `${base}/${cleanRel}`;
  }

  const trimmed = String(text || '').trim();
  const clean = cleanChineseSpeechText(trimmed);

  const wordCandidate = NATIVE_WORD_AUDIO_SET.has(trimmed)
    ? trimmed
    : clean && NATIVE_WORD_AUDIO_SET.has(clean)
      ? clean
      : '';
  if (wordCandidate) {
    return `${base}/assets/audio/cmn-${wordCandidate}.mp3`;
  }

  const radRel = NATIVE_RADICAL_SYLLABLE_MAP[trimmed] || NATIVE_RADICAL_SYLLABLE_MAP[clean];
  if (radRel) {
    return `${base}/assets/audio/${radRel}`;
  }

  if (options?.pinyin) {
    const sylKey = normalizePinyinToSyllableKey(options.pinyin);
    if (sylKey) {
      return `${base}/assets/audio/syllabs/cmn-${sylKey}.mp3`;
    }
  }

  return null;
}
