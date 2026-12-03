// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

import {
  KTN_AGE_ROUTING_POLICY,
  KTN_CULTURAL_1_1_PROGRAMS,
  KTN_KNOWLEDGE_VERSION,
  KTN_LIVE_PROGRAMS,
  KTN_PLACEMENT_TEST,
  KTN_VIDEO_SUBSCRIPTION_PLANS,
  classifyKnowledgeTopics,
  extractPricesVnd,
  getKnowledgeSlice,
  validateReplyGrounding,
// @ts-ignore Root ESM module has no TypeScript declaration
} from '../../../../consultation-knowledge.mjs';
import {
  draftConsultationExamples,
  draftConsultationPolicy,
// @ts-ignore Root ESM module has no TypeScript declaration
} from '../../../../consultation-examples.mjs';
// @ts-ignore Root ESM modules
import { DEFAULT_BOT_FLOW, buildContextualQuickReplies, extractLeadMetadata, resolveTelegramFlowStep, runHybridChatbot, simulateAiReply } from '../../../../consultation-chatbot.mjs';
// @ts-ignore Root ESM module
import { isAdultTutoringRequest } from '../../../../consultation-retrieval.mjs';
// @ts-ignore Root ESM module
import { handleConsultation } from '../../../../consultation-worker.mjs';
// @ts-ignore Root ESM module
import { consultationPage } from '../../../../consultation-page.mjs';
// @ts-ignore Local dev middleware ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Root E2E harness ESM module
import { createTestWorld, mintKtnSession } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describe('Consultation Upgrade (Nov 2026 Spreadsheet Audit) & Strict Advisor-Only Backend Isolation', () => {
  describe('1. Upgraded Knowledge Base, Grounding & 72 Q&A Draft Integrity', () => {
    it('exports frozen Web 360k/1.080k plans, placement test 200k, age routing 5-18, confirmed VIP Lo 1 & direct Cultural 1:1', () => {
      expect(KTN_KNOWLEDGE_VERSION).toBe('2026-11-23.2');
      expect(Object.isFrozen(KTN_VIDEO_SUBSCRIPTION_PLANS)).toBe(true);
      expect(KTN_VIDEO_SUBSCRIPTION_PLANS.monthlyPriceVnd).toBe(360000);
      expect(KTN_VIDEO_SUBSCRIPTION_PLANS.combo3MonthsPriceVnd).toBe(1080000);

      expect(Object.isFrozen(KTN_PLACEMENT_TEST)).toBe(true);
      expect(KTN_PLACEMENT_TEST.feeVnd).toBe(200000);

      expect(Object.isFrozen(KTN_AGE_ROUTING_POLICY)).toBe(true);
      expect(KTN_AGE_ROUTING_POLICY.minAgeYears).toBe(5);

      const byId = (id: string) => KTN_LIVE_PROGRAMS.find((p: any) => p.id === id);

      // Live programs enriched with 2-installment packages while preserving legacy safety fields
      expect(byId('mam_non').packagePriceVnd).toBe(2500000);
      expect(byId('mam_non').installmentsVnd).toEqual([1500000, 1000000]);
      expect(byId('tieu_hoc').packagePriceVnd).toBe(2900000);
      expect(byId('tieu_hoc').installmentsVnd).toEqual([1500000, 1400000]);
      expect(byId('thieu_nien').packagePriceVnd).toBe(5000000);
      expect(byId('thieu_nien').installmentsVnd).toEqual([2500000, 2500000]);

      // Anomaly #4: hoc_thu_0d MUST remain 0đ (rejected copy-paste 2tr9 from tiểu học)
      expect(byId('hoc_thu_0d').priceVnd).toBe(0);

      // Decision A2: VIP Lộ Mini 4.5tr (2.5tr + 2tr) and confirmed VIP Lộ 1 5.0tr (2.5tr + 2.5tr)
      expect(byId('dao_nhan_tam_vip').priceVnd).toBeNull();
      expect(byId('dao_nhan_tam_vip').vipTiers.mini_5_6.packagePriceVnd).toBe(4500000);
      expect(byId('dao_nhan_tam_vip').vipTiers.lo_1_7_11.packagePriceVnd).toBe(5000000);
      expect(byId('dao_nhan_tam_vip').vipTiers.lo_1_7_11.installmentsVnd).toEqual([2500000, 2500000]);
      expect(byId('dao_nhan_tam_vip').vipTiers.lo_1_7_11.requiresAdvisorConfirmation).toBeUndefined();

      // Decision A3: Cultural 1:1 tiers quoted directly (requiresAdvisorConfirmation: false)
      expect(KTN_CULTURAL_1_1_PROGRAMS.priceVnd).toBeNull();
      expect(KTN_CULTURAL_1_1_PROGRAMS.requiresAdvisorConfirmation).toBe(false);
      expect(KTN_CULTURAL_1_1_PROGRAMS.levels.THPT.pricingTiers).toMatchObject({
        firstMonthVnd: 1530000,
        combo2MonthsPerMonthVnd: 1400000,
        combo3MonthsPerMonthVnd: 820000,
      });
      expect(KTN_CULTURAL_1_1_PROGRAMS.levels.THCS.pricingTiers).toMatchObject({
        firstMonthVnd: 1250000,
        combo2MonthsPerMonthVnd: 1100000,
        combo3MonthsPerMonthVnd: 750000,
      });
    });

    it('enforces context-aware installment grounding: accepts 1.5tr with package+đợt cue, rejects bare 1.5tr leakage', () => {
      const liveSlice = getKnowledgeSlice('Học phí lớp Zoom trực tiếp cho bé tiểu học 8 tuổi bao nhiêu?');
      expect(liveSlice.topics).toContain('live_classes');

      // Valid kids Zoom reply citing package 2.9tr AND 2 installments 1.5tr + 1.4tr
      const validInstallmentReply =
        'Lớp Zoom Tiểu học Lộ 1 có học phí 2.900.000đ/3 tháng, chia làm 2 đợt đóng: đợt 1 là 1.500.000đ và đợt 2 là 1.400.000đ ạ.';
      const validCheck = validateReplyGrounding(validInstallmentReply, {
        factAllowlist: liveSlice.factAllowlist,
      });
      expect(validCheck.violations).toEqual([]);
      expect(validCheck.ok).toBe(true);

      // Valid Web subscription reply citing 360k/month and 1.080k combo 3 months
      const webSlice = getKnowledgeSlice('Học phí khóa video tự học trên Web cho bé bao nhiêu?');
      expect(
        validateReplyGrounding(
          'Gói học Web tự học là 360.000đ/tháng, hoặc combo 3 tháng là 1.080.000đ ạ.',
          { factAllowlist: webSlice.factAllowlist }
        ).ok
      ).toBe(true);

      // Must STILL REJECT bare adult 1.5tr/tháng leakage in kids live_classes context (no matching 2.5tr/2.9tr package + đợt cue)
      const adultLeakage = 'Gói chuyên sâu cho bé là 1.500.000đ/tháng ạ.';
      const leakCheck = validateReplyGrounding(adultLeakage, {
        factAllowlist: liveSlice.factAllowlist,
      });
      expect(leakCheck.ok).toBe(false);
      expect(leakCheck.violations.some((v: any) => v.type === 'ungrounded_price')).toBe(true);

      // Placement test 200k is grounded when user asks about test đầu vào
      const testClassification = classifyKnowledgeTopics(
        'Bé đã học trung tâm khác rồi, có test đầu vào xếp lớp không?'
      );
      expect(testClassification.topics).toContain('placement_test');
      const testSlice = getKnowledgeSlice(
        'Bé đã học trung tâm khác rồi, có test đầu vào xếp lớp không?'
      );
      expect(
        validateReplyGrounding(
          'Trung tâm có bài kiểm tra xếp lớp đầu vào với phí test 200.000đ ạ.',
          { factAllowlist: testSlice.factAllowlist }
        ).ok
      ).toBe(true);

      // Cultural 1:1 tiers are grounded for cultural queries, while fabricated 200k/buổi is rejected
      const culturalSlice = getKnowledgeSlice('Học phí gia sư kèm 1:1 môn Toán cấp 3 THPT');
      expect(
        validateReplyGrounding(
          'Kèm 1:1 Toán THPT: tháng đầu 1.530.000đ/tháng, đăng ký 2 tháng còn 1.400.000đ/tháng, 3 tháng còn 820.000đ/tháng ạ.',
          { factAllowlist: culturalSlice.factAllowlist }
        ).ok
      ).toBe(true);
      expect(
        validateReplyGrounding('Kèm 1:1 Toán THPT giá 200.000đ/buổi ạ.', {
          factAllowlist: culturalSlice.factAllowlist,
        }).ok
      ).toBe(false);
    });

    it('expands Q&A drafts to 102 chaotic/lazy scenarios without PII/tech jargon and keeps DEFAULT_BOT_FLOW accurate', () => {
      expect(draftConsultationExamples).toHaveLength(102);

      // Zero PII or customer-facing SePay/VietQR/ORD-XXXXXX jargon across all 102 examples
      for (const item of draftConsultationExamples) {
        expect(`${item.question}\n${item.answer}`).not.toMatch(/sepay|vietqr|ord-xxxxxx/i);
        expect(item.question.trim().length).toBeGreaterThan(3);
        expect(item.answer.trim().length).toBeGreaterThan(10);
      }

      // STT 13 (index 12): cleaned typo "hBổ sung"
      expect(draftConsultationExamples[12].answer).not.toContain('hBổ sung');

      // STT 34 (index 33): includes placement test fee 200.000đ
      expect(draftConsultationExamples[33].answer).toMatch(/200\.000đ|200k/i);

      // STT 41 (index 40): remains exam proxy/fee separation (NOT overwritten by shifted Web vs Zoom schedule feedback)
      expect(draftConsultationExamples[40].question).toMatch(/thi hộ|lệ phí/i);
      expect(draftConsultationExamples[40].answer).toMatch(/lệ phí|điểm thi/i);

      // STT 42 (index 41): has the Web linh hoạt vs Zoom ca cố định distinction
      expect(draftConsultationExamples[41].question).toMatch(/cuối tuần|buổi tối/i);
      expect(draftConsultationExamples[41].answer).toMatch(/Web/i);
      expect(draftConsultationExamples[41].answer).toMatch(/Zoom/i);

      // DEFAULT_BOT_FLOW fixes age 5-18 & points age_7_11 to KIDS-01 (NOT KIDS-04)
      expect(DEFAULT_BOT_FLOW.root_buttons.kids).toContain('5–18');
      expect(DEFAULT_BOT_FLOW.kids_branches.age_4_6.course_id).toBe('65e7636a0a1b61000825c2ef');
      expect(DEFAULT_BOT_FLOW.kids_branches.age_7_11.course_id).toBe('65e769bd637339000870618f');
      expect(DEFAULT_BOT_FLOW.kids_branches.age_12_15.course_id).toBe('HSK_MINI');

      expect(draftConsultationPolicy).toContain('360.000đ/tháng');
      expect(draftConsultationPolicy).toContain('200.000đ');
    });

    it('prevents cultural_1_1 & adult_1_1 misrouting on kids grade/installment queries, extracts 1tr080k notation, and handles natural installment/VIP comparisons', async () => {
      // STT 2 & STT 3 (grade cues "lớp 2", "cấp 2") MUST NOT route to cultural_1_1 (Toán/Văn)
      const stt2 = classifyKnowledgeTopics('Con lớp 2, chưa từng học tiếng Trung, nên bắt đầu từ khóa nào?');
      expect(stt2.topics).not.toContain('cultural_1_1');
      expect(stt2.topics.some((t: string) => t === 'video_courses' || t === 'live_classes')).toBe(true);

      const stt3 = classifyKnowledgeTopics('Con học cấp 2 mới bắt đầu, nên vào HSK 1 hay YCT?');
      expect(stt3.topics).not.toContain('cultural_1_1');
      expect(stt3.topics).toContain('video_courses');

      // Genuine cultural 1:1 queries STILL classify cleanly as cultural_1_1
      expect(classifyKnowledgeTopics('Con lớp 4 muốn đăng ký kèm Toán 5 1:1').topics).toContain('cultural_1_1');
      expect(classifyKnowledgeTopics('Học phí gia sư kèm 1:1 cấp 3 THPT').topics).toContain('cultural_1_1');

      // Kids Zoom 1tr5 installment follow-ups and kids "mất gốc" MUST NOT trigger adult_1_1
      expect(isAdultTutoringRequest('Đợt 1 đóng 1tr5, đợt 2 đóng 1tr4 phải không em?')).toBe(false);
      expect(classifyKnowledgeTopics('Đợt 1 đóng 1tr5, đợt 2 đóng 1tr4 phải không em?').topics).not.toContain('adult_1_1');
      expect(classifyKnowledgeTopics('Đợt 1 đóng 1tr5, đợt 2 đóng 1tr4 phải không em?').topics).toContain('live_classes');
      expect(classifyKnowledgeTopics('Con 7 tuổi mất gốc tiếng Trung học phí bao nhiêu?').topics).not.toContain('adult_1_1');

      // extractPricesVnd MUST catch Vietnamese <n>tr<mmm>k notation (both valid 1tr080k and fabricated 1tr999k)
      expect(extractPricesVnd('giá 360k/tháng (combo 3 tháng 1tr080k)')).toEqual([1080000, 360000]);
      expect(extractPricesVnd('combo 2 tháng 1tr400k, 3 tháng 820k')).toEqual([1400000, 820000]);
      const webSlice = getKnowledgeSlice('Học phí khóa video tự học trên Web bao nhiêu?');
      expect(
        validateReplyGrounding('Combo 3 tháng giá 1tr999k ạ.', { factAllowlist: webSlice.factAllowlist }).ok
      ).toBe(false);

      // Natural Vietnamese installment phrasings pass grounding while "trả góp" remains rejected
      const liveSlice = getKnowledgeSlice('Học phí lớp Zoom trực tiếp cho bé 5 tuổi bao nhiêu?');
      for (const reply of [
        'Lớp Zoom Mầm non 2.500.000đ/3 tháng, chia 2 lần đóng: lần 1 là 1.500.000đ, lần 2 là 1.000.000đ ạ.',
        'Lớp Zoom Mầm non 2.500.000đ/3 tháng, đóng 2 kỳ: kỳ 1 là 1.500.000đ, kỳ 2 là 1.000.000đ ạ.',
        'Lớp Zoom Mầm non 2.500.000đ/3 tháng (đợt đầu 1.500.000đ, đợt sau 1.000.000đ) ạ.',
      ]) {
        expect(validateReplyGrounding(reply, { factAllowlist: liveSlice.factAllowlist }).ok, reply).toBe(true);
      }
      expect(
        validateReplyGrounding(
          'Lớp Zoom Mầm non 2.500.000đ/3 tháng, trả góp 2 đợt 1.500.000đ + 1.000.000đ.',
          { factAllowlist: liveSlice.factAllowlist }
        ).ok
      ).toBe(false);

      // VIP vs regular Tiểu học comparison passes grounding (VIP Lộ 1 confirmed 5tr = 2.5tr + 2.5tr), while fabricated 7.5tr stays blocked
      const vipCmpSlice = getKnowledgeSlice('So sánh gói Đạo Nhân Tâm VIP và lớp Zoom Tiểu học thường cho bé 8 tuổi');
      expect(
        validateReplyGrounding(
          'Lớp Zoom Tiểu học Lộ 1 học phí 2.900.000đ/3 tháng (chia 2 đợt 1.500.000đ + 1.400.000đ); khóa VIP Lộ 1 là 5.000.000đ/3 tháng (đợt 1: 2.500.000đ, đợt 2: 2.500.000đ) ạ.',
          { factAllowlist: vipCmpSlice.factAllowlist }
        ).ok
      ).toBe(true);
      expect(
        validateReplyGrounding('Gói VIP 25 buổi học phí là 7.500.000đ trọn gói.', {
          factAllowlist: vipCmpSlice.factAllowlist,
        }).ok
      ).toBe(false);

      // Sandbox course picker routes 7-11yo kids to KIDS-01 (not KIDS-04) and 12-18yo kids to HSK_MINI, citing 360k/1.080k for Web tuition
      const sampleCourses = [
        { id: '6adadba969897b0002482ca5', code: 'HSK1-30', title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)', price: 360000, ageGroup: 'Mọi lứa tuổi' },
        { id: '65e7636a0a1b61000825c2ef', code: 'MINI-01', title: 'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 5 – 6 tuổi)', price: 360000, ageGroup: '5 – 6 tuổi' },
        { id: '65e769bd637339000870618f', code: 'KIDS-01', title: 'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)', price: 360000, ageGroup: '6 – 11 tuổi' },
        { id: '678d14b960eae20002ddf8fe', code: 'KIDS-04', title: 'Tiếng Trung Trẻ Em 4 (Lộ trình 7 – 13 tuổi)', price: 360000, ageGroup: '7 – 13 tuổi' },
        { id: 'HSK_MINI', code: 'HSK-MINI', title: 'Khóa học Tiếng Trung Cấp 2–3 HSK Mini', price: 360000, ageGroup: '12 – 18 tuổi' },
      ];
      const sim8yo = simulateAiReply({
        question: 'Bé 8 tuổi muốn học giao tiếp tiếng Trung qua video',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(sim8yo.course_id).toBe('65e769bd637339000870618f');

      const simWebPrice = simulateAiReply({
        question: 'Học phí khóa video bao nhiêu?',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(simWebPrice.reply).toContain('360.000đ/tháng');
      expect(simWebPrice.reply).toContain('1.080.000đ');

      // Live taskPrompt MUST NOT hardcode cross-domain prices (963k / 1.530k / 200.000đ) on unrelated queries
      let capturedTaskPrompt = '';
      const mockStore = {
        query: async () => [{ sender: 'customer', body: 'Bé 8 tuổi học khóa video nào phù hợp?' }],
        one: async () => null,
        patch: async () => [],
      };
      await runHybridChatbot({
        store: mockStore,
        env: { GROQ_API_KEY: 'gsk_test_fake_key' },
        deps: {},
        conversation: { id: 'conv-prompt-check', channel: 'web', status: 'bot', lead_meta: {} },
        customerMessage: { id: 'msg-1', body: 'Bé 8 tuổi học khóa video nào phù hợp?' },
        base: 'https://khongtunhi.com',
        callAi: async (taskPrompt: string) => {
          capturedTaskPrompt = taskPrompt;
          return {
            reply: 'Dạ với bé 8 tuổi mới bắt đầu, KTN tư vấn bắt đầu từ Lộ 1 (Tiếng Trung Trẻ Em 1) ạ.',
            course_id: '65e769bd637339000870618f',
            handoff: false,
          };
        },
        guidance: async () => ({
          bot_enabled: true,
          policy: draftConsultationPolicy,
          examples: draftConsultationExamples,
        }),
        catalog: async () => sampleCourses,
        action: async () => ({}),
        handoffWithMessage: async () => ({}),
      });
      expect(capturedTaskPrompt.length).toBeGreaterThan(50);
      expect(capturedTaskPrompt).not.toMatch(/963k|1\.530k|200\.000đ|2\.900\.000đ/);
    });
  });

  describe('2. Backend Advisor-Only Role Lockdown & Change-Password Flow', () => {
    let world: any;
    let defaultEnvSnapshot: Record<string, unknown>;

    beforeAll(async () => {
      world = await createTestWorld({ mode: 'sandbox' });
      defaultEnvSnapshot = { ...world.env };
    });

    afterAll(async () => {
      if (world) await world.close();
    });

    afterEach(async () => {
      if (world) {
        await world.reset();
        for (const k of Object.keys(world.env)) {
          if (!(k in defaultEnvSnapshot)) delete world.env[k];
        }
        Object.assign(world.env, defaultEnvSnapshot);
      }
    });

    it('lets advisor login, change own password via /api/ktn/auth/change-password, and rejects old password afterwards', async () => {
      const adminToken = await mintKtnSession({
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý',
        role: 'admin',
      });

      // Manager creates advisor with initial password
      const createAdv = await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminToken,
        json: {
          email: 'sale.linh@khongtunhi.com',
          name: 'Tư vấn viên Linh',
          role: 'advisor',
          active: true,
          password: 'InitialPass123',
        },
      });
      expect(createAdv.status).toBe(200);

      // Advisor logs in
      const login1 = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'sale.linh@khongtunhi.com', password: 'InitialPass123' },
      });
      expect(login1.status).toBe(200);
      expect(login1.json.user.role).toBe('advisor');
      expect(login1.json.redirectUrl).toBe('/');
      const advToken = login1.json.token;

      // Wrong current password rejected
      const badChange = await world.request('/api/ktn/auth/change-password', {
        method: 'POST',
        token: advToken,
        json: { currentPassword: 'WrongPassword', newPassword: 'NewStrongPass99' },
      });
      expect(badChange.status).toBe(401);
      expect(badChange.json.error).toBe('INVALID_CURRENT_PASSWORD');

      // Valid change-password succeeds for advisor
      const goodChange = await world.request('/api/ktn/auth/change-password', {
        method: 'POST',
        token: advToken,
        json: { currentPassword: 'InitialPass123', newPassword: 'NewStrongPass99' },
      });
      expect(goodChange.status).toBe(200);
      expect(goodChange.json.ok).toBe(true);
      expect(goodChange.json.role).toBe('advisor');

      // Old password no longer works
      const loginOld = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'sale.linh@khongtunhi.com', password: 'InitialPass123' },
      });
      expect(loginOld.status).toBe(401);

      // New password works
      const loginNew = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'sale.linh@khongtunhi.com', password: 'NewStrongPass99' },
      });
      expect(loginNew.status).toBe(200);
      expect(loginNew.json.user.role).toBe('advisor');
    });

    it('blocks advisor from ALL non-consultation APIs with 403 ADVISOR_SCOPE_FORBIDDEN while allowing consultation endpoints', async () => {
      const adminToken = await mintKtnSession({
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý',
        role: 'admin',
      });
      const advisorToken = await mintKtnSession({
        email: 'advisor.an@khongtunhi.com',
        name: 'Tư vấn An',
        role: 'advisor',
      });

      // Allowed endpoints for advisor
      const allowedChecks = [
        { path: '/api/ktn/consultations/staff/profile', method: 'GET' },
        { path: '/api/ktn/consultations/staff/inbox', method: 'GET' },
        { path: '/api/ktn/consultations/staff/alerts', method: 'GET' },
        { path: '/api/ktn/courses', method: 'GET' },
        { path: '/api/ktn/admin/students/search?q=hoangngan', method: 'GET' },
      ];
      for (const check of allowedChecks) {
        const res = await world.request(check.path, { method: check.method, token: advisorToken });
        expect(res.status, `${check.method} ${check.path} should succeed for advisor`).toBe(200);
      }

      // Forbidden non-consultation LMS/Admin endpoints for advisor (via Bearer token)
      const forbiddenChecks = [
        { path: '/api/ktn/messages/rooms', method: 'GET' },
        { path: '/api/ktn/messages?roomId=class:YCT2-04', method: 'GET' },
        { path: '/api/ktn/messages', method: 'POST', json: { roomId: 'class:YCT2-04', content: 'hi' } },
        { path: '/api/ktn/notifications', method: 'GET' },
        { path: '/api/ktn/notifications/summary', method: 'GET' },
        { path: '/api/ktn/classes', method: 'GET' },
        { path: '/api/ktn/homeworks', method: 'GET' },
        { path: '/api/ktn/forum/questions', method: 'GET' },
        { path: '/api/ktn/learning-progress', method: 'GET' },
        { path: '/api/ktn/students/me', method: 'GET' },
        { path: '/api/ktn/orders', method: 'GET' },
        { path: '/api/ktn/orders/my', method: 'GET' },
        { path: '/api/ktn/courses/units?courseId=6adadba969897b0002482ca5', method: 'GET' },
        { path: '/api/ktn/admin/audit-logs', method: 'GET' },
      ];

      for (const check of forbiddenChecks) {
        const res = await world.request(check.path, {
          method: check.method,
          token: advisorToken,
          json: check.json,
        });
        expect(res.status, `${check.method} ${check.path} must return 403 for advisor`).toBe(403);
        expect(res.json?.error, `${check.method} ${check.path} must return ADVISOR_SCOPE_FORBIDDEN`).toBe(
          'ADVISOR_SCOPE_FORBIDDEN'
        );
      }

      // Also verify cookie-based advisor session is equally blocked
      const cookieBlocked = await world.request('/api/ktn/messages/rooms', {
        method: 'GET',
        headers: { Cookie: `ktn_webapp_token=${encodeURIComponent(advisorToken)}` },
      });
      expect(cookieBlocked.status).toBe(403);
      expect(cookieBlocked.json?.error).toBe('ADVISOR_SCOPE_FORBIDDEN');

      // Admin/Manager is NOT blocked from non-consultation routes
      const adminOrders = await world.request('/api/ktn/orders', { token: adminToken });
      expect(adminOrders.status).toBe(200);

      // Deactivating advisor immediately blocks subsequent requests with 403 ADVISOR_ACCOUNT_LOCKED
      const lockRes = await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminToken,
        json: {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
          active: false,
        },
      });
      expect(lockRes.status).toBe(200);

      const lockedInbox = await world.request('/api/ktn/consultations/staff/inbox', {
        token: advisorToken,
      });
      expect(lockedInbox.status).toBe(403);
      expect(lockedInbox.json?.error).toBe('ADVISOR_ACCOUNT_LOCKED');

      const lockedProfile = await world.request('/api/ktn/consultations/staff/profile', {
        token: advisorToken,
      });
      expect(lockedProfile.status).toBe(403);
      expect(lockedProfile.json?.error).toBe('ADVISOR_ACCOUNT_LOCKED');

      const lockedLms = await world.request('/api/ktn/notifications', {
        token: advisorToken,
      });
      expect(lockedLms.status).toBe(403);
      expect(lockedLms.json?.error).toBe('ADVISOR_ACCOUNT_LOCKED');
    });

    it('handles Web sandbox consultation queries with upgraded age routing, placement test 200k, and cultural 1:1 tiers', async () => {
      const sendAndReadReply = async (body: string) => {
        const start = await world.request('/api/ktn/consultations/web/start', { method: 'POST' });
        expect(start.status).toBe(200);
        const webToken = start.json.token;

        const sendRes = await world.request('/api/ktn/consultations/web/message', {
          method: 'POST',
          token: webToken,
          json: { requestId: crypto.randomUUID(), body },
        });
        expect(sendRes.status).toBe(200);

        const threadRes = await world.request('/api/ktn/consultations/web/thread', {
          method: 'GET',
          token: webToken,
        });
        expect(threadRes.status).toBe(200);
        const botMsgs = (threadRes.json.messages || []).filter((m: any) => m.sender === 'bot');
        expect(botMsgs.length).toBeGreaterThan(0);
        return String(botMsgs[botMsgs.length - 1].body || '');
      };

      // 4-year-old under-age inquiry
      const reply4yo = await sendAndReadReply('Bé nhà mình mới 4 tuổi có học được tiếng Trung chưa ạ?');
      expect(reply4yo).toMatch(/4\s*tuổi|5\s*tuổi/i);

      // Placement test inquiry
      const replyTest = await sendAndReadReply(
        'Bé đã học trung tâm khác rồi, có test đầu vào xếp lớp không và phí test bao nhiêu?'
      );
      expect(replyTest).toMatch(/200\.000đ|200k/i);

      // Cultural 1:1 inquiry
      const replyCultural = await sendAndReadReply(
        'Trung tâm có gia sư kèm 1 kèm 1 môn Toán cấp 3 THPT không, học phí thế nào?'
      );
      expect(replyCultural).toMatch(/1\.530\.000đ|1\.400\.000đ/);
    });

    it('enforces minimal student search projection (blocks empty-q bulk scraping) and fixes ktn_advisors manager change-password + demotion', async () => {
      const adminToken = await mintKtnSession({
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý',
        role: 'admin',
      });
      const advisorToken = await mintKtnSession({
        email: 'advisor.an@khongtunhi.com',
        name: 'Tư vấn An',
        role: 'advisor',
      });

      // 1. Advisor CANNOT dump full student roster with empty or 1-char query
      const emptyDump = await world.request('/api/ktn/admin/students/search?limit=500', {
        token: advisorToken,
      });
      expect(emptyDump.status).toBe(200);
      expect(emptyDump.json.items).toEqual([]);
      expect(emptyDump.json.totalCount).toBe(0);

      const oneCharDump = await world.request('/api/ktn/admin/students/search?q=a&limit=500', {
        token: advisorToken,
      });
      expect(oneCharDump.status).toBe(200);
      expect(oneCharDump.json.items).toEqual([]);

      // Seed searchable student row so search_text is indexed in PGlite
      const seedStu = await world.request('/api/ktn/students/courses', {
        method: 'POST',
        token: adminToken,
        json: {
          action: 'assign_class',
          email: 'hoangngan@khongtunhi.com',
          name: 'Bé Nguyễn Hoàng Ngân',
          leadSource: 'zalo_oa',
          zaloUserId: 'zalo-secret-id',
        },
      });
      expect(seedStu.status).toBe(200);

      // Targeted query (>= 2 chars) returns ONLY 6 minimal linking fields, zero internal LMS/PII fields
      const targeted = await world.request('/api/ktn/admin/students/search?q=hoangngan&limit=10', {
        token: advisorToken,
      });
      expect(targeted.status).toBe(200);
      expect(targeted.json.items.length).toBeGreaterThan(0);
      const stuKeys = Object.keys(targeted.json.items[0]).sort();
      expect(stuKeys).toEqual(['assigned_advisor', 'class_code', 'code', 'email', 'name', 'phone']);
      expect(targeted.json.items[0].zalo_user_id).toBeUndefined();
      expect(targeted.json.items[0].online_courses).toBeUndefined();
      expect(targeted.json.items[0].cognito_user_id).toBeUndefined();

      // 2. ktn_advisors manager can change own password via /api/ktn/auth/change-password AND demotion revokes admin access immediately
      const createMgr = await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminToken,
        json: {
          email: 'mgr.lan@khongtunhi.com',
          name: 'Quản Lý Lan',
          role: 'manager',
          active: true,
          password: 'ManagerInit123',
        },
      });
      expect(createMgr.status).toBe(200);

      const mgrLogin1 = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'mgr.lan@khongtunhi.com', password: 'ManagerInit123' },
      });
      expect(mgrLogin1.status).toBe(200);
      expect(mgrLogin1.json.user.role).toBe('admin');
      expect(mgrLogin1.json.user.advisorRole).toBe('manager');

      const mgrChangePwd = await world.request('/api/ktn/auth/change-password', {
        method: 'POST',
        token: mgrLogin1.json.token,
        json: { currentPassword: 'ManagerInit123', newPassword: 'ManagerNewPass99' },
      });
      expect(mgrChangePwd.status).toBe(200);
      expect(mgrChangePwd.json.ok).toBe(true);
      expect(mgrChangePwd.json.sessionRevoked).toBe(true);
      expect(mgrChangePwd.json.requireRelogin).toBe(true);

      // Old manager session token is revoked immediately on /api/ktn/auth/session and /api/ktn/orders
      const oldSessionAfterPwdChange = await world.request('/api/ktn/auth/session', {
        token: mgrLogin1.json.token,
      });
      expect(oldSessionAfterPwdChange.status).toBe(401);

      const oldOrderAfterPwdChange = await world.request('/api/ktn/orders', {
        token: mgrLogin1.json.token,
      });
      expect(oldOrderAfterPwdChange.status).toBe(401);

      // Re-login with new password yields a fresh active manager session
      const mgrLogin2 = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'mgr.lan@khongtunhi.com', password: 'ManagerNewPass99' },
      });
      expect(mgrLogin2.status).toBe(200);
      expect(mgrLogin2.json.user.role).toBe('admin');

      // Demote manager -> advisor; next login & existing fresh session MUST be locked to advisor-only scope
      const demoteRes = await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminToken,
        json: {
          email: 'mgr.lan@khongtunhi.com',
          name: 'Quản Lý Lan',
          role: 'advisor',
          active: true,
        },
      });
      expect(demoteRes.status).toBe(200);

      // Existing manager token is immediately restricted on /api/ktn/orders
      const demotedOrderCheck = await world.request('/api/ktn/orders', {
        token: mgrLogin2.json.token,
      });
      expect(demotedOrderCheck.status).toBe(403);
      expect(demotedOrderCheck.json.error).toBe('ADVISOR_SCOPE_FORBIDDEN');

      // Re-login with new password yields advisor role (no privilege escalation)
      const reloginDemoted = await world.request('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'mgr.lan@khongtunhi.com', password: 'ManagerNewPass99' },
      });
      expect(reloginDemoted.status).toBe(200);
      expect(reloginDemoted.json.user.role).toBe('advisor');
    });

    it('propagates 403 ADVISOR_ACCOUNT_LOCKED, 503 ADVISOR_LOOKUP_FAILED, and 401 SESSION_EXPIRED/REVOKED from consultation-worker.mjs while preserving 403 for unauthenticated/non-staff calls', async () => {
      const jsonResponse = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json', ...extraHeaders },
        });
      const baseEnv = {
        KTN_CONSULTATIONS_ENABLED: 'true',
        KTN_CONSULTATION_SECRET: 'test-consult-secret',
        SUPABASE_URL: 'https://supabase.test',
      };
      const fakeCtx = { waitUntil: () => {} };

      // 1. Direct consultation-worker.mjs: extractSessionFromRequest returns 403 ADVISOR_ACCOUNT_LOCKED
      let capturedOptions: Record<string, unknown> | undefined;
      const lockedRes = await handleConsultation(
        new Request('https://khongtunhi.com/api/ktn/consultations/staff/inbox', {
          headers: { Authorization: 'Bearer fake.ktn_session' },
        }),
        baseEnv,
        fakeCtx,
        {
          jsonResponse,
          supabaseRequest: async () => ({ ok: true, data: [] }),
          extractSessionFromRequest: async (_req: Request, _env: unknown, opts?: Record<string, unknown>) => {
            capturedOptions = opts;
            return {
              __advisorAuthFailure: true,
              status: 403,
              error: 'ADVISOR_ACCOUNT_LOCKED',
              message: 'Tài khoản tư vấn viên đang tạm khóa hoặc chưa được phân quyền.',
            };
          },
        }
      );
      expect(capturedOptions?.returnAdvisorError).toBe(true);
      expect(lockedRes.status).toBe(403);
      const lockedBody = await lockedRes.json();
      expect(lockedBody.ok).toBe(false);
      expect(lockedBody.error).toBe('ADVISOR_ACCOUNT_LOCKED');

      // 2. Direct consultation-worker.mjs: DB outage during advisor session check returns 503 ADVISOR_LOOKUP_FAILED
      const outageRes = await handleConsultation(
        new Request('https://khongtunhi.com/api/ktn/consultations/staff/alerts', {
          headers: { Authorization: 'Bearer fake.ktn_session' },
        }),
        baseEnv,
        fakeCtx,
        {
          jsonResponse,
          supabaseRequest: async () => ({ ok: true, data: [] }),
          extractSessionFromRequest: async () => ({
            __advisorAuthFailure: true,
            status: 503,
            error: 'ADVISOR_LOOKUP_FAILED',
            message: 'Không thể xác minh trạng thái tài khoản tư vấn viên lúc này.',
          }),
        }
      );
      expect(outageRes.status).toBe(503);
      const outageBody = await outageRes.json();
      expect(outageBody.ok).toBe(false);
      expect(outageBody.error).toBe('ADVISOR_LOOKUP_FAILED');

      // 3. Direct consultation-worker.mjs: lookupActiveAdvisor DB 503 also returns 503 ADVISOR_LOOKUP_FAILED
      const lookupOutageRes = await handleConsultation(
        new Request('https://khongtunhi.com/api/ktn/consultations/staff/profile', {
          headers: { Authorization: 'Bearer fake.ktn_session' },
        }),
        baseEnv,
        fakeCtx,
        {
          jsonResponse,
          supabaseRequest: async () => ({ ok: false, status: 503, data: null }),
          extractSessionFromRequest: async () => ({
            role: 'advisor',
            email: 'advisor.an@khongtunhi.com',
            name: 'Tư vấn An',
          }),
        }
      );
      expect(lookupOutageRes.status).toBe(503);
      const lookupOutageBody = await lookupOutageRes.json();
      expect(lookupOutageBody.error).toBe('ADVISOR_LOOKUP_FAILED');

      // 3b. Direct consultation-worker.mjs: Supabase Auth 503 outage returns 503 ADVISOR_LOOKUP_FAILED (not 401 SESSION_EXPIRED)
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response('upstream error', { status: 503 })
      );
      try {
        const sbOutageRes = await handleConsultation(
          new Request('https://khongtunhi.com/api/ktn/consultations/staff/inbox', {
            headers: { Authorization: 'Bearer hdr.payload.sig' },
          }),
          { ...baseEnv, KTN_CONSULTATION_AUTH_KEY: 'test-sb-key' },
          fakeCtx,
          {
            jsonResponse,
            supabaseRequest: async () => ({ ok: true, data: [] }),
            extractSessionFromRequest: async () => null,
          }
        );
        expect(sbOutageRes.status).toBe(503);
        const sbOutageBody = await sbOutageRes.json();
        expect(sbOutageBody.error).toBe('ADVISOR_LOOKUP_FAILED');
      } finally {
        fetchSpy.mockRestore();
      }

      // 4. Full Worker integration: expired advisor KTN session -> 401 SESSION_EXPIRED
      const expiredAdvisorToken = mintKtnSession(
        {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
          exp: Date.now() - 60_000,
        },
        world.env.KTN_SESSION_SECRET
      );
      const expRes = await world.request('/api/ktn/consultations/staff/inbox', {
        token: expiredAdvisorToken,
      });
      expect(expRes.status).toBe(401);
      expect(expRes.json?.error).toBe('SESSION_EXPIRED');

      // 4b. Mixed credentials: stale expired Bearer + valid refreshed cookie succeeds (200), and valid Bearer + expired cookie succeeds (200)
      const freshAdvToken = mintKtnSession(
        {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
        },
        world.env.KTN_SESSION_SECRET
      );
      const expiredBearerValidCookie = await world.request('/api/ktn/consultations/staff/inbox', {
        token: expiredAdvisorToken,
        headers: { Cookie: `ktn_webapp_token=${encodeURIComponent(freshAdvToken)}` },
      });
      expect(expiredBearerValidCookie.status).toBe(200);

      const validBearerExpiredCookie = await world.request('/api/ktn/consultations/staff/inbox', {
        token: freshAdvToken,
        headers: { Cookie: `ktn_webapp_token=${encodeURIComponent(expiredAdvisorToken)}` },
      });
      expect(validBearerExpiredCookie.status).toBe(200);

      // 5. Full Worker integration: revoked advisor KTN session -> 401 SESSION_REVOKED (and fails closed even with cookie)
      const activeAdvToken = mintKtnSession(
        {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
        },
        world.env.KTN_SESSION_SECRET
      );
      const logoutRes = await world.request('/api/ktn/auth/logout', {
        method: 'POST',
        token: activeAdvToken,
      });
      expect(logoutRes.status).toBe(200);
      const revokedRes = await world.request('/api/ktn/consultations/staff/inbox', {
        token: activeAdvToken,
      });
      expect(revokedRes.status).toBe(401);
      expect(revokedRes.json?.error).toBe('SESSION_REVOKED');

      const revokedBearerWithCookie = await world.request('/api/ktn/consultations/staff/inbox', {
        token: activeAdvToken,
        headers: { Cookie: `ktn_webapp_token=${encodeURIComponent(freshAdvToken)}` },
      });
      expect(revokedBearerWithCookie.status).toBe(401);
      expect(revokedBearerWithCookie.json?.error).toBe('SESSION_REVOKED');

      // 5b. GET /api/ktn/admin/students/search & POST /api/ktn/auth/change-password propagate 401 SESSION_EXPIRED/REVOKED, 403 ADVISOR_ACCOUNT_LOCKED, and 503 ADVISOR_LOOKUP_FAILED
      const searchExpired = await world.request('/api/ktn/admin/students/search?q=ngan', {
        token: expiredAdvisorToken,
      });
      expect(searchExpired.status).toBe(401);
      expect(searchExpired.json?.error).toBe('SESSION_EXPIRED');

      const searchRevoked = await world.request('/api/ktn/admin/students/search?q=ngan', {
        token: activeAdvToken,
      });
      expect(searchRevoked.status).toBe(401);
      expect(searchRevoked.json?.error).toBe('SESSION_REVOKED');

      const adminTokenForLock = await mintKtnSession({
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý',
        role: 'admin',
      });
      await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminTokenForLock,
        json: {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
          active: false,
        },
      });
      const searchLocked = await world.request('/api/ktn/admin/students/search?q=ngan', {
        token: freshAdvToken,
      });
      expect(searchLocked.status).toBe(403);
      expect(searchLocked.json?.error).toBe('ADVISOR_ACCOUNT_LOCKED');

      const changePwdLocked = await world.request('/api/ktn/auth/change-password', {
        method: 'POST',
        token: freshAdvToken,
        json: { currentPassword: 'OldPass123', newPassword: 'NewPass456' },
      });
      expect(changePwdLocked.status).toBe(403);
      expect(changePwdLocked.json?.error).toBe('ADVISOR_ACCOUNT_LOCKED');

      // Re-activate advisor and simulate ktn_advisors DB 503 outage on students/search & change-password
      await world.request('/api/ktn/consultations/staff/advisors', {
        method: 'PUT',
        token: adminTokenForLock,
        json: {
          email: 'advisor.an@khongtunhi.com',
          name: 'Tư vấn An',
          role: 'advisor',
          active: true,
        },
      });
      // @ts-ignore Root E2E harness ESM module
      const { loadWorkerInstance } = await import('../../../../tests/e2e-zalo-crm/harness/worker-client.mjs');
      const outageWorker = loadWorkerInstance({
        fetchImpl: async (input: any, init?: any) => {
          const urlStr = typeof input === 'string' ? input : input?.url || '';
          if (urlStr.includes('/rest/v1/ktn_advisors')) {
            throw new Error('simulated_ktn_advisors_outage');
          }
          return world.pgliteSupabase.fetch(input, init);
        },
      });
      const outageCtx = { waitUntil() {}, passThroughOnException() {} };
      const searchOutage = await outageWorker.fetch(
        new Request('https://khongtunhi.com/api/ktn/admin/students/search?q=ngan', {
          headers: { Authorization: `Bearer ${freshAdvToken}` },
        }),
        world.env,
        outageCtx
      );
      expect(searchOutage.status).toBe(503);
      expect((await searchOutage.json()).error).toBe('ADVISOR_LOOKUP_FAILED');

      const changePwdOutage = await outageWorker.fetch(
        new Request('https://khongtunhi.com/api/ktn/auth/change-password', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${freshAdvToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ currentPassword: 'OldPass123', newPassword: 'NewPass456' }),
        }),
        world.env,
        outageCtx
      );
      expect(changePwdOutage.status).toBe(503);
      expect((await changePwdOutage.json()).error).toBe('ADVISOR_LOOKUP_FAILED');

      // 6. Existing backend contracts preserved: unauthenticated, tampered token, malformed cookie, and student -> 403
      const unauthRes = await world.request('/api/ktn/consultations/staff/inbox');
      expect(unauthRes.status).toBe(403);
      expect(unauthRes.json?.error).toBeUndefined();

      const unauthSearch = await world.request('/api/ktn/admin/students/search?q=ngan');
      expect(unauthSearch.status).toBe(403);

      const tamperedRes = await world.request('/api/ktn/consultations/staff/inbox', {
        token: `${activeAdvToken.split('.')[0]}.bad_signature`,
      });
      expect(tamperedRes.status).toBe(403);

      const badCookieRes = await world.request('/api/ktn/consultations/staff/inbox', {
        headers: { Cookie: 'ktn_webapp_token=%ZZ' },
      });
      expect(badCookieRes.status).toBe(403);

      const studentToken = mintKtnSession(
        { email: 'hoangngan@khongtunhi.com', role: 'student' },
        world.env.KTN_SESSION_SECRET
      );
      const studentRes = await world.request('/api/ktn/consultations/staff/inbox', {
        token: studentToken,
      });
      expect(studentRes.status).toBe(403);
      expect(studentRes.json?.error).toBeUndefined();
    });

    it('uses updated 5-6 / 5-18 / 12-18 age copy on /tu-van and exposes MINI-01 & KIDS-01 in local-worker-middleware catalog, web/catalog, and guidance config', async () => {
      // 1. Public /tu-van lead capture & fallback quick menu align with 5-18 age policy (no stale 4-6 / 4-15 / 12-17)
      const htmlRes = consultationPage('test-nonce', { embed: false });
      const html = await htmlRes.text();
      expect(html).toContain('Mầm non (5–6 tuổi)');
      expect(html).toContain('Thiếu niên (12–18 tuổi)');
      expect(html).toContain('Lộ trình trẻ em (5–18 tuổi)');
      expect(html).not.toContain('Mầm non (4–6 tuổi)');
      expect(html).not.toContain('Thiếu niên (12–17 tuổi)');
      expect(html).not.toContain('Lộ trình trẻ em (4–15 tuổi)');

      // 2. local-worker-middleware catalog, web/catalog & guidance config include MINI-01 & KIDS-01 matching DEFAULT_BOT_FLOW
      const localHarness = createLocalWorkerHarness();
      const invokeLocal = async (
        urlPath: string,
        opts: { method?: string; headers?: Record<string, string>; json?: unknown } = {}
      ) => {
        const chunks: Buffer[] =
          opts.json !== undefined ? [Buffer.from(JSON.stringify(opts.json), 'utf8')] : [];
        const req: any = {
          url: urlPath,
          method: (opts.method || 'GET').toUpperCase(),
          headers: {
            host: 'localhost:5173',
            ...(opts.json !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(opts.headers || {}),
          },
          async *[Symbol.asyncIterator]() {
            for (const c of chunks) yield c;
          },
        };
        let statusCode = 200;
        const bodyChunks: Buffer[] = [];
        const res: any = {
          set statusCode(val: number) {
            statusCode = val;
          },
          get statusCode() {
            return statusCode;
          },
          setHeader() {},
          end(data?: Buffer | string) {
            if (data !== undefined && data !== null) {
              bodyChunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8'));
            }
          },
        };
        await localHarness.handleRequest(req, res, () => {});
        const text = Buffer.concat(bodyChunks).toString('utf8');
        return { status: statusCode, json: text ? JSON.parse(text) : null };
      };

      const coursesRes = await invokeLocal('/api/ktn/courses');
      expect(coursesRes.status).toBe(200);
      const catalogList = Array.isArray(coursesRes.json?.courses) ? coursesRes.json.courses : [];
      const mini01 = catalogList.find((c: any) => c.id === '65e7636a0a1b61000825c2ef');
      const kids01 = catalogList.find((c: any) => c.id === '65e769bd637339000870618f');
      expect(mini01).toBeDefined();
      expect(mini01.code).toBe('MINI-01');
      expect(mini01.title).toContain('5 – 6 tuổi');
      expect(kids01).toBeDefined();
      expect(kids01.code).toBe('KIDS-01');

      const adminLogin = await invokeLocal('/api/ktn/auth/login', {
        method: 'POST',
        json: { email: 'quanly@khongtunhi.com', password: localHarness.env.KTN_STAFF_AND_TEST_PASSWORD },
      });
      expect(adminLogin.status).toBe(200);
      const adminToken = adminLogin.json.token;

      const guidanceRes = await invokeLocal('/api/ktn/consultations/staff/guidance', {
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(guidanceRes.status).toBe(200);
      expect(guidanceRes.json.config.course_ids.length).toBeLessThanOrEqual(10);
      expect(guidanceRes.json.config.course_ids).toContain(DEFAULT_BOT_FLOW.kids_branches.age_4_6.course_id);
      expect(guidanceRes.json.config.course_ids).toContain(DEFAULT_BOT_FLOW.kids_branches.age_7_11.course_id);
      expect(guidanceRes.json.config.course_ids).toContain('HSK_MINI');
      expect(guidanceRes.json.config.duration_presets['65e7636a0a1b61000825c2ef']).toBe('3m');
      expect(guidanceRes.json.config.duration_presets['65e769bd637339000870618f']).toBe('3m');
      expect(guidanceRes.json.config.duration_presets['HSK_MINI']).toBe('3m');

      expect(coursesRes.json.courses.find((c: any) => c.id === 'HSK_MINI')?.price).toBe(360000);

      const webCatalogRes = await invokeLocal('/api/ktn/consultations/web/catalog');
      expect(webCatalogRes.status).toBe(200);
      const webCourses = Array.isArray(webCatalogRes.json?.courses) ? webCatalogRes.json.courses : [];
      expect(webCourses.find((c: any) => c.id === '65e7636a0a1b61000825c2ef')?.duration).toBe('3 tháng');
      expect(webCourses.find((c: any) => c.id === '65e7636a0a1b61000825c2ef')?.price).toBe(1080000);
      expect(webCourses.find((c: any) => c.id === '65e769bd637339000870618f')?.duration).toBe('3 tháng');
      expect(webCourses.find((c: any) => c.id === 'HSK_MINI')?.price).toBe(1080000);
      expect(webCourses.find((c: any) => c.id === 'BUNDLE_YCT_ALL')?.price).toBe(2990000);
    });

    it('applies confirmed Sheet A1/A2/A3 decisions in simulateAiReply (VIP Lo 1 5tr, direct Cultural 1:1, HSK_MINI routing)', () => {
      const sampleCourses = [
        { id: '6adadba969897b0002482ca5', code: 'HSK1-30', title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)', price: 360000, ageGroup: 'Mọi lứa tuổi' },
        { id: '65e7636a0a1b61000825c2ef', code: 'MINI-01', title: 'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 5 – 6 tuổi)', price: 360000, ageGroup: '5 – 6 tuổi' },
        { id: '65e769bd637339000870618f', code: 'KIDS-01', title: 'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)', price: 360000, ageGroup: '6 – 11 tuổi' },
        { id: 'HSK_MINI', code: 'HSK-MINI', title: 'Khóa học Tiếng Trung Cấp 2–3 HSK Mini', price: 360000, ageGroup: '12 – 18 tuổi' },
        { id: 'BUNDLE_YCT_ALL', code: 'COMBO-6', title: 'Trọn Bộ 6 Khóa Học Trực Tuyến', price: 2990000, isBundle: true, ageGroup: '5 – 15 tuổi' },
      ];

      const vipReply = simulateAiReply({
        question: 'Lớp VIP Lộ 1 cho bé 8 tuổi bao nhiêu tiền?',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(vipReply.reply).toContain('5.000.000đ');
      expect(vipReply.reply).toContain('2.500.000đ');

      const culturalReply = simulateAiReply({
        question: 'Lớp văn hóa Toán 11 1 kèm 1 giá sao?',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(culturalReply.reply).toContain('1.530.000đ');
      expect(culturalReply.reply).toContain('1.400.000đ');
      expect(culturalReply.reply).toContain('820.000đ');
      expect(culturalReply.reply).toContain('1.250.000đ');
      expect(culturalReply.reply).toContain('1.100.000đ');
      expect(culturalReply.reply).toContain('750.000đ');
      expect(culturalReply.reply).not.toContain('tham khảo');

      const teenReply = simulateAiReply({
        question: 'Bé 13 tuổi cấp 2 muốn học giao tiếp tiếng Trung qua video',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(teenReply.course_id).toBe('HSK_MINI');

      const hskMiniPriceReply = simulateAiReply({
        question: 'Khóa video HSK Mini giá bao nhiêu tiền?',
        courses: sampleCourses,
        policy: draftConsultationPolicy,
      });
      expect(hskMiniPriceReply.course_id).toBe('HSK_MINI');
      expect(hskMiniPriceReply.reply).toContain('360.000đ/tháng');
      expect(hskMiniPriceReply.reply).toContain('1.080.000đ');
    });

    it('computes duration-aware pricing and maps HSK_MINI catalog/order to HSK1-30 izTeach provisioning on real worker + PGlite', async () => {
      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        const migrationSql = fs.readFileSync(
          path.join(TEST_REPO_ROOT, 'supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql'),
          'utf8'
        );
        await world.db.exec(migrationSql);

        const adminToken = mintKtnSession(
          { email: 'quanly@khongtunhi.com', name: 'Quản Lý KTN', role: 'admin' },
          world.env.KTN_SESSION_SECRET
        );

        // 1. POST /api/ktn/orders computes duration-scaled pricing for HSK_MINI and preserves BUNDLE_YCT_ALL 2,990,000đ
        const ord1m = await world.request('/api/ktn/orders', {
          method: 'POST',
          json: {
            studentName: 'Lê Minh Anh',
            studentEmail: 'minhanh.1m@example.com',
            phone: '0912000101',
            courseId: 'HSK-MINI',
            durationPreset: '1m',
          },
        });
        expect(ord1m.status).toBe(200);
        expect(ord1m.json.order.course_id).toBe('HSK_MINI');
        expect(ord1m.json.order.amount).toBe(360000);

        const ord2m = await world.request('/api/ktn/orders', {
          method: 'POST',
          json: {
            studentName: 'Lê Minh Anh 2m',
            studentEmail: 'minhanh.2m@example.com',
            phone: '0912000102',
            courseId: 'HSK_MINI',
            durationPreset: '2m',
          },
        });
        expect(ord2m.status).toBe(200);
        expect(ord2m.json.order.course_id).toBe('HSK_MINI');
        expect(ord2m.json.order.amount).toBe(720000);

        const ord3m = await world.request('/api/ktn/orders', {
          method: 'POST',
          json: {
            studentName: 'Lê Minh Anh 3m',
            studentEmail: 'minhanh.3m@example.com',
            phone: '0912000103',
            courseId: 'HSK_MINI',
            durationPreset: '3m',
          },
        });
        expect(ord3m.status).toBe(200);
        expect(ord3m.json.order.course_id).toBe('HSK_MINI');
        expect(ord3m.json.order.amount).toBe(1080000);

        const ordCombo = await world.request('/api/ktn/orders', {
          method: 'POST',
          json: {
            studentName: 'Trần Combo',
            studentEmail: 'combo.3m@example.com',
            phone: '0912000104',
            courseId: 'BUNDLE_YCT_ALL',
            durationPreset: '3m',
          },
        });
        expect(ordCombo.status).toBe(200);
        expect(ordCombo.json.order.course_id).toBe('BUNDLE_YCT_ALL');
        expect(ordCombo.json.order.amount).toBe(2990000);

        // 2. Mark HSK_MINI 3m (1,080,000đ) paid+called and approve -> provisions HSK1-30 on izTeach while keeping order.course_id='HSK_MINI'
        const patchRes = await world.request('/api/ktn/orders/update', {
          method: 'POST',
          token: adminToken,
          json: {
            orderId: ord3m.json.orderId,
            contactStatus: 'called',
            paymentDetailedStatus: 'verified_paid',
            paymentTxRef: 'VCB-HSKMINI-1080K',
            paymentReceivedAmount: 1080000,
          },
        });
        expect(patchRes.status).toBe(200);
        expect(patchRes.json.order.payment_status).toBe('paid');

        world.pgliteSupabase.clearUpstreamCalls();
        const approveRes = await world.request('/api/ktn/orders/approve', {
          method: 'POST',
          token: adminToken,
          json: {
            orderId: ord3m.json.orderId,
            confirmActivation: true,
            studentEmail: 'minhanh.3m@example.com',
          },
        });
        expect(approveRes.status).toBe(200);
        expect(approveRes.json.ok).toBe(true);

        const addProductsCalls = world.pgliteSupabase.upstreamCalls.izteach.filter((c: any) =>
          String(c.url || '').includes('/prod/user-permission/add-products/')
        );
        expect(addProductsCalls.length).toBeGreaterThanOrEqual(1);
        expect(addProductsCalls[addProductsCalls.length - 1].body.productIds).toEqual([
          '6adadba969897b0002482ca5',
        ]);

        const approvedRow = await world.db.query(
          'SELECT course_id, amount, approval_status FROM public.ktn_orders WHERE order_id = $1',
          [ord3m.json.orderId]
        );
        expect(approvedRow.rows[0]).toEqual({
          course_id: 'HSK_MINI',
          amount: 1080000,
          approval_status: 'approved',
        });

        // 3. Consultation staff create_order respects durationPreset (1m=360k, 3m=1080k, COMBO-6=2990k)
        const zaloEv = await world.postZaloEvent({
          event_name: 'user_send_text',
          sender: { id: 'zalo-hskmini-order', name: 'Phụ huynh Minh' },
          message: { msg_id: 'msg-hskmini-1', text: 'Gặp tư vấn viên' },
        });
        const convId = zaloEv.json.consultation_id;

        const crm1m = await world.request(`/api/ktn/consultations/staff/thread/${convId}/create_order`, {
          method: 'POST',
          token: adminToken,
          json: {
            requestId: crypto.randomUUID(),
            courseId: 'HSK_MINI',
            durationPreset: '1m',
            name: 'Học viên CRM 1m',
            email: 'crm1m@example.com',
            phone: '0912000201',
          },
        });
        expect(crm1m.status).toBe(200);
        expect(crm1m.json.amount).toBe(360000);

        const crm3m = await world.request(`/api/ktn/consultations/staff/thread/${convId}/create_order`, {
          method: 'POST',
          token: adminToken,
          json: {
            requestId: crypto.randomUUID(),
            courseId: 'HSK_MINI',
            durationPreset: '3m',
            name: 'Học viên CRM 3m',
            email: 'crm3m@example.com',
            phone: '0912000202',
          },
        });
        expect(crm3m.status).toBe(200);
        expect(crm3m.json.amount).toBe(1080000);

        const crmCombo = await world.request(`/api/ktn/consultations/staff/thread/${convId}/create_order`, {
          method: 'POST',
          token: adminToken,
          json: {
            requestId: crypto.randomUUID(),
            courseId: 'BUNDLE_YCT_ALL',
            durationPreset: '3m',
            name: 'Học viên Combo',
            email: 'crmcombo@example.com',
            phone: '0912000203',
          },
        });
        expect(crmCombo.status).toBe(200);
        expect(crmCombo.json.amount).toBe(2990000);
      } finally {
        await world.close();
      }
    });

    it('applies 20261124_ktn_course_pricing_and_hsk_mini.sql idempotently on PGlite without overwriting custom payment defaults', async () => {
      const db = new PGlite({ extensions: { pg_trgm } });
      try {
        await db.exec(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
          END $$;
          GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        `);
        await db.exec(fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase_schema.sql'), 'utf8'));

        // Simulate pre-migration legacy DB values (890k / 1500k and missing HSK_MINI)
        await db.exec(`
          UPDATE public.ktn_courses SET price = 890000, old_price = 1500000 WHERE course_id <> 'BUNDLE_YCT_ALL';
          DELETE FROM public.ktn_courses WHERE course_id = 'HSK_MINI';
          UPDATE public.ktn_payment_config SET default_amount = 890000 WHERE id = 'default';
        `);

        const migrationSql = fs.readFileSync(
          path.join(TEST_REPO_ROOT, 'supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql'),
          'utf8'
        );
        await db.exec(migrationSql);
        await db.exec(migrationSql);

        const coursesRes = await db.query<{
          course_id: string;
          code: string;
          price: number;
          old_price: number;
          is_bundle: boolean;
          sort_order: number;
        }>('SELECT course_id, code, price, old_price, is_bundle, sort_order FROM public.ktn_courses ORDER BY sort_order ASC');

        const nonBundles = coursesRes.rows.filter((r) => !r.is_bundle);
        expect(nonBundles.length).toBeGreaterThanOrEqual(13);
        for (const row of nonBundles) {
          expect(row.price).toBe(360000);
          expect(row.old_price).toBe(600000);
        }

        const byId = new Map(coursesRes.rows.map((r) => [r.course_id, r]));
        expect(byId.get('BUNDLE_YCT_ALL')?.price).toBe(2990000);
        expect(byId.get('BUNDLE_YCT_ALL')?.old_price).toBe(6000000);
        expect(byId.get('65e7636a0a1b61000825c2ef')?.sort_order).toBe(12);
        expect(byId.get('65e769bd637339000870618f')?.sort_order).toBe(13);
        expect(byId.get('HSK_MINI')?.code).toBe('HSK-MINI');
        expect(byId.get('HSK_MINI')?.sort_order).toBe(14);

        const payCfgAfterFirst = await db.query<{ default_amount: number }>(
          "SELECT default_amount FROM public.ktn_payment_config WHERE id = 'default'"
        );
        expect(payCfgAfterFirst.rows[0]?.default_amount).toBe(360000);

        // Custom non-890k default_amount MUST NOT be clobbered on re-run
        await db.exec("UPDATE public.ktn_payment_config SET default_amount = 500000 WHERE id = 'default';");
        await db.exec(migrationSql);
        const payCfgCustom = await db.query<{ default_amount: number }>(
          "SELECT default_amount FROM public.ktn_payment_config WHERE id = 'default'"
        );
        expect(payCfgCustom.rows[0]?.default_amount).toBe(500000);
      } finally {
        await db.close();
      }
    });

    it('dispatches per-turn Web Push notifications via dispatchWebPushForQuery on Web, handoff, Zalo OA, assign, and order events', async () => {
      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        const pushCalls: Array<{
          eventType: string;
          eventId: string;
          recipientEmails: string[];
          title: string;
          body: string;
          actionUrl: string;
        }> = [];
        world.worker.__consultationDependencies.dispatchWebPushForQuery = async (
          _env: any,
          _queryFilter: string,
          payload: any,
          meta: any
        ) => {
          pushCalls.push({
            eventType: String(meta?.eventType || ''),
            eventId: String(meta?.eventId || ''),
            recipientEmails: Array.isArray(meta?.recipientEmails) ? [...meta.recipientEmails] : [],
            title: String(payload?.title || ''),
            body: String(payload?.body || ''),
            actionUrl: String(payload?.action_url || payload?.url || ''),
          });
          return { ok: true, pushAccepted: 1, pushFailed: 0 };
        };

        const migrationSql = fs.readFileSync(
          path.join(TEST_REPO_ROOT, 'supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql'),
          'utf8'
        );
        await world.db.exec(migrationSql);

        const adminToken = mintKtnSession(
          { email: 'quanly@khongtunhi.com', name: 'Quản Lý KTN', role: 'admin' },
          world.env.KTN_SESSION_SECRET
        );

        // 1. Web bot-handled turn (unassigned) -> notifies active advisors
        const webStart = await world.request('/api/ktn/consultations/web/start', { method: 'POST' });
        expect(webStart.status).toBe(200);
        const webToken = webStart.json.token;

        pushCalls.length = 0;
        const turn1 = await world.request('/api/ktn/consultations/web/message', {
          method: 'POST',
          token: webToken,
          json: {
            requestId: crypto.randomUUID(),
            body: 'Khóa HSK 1 học phí bao nhiêu?',
          },
        });
        expect(turn1.status).toBe(200);
        expect(pushCalls).toHaveLength(1);
        expect(pushCalls[0].eventType).toBe('consultation_turn');
        expect(pushCalls[0].recipientEmails).toContain('advisor.an@khongtunhi.com');
        expect(pushCalls[0].actionUrl).toContain('#/admin/consultations?thread=');
        expect(pushCalls[0].actionUrl).toContain('&channel=web');

        // 2. Web handoff turn -> single consultation_handoff push (never duplicate)
        pushCalls.length = 0;
        const handoffTurn = await world.request('/api/ktn/consultations/web/message', {
          method: 'POST',
          token: webToken,
          json: {
            requestId: crypto.randomUUID(),
            body: 'Gặp tư vấn viên giúp chị nhé',
          },
        });
        expect(handoffTurn.status).toBe(200);
        expect(pushCalls).toHaveLength(1);
        expect(pushCalls[0].eventType).toBe('consultation_handoff');

        // Extract conversation id from thread actionUrl
        const convIdMatch = pushCalls[0].actionUrl.match(/thread=([^&]+)/);
        const convId = convIdMatch ? decodeURIComponent(convIdMatch[1]) : '';
        expect(convId).toBeTruthy();

        // 3. Manager assigns conversation to advisor.an -> sends consultation_assigned specifically to advisor.an
        pushCalls.length = 0;
        const assignRes = await world.request(`/api/ktn/consultations/staff/thread/${convId}/assign`, {
          method: 'POST',
          token: adminToken,
          json: { email: 'advisor.an@khongtunhi.com' },
        });
        expect(assignRes.status).toBe(200);
        expect(pushCalls).toHaveLength(1);
        expect(pushCalls[0].eventType).toBe('consultation_assigned');
        expect(pushCalls[0].recipientEmails).toEqual(['advisor.an@khongtunhi.com']);

        // 4. Subsequent customer turn on assigned conversation notifies ONLY owner_email (advisor.an)
        pushCalls.length = 0;
        const turnOwned = await world.request('/api/ktn/consultations/web/message', {
          method: 'POST',
          token: webToken,
          json: {
            requestId: crypto.randomUUID(),
            body: 'Chị muốn đăng ký gói 3 tháng cho bé',
          },
        });
        expect(turnOwned.status).toBe(200);
        expect(pushCalls).toHaveLength(1);
        expect(pushCalls[0].eventType).toBe('consultation_turn');
        expect(pushCalls[0].recipientEmails).toEqual(['advisor.an@khongtunhi.com']);

        // 5. Web order creation notifies owner + active manager with consultation_order
        pushCalls.length = 0;
        const ordRes = await world.request('/api/ktn/consultations/web/order', {
          method: 'POST',
          token: webToken,
          json: {
            requestId: crypto.randomUUID(),
            courseId: '6adadba969897b0002482ca5',
            name: 'Phụ huynh Web',
            email: 'phuhuynh.push@example.com',
            phone: '0912345678',
          },
        });
        expect(ordRes.status).toBe(200);
        expect(pushCalls).toHaveLength(1);
        expect(pushCalls[0].eventType).toBe('consultation_order');
        expect(pushCalls[0].recipientEmails).toContain('advisor.an@khongtunhi.com');
        expect(pushCalls[0].recipientEmails).toContain('quanly@khongtunhi.com');

        // 6. Zalo OA inbound turn dispatches consultation_turn with channel=zalo_oa
        pushCalls.length = 0;
        const zaloRes = await world.postZaloEvent({
          event_name: 'user_send_text',
          sender: { id: 'zalo-push-user-1', name: 'Mẹ Bé Bông' },
          message: { msg_id: 'msg-zalo-push-1', text: 'Bé 6 tuổi học khóa nào ạ?' },
        });
        expect(zaloRes.status).toBe(200);
        expect(pushCalls.length).toBeGreaterThanOrEqual(1);
        const zaloPush = pushCalls[0];
        expect(zaloPush.eventType).toBe('consultation_turn');
        expect(zaloPush.actionUrl).toContain('&channel=zalo_oa');
      } finally {
        await world.close();
      }
    });

    it('allows advisor role to call POST /api/ktn/push/send for self-test while blocking targeting another email with 403', async () => {
      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        const advisorToken = mintKtnSession(
          { email: 'advisor.an@khongtunhi.com', name: 'Tư vấn An', role: 'advisor' },
          world.env.KTN_SESSION_SECRET
        );

        // Without VAPID_PRIVATE_KEY -> enters /api/ktn/push/send (503 MISSING_VAPID_PRIVATE_KEY, NOT 403 ADVISOR_SCOPE_FORBIDDEN)
        const noVapidRes = await world.request('/api/ktn/push/send', {
          method: 'POST',
          token: advisorToken,
          json: { eventType: 'self_test_push' },
        });
        expect(noVapidRes.status).toBe(503);
        expect(noVapidRes.json?.error).toBe('MISSING_VAPID_PRIVATE_KEY');

        // With VAPID_PRIVATE_KEY -> self-test succeeds cleanly (200 NO_ACTIVE_PUSH_SUBSCRIPTION in sandbox)
        Object.assign(world.env, { VAPID_PRIVATE_KEY: 'test-vapid-private-key' });
        const selfRes = await world.request('/api/ktn/push/send', {
          method: 'POST',
          token: advisorToken,
          json: { eventType: 'self_test_push' },
        });
        expect(selfRes.status).toBe(200);
        expect(selfRes.json?.targetEmail).toBe('advisor.an@khongtunhi.com');
        expect(selfRes.json?.ok).toBe(false);
        expect(selfRes.json?.reason).toBe('NO_ACTIVE_PUSH_SUBSCRIPTION');

        // Targeting another user -> strictly 403 FORBIDDEN_TARGET_EMAIL
        const otherTargetRes = await world.request('/api/ktn/push/send', {
          method: 'POST',
          token: advisorToken,
          json: { targetEmail: 'quanly@khongtunhi.com', eventType: 'self_test_push' },
        });
        expect(otherTargetRes.status).toBe(403);
        expect(otherTargetRes.json?.error).toBe('FORBIDDEN_TARGET_EMAIL');
      } finally {
        await world.close();
      }
    });

    it('handles chaotic customer turns (no false handoff, age correction, multi-child, pre-checkout gate, 1-tap lazy quick replies & /staff/guidance/learn)', async () => {
      // 1. Mid-chat age correction & multi-child + mixed subject extraction
      const corrected = extractLeadMetadata('Bé nhà chị 8 tuổi... à nhầm bé 7 tuổi sinh cuối năm');
      expect(corrected.patch.child_age).toBe(7);

      const twoKids = extractLeadMetadata('Nhà chị có 2 bé, đứa 5 tuổi và anh lớp 7 12 tuổi học chung được không?');
      expect(twoKids.patch.multi_child).toBe(true);
      expect(twoKids.patch.child_ages).toEqual([5, 12]);
      expect(twoKids.patch.child_age).toBe(12);

      const mixed = extractLeadMetadata('Bé nhà chị 6 tuổi học Mini, à mà chị đi làm văn phòng muốn học 1 kèm 1 buổi tối luôn');
      expect(mixed.patch.active_subject).toBe('both');

      // 2. Contextual 1-tap lazy quick replies stay under 5 chips and match context
      const kidsChips = buildContextualQuickReplies({ topics: ['video_courses'], leadMeta: { flow: 'parent_child' }, recommendedCourseId: '65e769bd637339000870618f', text: 'Bé 8 tuổi học gì' });
      expect(kidsChips.some((c: any) => c.id === 'FLOW_PRE_CHECKOUT')).toBe(true);
      expect(kidsChips.some((c: any) => c.id === 'LAZY_WEB_VS_ZOOM')).toBe(true);
      const preCheckoutRes = resolveTelegramFlowStep({ command: 'FLOW_PRE_CHECKOUT', courses: [{ id: '65e769bd637339000870618f', title: 'Tiếng Trung Trẻ Em 1', price: 360000, duration: '1 tháng' }], leadMeta: { recommended_course_id: '65e769bd637339000870618f' } });
      expect(preCheckoutRes.quickReplies.map((q: any) => q.id)).toEqual(['MENU_HANDOFF', 'OPEN_ORDER_FORM', 'FLOW_MORE_QUESTIONS']);

      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        await world.db.query(
          "UPDATE public.ktn_consultation_guidance SET examples = $1::jsonb, policy = $2 WHERE id = 'default'",
          [JSON.stringify(draftConsultationExamples), draftConsultationPolicy]
        );

        const start = await world.startWebChat();
        const webToken = start.token;
        const sendTurn = (body: string, menuCommand?: string) =>
          world.request('/api/ktn/consultations/web/message', {
            method: 'POST',
            token: webToken,
            json: { requestId: crypto.randomUUID(), body, ...(menuCommand ? { menuCommand } : {}) }
          });

        // 3a. Hypothetical refund, wrong-transfer, and bot-identity turns must stay in 'bot' (NOT false handoff)
        for (const chaoticHypothetical of [
          'Ủa em là bot hay tư vấn viên vậy? Chỗ kia nhân viên chán lắm.',
          'Ví dụ đăng ký xong lỡ con không hợp thì chính sách hoàn tiền thế nào em?',
          'Nhỡ chị chuyển khoản nhầm nội dung thì có mất tiền không em?'
        ]) {
          const r = await sendTurn(chaoticHypothetical);
          expect(r.status).toBe(200);
          const thr = await world.request('/api/ktn/consultations/web/thread', { token: webToken });
          expect(thr.json.status, `False handoff on "${chaoticHypothetical}"`).toBe('bot');
          expect(thr.json.quickReplies.length).toBeGreaterThanOrEqual(3);
        }

        // 3b. Direct impatient checkout demand -> triggers 2-choice pre-checkout confirmation BEFORE opening QR
        const impatient = await sendTurn('Thôi đừng giải thích nữa, gửi stk chị ck luôn');
        expect(impatient.status).toBe(200);
        const thrGate = await world.request('/api/ktn/consultations/web/thread', { token: webToken });
        expect(thrGate.json.status).toBe('bot');
        expect(thrGate.json.leadMeta?.flow_step).toBe('FLOW_PRE_CHECKOUT');
        expect(thrGate.json.messages.at(-1)?.body).toContain('trò chuyện trực tiếp thêm với tư vấn viên trước khi chuyển khoản');
        expect(thrGate.json.quickReplies.map((q: any) => q.id)).toEqual([
          'MENU_HANDOFF',
          'OPEN_ORDER_FORM',
          'FLOW_MORE_QUESTIONS'
        ]);

        // Clicking FLOW_MORE_QUESTIONS gives 6 lazy 1-tap chips
        await sendTurn('Mình còn thắc mắc thêm', 'FLOW_MORE_QUESTIONS');
        const thrMore = await world.request('/api/ktn/consultations/web/thread', { token: webToken });
        expect(thrMore.json.status).toBe('bot');
        expect(thrMore.json.quickReplies.length).toBeGreaterThanOrEqual(5);

        // Real complaint / payment failure MUST still trigger immediate handoff (waiting or auto-assigned open)
        await sendTurn('Chị chuyển tiền rồi mà chưa thấy mở khóa học');
        const thrErr = await world.request('/api/ktn/consultations/web/thread', { token: webToken });
        expect(['waiting', 'open']).toContain(thrErr.json.status);
        expect(thrErr.json.advisorAssigned).toBe(true);

        // 4. Continuous learning endpoint POST /staff/guidance/learn (works for advisor, auto-redacts PII)
        const advisorToken = mintKtnSession(
          { email: 'advisor.an@khongtunhi.com', name: 'Tư vấn An', role: 'advisor' },
          world.env.KTN_SESSION_SECRET
        );
        const learnRes = await world.request('/api/ktn/consultations/staff/guidance/learn', {
          method: 'POST',
          token: advisorToken,
          json: {
            question: 'Khách ở Nhật gọi 0901234567 hoặc email test@example.com hỏi học lúc 6h sáng',
            answer: 'Chuyển tư vấn viên kiểm tra ca giáo viên 6h sáng và thanh toán cho phụ huynh ở Nhật, không nhắn test@example.com.'
          }
        });
        expect(learnRes.status).toBe(200);
        expect(learnRes.json.ok).toBe(true);
        expect(learnRes.json.added).toBe(true);
        expect(learnRes.json.total).toBe(103);
        expect(learnRes.json.maxExamples).toBe(120);
        expect(learnRes.json.example.question).not.toContain('0901234567');
        expect(learnRes.json.example.question).not.toContain('test@example.com');
        expect(learnRes.json.example.answer).not.toContain('test@example.com');
      } finally {
        await world.close();
      }
    });
  });
});
