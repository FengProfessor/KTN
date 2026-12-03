export type FlashcardLevelId = 'lo1' | 'lo2' | 'lo3' | 'lo4' | 'lo5' | 'lo6' | 'lo7';

export interface FlashcardItem {
  id: number;
  key: string;
  level: FlashcardLevelId;
  word: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
  category: string;
  lesson: string;
  example?: string;
  examplePinyin?: string;
  exampleVi?: string;
  hanziChars: string[];
  audioFile?: string;
  audioApproved: boolean;
  frontImg?: string;
  backImg?: string;
  thumbImg?: string;
  preferTextCard?: boolean;
}

export interface FlashcardLevelMeta {
  id: FlashcardLevelId;
  order: number;
  labelVi: string;
  labelEn: string;
  count: number;
}
