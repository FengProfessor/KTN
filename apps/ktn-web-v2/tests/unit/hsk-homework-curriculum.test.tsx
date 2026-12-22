import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import {
  HSK1_COURSE_ID,
  HSK2_COURSE_ID,
  HSK3_COURSE_ID,
  HSK1_SBT_CURRICULUM,
  HSK2_SBT_CURRICULUM,
  HSK3_SBT_CURRICULUM,
  buildStandardHskHomeworkAssignment,
  formatHsk1SbtAudioLabel,
  getHskLessonMeta,
  toHskSbtPdfPage,
// @ts-ignore Root ESM module
} from '../../../../hsk-homework-curriculum.mjs';
import crypto from 'node:crypto';
// @ts-ignore Local worker harness
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { HomeworkPanel, canRenderCardMode } from '@/features/learning/components/HomeworkPanel';
import { InteractivePdfOverlayWorkbook } from '@/features/learning/components/InteractivePdfOverlayWorkbook';
import { getWorkbookRolloutFlags } from '@/features/learning/config/workbookRolloutConfig';
import {
  PDF_RANGE_CHUNK_SIZE,
  clearPdfDocumentCache,
  getCachedPdfDocument,
  getCachedPdfDocumentCount,
  loadCachedPdfDocument,
  type PdfJsDocument,
} from '@/features/learning/lib/pdfCanvasEngine';
import {
  HSK_ALL_BUNDLE_KEYS,
  HSK_MOCK_BUNDLE_KEYS,
  HSK3_BUNDLE_KEYS,
  HSK3_SGK_BUNDLE_KEYS,
  hasHskLessonBundle,
  hasHskMockBundle,
  hasHskSgkBundle,
  loadHskLessonBundle,
  loadHskMockBundle,
  loadHskSgkBundle,
} from '@/features/learning/data/hskLessonBundles';
import { useUiStore } from '@/stores/useUiStore';

