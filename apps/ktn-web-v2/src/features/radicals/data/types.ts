export type RadicalWorldId =
  | 'people'
  | 'nature'
  | 'animals'
  | 'home'
  | 'actions'
  | 'symbols';

export type RadicalPosition = 'left' | 'right' | 'top' | 'bottom' | 'enclosure';

export interface RadicalWorldMeta {
  id: RadicalWorldId;
  labelVi: string;
  labelEn: string;
  emoji: string;
  gradientClass: string;
  badgeClass: string;
  borderClass: string;
  descriptionVi: string;
  descriptionEn: string;
}

export interface RadicalExample {
  word: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
}

export interface RadicalPositionExample {
  char: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
}

export interface RadicalConfusable {
  otherId: string;
  otherChar: string;
  tipVi: string;
  tipEn: string;
}

export interface RadicalItem {
  id: string;
  order: number;
  /** Canonical Kangxi radical index (1..214) */
  kangxiNumber?: number;
  /** True for the 60 core pictograph radicals curated for beginners */
  isCore60?: boolean;
  char: string;
  /** Fallback Hanzi used for HanziWriter stroke animation when canonical Kangxi radical lacks CDN stroke JSON */
  writeChar?: string;
  variants: string[];
  pinyin: string;
  sinoVi: string;
  meaningVi: string;
  meaningEn: string;
  world: RadicalWorldId;
  strokes: number;
  positions: RadicalPosition[];
  positionExamples: Partial<Record<RadicalPosition, RadicalPositionExample>>;
  pictographStoryVi: string;
  pictographStoryEn: string;
  variantNoteVi?: string;
  variantNoteEn?: string;
  examples: RadicalExample[];
  confusable?: RadicalConfusable;
  accentColor: string;
}

export interface AlchemyFormula {
  id: string;
  ingredients: [string, string];
  result: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
  storyVi: string;
  storyEn: string;
  visualEq: string;
}

export interface TripleAlchemyFormula {
  id: string;
  ingredients: [string, string, string];
  result: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
  storyVi: string;
  storyEn: string;
  visualEq: string;
}

export type DetectiveMode = 'meaning' | 'assemble' | 'confusable';
