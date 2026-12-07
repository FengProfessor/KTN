export interface PdfRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfSectionAudioPin {
  id: string;
  label: string;
  align?: 'left' | 'center';
  pos: PdfPoint;
  trackMatch: string;
  startSec: number;
  endSec?: number;
}

export interface PdfPracticeItemPin {
  id: string;
  numLabel: string;
  playPos: PdfPoint;
  infoPos: PdfPoint;
  trackMatch: string;
  startSec: number;
  endSec: number;
  titleVi: string;
  guideVi: string;
  vietsubNotes: string[];
}

export interface PdfQuestionOverlay {
  questionId: string;
  playPos?: PdfPoint;
  infoPos?: PdfPoint;
  kind: 'image_zones' | 'text_zones' | 'square_box' | 'blank_pick' | 'blank_input';
  zones?: Array<{ key: string; rect: PdfRect }>;
  boxRect?: PdfRect;
  pickChoices?: string[];
  placeholder?: string;
  isOverPrintedText?: boolean;
}

export interface PdfAudioLineCue {
  id: string;
  trackMatch: string;
  startSec: number;
  endSec: number;
  rect: PdfRect;
  speaker?: string;
  textZh: string;
  pinyin?: string;
  textVi?: string;
  style?: 'underline' | 'bubble' | 'question';
}

export interface PdfOverlayPage {
  pdfPage: number;
  printedPage: number;
  skill: 'listening' | 'reading' | 'writing';
  sectionBadge: string;
  sectionGuideVi: string;
  cropY?: { top: number; bottom: number };
  inlineAction?: 'photo_writing' | 'voice_reading';
  sectionAudioPins?: PdfSectionAudioPin[];
  practicePins?: PdfPracticeItemPin[];
  lineCues?: PdfAudioLineCue[];
  questionOverlays: PdfQuestionOverlay[];
}

export interface HskPdfOverlayConfig {
  key: string;
  courseId: string;
  lessonNum: number;
  documentMode?: 'sbt' | 'sgk';
  titleVi: string;
  pages: PdfOverlayPage[];
}