describe('HSK 1 & HSK 2 SBT Homework Curriculum + HomeworkPanel Bridge', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: true, toasts: [] });
  });

  it('covers all 15 lessons of HSK 1 matching official SBT pages & Lesson 15 mock exam', () => {
    expect(HSK1_SBT_CURRICULUM).toHaveLength(15);

    const l1 = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 1);
    expect(l1.assigned).toBe(true);
    expect(l1.relatedPages).toContain('04');
    expect(l1.structuredTasks).toHaveLength(1);
    expect(l1.structuredTasks[0].audioFileHint).toContain('File 1');

    const l4 = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 4);
    expect(l4.title).toContain('我有两个孩子');
    expect(l4.relatedPages).toContain('15–21');
    expect(l4.structuredTasks.map((t: any) => t.pages)).toEqual(['15', '16–18', '19–21']);

    const l8 = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 8);
    expect(l8.structuredTasks.map((t: any) => t.skill)).toEqual(['writing', 'listening', 'reading']);
    expect(l8.structuredTasks[0].pages).toBe('50');

    const l15 = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 15);
    expect(l15.mockExam).toBeTruthy();
    expect(l15.mockExam.startPage).toBe('122');
    expect(l15.mockExam.pdfStartPage).toBe(134);
    expect(l15.mockExam.audioFileHint).toBe('模拟测试');
    expect(l15.structuredTasks.map((t: any) => t.pages)).toEqual(['113', '114–116', '117–119']);
    expect(toHskSbtPdfPage(HSK1_COURSE_ID, 15)).toBe(25);
    expect(toHskSbtPdfPage(HSK1_COURSE_ID, 113)).toBe(125);
    expect(toHskSbtPdfPage(HSK2_COURSE_ID, 3)).toBe(13);
    expect(toHskSbtPdfPage(HSK2_COURSE_ID, 152)).toBe(162);
  });

  it('covers all 15 lessons of HSK 2 matching official SBT pages, fixes File 15 typo, and includes Lesson 15 mock exam', () => {
    expect(HSK2_SBT_CURRICULUM).toHaveLength(15);

    const l1 = buildStandardHskHomeworkAssignment(HSK2_COURSE_ID, 1);
    expect(l1.title).toContain('她请我们吃了北京烤鸭');
    expect(l1.structuredTasks.map((t: any) => t.pages)).toEqual(['03–05', '06–09', '10']);
    expect(l1.structuredTasks[0].audioFileHint).toBe('File 1');

    const l15 = buildStandardHskHomeworkAssignment(HSK2_COURSE_ID, 15);
    expect(l15.title).toContain('我想再去一次中国');
    expect(l15.structuredTasks.map((t: any) => t.pages)).toEqual(['143–145', '146–149', '150']);
    // Corrects the printed typo ("file 14") while explicitly noting it for learners
    expect(l15.structuredTasks[0].audioFileHint).toContain('File 15');
    expect(l15.mockExam).toBeTruthy();
    expect(l15.mockExam.startPage).toBe('152');
    expect(l15.mockExam.audioFileHint).toBe('模拟测试');
  });

  it('ignores empty legacy custom overrides while honoring explicit teacher instructions', () => {
    const emptyOverride = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 4, {
      instructions: '',
      title: '   ',
      assigned: true,
    });
    expect(emptyOverride.instructions).toContain('File 1');
    expect(emptyOverride.title).toContain('我有两个孩子');

    const realOverride = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 4, {
      instructions: 'Bài 4 (Đã cập nhật): Nghe đoạn hội thoại Bài 4.',
      assigned: true,
    });
    expect(realOverride.instructions).toBe('Bài 4 (Đã cập nhật): Nghe đoạn hội thoại Bài 4.');
    expect(realOverride.structuredTasks).toHaveLength(3);
  });

  it('formats HSK 1 SBT audio labels clearly as File 1 / File 2 / Mock Test', () => {
    expect(formatHsk1SbtAudioLabel(4, '听读练.mp3')).toContain('File 1');
    expect(formatHsk1SbtAudioLabel(4, '模拟测练.mp3')).toContain('File 2');
    expect(formatHsk1SbtAudioLabel(15, '模拟测试.mp3')).toContain('模拟测试');
    expect(getHskLessonMeta(HSK2_COURSE_ID, 1)?.titleZh).toBe('她请我们吃了北京烤鸭');
  });

  it('renders HomeworkPanel 1-touch SBT workspace, inline audio player, expandable study guide, and contextual Ask-in-Forum prefill', async () => {
    const askSpy = vi.fn();
    const l15Hw = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 15);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK1_COURSE_ID}
            lessonNum={15}
            lessonTitle="Bài 15: 大兴机场见 — Hẹn gặp ở sân bay Đại Hưng!"
            classCode="HSK1-30"
            homeworkAssignment={l15Hw}
            audioTracks={[
              { id: 't1', name: 'File 2 · Mô phỏng', filename: '模拟测练.mp3', category: 'mp3_sbt', url: '/api/ktn/media/audio/mock-1' },
              { id: 't2', name: 'Đề mô phỏng HSK 1', filename: '模拟测试.mp3', category: 'mp3_sbt', url: '/api/ktn/media/audio/mock-2' },
            ]}
            existingSubmission={null}
            isSubmitting={false}
            onAskInForum={askSpy}
            onSubmitHomework={async () => {}}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const pdfSwitchBtn = await screen.findByTestId('switch-to-pdf-btn');
    fireEvent.click(pdfSwitchBtn);

    expect(screen.getByTestId('inline-sbt-workspace')).toBeTruthy();
    expect(screen.getByTestId('inline-sbt-audio-bar')).toBeTruthy();
    expect(screen.getByTestId('inline-audio-play-btn')).toBeTruthy();
    expect(screen.getByTestId('homework-sbt-tasks-list')).toBeTruthy();
    expect(screen.getByTestId('homework-sbt-task-1')).toBeTruthy();
    expect(screen.getByTestId('homework-sbt-task-2')).toBeTruthy();
    expect(screen.getByTestId('homework-sbt-task-3')).toBeTruthy();
    expect(screen.getByTestId('homework-mock-exam-card')).toBeTruthy();
    expect(screen.getByTestId('homework-mock-exam-card').textContent).toContain('122');

    // Expand detailed step-by-step guide
    expect(screen.queryByTestId('homework-study-guide-body')).toBeNull();
    fireEvent.click(screen.getByTestId('homework-study-guide-toggle'));
    expect(screen.getByTestId('homework-study-guide-body')).toBeTruthy();

    // 1-touch click Step 2 switches page context & single Ask button updates to page 114
    fireEvent.click(screen.getByTestId('homework-sbt-task-2'));
    fireEvent.click(screen.getByTestId('homework-ask-forum-btn'));
    expect(askSpy).toHaveBeenCalledTimes(1);
    expect(askSpy.mock.calls[0][0].title).toContain('Bài 15');
    expect(askSpy.mock.calls[0][0].title).toContain('Trang 114');
  });

  it('provides full digitized scrolling worksheets for HSK 1 Bài 4 (28q) & HSK 2 Bài 1 (33q) with Vietsub toggle, auto-grading & PDF switch', async () => {
    const [b1, b2] = await Promise.all([
      loadHskLessonBundle(HSK1_COURSE_ID, 4),
      loadHskLessonBundle(HSK2_COURSE_ID, 1),
    ]);
    const hsk1Ws = b1?.worksheet ?? null;
    const hsk2Ws = b2?.worksheet ?? null;
    expect(hsk1Ws).toBeTruthy();
    expect(hsk2Ws).toBeTruthy();

    const q1 = hsk1Ws!.sections.flatMap((s) => s.questions);
    const q2 = hsk2Ws!.sections.flatMap((s) => s.questions);
    expect(q1).toHaveLength(28);
    expect(q2).toHaveLength(33);
    expect(q1.every((q) => q.hintVi && q.explanationVi && q.acceptedAnswers.length > 0)).toBe(true);
    expect(q2.every((q) => q.hintVi && q.explanationVi && q.acceptedAnswers.length > 0)).toBe(true);

    const submitSpy = vi.fn();
    const l4Hw = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 4);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK1_COURSE_ID}
            lessonNum={4}
            lessonTitle="Bài 4: 我有两个孩子"
            classCode="HSK1-30"
            homeworkAssignment={l4Hw}
            audioTracks={[
              { id: 'f2', name: 'File 2 · 模拟测练', filename: '模拟测练.mp3', category: 'mp3_sbt', url: '/api/ktn/media/audio/mock-f2' },
            ]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={submitSpy}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('interactive-sbt-workspace')).toBeTruthy();
    expect(screen.getByTestId('interactive-sbt-audio-bar')).toBeTruthy();
    expect(screen.getByTestId('sbt-question-1')).toBeTruthy();
    expect(screen.getByTestId('sbt-question-20')).toBeTruthy();

    // Vietsub toggle starts ON and can toggle off/on
    const vietsubBtn = screen.getByTestId('worksheet-vietsub-toggle');
    expect(vietsubBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(vietsubBtn);
    expect(vietsubBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(vietsubBtn);
    expect(vietsubBtn.getAttribute('aria-pressed')).toBe('true');

    // Answer Q1 correctly (B) and click Check Answers
    fireEvent.click(screen.getByTestId('sbt-opt-hsk1-l4-q1-B'));
    fireEvent.click(screen.getByTestId('worksheet-check-btn'));
    expect(screen.getByTestId('worksheet-summary-banner').textContent).toContain('1/28');
    expect(screen.getByTestId('sbt-feedback-1').textContent).toContain('Chính xác!');
    expect(screen.getByTestId('sbt-transcript-body-1').textContent).toContain('老师好');

    // Switch to original scanned PDF mode and back
    fireEvent.click(screen.getByTestId('switch-to-pdf-btn'));
    expect(screen.getByTestId('switch-to-worksheet-btn')).toBeTruthy();
    fireEvent.click(screen.getByTestId('switch-to-worksheet-btn'));
    expect(screen.getByTestId('interactive-sbt-workspace')).toBeTruthy();
  });

  it('defaults to scrolling PDF Overlay mode when sbtMaterial is present, opens Vietsub popover, and grades on-page answers', async () => {
    const [b1, b2] = await Promise.all([
      loadHskLessonBundle(HSK1_COURSE_ID, 4),
      loadHskLessonBundle(HSK2_COURSE_ID, 1),
    ]);
    const hsk1Ov = b1?.overlay ?? null;
    const hsk2Ov = b2?.overlay ?? null;
    expect(hsk1Ov?.pages).toHaveLength(7);
    expect(hsk1Ov?.pages[0].practicePins).toHaveLength(4);
    expect(hsk1Ov?.pages.flatMap((p) => p.questionOverlays)).toHaveLength(28);
    expect(hsk2Ov?.pages).toHaveLength(9);
    expect(hsk2Ov?.pages.flatMap((p) => p.questionOverlays)).toHaveLength(33);

    const l4Hw = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 4);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK1_COURSE_ID}
            lessonNum={4}
            lessonTitle="Bài 4: 我有两个孩子"
            classCode="HSK1-30"
            homeworkAssignment={l4Hw}
            sbtMaterial={{
              id: 'hsk1-l4-sbt',
              title: 'SBT HSK 1 Bài 4',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK1_SBT.pdf#page=25',
              canDownload: false,
            }}
            audioTracks={[
              { id: 'f1', name: 'File 1 · 听读练', filename: '听读练.mp3', category: 'mp3_sbt', url: '/api/ktn/media/audio/mock-f1' },
              { id: 'f2', name: 'File 2 · 模拟测练', filename: '模拟测练.mp3', category: 'mp3_sbt', url: '/api/ktn/media/audio/mock-f2' },
            ]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={async () => {}}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('pdf-overlay-workbook')).toBeTruthy();
    expect(screen.getByTestId('overlay-sec-audio-hsk1-l04-f1-top')).toBeTruthy();
    expect(screen.getByTestId('overlay-play-q-1')).toBeTruthy();

    // Open Vietsub margin popover for Question 1
    fireEvent.click(screen.getByTestId('overlay-info-q-1'));
    expect(screen.getByTestId('pdf-overlay-popover').textContent).toContain('Em chào cô / thầy giáo ạ');
    fireEvent.click(screen.getByTestId('pdf-overlay-popover-close'));

    // Select Q1 answer B directly on PDF overlay and check answers
    fireEvent.click(screen.getByTestId('overlay-opt-hsk1-l4-q1-B'));
    fireEvent.click(screen.getByTestId('overlay-check-only-btn'));
    expect(screen.getByTestId('overlay-summary-banner').textContent).toContain('1/28');

    // Switch to card mode cleanly
    fireEvent.click(screen.getByTestId('switch-to-card-mode-btn'));
    expect(screen.getByTestId('interactive-sbt-workspace')).toBeTruthy();
  });

  it('validates 1px metrology bounds across overlay pages and strictly monotonic non-overlapping audio slices', async () => {
    const checkPct = (v: number) => expect(Number.isFinite(v) && v >= 0 && v <= 100).toBe(true);
    const checkRect = (r: { x: number; y: number; w: number; h: number }) => {
      checkPct(r.x);
      checkPct(r.y);
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
      expect(r.x + r.w).toBeLessThanOrEqual(100);
      expect(r.y + r.h).toBeLessThanOrEqual(100);
    };

    for (const [cid, lesson] of [
      [HSK1_COURSE_ID, 4],
      [HSK2_COURSE_ID, 1],
    ] as const) {
      const bundle = await loadHskLessonBundle(cid, lesson);
      expect(bundle).toBeTruthy();
      const ov = bundle!.overlay;
      const ws = bundle!.worksheet;

      for (const pg of ov.pages) {
        for (const sp of pg.sectionAudioPins || []) {
          checkPct(sp.pos.x);
          checkPct(sp.pos.y);
          expect(sp.startSec).toBeGreaterThanOrEqual(0);
          if (sp.endSec !== undefined) expect(sp.endSec).toBeGreaterThan(sp.startSec);
        }
        const practicePins = pg.practicePins || [];
        for (let i = 0; i < practicePins.length; i++) {
          const pp = practicePins[i];
          checkPct(pp.playPos.x);
          checkPct(pp.playPos.y);
          checkPct(pp.infoPos.x);
          checkPct(pp.infoPos.y);
          expect(pp.endSec).toBeGreaterThan(pp.startSec);
          if (i > 0) expect(pp.startSec).toBeGreaterThan(practicePins[i - 1].endSec);
        }
        for (const qov of pg.questionOverlays) {
          if (qov.playPos) {
            checkPct(qov.playPos.x);
            checkPct(qov.playPos.y);
          }
          if (qov.infoPos) {
            checkPct(qov.infoPos.x);
            checkPct(qov.infoPos.y);
          }
          if (qov.boxRect) checkRect(qov.boxRect);
          for (const z of qov.zones || []) checkRect(z.rect);
        }
      }

      const phoneticsTracks = new Set(['语音', '听读练', 'Phần bài tập']);
      const listeningSlices = ws.sections
        .flatMap((s) => s.questions)
        .filter((q) => q.audioSlice)
        .map((q) => q.audioSlice!);
      const mainSlices = listeningSlices.filter((s) => !phoneticsTracks.has(s.trackMatch));
      const phoneticsSlices = listeningSlices.filter((s) => phoneticsTracks.has(s.trackMatch));
      expect(mainSlices).toHaveLength(10);
      for (const grp of [mainSlices, phoneticsSlices]) {
        for (let i = 0; i < grp.length; i++) {
          expect(grp[i].endSec).toBeGreaterThan(grp[i].startSec);
          if (i > 0) {
            expect(grp[i].startSec).toBeGreaterThan(grp[i - 1].endSec);
          }
        }
      }
    }
  });

  it('lazily loads and validates all 30 HSK 1 & HSK 2 lesson bundles (coords, 1:1 IDs, and audio slices)', async () => {
    expect(HSK_ALL_BUNDLE_KEYS).toHaveLength(30);

    const checkPct = (v: number) => expect(Number.isFinite(v) && v >= 0 && v <= 100).toBe(true);
    const checkRect = (r: { x: number; y: number; w: number; h: number }) => {
      checkPct(r.x);
      checkPct(r.y);
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
      expect(r.x + r.w).toBeLessThanOrEqual(100);
      expect(r.y + r.h).toBeLessThanOrEqual(100);
    };

    const allPairs: Array<readonly [string, number]> = [];
    for (let l = 1; l <= 15; l++) allPairs.push([HSK1_COURSE_ID, l]);
    for (let l = 1; l <= 15; l++) allPairs.push([HSK2_COURSE_ID, l]);

    for (const [cid, lesson] of allPairs) {
      expect(hasHskLessonBundle(cid, lesson)).toBe(true);
      const bundle = await loadHskLessonBundle(cid, lesson);
      expect(bundle).not.toBeNull();
      expect(bundle!.courseId).toBe(cid);
      expect(bundle!.lessonNum).toBe(lesson);
      expect(bundle!.overlay.pages.length).toBeGreaterThanOrEqual(1);

      const wsQuestions = new Map(
        bundle!.worksheet.sections.flatMap((s) => s.questions).map((q) => [q.id, q] as const)
      );
      const overlayQids = new Set<string>();

      for (const pg of bundle!.overlay.pages) {
        for (const sp of pg.sectionAudioPins || []) {
          checkPct(sp.pos.x);
          checkPct(sp.pos.y);
          expect(sp.startSec).toBeGreaterThanOrEqual(0);
          if (sp.endSec !== undefined) expect(sp.endSec).toBeGreaterThan(sp.startSec);
          if (pg.cropY) {
            expect(sp.pos.y).toBeGreaterThanOrEqual(pg.cropY.top);
            expect(sp.pos.y).toBeLessThanOrEqual(pg.cropY.bottom);
          }
        }
        if (pg.cropY) {
          expect(pg.cropY.top).toBeGreaterThanOrEqual(0);
          expect(pg.cropY.bottom).toBeLessThanOrEqual(100);
          expect(pg.cropY.bottom - pg.cropY.top).toBeGreaterThanOrEqual(15);
        }
        for (const pp of pg.practicePins || []) {
          checkPct(pp.playPos.x);
          checkPct(pp.playPos.y);
          checkPct(pp.infoPos.x);
          checkPct(pp.infoPos.y);
          expect(pp.startSec).toBeGreaterThanOrEqual(0);
          expect(pp.endSec).toBeGreaterThan(pp.startSec);
          expect((pp.vietsubNotes || []).length).toBeGreaterThan(0);
        }
        for (const qov of pg.questionOverlays) {
          overlayQids.add(qov.questionId);
          expect(wsQuestions.has(qov.questionId)).toBe(true);
          if (qov.playPos) {
            checkPct(qov.playPos.x);
            checkPct(qov.playPos.y);
          }
          if (qov.infoPos) {
            checkPct(qov.infoPos.x);
            checkPct(qov.infoPos.y);
          }
          if (qov.boxRect) checkRect(qov.boxRect);
          for (const z of qov.zones || []) checkRect(z.rect);
        }
      }

      expect(overlayQids.size).toBe(wsQuestions.size);

      const phoneticsTracks = new Set(['语音', '听读练', 'Phần bài tập']);
      const listeningQs = bundle!.worksheet.sections
        .flatMap((s) => s.questions)
        .filter((q) => q.audioSlice);
      expect(listeningQs.length).toBeGreaterThan(0);
      const mainQs = listeningQs.filter((q) => !phoneticsTracks.has(q.audioSlice!.trackMatch));
      const yyQs = listeningQs.filter((q) => phoneticsTracks.has(q.audioSlice!.trackMatch));
      if (cid === HSK1_COURSE_ID && lesson <= 3) {
        expect(mainQs).toHaveLength(0);
        expect(yyQs.length).toBeGreaterThanOrEqual(40);
      } else {
        expect(mainQs).toHaveLength(10);
      }
      for (const group of [mainQs, yyQs]) {
        for (let i = 0; i < group.length; i++) {
          const cur = group[i].audioSlice!;
          expect(cur.startSec).toBeGreaterThanOrEqual(0);
          expect(cur.endSec).toBeGreaterThan(cur.startSec);
          if (
            i > 0 &&
            group[i].type !== 'listen_image_match' &&
            group[i - 1].type !== 'listen_image_match'
          ) {
            expect(cur.startSec).toBeGreaterThanOrEqual(group[i - 1].audioSlice!.endSec);
          }
        }
      }
    }
  }, 15000);

  it('includes 100% interactive File 1 questions, clean cropY bounds, and unified inline photo + MCQ submission', async () => {
    const b1 = await loadHskLessonBundle(HSK1_COURSE_ID, 1);
    const b4 = await loadHskLessonBundle(HSK1_COURSE_ID, 4);
    const b5 = await loadHskLessonBundle(HSK1_COURSE_ID, 5);
    const b8 = await loadHskLessonBundle(HSK1_COURSE_ID, 8);

    expect(b1?.overlay.pages[0].questionOverlays).toHaveLength(45);
    expect(b1?.overlay.pages[0].inlineAction).toBe('voice_reading');
    expect(b4?.overlay.pages[0].cropY?.top).toBeGreaterThanOrEqual(22);
    expect(b4?.overlay.pages[0].sectionAudioPins?.[0].pos.y).toBeGreaterThan(26);
    expect(b4?.worksheet.sections.flatMap((s) => s.questions)).toHaveLength(28);
    expect(b5?.overlay.pages[0].cropY?.top).toBeGreaterThanOrEqual(62);
    expect(b8?.overlay.pages.some((p) => p.inlineAction === 'photo_writing')).toBe(true);

    const submitSpy = vi.fn();
    const l8Hw = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 8);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK1_COURSE_ID}
            lessonNum={8}
            lessonTitle="Bài 8: 我爸爸也在医院工作"
            classCode="HSK1-30"
            homeworkAssignment={l8Hw}
            sbtMaterial={{
              id: 'hsk1-l8-sbt',
              title: 'SBT HSK 1 Bài 8',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK1_SBT.pdf#page=60',
              canDownload: false,
            }}
            audioTracks={[]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={submitSpy}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const photoStrip = await screen.findByTestId('inline-photo-strip-50');
    expect(photoStrip).toBeTruthy();
    const fileInput = photoStrip.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const fakePhoto = new File([new Uint8Array([1, 2, 3, 4])], 'vo-viet-bai8.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [fakePhoto] } });

    await screen.findByTestId('overlay-attached-summary');
    fireEvent.click(screen.getByTestId('overlay-opt-hsk1-l8-q1-B'));
    fireEvent.click(screen.getByTestId('overlay-check-submit-btn'));

    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(submitSpy.mock.calls[0][0].submissionMode).toBe('file');
    expect(submitSpy.mock.calls[0][0].files).toHaveLength(1);
    expect(submitSpy.mock.calls[0][0].note).toContain('1 ảnh vở viết');
    expect(submitSpy.mock.calls[0][0].note).toContain('1/32');
  });

  it('covers all 18 lessons of HSK 3 (offset 0, Lesson 18 mock exam) and validates HSK 3 L01 SBT + SGK bundles', async () => {
    expect(HSK3_SBT_CURRICULUM).toHaveLength(18);
    expect(toHskSbtPdfPage(HSK3_COURSE_ID, 1)).toBe(1);
    expect(toHskSbtPdfPage(HSK3_COURSE_ID, 167)).toBe(167);

    const l1 = buildStandardHskHomeworkAssignment(HSK3_COURSE_ID, 1);
    expect(l1?.title).toContain('我们去机场接你们');
    expect(l1?.relatedPages).toContain('01–10');

    const l18 = buildStandardHskHomeworkAssignment(HSK3_COURSE_ID, 18);
    expect(l18?.mockExam).toBeTruthy();
    expect(l18?.mockExam?.startPage).toBe('167');

    expect(hasHskLessonBundle(HSK3_COURSE_ID, 1)).toBe(true);
    expect(hasHskSgkBundle(HSK3_COURSE_ID, 1)).toBe(true);

    const sbt = await loadHskLessonBundle(HSK3_COURSE_ID, 1);
    expect(sbt).not.toBeNull();
    expect(sbt!.overlay.pages).toHaveLength(9);
    expect(sbt!.overlay.pages.every((p) => (p.cropY?.bottom ?? 100) <= 91.5)).toBe(true);
    const sbtWsIds = sbt!.worksheet.sections.flatMap((s) => s.questions).map((q) => q.id);
    const sbtOvIds = sbt!.overlay.pages.flatMap((p) => p.questionOverlays).map((q) => q.questionId);
    expect(sbtWsIds).toHaveLength(35);
    expect(new Set(sbtOvIds)).toEqual(new Set(sbtWsIds));

    const sbtCues = sbt!.overlay.pages.flatMap((p) => p.lineCues || []);
    expect(sbtCues).toHaveLength(17);
    const sbtListenQs = sbt!.worksheet.sections
      .filter((s) => s.skill === 'listening')
      .flatMap((s) => s.questions);
    expect(sbtListenQs).toHaveLength(10);
    expect(sbtListenQs.every((q) => q.audioSlice?.trackMatch === 'hsk3-sbt-01.mp3')).toBe(true);

    const sgk = await loadHskSgkBundle(HSK3_COURSE_ID, 1);
    expect(sgk).not.toBeNull();
    expect(sgk!.overlay.documentMode).toBe('sgk');
    expect(sgk!.overlay.pages).toHaveLength(5);

    const allCues = sgk!.overlay.pages.flatMap((p) => p.lineCues || []);
    expect(allCues).toHaveLength(69);
    const cuesByTrack = new Map<string, typeof allCues>();
    for (const cue of allCues) {
      expect(cue.endSec).toBeGreaterThan(cue.startSec);
      expect(cue.rect.x).toBeGreaterThanOrEqual(0);
      expect(cue.rect.x + cue.rect.w).toBeLessThanOrEqual(100);
      expect(cue.rect.y).toBeGreaterThanOrEqual(0);
      expect(cue.rect.y + cue.rect.h).toBeLessThanOrEqual(100);
      const list = cuesByTrack.get(cue.trackMatch) || [];
      list.push(cue);
      cuesByTrack.set(cue.trackMatch, list);
    }
    for (const [, list] of cuesByTrack) {
      for (let i = 1; i < list.length; i++) {
        expect(list[i].startSec).toBeGreaterThanOrEqual(list[i - 1].startSec);
      }
    }
  });

  it('activates audio-synced lineCues on click and respects toggle + 4-stage rollout production locks', async () => {
    const sgk = await loadHskSgkBundle(HSK3_COURSE_ID, 1);
    expect(sgk).not.toBeNull();

    render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={sgk!.overlay}
        worksheet={sgk!.worksheet}
        sbtMaterial={{
          id: 'hsk3-l1-sgk',
          title: 'SGK HSK 3 Bài 1',
          type: 'sgk_pdf',
          url: '/api/ktn/media/doc/mock/HSK3_SGK.pdf#page=13',
          canDownload: false,
        }}
        audioTracks={[
          {
            id: 'hsk3-l1-sgk-1',
            name: 'Bài khoá 1 (1-1)',
            filename: '01-1.mp3',
            category: 'mp3_sgk',
            url: '/api/ktn/media/audio/mock/01-1.mp3',
          },
        ]}
        hideSubmitBar={true}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );

    // First row shows ready sweeping underline preview immediately before pressing Play
    const firstRowBtn = screen.getByTestId('overlay-line-cue-hsk3-l01-b1-l1-r1');
    expect(firstRowBtn.getAttribute('data-cue-active')).toBe('true');
    expect(screen.getByTestId('overlay-line-progress-hsk3-l01-b1-l1-r1')).toBeTruthy();

    const cueBtn = screen.getByTestId('overlay-line-cue-hsk3-l01-b1-l2-r1');
    expect(cueBtn.getAttribute('data-cue-active')).toBe('false');
    fireEvent.click(cueBtn);

    const caption = await screen.findByTestId('live-line-cue-caption');
    expect(caption.textContent).toContain('他不是杨同乐');
    expect(caption.textContent).toContain('Lý Văn');
    expect(screen.getByTestId('overlay-line-cue-hsk3-l01-b1-l2-r1').getAttribute('data-cue-active')).toBe('true');
    expect(screen.getByTestId('overlay-line-progress-hsk3-l01-b1-l2-r1')).toBeTruthy();

    // Open audio settings panel -> verify switches & labels -> toggle line sync OFF hides cues & caption
    fireEvent.click(screen.getByTestId('audio-settings-btn'));
    expect(screen.getByTestId('audio-settings-panel')).toBeTruthy();
    const lineSyncBtn = screen.getByTestId('toggle-line-sync-btn');
    const autoFollowBtn = screen.getByTestId('toggle-auto-follow-btn');
    expect(lineSyncBtn.textContent).toContain('Gạch chân theo lời đọc');
    expect(lineSyncBtn.getAttribute('aria-pressed')).toBe('true');
    expect(autoFollowBtn.textContent).toContain('Tự cuộn theo câu');
    expect(autoFollowBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(lineSyncBtn);
    expect(screen.queryByTestId('overlay-line-cue-hsk3-l01-b1-l2-r1')).toBeNull();
    expect(screen.queryByTestId('live-line-cue-caption')).toBeNull();

    // Verify 4-stage rollout flags & production lock
    const s1 = getWorkbookRolloutFlags({ hostname: 'localhost', isDev: true, search: '?stage=1' });
    expect(s1.stage).toBe(1);
    expect(s1.enableVietsubPopovers).toBe(false);
    expect(s1.enableHsk3Course).toBe(false);
    expect(s1.enableLineSyncKaraoke).toBe(false);

    const s3 = getWorkbookRolloutFlags({ hostname: 'localhost', isDev: true, search: '?stage=3' });
    expect(s3.stage).toBe(3);
    expect(s3.enableHsk3Course).toBe(true);
    expect(s3.enableSgkInteractiveReader).toBe(true);
    expect(s3.enableLineSyncKaraoke).toBe(false);

    const prodLocked = getWorkbookRolloutFlags({
      hostname: 'khongtunhi.com',
      isDev: false,
      envStage: '1',
      search: '?stage=4',
    });
    expect(prodLocked.stage).toBe(1);
    expect(prodLocked.enableHsk3Course).toBe(false);
    expect(prodLocked.enableLineSyncKaraoke).toBe(false);

    const liveDefault = getWorkbookRolloutFlags({ hostname: 'khongtunhi.com', isDev: false });
    expect(liveDefault.stage).toBe(4);
    expect(liveDefault.enabledCourseIds).toEqual([HSK1_COURSE_ID, HSK2_COURSE_ID, HSK3_COURSE_ID]);
    expect(liveDefault.enableLineSyncKaraoke).toBe(true);
    expect(liveDefault.enableHsk3Course).toBe(true);
    expect(liveDefault.enableSgkInteractiveReader).toBe(true);
  });

  it('covers all 66 bundles: 30 HSK 1-2 lineCues + 18 HSK 3 SBT + 18 HSK 3 SGK (8 tracks each)', async () => {
    expect(HSK_ALL_BUNDLE_KEYS).toHaveLength(30);
    expect(HSK3_BUNDLE_KEYS).toHaveLength(18);
    expect(HSK3_SGK_BUNDLE_KEYS).toHaveLength(18);

    // 1. All 30 HSK 1-2 bundles include audio-synced lineCues
    for (const cid of [HSK1_COURSE_ID, HSK2_COURSE_ID]) {
      for (let l = 1; l <= 15; l++) {
        const b = await loadHskLessonBundle(cid, l);
        expect(b).not.toBeNull();
        const cueCount = b!.overlay.pages.reduce((sum, p) => sum + (p.lineCues?.length ?? 0), 0);
        expect(cueCount).toBeGreaterThan(0);
      }
    }

    // 2. All 18 HSK 3 SBT bundles (9 pages, 35 questions, 10 audioSlices, lineCues)
    for (let l = 1; l <= 18; l++) {
      expect(hasHskLessonBundle(HSK3_COURSE_ID, l)).toBe(true);
      const sbt = await loadHskLessonBundle(HSK3_COURSE_ID, l);
      expect(sbt).not.toBeNull();
      expect(sbt!.overlay.pages).toHaveLength(9);
      const wsIds = sbt!.worksheet.sections.flatMap((s) => s.questions).map((q) => q.id);
      const ovIds = sbt!.overlay.pages.flatMap((p) => p.questionOverlays).map((q) => q.questionId);
      expect(wsIds).toHaveLength(35);
      expect(new Set(ovIds)).toEqual(new Set(wsIds));
      const listenQs = sbt!.worksheet.sections
        .filter((s) => s.skill === 'listening')
        .flatMap((s) => s.questions);
      expect(listenQs).toHaveLength(10);
      const pad = String(l).padStart(2, '0');
      expect(listenQs.every((q) => q.audioSlice?.trackMatch === `hsk3-sbt-${pad}.mp3`)).toBe(true);
      const sbtCues = sbt!.overlay.pages.flatMap((p) => p.lineCues ?? []);
      expect(sbtCues.length).toBeGreaterThanOrEqual(13);
    }

    // 3. All 18 HSK 3 SGK bundles cover all 8 tracks XX-1..XX-8.mp3
    for (let l = 1; l <= 18; l++) {
      expect(hasHskSgkBundle(HSK3_COURSE_ID, l)).toBe(true);
      const sgk = await loadHskSgkBundle(HSK3_COURSE_ID, l);
      expect(sgk).not.toBeNull();
      expect(sgk!.overlay.documentMode).toBe('sgk');
      const pad = String(l).padStart(2, '0');
      const pinTracks = new Set(
        sgk!.overlay.pages.flatMap((p) => (p.sectionAudioPins ?? []).map((sp) => sp.trackMatch))
      );
      const cueTracks = new Set(
        sgk!.overlay.pages.flatMap((p) => (p.lineCues ?? []).map((c) => c.trackMatch))
      );
      for (let t = 1; t <= 8; t++) {
        expect(pinTracks.has(`${pad}-${t}.mp3`)).toBe(true);
        expect(cueTracks.has(`${pad}-${t}.mp3`)).toBe(true);
      }
    }

    // 4. HSK 1 L08-L15 include prepended Yuyin pronunciation exercises + HSK 1 Mock Exam (40 Q, 9 pages)
    for (let l = 8; l <= 15; l++) {
      const b = await loadHskLessonBundle(HSK1_COURSE_ID, l);
      expect(b).not.toBeNull();
      const totalQs = b!.worksheet.sections.reduce((s, sec) => s + sec.questions.length, 0);
      expect(totalQs).toBeGreaterThan(25);
      const yyPin = b!.overlay.pages.some((p) =>
        (p.sectionAudioPins ?? []).some((sp) => sp.trackMatch === '语音')
      );
      expect(yyPin).toBe(true);
    }

    expect(HSK_MOCK_BUNDLE_KEYS).toContain(`mock:${HSK1_COURSE_ID}:15`);
    expect(HSK_MOCK_BUNDLE_KEYS).toContain(`mock:${HSK2_COURSE_ID}:15`);
    expect(HSK_MOCK_BUNDLE_KEYS).toContain(`mock:${HSK3_COURSE_ID}:18`);
    expect(hasHskMockBundle(HSK1_COURSE_ID, 15)).toBe(true);
    expect(hasHskMockBundle(HSK2_COURSE_ID, 15)).toBe(true);
    expect(hasHskMockBundle(HSK3_COURSE_ID, 18)).toBe(true);
    const mockBundle = await loadHskMockBundle(HSK1_COURSE_ID, 15);
    expect(mockBundle).not.toBeNull();
    expect(mockBundle!.overlay.pages).toHaveLength(9);
    const mockWsIds = mockBundle!.worksheet.sections.flatMap((s) => s.questions).map((q) => q.id);
    const mockOvIds = mockBundle!.overlay.pages.flatMap((p) => p.questionOverlays).map((q) => q.questionId);
    expect(mockWsIds).toHaveLength(40);
    expect(new Set(mockOvIds)).toEqual(new Set(mockWsIds));
    const mockCues = mockBundle!.overlay.pages.flatMap((p) => p.lineCues ?? []);
    expect(mockCues.length).toBeGreaterThanOrEqual(20);

    const mock2Bundle = await loadHskMockBundle(HSK2_COURSE_ID, 15);
    expect(mock2Bundle).not.toBeNull();
    expect(mock2Bundle!.overlay.pages).toHaveLength(13);
    const mock2WsQs = mock2Bundle!.worksheet.sections.flatMap((s) => s.questions);
    const mock2OvIds = mock2Bundle!.overlay.pages.flatMap((p) => p.questionOverlays).map((q) => q.questionId);
    expect(mock2WsQs).toHaveLength(60);
    expect(new Set(mock2OvIds)).toEqual(new Set(mock2WsQs.map((q) => q.id)));
    for (const q of mock2WsQs) {
      const zh = q.transcriptZh || q.promptZh || '';
      const py = q.transcriptPinyin || q.promptPinyin || '';
      expect(/[\u4e00-\u9fff]/.test(zh)).toBe(true);
      expect(zh.trim()).not.toBe(py.trim());
    }
    const mock2Cues = mock2Bundle!.overlay.pages.flatMap((p) => p.lineCues ?? []);
    expect(mock2Cues.length).toBeGreaterThanOrEqual(25);

    const mock3Bundle = await loadHskMockBundle(HSK3_COURSE_ID, 18);
    expect(mock3Bundle).not.toBeNull();
    expect(mock3Bundle!.overlay.pages).toHaveLength(13);
    const mock3WsQs = mock3Bundle!.worksheet.sections.flatMap((s) => s.questions);
    const mock3OvIds = mock3Bundle!.overlay.pages.flatMap((p) => p.questionOverlays).map((q) => q.questionId);
    expect(mock3WsQs).toHaveLength(70);
    expect(new Set(mock3OvIds)).toEqual(new Set(mock3WsQs.map((q) => q.id)));
    for (const q of mock3WsQs) {
      const zh = q.transcriptZh || q.promptZh || '';
      const py = q.transcriptPinyin || q.promptPinyin || '';
      expect(/[\u4e00-\u9fff]/.test(zh)).toBe(true);
      expect(zh.trim()).not.toBe(py.trim());
    }
    const mock3Cues = mock3Bundle!.overlay.pages.flatMap((p) => p.lineCues ?? []);
    expect(mock3Cues.length).toBeGreaterThanOrEqual(30);

    // 4b. All 15 HSK 2 SBT lessons include prepended Zici page (33 Q/lesson) + 100% Hanzi prompts
    for (let l = 1; l <= 15; l++) {
      const b = await loadHskLessonBundle(HSK2_COURSE_ID, l);
      expect(b).not.toBeNull();
      const allQs = b!.worksheet.sections.flatMap((sec) => sec.questions);
      expect(allQs).toHaveLength(33);
      for (const q of allQs) {
        const zh = q.transcriptZh || q.promptZh || '';
        expect(/[\u4e00-\u9fff]/.test(zh)).toBe(true);
      }
    }

    // 5. All 50 SBT + Mock bundles keep lineCues compact (h <= 3.5), clear of answer widgets, and free of duplicate Pinyin
    const sbtBundles: NonNullable<Awaited<ReturnType<typeof loadHskLessonBundle>>>[] = [
      mockBundle!,
      mock2Bundle!,
      mock3Bundle!,
    ];
    for (const cid of [HSK1_COURSE_ID, HSK2_COURSE_ID]) {
      for (let l = 1; l <= 15; l++) {
        const b = await loadHskLessonBundle(cid, l);
        if (b) sbtBundles.push(b);
      }
    }
    for (let l = 1; l <= 18; l++) {
      const b = await loadHskLessonBundle(HSK3_COURSE_ID, l);
      if (b) sbtBundles.push(b);
    }
    for (const b of sbtBundles) {
      for (const q of b.worksheet.sections.flatMap((s) => s.questions)) {
        if (q.transcriptZh && q.transcriptPinyin) {
          expect(q.transcriptZh.trim().toLowerCase()).not.toBe(
            q.transcriptPinyin.trim().toLowerCase()
          );
        }
        if (q.promptZh && q.promptPinyin) {
          expect(q.promptZh.trim().toLowerCase()).not.toBe(q.promptPinyin.trim().toLowerCase());
        }
      }
      for (const pg of b.overlay.pages) {
        const forbidden = pg.questionOverlays.flatMap((ov) => [
          ...(ov.boxRect ? [ov.boxRect] : []),
          ...(ov.zones?.map((z) => z.rect) ?? []),
        ]);
        for (const cue of pg.lineCues ?? []) {
          if (cue.textZh && cue.pinyin) {
            expect(cue.textZh.trim().toLowerCase()).not.toBe(cue.pinyin.trim().toLowerCase());
          }
          expect(cue.rect.h).toBeLessThanOrEqual(3.5);
          for (const fr of forbidden) {
            const overlaps =
              cue.rect.x < fr.x + fr.w &&
              cue.rect.x + cue.rect.w > fr.x &&
              cue.rect.y < fr.y + fr.h &&
              cue.rect.y + cue.rect.h > fr.y;
            expect(overlaps).toBe(false);
          }
        }
      }
    }
  }, 30000);

  it('toggles clean-page pin visibility via toggle-clean-page-btn', async () => {
    const mockBundle = await loadHskMockBundle(HSK1_COURSE_ID, 15);
    expect(mockBundle).not.toBeNull();
    render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={mockBundle!.overlay}
        worksheet={mockBundle!.worksheet}
        sbtMaterial={{
          id: 'mat-hsk1-mock-test',
          title: 'HSK 1 Mock',
          url: '/api/ktn/media/pdf/mock/HSK1_SBT.pdf',
        }}
        audioTracks={[
          {
            id: 'mock-track-1',
            name: 'Đề thi thử HSK 1 (模拟测试)',
            filename: '模拟测试——HSK(一级）模拟试卷 听力.mp3',
            category: 'mp3_sbt',
            url: '/api/ktn/media/audio/mock/hsk1-mock.mp3',
          },
        ]}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );
    expect(screen.getByTestId('overlay-sec-audio-hsk1-mock-p1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('toggle-clean-page-btn'));
    expect(screen.queryByTestId('overlay-sec-audio-hsk1-mock-p1')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-clean-page-btn'));
    expect(screen.getByTestId('overlay-sec-audio-hsk1-mock-p1')).toBeTruthy();

    // 40/40 Mock questions must include authentic Hanzi distinct from Pinyin
    const allMockQs = mockBundle!.worksheet.sections.flatMap((s) => s.questions);
    expect(allMockQs).toHaveLength(40);
    for (const q of allMockQs) {
      const zh = q.transcriptZh || q.promptZh || '';
      const py = q.transcriptPinyin || q.promptPinyin || '';
      expect(/[\u4e00-\u9fff]/.test(zh)).toBe(true);
      expect(zh.trim()).not.toBe(py.trim());
    }

    // Collapsible between-page guide + compact page title strip + docked mobile bar + caption toggle
    expect(screen.getByText('Trang 122 · Câu 1–3')).toBeTruthy();
    expect(screen.queryByTestId('page-guide-body-122')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-page-guide-122'));
    expect(screen.getByTestId('page-guide-body-122')).toBeTruthy();
    // Bottom bar is always mounted on mobile, while duplicate play button stays hidden until top bar scrolls past
    expect(screen.getByTestId('mobile-mini-audio-bar')).toBeTruthy();
    expect(screen.queryByTestId('mobile-mini-play-btn')).toBeNull();
    fireEvent.scroll(window);
    expect(screen.getByTestId('mobile-mini-play-btn')).toBeTruthy();

    // Desktop question nav (40 chips), scroll-to-anchor, and live counter update
    expect(screen.getByTestId('question-nav')).toBeTruthy();
    expect(screen.getAllByTestId(/^question-nav-chip-/)).toHaveLength(40);
    expect(screen.getByTestId('question-nav-open-grid')).toBeTruthy();
    expect(screen.getByTestId('question-progress-counter').textContent).toContain('Đã làm 0/40 câu');

    const scrollSpy = vi.fn();
    const q25Anchor = document.getElementById('overlay-q-anchor-hsk1-mock-q25')!;
    expect(q25Anchor).toBeTruthy();
    q25Anchor.scrollIntoView = scrollSpy;
    fireEvent.click(screen.getByTestId('question-nav-chip-25'));
    expect(scrollSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('overlay-opt-hsk1-mock-q1-A'));
    expect(screen.getByTestId('question-progress-counter').textContent).toContain('Đã làm 1/40 câu');

    expect(screen.queryByTestId('overlay-track-pill-0')).toBeNull();
    fireEvent.click(screen.getByTestId('overlay-play-q-1'));
    expect(screen.getByTestId('audio-time-rewind-btn').textContent).toContain('Câu 1 · ');
    // Listening/Mock captions start collapsed by default to avoid spoilers
    expect(screen.queryByTestId('live-line-cue-caption')).toBeNull();
    expect(screen.getByTestId('toggle-caption-btn').textContent).toContain('Hiện lời thoại');
    fireEvent.click(screen.getByTestId('toggle-caption-btn'));
    const capBox = await screen.findByTestId('live-line-cue-caption');
    expect(capBox.textContent).toContain('一些饺子');
    expect(capBox.textContent).toContain('yīxiē jiǎozi');
    fireEvent.click(screen.getByTestId('toggle-caption-btn'));
    expect(screen.queryByTestId('live-line-cue-caption')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-caption-btn'));
    expect(screen.getByTestId('live-line-cue-caption')).toBeTruthy();
    fireEvent.click(screen.getByTestId('audio-time-rewind-btn'));
  });

  it('shows HSK 2 60-Q mock label, HSK 1 L08 writing chip, non-duplicate Yuyin caption, and completion state', async () => {
    const hsk2L15Hw = buildStandardHskHomeworkAssignment(HSK2_COURSE_ID, 15);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const hsk2Bundle = await loadHskLessonBundle(HSK2_COURSE_ID, 15);
    expect(hsk2Bundle).not.toBeNull();

    const { unmount } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK2_COURSE_ID}
            lessonNum={15}
            lessonTitle="Bài 15: HSK 2"
            classCode="HSK2-15"
            homeworkAssignment={hsk2L15Hw}
            sbtMaterial={{
              id: 'hsk2-l15-sbt',
              title: 'SBT HSK 2 Bài 15',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK2_SBT.pdf#page=152',
              canDownload: false,
            }}
            audioTracks={[]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={async () => {}}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('switch-book-mock-btn').textContent).toContain('Đề thi thử cuối khóa (60 câu)');
    expect((await screen.findByTestId('switch-book-sbt-btn')).textContent).toContain('Làm bài tập · 33 câu');
    unmount();

    const l8Bundle = await loadHskLessonBundle(HSK1_COURSE_ID, 8);
    expect(l8Bundle).not.toBeNull();
    render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={l8Bundle!.overlay}
        worksheet={l8Bundle!.worksheet}
        sbtMaterial={{
          id: 'hsk1-l8-sbt',
          title: 'SBT HSK 1 Bài 8',
          url: '/api/ktn/media/pdf/mock/HSK1_SBT.pdf',
        }}
        audioTracks={[
          {
            id: 'l8-yy',
            name: 'Ngữ âm Bài 8 (语音)',
            filename: '08-语音.mp3',
            category: 'mp3_sbt',
            url: '/api/ktn/media/audio/mock/l8-yy.mp3',
          },
          {
            id: 'l8-f2',
            name: 'Luyện đề Bài 8 (模拟测练)',
            filename: '08-模拟测练.mp3',
            category: 'mp3_sbt',
            url: '/api/ktn/media/audio/mock/l8-f2.mp3',
          },
        ]}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );

    expect(screen.getAllByTestId(/^question-nav-chip-/)).toHaveLength(32);
    expect(screen.getByTestId('question-nav-writing').textContent).toContain('Viết 📷');
    expect(screen.getByTestId('overlay-track-pill-0').textContent).toContain('Ngữ âm');
    expect(screen.getByTestId('overlay-track-pill-1').textContent).toContain('Luyện đề');

    fireEvent.click(screen.getByTestId('audio-settings-btn'));
    const settingsPanel = screen.getByTestId('audio-settings-panel');
    expect(settingsPanel.textContent).toContain('Lùi 5s');
    expect(settingsPanel.textContent).toContain('Tới 5s');
    expect(settingsPanel.textContent).toContain('1x');
    fireEvent.click(screen.getByLabelText('Đổi tốc độ phát'));
    expect(settingsPanel.textContent).toContain('0.85x');
    const l8SyncSwitch = screen.getByTestId('toggle-line-sync-btn');
    const l8FollowSwitch = screen.getByTestId('toggle-auto-follow-btn');
    expect(l8SyncSwitch.textContent).toContain('Gạch chân theo lời đọc');
    expect(l8FollowSwitch.textContent).toContain('Tự cuộn theo câu');
    expect(l8SyncSwitch.innerHTML).toContain('bg-red-800');
    expect(l8FollowSwitch.innerHTML).toContain('bg-red-800');

    fireEvent.click(screen.getByTestId('overlay-play-q-P1.1'));
    expect(screen.getByTestId('audio-time-rewind-btn').textContent).toContain('Câu 1.1 · ');
    expect(screen.getByTestId('audio-time-rewind-btn').textContent).not.toContain('Câu P1.1');
    expect(screen.queryByTestId('live-line-cue-caption')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-caption-btn'));
    const yyCap = await screen.findByTestId('live-line-cue-caption');
    expect(yyCap.textContent).not.toContain('niánnián');
    expect(yyCap.textContent).not.toContain('Băng đọc âm tiết:');

    fireEvent.click(screen.getByTestId('question-nav-open-grid'));
    expect(screen.getByTestId('question-nav-grid-sheet')).toBeTruthy();
  });

  it('supports HSK 3 Mock (70Q) label, short track pills, and open-ended [*] writing without printing asterisks', async () => {
    const hsk3L18Hw = buildStandardHskHomeworkAssignment(HSK3_COURSE_ID, 18);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const prevUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState({}, '', '?stage=4');

    try {
      const { unmount } = render(
        <MemoryRouter>
          <QueryClientProvider client={qc}>
            <HomeworkPanel
              courseId={HSK3_COURSE_ID}
              lessonNum={18}
              lessonTitle="Bài 18: HSK 3"
              classCode="HSK3-18"
              homeworkAssignment={hsk3L18Hw}
              sbtMaterial={{
                id: 'hsk3-l18-sbt',
                title: 'SBT HSK 3 Bài 18',
                type: 'sbt_pdf',
                url: '/api/ktn/media/doc/mock/HSK3_SBT.pdf#page=157',
                canDownload: false,
              }}
              audioTracks={[
                {
                  id: 'hsk3-l18-sbt-1',
                  name: 'Nghe Sách bài tập Bài 18 (Câu 1–10)',
                  filename: 'hsk3-sbt-18.mp3',
                  category: 'mp3_sbt',
                  url: '/api/ktn/media/audio/mock/hsk3-sbt-18.mp3',
                },
                {
                  id: 'hsk3-l18-sbt-mock',
                  name: 'Nghe Đề thi thử HSK 3 (Câu 1–30)',
                  filename: 'hsk3-sbt-mock.mp3',
                  category: 'mp3_sbt',
                  url: '/api/ktn/media/audio/mock/hsk3-sbt-mock.mp3',
                },
              ]}
              existingSubmission={null}
              isSubmitting={false}
              onSubmitHomework={async () => {}}
            />
          </QueryClientProvider>
        </MemoryRouter>
      );
      try {
        expect(screen.getByTestId('switch-book-mock-btn').textContent).toContain('Đề thi thử cuối khóa (70 câu)');
        expect((await screen.findByTestId('switch-book-sbt-btn')).textContent).toContain('Làm bài tập · 35 câu');
        expect(screen.getByTestId('overlay-track-pill-0').textContent).toContain('Bài 18 · Nghe');
        expect(screen.getByTestId('overlay-track-pill-1').textContent).toContain('Đề thi thử');
        // HSK 3 SBT L18 hides empty "Dạng thẻ lớn" card mode
        expect(screen.queryByTestId('switch-to-card-mode-btn')).toBeNull();

        // Switching to Mock tab filters out non-mock track ('Bài 18 · Nghe') and wires photo upload
        fireEvent.click(screen.getByTestId('switch-book-mock-btn'));
        await screen.findByTestId('overlay-opt-hsk3-mock-q11-A');
        expect(screen.queryByText(/Bài 18 · Nghe/)).toBeNull();
        expect(screen.getByTestId('inline-photo-btn-184')).toBeTruthy();
      } finally {
        unmount();
      }
    } finally {
      window.history.replaceState({}, '', prevUrl || '/');
    }

    const mock3Bundle = await loadHskMockBundle(HSK3_COURSE_ID, 18);
    expect(mock3Bundle).not.toBeNull();
    const { unmount: unmountMock } = render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={mock3Bundle!.overlay}
        worksheet={mock3Bundle!.worksheet}
        sbtMaterial={{
          id: 'hsk3-mock-mat',
          title: 'HSK 3 Mock',
          url: '/api/ktn/media/pdf/mock/HSK3_SBT.pdf',
        }}
        audioTracks={[
          {
            id: 'hsk3-mock-aud',
            name: 'Nghe Đề thi thử HSK 3 (Câu 1–30)',
            filename: 'hsk3-sbt-mock.mp3',
            category: 'mp3_sbt',
            url: '/api/ktn/media/audio/mock/hsk3-sbt-mock.mp3',
          },
        ]}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );

    // Regressions: Q11 & Q51 (formerly broken mcq_zones) must be clickable
    const q11Btn = screen.getByTestId('overlay-opt-hsk3-mock-q11-A');
    const q51Btn = screen.getByTestId('overlay-opt-hsk3-mock-q51-A');
    fireEvent.click(q11Btn);
    fireEvent.click(q51Btn);
    expect(q11Btn.getAttribute('aria-pressed')).toBe('true');
    expect(q51Btn.getAttribute('aria-pressed')).toBe('true');

    const q66Input = screen.getByTestId('overlay-input-hsk3-mock-q66') as HTMLInputElement;
    fireEvent.change(q66Input, { target: { value: '他们见面了。' } });
    fireEvent.click(screen.getByTestId('overlay-check-only-btn'));

    // Open-ended Q66-70 must be excluded from auto-graded denominator (65 auto + 5 open-ended)
    const scoreText = screen.getByTestId('overlay-score-badge').textContent || '';
    expect(scoreText).toMatch(/Đúng \d+\/65 · 1\/5 tự luận/);

    // Q66 typed sentence is accepted; Q67 blank opens popover without ever showing '*' or 'Vietsub'
    fireEvent.click(screen.getByTestId('overlay-info-q-66'));
    expect(screen.getByText(/Đã ghi nhận · Giáo viên sẽ góp ý/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('overlay-info-q-67'));
    expect(screen.getByText(/Tự viết câu hoặc chụp ảnh vở gửi thầy\/cô/)).toBeTruthy();
    expect(screen.queryByText(/Đáp án đúng:\s*\*/)).toBeNull();
    expect(document.body.textContent).not.toContain('Vietsub');
    unmountMock();

    // HSK 3 L01 Q25-27 hints must not leak answer Hanzi
    const hsk3L1 = await loadHskLessonBundle(HSK3_COURSE_ID, 1);
    expect(hsk3L1).not.toBeNull();
    for (const sec of hsk3L1!.worksheet.sections) {
      for (const q of sec.questions) {
        if (q.type === 'write_pinyin_hanzi') {
          for (const a of q.acceptedAnswers) {
            if (a.length === 1 && /[\u4e00-\u9fff]/.test(a)) {
              expect(q.hintVi).not.toContain(a);
            }
          }
        }
      }
    }

    // SGK comprehension questions (HSK 3 Bài 1) expose self-check & reset bar even when hideSubmitBar=true
    const sgk1 = await loadHskSgkBundle(HSK3_COURSE_ID, 1);
    expect(sgk1).not.toBeNull();
    render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={sgk1!.overlay}
        worksheet={sgk1!.worksheet}
        sbtMaterial={{
          id: 'hsk3-l1-sgk',
          title: 'SGK HSK 3 Bài 1',
          url: '/api/ktn/media/pdf/mock/HSK3_SGK.pdf',
        }}
        audioTracks={[]}
        hideSubmitBar={true}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );
    const sgkCheckBar = screen.getByTestId('overlay-sgk-check-bar');
    expect(sgkCheckBar).toBeTruthy();
    fireEvent.click(screen.getByTestId('overlay-check-only-btn'));
    expect(screen.getByTestId('overlay-score-badge').textContent).toContain('Đúng 0/4');
  });

  it('caches PDF documents with 256KB range chunks and evicts oldest entry beyond LRU limit of 3', async () => {
    clearPdfDocumentCache();
    expect(PDF_RANGE_CHUNK_SIZE).toBe(262144);
    expect(getCachedPdfDocumentCount()).toBe(0);

    const destroyed: string[] = [];
    const requestedChunkSizes: number[] = [];
    const getDocumentMock = vi.fn((opts: { url: string; rangeChunkSize?: number }) => {
      if (opts.rangeChunkSize) requestedChunkSizes.push(opts.rangeChunkSize);
      const doc: PdfJsDocument = {
        numPages: 10,
        getPage: vi.fn(),
        destroy: vi.fn(() => {
          destroyed.push(opts.url);
        }),
      };
      return { promise: Promise.resolve(doc) };
    });

    const prevPdfJs = (window as unknown as { pdfjsLib?: unknown }).pdfjsLib;
    (window as unknown as { pdfjsLib: unknown }).pdfjsLib = {
      GlobalWorkerOptions: { workerSrc: '/vendor/pdfjs/pdf.worker.min.js' },
      getDocument: getDocumentMock,
    };

    try {
      const doc1a = await loadCachedPdfDocument('/api/ktn/media/doc/a.pdf#page=10');
      const doc1b = await loadCachedPdfDocument('/api/ktn/media/doc/a.pdf#page=25');
      expect(doc1b).toBe(doc1a);
      expect(getDocumentMock).toHaveBeenCalledTimes(1);
      expect(requestedChunkSizes).toEqual([262144]);
      expect(getCachedPdfDocumentCount()).toBe(1);

      await loadCachedPdfDocument('/api/ktn/media/doc/b.pdf');
      await loadCachedPdfDocument('/api/ktn/media/doc/c.pdf');
      expect(getCachedPdfDocumentCount()).toBe(3);

      // Refresh a.pdf recency so b.pdf becomes the oldest entry
      expect(getCachedPdfDocument('/api/ktn/media/doc/a.pdf')).toBe(doc1a);

      // Loading a 4th URL evicts b.pdf and calls destroy()
      await loadCachedPdfDocument('/api/ktn/media/doc/d.pdf');
      expect(getCachedPdfDocumentCount()).toBe(3);
      expect(destroyed).toEqual(['/api/ktn/media/doc/b.pdf']);
      expect(getCachedPdfDocument('/api/ktn/media/doc/b.pdf')).toBeNull();
      expect(getCachedPdfDocument('/api/ktn/media/doc/a.pdf')).toBe(doc1a);
    } finally {
      clearPdfDocumentCache();
      if (prevPdfJs === undefined) {
        delete (window as unknown as { pdfjsLib?: unknown }).pdfjsLib;
      } else {
        (window as unknown as { pdfjsLib?: unknown }).pdfjsLib = prevPdfJs;
      }
    }
  });

  it('fixes HSK 3 Bài 1 TV3 (hsk3-l01-v3) pickChoices ("年轻") and guarantees 0 pickChoices mismatches across all 69 HSK bundles', async () => {
    const hsk3L1 = await loadHskLessonBundle(HSK3_COURSE_ID, 1);
    expect(hsk3L1).not.toBeNull();
    const p3 = hsk3L1!.overlay.pages.find((p) => p.printedPage === 3);
    const v3Ov = p3?.questionOverlays.find((ov) => ov.questionId === 'hsk3-l01-v3');
    expect(v3Ov?.pickChoices).toEqual(['男人', '女人', '年轻', '年轻人', '姐妹', '重要']);

    const { unmount } = render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={hsk3L1!.overlay}
        worksheet={hsk3L1!.worksheet}
        sbtMaterial={{
          id: 'hsk3-l1-sbt',
          title: 'SBT HSK 3 Bài 1',
          url: '/api/ktn/media/pdf/mock/HSK3_SBT.pdf',
        }}
        audioTracks={[]}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );

    fireEvent.click(screen.getByTestId('overlay-box-hsk3-l01-v3'));
    fireEvent.click(screen.getByTestId('overlay-pick-hsk3-l01-v3-年轻'));
    fireEvent.click(screen.getByTestId('overlay-check-only-btn'));
    expect(screen.getByTestId('overlay-score-badge').textContent).toContain('Đúng 1/35');
    unmount();

    const allBundles = await Promise.all([
      ...Array.from({ length: 15 }, (_, i) => loadHskLessonBundle(HSK1_COURSE_ID, i + 1)),
      ...Array.from({ length: 15 }, (_, i) => loadHskLessonBundle(HSK2_COURSE_ID, i + 1)),
      ...Array.from({ length: 18 }, (_, i) => loadHskLessonBundle(HSK3_COURSE_ID, i + 1)),
      loadHskMockBundle(HSK1_COURSE_ID, 15),
      loadHskMockBundle(HSK2_COURSE_ID, 15),
      loadHskMockBundle(HSK3_COURSE_ID, 18),
      ...Array.from({ length: 18 }, (_, i) => loadHskSgkBundle(HSK3_COURSE_ID, i + 1)),
    ]);
    expect(allBundles).toHaveLength(69);

    for (const bundle of allBundles) {
      expect(bundle).not.toBeNull();
      const qById = new Map(
        bundle!.worksheet.sections.flatMap((s) => s.questions).map((q) => [q.id, q])
      );
      for (const page of bundle!.overlay.pages) {
        for (const ov of page.questionOverlays) {
          if ((ov.kind === 'blank_pick' || ov.kind === 'square_box') && Array.isArray(ov.pickChoices)) {
            const q = qById.get(ov.questionId);
            expect(q).toBeTruthy();
            const isOpen = q!.acceptedAnswers.some((a) => String(a).trim() === '*');
            if (!isOpen) {
              const hasValidChoice = q!.acceptedAnswers.some((ans) =>
                ov.pickChoices!.some((c) => c.trim().toLowerCase() === ans.trim().toLowerCase())
              );
              expect(hasValidChoice).toBe(true);
            }
          }
        }
      }
    }
  });

  it('enables Dạng thẻ lớn (Card Mode) for HSK 1 Mock (read_mcq Q21–40) & all HSK 1/2 worksheets while hiding broken Card Mode on HSK 3 Bài 1–18', async () => {
    for (let l = 1; l <= 15; l++) {
      const [b1, b2] = await Promise.all([
        loadHskLessonBundle(HSK1_COURSE_ID, l),
        loadHskLessonBundle(HSK2_COURSE_ID, l),
      ]);
      expect(canRenderCardMode(b1?.worksheet)).toBe(true);
      expect(canRenderCardMode(b2?.worksheet)).toBe(true);
    }
    const [m1, m2, m3] = await Promise.all([
      loadHskMockBundle(HSK1_COURSE_ID, 15),
      loadHskMockBundle(HSK2_COURSE_ID, 15),
      loadHskMockBundle(HSK3_COURSE_ID, 18),
    ]);
    expect(canRenderCardMode(m1?.worksheet)).toBe(true);
    expect(canRenderCardMode(m2?.worksheet)).toBe(true);
    expect(canRenderCardMode(m3?.worksheet)).toBe(false);

    for (let l = 1; l <= 18; l++) {
      const b3 = await loadHskLessonBundle(HSK3_COURSE_ID, l);
      expect(canRenderCardMode(b3?.worksheet)).toBe(false);
    }

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const hsk3L1Hw = buildStandardHskHomeworkAssignment(HSK3_COURSE_ID, 1);
    const { unmount: unmountL1 } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK3_COURSE_ID}
            lessonNum={1}
            lessonTitle="Bài 1: 我们去机场接你们"
            classCode="HSK3-01"
            homeworkAssignment={hsk3L1Hw}
            sbtMaterial={{
              id: 'hsk3-l1-sbt',
              title: 'SBT HSK 3 Bài 1',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK3_SBT.pdf#page=1',
              canDownload: false,
            }}
            audioTracks={[]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={async () => {}}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );
    await screen.findByTestId('pdf-overlay-workbook');
    expect(screen.queryByTestId('switch-to-card-mode-btn')).toBeNull();
    unmountL1();

    const hsk1L15Hw = buildStandardHskHomeworkAssignment(HSK1_COURSE_ID, 15);
    const q21 = m1!.worksheet.sections.flatMap((s) => s.questions).find((q) => q.id === 'hsk1-mock-q21')!;
    const q40 = m1!.worksheet.sections.flatMap((s) => s.questions).find((q) => q.id === 'hsk1-mock-q40')!;
    const { unmount: unmountM1 } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <HomeworkPanel
            courseId={HSK1_COURSE_ID}
            lessonNum={15}
            lessonTitle="Bài 15: 大兴机场见"
            classCode="HSK1-15"
            homeworkAssignment={hsk1L15Hw}
            sbtMaterial={{
              id: 'hsk1-l15-sbt',
              title: 'SBT HSK 1 Bài 15',
              type: 'sbt_pdf',
              url: '/api/ktn/media/doc/mock/HSK1_SBT.pdf#page=125',
              canDownload: false,
            }}
            audioTracks={[
              {
                id: 'hsk1-mock-aud',
                name: 'Đề mô phỏng HSK 1',
                filename: '模拟测试.mp3',
                category: 'mp3_sbt',
                url: '/api/ktn/media/audio/mock/hsk1-mock.mp3',
              },
            ]}
            existingSubmission={null}
            isSubmitting={false}
            onSubmitHomework={async () => {}}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByTestId('switch-book-mock-btn'));
    const cardModeBtn = await screen.findByTestId('switch-to-card-mode-btn');
    fireEvent.click(cardModeBtn);

    expect(await screen.findByTestId('interactive-sbt-workspace')).toBeTruthy();
    const q21CorrectBtn = screen.getByTestId(`sbt-opt-hsk1-mock-q21-${q21.acceptedAnswers[0]}`);
    const q40CorrectBtn = screen.getByTestId(`sbt-opt-hsk1-mock-q40-${q40.acceptedAnswers[0]}`);
    fireEvent.click(q21CorrectBtn);
    fireEvent.click(q40CorrectBtn);
    fireEvent.click(screen.getByTestId('worksheet-check-btn'));

    expect(screen.getByTestId('worksheet-summary-banner').textContent).toContain('2/40');
    expect(screen.getByTestId('sbt-feedback-21').textContent).toContain('Chính xác!');
    expect(screen.getByTestId('sbt-feedback-40').textContent).toContain('Chính xác!');

    fireEvent.click(screen.getByTestId('switch-to-overlay-btn'));
    expect(await screen.findByTestId('pdf-overlay-workbook')).toBeTruthy();
    unmountM1();
  });

  it('elevates sectionAudioPins & practicePins to z-10 above SGK lineCues (z-[2]/z-[4]) so overlapping Nghe Từ mới buttons never lose clicks', async () => {
    const sgk2 = await loadHskSgkBundle(HSK3_COURSE_ID, 2);
    expect(sgk2).not.toBeNull();

    const { unmount } = render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={sgk2!.overlay}
        worksheet={sgk2!.worksheet}
        sbtMaterial={{
          id: 'hsk3-l2-sgk',
          title: 'SGK HSK 3 Bài 2',
          url: '/api/ktn/media/pdf/mock/HSK3_SGK.pdf',
        }}
        audioTracks={[
          {
            id: 'hsk3-l2-sgk-4',
            name: 'Từ mới 2 (2-4)',
            filename: '02-4.mp3',
            category: 'mp3_sgk',
            url: '/api/ktn/media/audio/mock/02-4.mp3',
          },
        ]}
        audioCategoryFilter="mp3_sgk"
        hideSubmitBar={true}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );

    const vocPin = screen.getByTestId('overlay-sec-audio-hsk3-l02-sgk-tm2');
    const lineCues = screen.getAllByTestId(/^overlay-line-cue-/);
    expect(vocPin.className).toContain('z-10');
    expect(lineCues.length).toBeGreaterThan(0);
    expect(
      lineCues.every((el) => el.className.includes('z-[2]') || el.className.includes('z-[4]'))
    ).toBe(true);
    fireEvent.click(vocPin);
    expect(vocPin.className).toContain('bg-emerald-700');
    unmount();

    const hsk1L4 = await loadHskLessonBundle(HSK1_COURSE_ID, 4);
    const { unmount: unmountL4 } = render(
      <InteractivePdfOverlayWorkbook
        overlayConfig={hsk1L4!.overlay}
        worksheet={hsk1L4!.worksheet}
        sbtMaterial={{
          id: 'hsk1-l4-sbt',
          title: 'SBT HSK 1 Bài 4',
          url: '/api/ktn/media/pdf/mock/HSK1_SBT.pdf',
        }}
        audioTracks={[]}
        isSubmitting={false}
        onSubmitWorksheetResult={async () => {}}
      />
    );
    const practicePlayPins = screen.getAllByTestId(/^overlay-play-hsk1-l04-/);
    expect(practicePlayPins.length).toBeGreaterThan(0);
    expect(practicePlayPins.every((el) => el.className.includes('z-10'))).toBe(true);
    unmountL4();
  });

  it('syncs all 18 HSK 3 multi-part lessons (58 real sub-units) in local middleware and accepts homework submissions from HSK 3 sub-units in Worker', async () => {
    const harness = createLocalWorkerHarness();
    const baseOrigin = window.location.origin;
    const stuEmail = harness.state.tables.ktn_students[0]?.email || 'student@example.test';
    const stuRow = harness.state.tables.ktn_students.find((s: any) => s.email === stuEmail);
    if (stuRow) {
      stuRow.has_online_courses = true;
      stuRow.online_courses = [
        { id: HSK3_COURSE_ID, code: 'HSK3-30', title: 'Khóa học Tiêu Chuẩn New HSK 3 (3.0)' },
      ];
    }
    const tokenPayload = {
      id: 'KTN-2026-089',
      code: 'KTN-2026-089',
      email: stuEmail,
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      onlineCourses: [{ id: HSK3_COURSE_ID }],
      jti: `sess_${Date.now()}_hsk3`,
      iat: Date.now(),
      exp: Date.now() + 86400_000,
    };
    const bodyB64 = Buffer.from(JSON.stringify(tokenPayload)).toString('base64url');
    const sigB64 = crypto
      .createHmac('sha256', 'ktn-v2-local-hmac-secret-2026')
      .update(bodyB64)
      .digest('base64url');
    const stuToken = `${bodyB64}.${sigB64}`;

    const unitsRes = await harness.workerModule.fetch(
      new Request(`${baseOrigin}/api/ktn/courses/units?courseId=${HSK3_COURSE_ID}`, {
        headers: { Authorization: `Bearer ${stuToken}` },
      }),
      harness.env
    );
    expect(unitsRes.status).toBe(200);
    const unitsJson = await unitsRes.json();
    expect(unitsJson.lessons).toHaveLength(18);
    expect(unitsJson.lessons[4].unitId).toBe('6b1bb01ec92f29947bd3bfee');
    expect(unitsJson.lessons[4].parts).toHaveLength(4);
    expect(unitsJson.lessons[13].unitId).toBe('6b2643760063e32a954c9fab');
    expect(unitsJson.lessons[13].parts).toHaveLength(3);
    expect(unitsJson.lessons[17].unitId).toBe('6b26467e0063e32a954c9fb1');
    expect(unitsJson.lessons[17].parts).toHaveLength(3);

    const subUnitCases = [
      { lessonNum: 1, subUnitId: '6b1819829e307f3876280dab', canonical: '6b1818dc5c4bbe2a8257d2f3' },
      { lessonNum: 5, subUnitId: '6b1bb077c92f29947bd3bff0', canonical: '6b1bb01ec92f29947bd3bfee' },
      { lessonNum: 14, subUnitId: '6b2643ad2699d73bc299cede', canonical: '6b2643760063e32a954c9fab' },
      { lessonNum: 18, subUnitId: '6b26471c2699d73bc299cee2', canonical: '6b26467e0063e32a954c9fb1' },
    ];
    for (const tc of subUnitCases) {
      const hwRes = await harness.workerModule.fetch(
        new Request(`${baseOrigin}/api/ktn/homeworks`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stuToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            courseId: HSK3_COURSE_ID,
            lessonNum: tc.lessonNum,
            unitId: tc.subUnitId,
            submissionMode: 'text',
            textAnswer: `[Bài tập tương tác Bài ${tc.lessonNum}] Hoàn thành 35/35 câu.`,
            studentNote: `[Bài tập tương tác Bài ${tc.lessonNum}] Hoàn thành 35/35 câu.`,
          }),
        }),
        harness.env
      );
      expect(hwRes.status).toBe(200);
      const hwJson = await hwRes.json();
      expect(hwJson.ok).toBe(true);
    }

    const badRes = await harness.workerModule.fetch(
      new Request(`${baseOrigin}/api/ktn/homeworks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stuToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          courseId: HSK3_COURSE_ID,
          lessonNum: 1,
          unitId: '6b188ca65c784fc1573ad990',
          submissionMode: 'text',
          textAnswer: 'Test mismatch',
          studentNote: 'Test mismatch',
        }),
      }),
      harness.env
    );
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toBe('UNIT_COURSE_MISMATCH');
  });
});
