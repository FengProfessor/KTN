export type SbtQuestionType =
  | 'listen_image_mcq'
  | 'listen_mcq'
  | 'listen_image_match'
  | 'read_image_match'
  | 'read_sentence_match'
  | 'read_fill_blank'
  | 'read_mcq'
  | 'read_passage_mcq'
  | 'write_radical_combine'
  | 'write_pinyin_hanzi';

export interface SbtOption {
  key: string;
  labelZh?: string;
  pinyin?: string;
  vietsub?: string;
  imageUrl?: string;
}

export interface SbtQuestion {
  id: string;
  num: number | string;
  type: SbtQuestionType;
  pageNum: number;
  promptZh?: string;
  promptPinyin?: string;
  promptVi?: string;
  questionZh?: string;
  questionPinyin?: string;
  questionVi?: string;
  blankBeforeZh?: string;
  blankPinyin?: string;
  blankAfterZh?: string;
  radicalHint?: string;
  audioSlice?: {
    trackMatch: string;
    startSec: number;
    endSec: number;
  };
  transcriptZh?: string;
  transcriptPinyin?: string;
  transcriptVi?: string;
  options?: SbtOption[];
  acceptedAnswers: string[];
  hintVi: string;
  explanationVi: string;
}

export interface SbtSection {
  id: string;
  skill: 'listening' | 'reading' | 'writing';
  badge: string;
  titleVi: string;
  titleZh: string;
  pageRange: string;
  audioTrackMatch?: string;
  guideVi: string;
  example?: {
    promptZh: string;
    promptPinyin?: string;
    promptVi: string;
    answerLabel: string;
  };
  sharedBank?: SbtOption[];
  questions: SbtQuestion[];
}

export interface SbtInteractiveWorksheet {
  key: string;
  courseId: string;
  lessonNum: number;
  titleZh: string;
  titleVi: string;
  subtitleVi: string;
  sections: SbtSection[];
}
