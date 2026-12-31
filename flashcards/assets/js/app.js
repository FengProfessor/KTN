/**
 * KHỔNG TỬ NHÍ • FLASHCARD & LUYỆN VIẾT CHỮ HÁN (LỘ 1 – LỘ 7)
 * Cơ chế ôn tập đơn giản cố định 1–3–7–14–30 ngày (Không dùng FSRS / SM-2 / Anki)
 */

(function () {
  'use strict';

  // Lịch giãn ngày cố định khi bấm "Nhớ rồi": 1 -> 3 -> 7 -> 14 -> 30 ngày
  const FIXED_REVIEW_DAYS = [1, 3, 7, 14, 30];

  const LANG_STORAGE_KEY = 'ktn_app_lang';
  const LANG_COOKIE_NAME = 'ktn_lang';

  function readLangCookie() {
    try {
      const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + LANG_COOKIE_NAME + '=([^;]+)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (_) { return ''; }
  }

  function persistAppLang(nextLang) {
    const clean = nextLang === 'en' ? 'en' : 'vi';
    try { localStorage.setItem(LANG_STORAGE_KEY, clean); } catch (_) {}
    try { document.cookie = LANG_COOKIE_NAME + '=' + clean + '; path=/; max-age=31536000; SameSite=Lax'; } catch (_) {}
    if (document.documentElement) document.documentElement.lang = clean;
    return clean;
  }

  function resolveInitialLang() {
    if (/^\/en\/flashcards(?:\/|$)/i.test(window.location.pathname || '')) return persistAppLang('en');
    try {
      const q = (new URLSearchParams(window.location.search || '').get('lang') || '').toLowerCase();
      if (q === 'en' || q === 'vi') return persistAppLang(q);
    } catch (_) {}
    if (window.__KTN_INITIAL_LANG__ === 'en' || window.__KTN_INITIAL_LANG__ === 'vi') {
      return persistAppLang(window.__KTN_INITIAL_LANG__);
    }
    if (document.documentElement) document.documentElement.lang = 'vi';
    return 'vi';
  }

  let currentLang = resolveInitialLang();
  const tr = (vi, en) => (currentLang === 'en' ? en : vi);

  const LEVEL_LABELS_VI = {
    lo1: 'Lộ 1 • 90 Thẻ Từ Vựng',
    lo2: 'Lộ 2 • 109 Thẻ Từ Vựng',
    lo3: 'Lộ 3 • 96 Thẻ Từ Vựng',
    lo4: 'Lộ 4 • 100 Thẻ Từ Vựng',
    lo5: 'Lộ 5 • 92 Thẻ Từ Vựng',
    lo6: 'Lộ 6 • 88 Thẻ Từ Vựng',
    lo7: 'Lộ 7 • 30 Thẻ Từ Vựng',
  };
  const LEVEL_LABELS_EN = {
    lo1: 'Track 1 • 90 Vocabulary Cards',
    lo2: 'Track 2 • 109 Vocabulary Cards',
    lo3: 'Track 3 • 96 Vocabulary Cards',
    lo4: 'Track 4 • 100 Vocabulary Cards',
    lo5: 'Track 5 • 92 Vocabulary Cards',
    lo6: 'Track 6 • 88 Vocabulary Cards',
    lo7: 'Track 7 • 30 Vocabulary Cards',
  };
  const LEVEL_LABELS = LEVEL_LABELS_VI;
  const getLevelLabel = (lvl) => (currentLang === 'en' ? LEVEL_LABELS_EN[lvl] : LEVEL_LABELS_VI[lvl]) || lvl;

  const CATEGORY_EN = {
    'Giao tiếp & Đời sống': 'Daily Life',
    'Gia đình & Con người': 'Family & People',
    'Trường học & Ngôn ngữ': 'School & Language',
    'Hình dáng & Tính chất': 'Shapes & Traits',
    'Thời gian & Thời tiết': 'Time & Weather',
    'Hành động': 'Actions',
    'Nhà cửa & Đồ vật': 'Home & Objects',
    'Phương hướng & Vị trí': 'Directions & Places',
    'Thiên nhiên': 'Nature',
    'Mua sắm & Ẩm thực': 'Shopping & Food',
    'Số & Đo lường': 'Numbers & Measures',
    'Phương tiện & Đi lại': 'Transport & Travel',
    'Thể thao & Giải trí': 'Sports & Fun',
    'Sức khỏe & Cơ thể': 'Health & Body',
    'Địa điểm & Du lịch': 'Places & Travel',
    'Thiên nhiên & Môi trường': 'Nature & Environment',
    'Màu sắc & Trang phục': 'Colors & Clothing',
    'Nghệ thuật & Giải trí': 'Arts & Culture',
    'Văn hóa & Lễ hội': 'Culture & Festivals',
    'Ẩm thực': 'Food & Drinks',
    'Công việc & Cá nhân': 'Work & Personal',
    'Từ vựng Lộ 4': 'Track 4 Core',
    'Từ vựng Lộ 5': 'Track 5 Core',
    'Từ vựng Lộ 6': 'Track 6 Core',
    'Động vật': 'Animals',
    'Chào hỏi': 'Greetings',
    'Giới thiệu & Quốc gia': 'Intros & Countries',
    'Địa điểm & Thành phố': 'Places & Cities',
    'Đại từ chỉ định': 'Demonstratives',
    'Gia đình': 'Family',
    'Động vật & Sở hữu': 'Animals & Possession',
    'Số đếm': 'Numbers',
    'Nhà ở & Phòng': 'Homes & Rooms',
    'Đồ uống & Trái cây': 'Drinks & Fruit',
    'Sở thích & Mong muốn': 'Hobbies & Wishes',
    'Món ăn & Thực phẩm': 'Food & Meals',
    'Các thứ trong tuần': 'Days of the Week',
    'Môn học & Ngôn ngữ': 'Subjects & Languages',
    'Thời gian & Giờ giấc': 'Time & Hours',
    'Khuôn viên trường học': 'School Campus',
  };

  function getLevelCards(levelKey) {
    if (window.FLASHCARDS_DATA_BY_LEVEL && window.FLASHCARDS_DATA_BY_LEVEL[levelKey]) {
      return window.FLASHCARDS_DATA_BY_LEVEL[levelKey];
    }
    return window.FLASHCARDS_DATA || [];
  }

  function formatDateYMD(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysYMD(baseYMD, daysToAdd) {
    const parts = (baseYMD || formatDateYMD(new Date())).split('-').map(Number);
    const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0);
    dt.setDate(dt.getDate() + daysToAdd);
    return formatDateYMD(dt);
  }

  function getTodayYMD() {
    if (window.__KTN_MOCK_TODAY__) return window.__KTN_MOCK_TODAY__;
    return formatDateYMD(new Date());
  }

  const savedLevel = localStorage.getItem('ktn_flashcard_active_level') || 'lo1';

  const state = {
    activeLevel: LEVEL_LABELS[savedLevel] ? savedLevel : 'lo1',
    allCards: [],
    filteredCards: [],
    currentIndex: 0,
    isFlipped: false,
    activeCategory: 'all',
    drawerFilter: 'all',
    drawerSearchQuery: '',
    // Map<cardId, { cardId, level, reviewStep, nextReviewDate, lastReviewedAt, status }>
    recordsMap: {},
    // Legacy compatibility sets
    reviewSet: new Set(),
    masteredSet: new Set(),
    // HanziWriter state
    activeWriter: null,
    compoundWriters: [],
    isCompoundMode: false,
    compoundQuizActiveIdx: 0,
    currentCharList: [],
    activeCharIdx: 0,
    showOutline: true,
    isQuizMode: false,
  };

  state.allCards = getLevelCards(state.activeLevel);
  state.filteredCards = [...state.allCards];

  const dom = {
    levelSelect: document.getElementById('levelSelect'),
    networkBadge: document.getElementById('networkBadge'),
    categoryNav: document.getElementById('categoryNav'),
    progressBarFill: document.getElementById('progressBarFill'),
    currentCardIndexText: document.getElementById('currentCardIndexText'),
    currentCardStatus: document.getElementById('currentCardStatus'),
    headerWordCount: document.getElementById('headerWordCount'),
    todayReviewBanner: document.getElementById('todayReviewBanner'),
    todayReviewMessage: document.getElementById('todayReviewMessage'),
    dueTodayBannerNum: document.getElementById('dueTodayBannerNum'),
    btnStartTodayReview: document.getElementById('btnStartTodayReview'),
    statDuePill: document.getElementById('statDuePill'),
    statRememberedPill: document.getElementById('statRememberedPill'),
    statRelearnPill: document.getElementById('statRelearnPill'),
    statDueCount: document.getElementById('statDueCount'),
    statRememberedCount: document.getElementById('statRememberedCount'),
    statRelearnCount: document.getElementById('statRelearnCount'),
    cardArena: document.getElementById('cardArena'),
    cardScene: document.getElementById('cardScene'),
    flashcard: document.getElementById('flashcard'),
    cardFrontImg: document.getElementById('cardFrontImg'),
    cardFrontCanvas: document.getElementById('cardFrontCanvas'),
    cardBackImg: document.getElementById('cardBackImg'),
    btnAudioFront: document.getElementById('btnAudioFront'),
    btnAudioBack: document.getElementById('btnAudioBack'),
    audioFrontLabel: document.getElementById('audioFrontLabel'),
    audioBackLabel: document.getElementById('audioBackLabel'),
    btnBackToPortal: document.getElementById('btnBackToPortal'),
    btnLangToggle: document.getElementById('btnLangToggle'),
    btnShortcutsHelp: document.getElementById('btnShortcutsHelp'),
    shortcutsHelpPopover: document.getElementById('shortcutsHelpPopover'),
    btnPrev: document.getElementById('btnPrev'),
    btnNext: document.getElementById('btnNext'),
    btnFlip: document.getElementById('btnFlip'),
    btnOpenWrite: document.getElementById('btnOpenWrite'),
    btnMarkReview: document.getElementById('btnMarkReview'),
    btnMarkMastered: document.getElementById('btnMarkMastered'),
    forgotSubHint: document.getElementById('forgotSubHint'),
    rememberedSubHint: document.getElementById('rememberedSubHint'),
    writeModal: document.getElementById('writeModal'),
    btnCloseWrite: document.getElementById('btnCloseWrite'),
    btnWriteAudio: document.getElementById('btnWriteAudio'),
    writeWordTitle: document.getElementById('writeWordTitle'),
    writePinyinTitle: document.getElementById('writePinyinTitle'),
    writeCharTabs: document.getElementById('writeCharTabs'),
    singleMeiziContainer: document.getElementById('singleMeiziContainer'),
    compoundMeiziContainer: document.getElementById('compoundMeiziContainer'),
    hanziWriterTarget: document.getElementById('hanziWriterTarget'),
    strokeOfflineNotice: document.getElementById('strokeOfflineNotice'),
    btnAnimateStroke: document.getElementById('btnAnimateStroke'),
    btnQuizStroke: document.getElementById('btnQuizStroke'),
    btnResetStroke: document.getElementById('btnResetStroke'),
    btnToggleOutline: document.getElementById('btnToggleOutline'),
    quizSuccessOverlay: document.getElementById('quizSuccessOverlay'),
    quizMistakeFeedback: document.getElementById('quizMistakeFeedback'),
    btnNextCharOrClose: document.getElementById('btnNextCharOrClose'),
    btnDrawerOpen: document.getElementById('btnDrawerOpen'),
    btnDrawerClose: document.getElementById('btnDrawerClose'),
    wordDrawerBackdrop: document.getElementById('wordDrawerBackdrop'),
    drawerWordList: document.getElementById('drawerWordList'),
    drawerSubtitle: document.getElementById('drawerSubtitle'),
    drawerSearchInput: document.getElementById('drawerSearchInput'),
    drawerFilterChips: document.querySelectorAll('.drawer-chip'),
    toastMessage: document.getElementById('toastMessage'),
    nativeAudioPlayer: document.getElementById('nativeAudioPlayer'),
  };

  // ==============================================================
  // STORAGE & MIGRATION (Phase 2)
  // Lưu tối thiểu: cardId, level, reviewStep, nextReviewDate, lastReviewedAt
  // ==============================================================
  function getActiveKtnUserId() {
    try {
      const raw =
        localStorage.getItem('ktn_sll_persistent_auth_v2') ||
        localStorage.getItem('ktn_user') ||
        localStorage.getItem('user');
      if (!raw) return '';
      const u = JSON.parse(raw);
      return String(u?.email || u?.id || u?.username || '').trim().toLowerCase();
    } catch {
      return '';
    }
  }

  function getSrsStorageKey(level) {
    const lvl = level || state.activeLevel;
    const uid = getActiveKtnUserId();
    return uid ? `ktn_flashcard_user_${uid}_${lvl}` : `ktn_flashcard_srs_v2_${lvl}`;
  }

  function getLegacyStorageKey(level) {
    return `ktn_flashcard_progress_${level || state.activeLevel}`;
  }

  function syncLegacySetsFromRecords() {
    state.reviewSet = new Set();
    state.masteredSet = new Set();
    Object.values(state.recordsMap).forEach(rec => {
      if (!rec || !rec.cardId) return;
      if (rec.reviewStep >= 1) {
        state.masteredSet.add(rec.cardId);
      } else if (rec.status === 'forgot' || rec.reviewStep === 0) {
        state.reviewSet.add(rec.cardId);
      }
    });
  }

  function loadProgress() {
    state.recordsMap = {};
    const today = getTodayYMD();
    const validCardIds = new Set((state.allCards || []).map(c => Number(c.id)));

    try {
      const rawV2 = localStorage.getItem(getSrsStorageKey());
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach(k => {
            const rec = parsed[k];
            if (rec && rec.cardId != null) {
              const cid = Number(rec.cardId);
              if (rec.level && rec.level !== state.activeLevel) return;
              if (validCardIds.size > 0 && !validCardIds.has(cid)) return;
              state.recordsMap[cid] = {
                cardId: cid,
                level: state.activeLevel,
                reviewStep: Number(rec.reviewStep || 0),
                nextReviewDate: rec.nextReviewDate || today,
                lastReviewedAt: rec.lastReviewedAt || new Date().toISOString(),
                status: rec.status || (Number(rec.reviewStep) > 0 ? 'remembered' : 'forgot'),
              };
            }
          });
        }
      }

      // Chuyển đổi có kiểm soát từ dữ liệu cũ "Cần ôn / Đã thuộc"
      const rawLegacy = localStorage.getItem(getLegacyStorageKey());
      if (rawLegacy && !getActiveKtnUserId()) {
        const leg = JSON.parse(rawLegacy);
        let migrated = false;
        if (leg && Array.isArray(leg.review)) {
          leg.review.forEach(cid => {
            const numId = Number(cid);
            if (!state.recordsMap[numId] && (validCardIds.size === 0 || validCardIds.has(numId))) {
              state.recordsMap[numId] = {
                cardId: numId,
                level: state.activeLevel,
                reviewStep: 0,
                nextReviewDate: today,
                lastReviewedAt: new Date().toISOString(),
                status: 'forgot',
              };
              migrated = true;
            }
          });
        }
        if (leg && Array.isArray(leg.mastered)) {
          leg.mastered.forEach(cid => {
            const numId = Number(cid);
            if (!state.recordsMap[numId] && (validCardIds.size === 0 || validCardIds.has(numId))) {
              state.recordsMap[numId] = {
                cardId: numId,
                level: state.activeLevel,
                reviewStep: 1,
                nextReviewDate: addDaysYMD(today, 1),
                lastReviewedAt: new Date().toISOString(),
                status: 'remembered',
              };
              migrated = true;
            }
          });
        }
        if (migrated) {
          saveProgress();
        }
      }
    } catch (e) {
      console.warn('Could not load flashcard progress:', e);
    }

    syncLegacySetsFromRecords();
  }

  function saveProgress() {
    try {
      syncLegacySetsFromRecords();
      localStorage.setItem(getSrsStorageKey(), JSON.stringify(state.recordsMap));
      // Giữ tương thích ngược với cấu trúc cũ
      localStorage.setItem(
        getLegacyStorageKey(),
        JSON.stringify({
          review: Array.from(state.reviewSet),
          mastered: Array.from(state.masteredSet),
        })
      );

      // Nếu có tài khoản KTN đăng nhập sẵn trên cùng origin, lưu bản đồng bộ theo user
      const ktnUserRaw = localStorage.getItem('ktn_user') || localStorage.getItem('user');
      if (ktnUserRaw) {
        try {
          const u = JSON.parse(ktnUserRaw);
          const uid = u.id || u.username || u.email;
          if (uid) {
            localStorage.setItem(`ktn_flashcard_user_${uid}_${state.activeLevel}`, JSON.stringify(state.recordsMap));
          }
        } catch (_) {}
      }
    } catch (e) {
      console.warn('Could not save flashcard progress:', e);
    }
    updateStatusCounters();
    renderDrawerList();
  }

  function isCardDueToday(cardId) {
    const rec = state.recordsMap[cardId];
    if (!rec || !rec.nextReviewDate) return false;
    if (rec.level && rec.level !== state.activeLevel) return false;
    const today = getTodayYMD();
    return rec.nextReviewDate <= today;
  }

  function getDueCardsForCurrentLevel() {
    return state.allCards.filter(c => isCardDueToday(c.id));
  }

  function getNextIntervalDaysForCard(cardId) {
    const rec = state.recordsMap[cardId];
    const currentStep = rec && rec.reviewStep > 0 ? rec.reviewStep : 0;
    const idx = Math.min(currentStep, FIXED_REVIEW_DAYS.length - 1);
    return FIXED_REVIEW_DAYS[idx];
  }

  // ==============================================================
  // PHASE 2 REVIEW ACTIONS: "QUÊN RỒI" & "NHỚ RỒI"
  // ==============================================================
  function markCardForgot() {
    const card = getCurrentCard();
    if (!card) return;

    const today = getTodayYMD();
    const tomorrow = addDaysYMD(today, 1);

    // 1. Reset chuỗi nhớ liên tiếp về 0 & đặt lịch ôn tiếp vào ngày mai
    state.recordsMap[card.id] = {
      cardId: card.id,
      level: state.activeLevel,
      reviewStep: 0,
      nextReviewDate: tomorrow,
      lastReviewedAt: new Date().toISOString(),
      status: 'forgot',
    };

    // 2. Đưa từ xuất hiện lại sau 3–5 thẻ khác trong phiên hiện tại (hoặc cuối phiên nếu còn ít hơn 3 thẻ)
    for (let i = state.filteredCards.length - 1; i > state.currentIndex; i--) {
      if (state.filteredCards[i] && state.filteredCards[i].id === card.id) {
        state.filteredCards.splice(i, 1);
      }
    }
    const remainingAfterCurrent = state.filteredCards.length - 1 - state.currentIndex;
    const offset = remainingAfterCurrent >= 3
      ? Math.min(remainingAfterCurrent, 3 + Math.floor(Math.random() * 3))
      : Math.max(1, remainingAfterCurrent + 1);

    const insertPos = Math.min(state.filteredCards.length, state.currentIndex + offset + 1);
    state.filteredCards.splice(insertPos, 0, card);

    saveProgress();
    const afterCount = Math.min(offset, Math.max(1, remainingAfterCurrent));
    showToast(tr(
      `🔄 Quên rồi: "${card.word}" sẽ xuất hiện lại sau ${afterCount} thẻ & ôn lại ngày mai`,
      `🔄 Relearn: "${card.word}" will reappear after ${afterCount} cards & tomorrow`
    ));

    // Tự động chuyển sang thẻ kế tiếp nếu có nhiều hơn 1 thẻ
    if (state.currentIndex < state.filteredCards.length - 1) {
      state.currentIndex++;
    }
    renderCurrentCard();
  }

  function markCardRemembered() {
    const card = getCurrentCard();
    if (!card) return;

    const today = getTodayYMD();
    const prevRec = state.recordsMap[card.id];
    const prevStep = prevRec && prevRec.reviewStep > 0 ? prevRec.reviewStep : 0;
    const newStep = prevStep + 1;
    const dayIdx = Math.min(newStep - 1, FIXED_REVIEW_DAYS.length - 1);
    const intervalDays = FIXED_REVIEW_DAYS[dayIdx];
    const nextDate = addDaysYMD(today, intervalDays);

    state.recordsMap[card.id] = {
      cardId: card.id,
      level: state.activeLevel,
      reviewStep: newStep,
      nextReviewDate: nextDate,
      lastReviewedAt: new Date().toISOString(),
      status: 'remembered',
    };

    saveProgress();
    showToast(tr(
      `✅ Nhớ rồi: "${card.word}" — Hẹn ôn lại sau ${intervalDays} ngày (${nextDate})`,
      `✅ Mastered: "${card.word}" — Next review in ${intervalDays}d (${nextDate})`
    ));

    if (state.currentIndex < state.filteredCards.length - 1) {
      state.currentIndex++;
      renderCurrentCard();
    } else {
      renderCurrentCard();
    }
  }

  function startTodayReview() {
    const dueCards = getDueCardsForCurrentLevel();
    if (dueCards.length > 0) {
      applyFilter('due');
      showToast(tr(`🌱 Bắt đầu ôn ${dueCards.length} từ cần ôn hôm nay!`, `🌱 Reviewing ${dueCards.length} cards due today!`));
    } else {
      // Nếu chưa có từ nào đến hạn, gợi ý học nhẹ 8 từ chưa học thay vì bắt học cả 90 thẻ
      const unlearned = state.allCards.filter(c => !state.recordsMap[c.id]).slice(0, 8);
      if (unlearned.length > 0) {
        state.activeCategory = 'due';
        state.filteredCards = unlearned;
        state.currentIndex = 0;
        updateActiveNavChip('due');
        renderCurrentCard();
        showToast(tr(`🌱 Khởi động nhẹ với ${unlearned.length} từ mới trong vài phút nhé!`, `🌱 Warm up with ${unlearned.length} new words in a few minutes!`));
      } else {
        applyFilter('all');
        showToast(tr('🎉 Em đã hoàn thành xuất sắc lịch ôn hôm nay!', '🎉 Great job! You finished today’s review schedule!'));
      }
    }
  }

  // ==============================================================
  // CATEGORY & FILTER NAVIGATION
  // ==============================================================
  function getCategories() {
    const cats = new Set();
    state.allCards.forEach(c => {
      if (c.category) cats.add(c.category);
    });
    return Array.from(cats);
  }

  function renderCategoryNav() {
    if (!dom.categoryNav) return;
    dom.categoryNav.innerHTML = '';

    const dueCount = getDueCardsForCurrentLevel().length;
    const relearnCount = state.reviewSet.size;
    const rememberedCount = state.masteredSet.size;

    const allChip = createChip(tr(`Tất cả (${state.allCards.length})`, `All (${state.allCards.length})`), 'all', state.activeCategory === 'all');
    const dueChip = createChip(tr(`🌱 Hôm nay (${dueCount})`, `🌱 Today (${dueCount})`), 'due', state.activeCategory === 'due', 'nav-chip-due');
    const reviewChip = createChip(tr(`🔄 Học lại (${relearnCount})`, `🔄 Relearn (${relearnCount})`), 'review', state.activeCategory === 'review', 'nav-chip-review');
    const masteredChip = createChip(tr(`✅ Đã nhớ (${rememberedCount})`, `✅ Mastered (${rememberedCount})`), 'mastered', state.activeCategory === 'mastered', 'nav-chip-mastered');

    dom.categoryNav.appendChild(allChip);
    dom.categoryNav.appendChild(dueChip);
    dom.categoryNav.appendChild(reviewChip);
    dom.categoryNav.appendChild(masteredChip);

    getCategories().forEach(cat => {
      const count = state.allCards.filter(c => c.category === cat).length;
      const catDisplay = currentLang === 'en' ? (CATEGORY_EN[cat] || cat) : cat;
      const chip = createChip(`${catDisplay} (${count})`, cat, state.activeCategory === cat);
      dom.categoryNav.appendChild(chip);
    });
  }

  function createChip(label, value, isActive, extraClass = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `nav-chip ${extraClass} ${isActive ? 'active' : ''}`.trim();
    btn.textContent = label;
    btn.dataset.filter = value;
    btn.addEventListener('click', () => applyFilter(value));
    return btn;
  }

  function updateActiveNavChip(filterValue) {
    if (!dom.categoryNav) return;
    dom.categoryNav.querySelectorAll('.nav-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.filter === filterValue);
    });
  }

  function applyFilter(filterValue) {
    state.activeCategory = filterValue;

    if (filterValue === 'all') {
      state.filteredCards = [...state.allCards];
    } else if (filterValue === 'due') {
      const due = getDueCardsForCurrentLevel();
      if (due.length === 0) {
        showToast(tr('🌱 Chưa có từ đến hạn hôm nay — hiển thị 8 từ gợi ý!', '🌱 No cards due today — showing 8 suggested words!'));
        state.filteredCards = state.allCards.filter(c => !state.recordsMap[c.id]).slice(0, 8);
        if (state.filteredCards.length === 0) state.filteredCards = [...state.allCards];
      } else {
        state.filteredCards = due;
      }
    } else if (filterValue === 'review') {
      const rev = state.allCards.filter(c => state.reviewSet.has(c.id));
      if (rev.length === 0) {
        showToast(tr('Chưa có từ nào trong mục Cần học lại!', 'No cards in Relearn yet!'));
        state.activeCategory = 'all';
        state.filteredCards = [...state.allCards];
      } else {
        state.filteredCards = rev;
      }
    } else if (filterValue === 'mastered') {
      const mas = state.allCards.filter(c => state.masteredSet.has(c.id));
      if (mas.length === 0) {
        showToast(tr('Chưa có từ nào trong mục Đã nhớ!', 'No Mastered cards yet!'));
        state.activeCategory = 'all';
        state.filteredCards = [...state.allCards];
      } else {
        state.filteredCards = mas;
      }
    } else {
      state.filteredCards = state.allCards.filter(c => c.category === filterValue);
    }

    state.currentIndex = 0;
    state.isFlipped = false;
    updateActiveNavChip(state.activeCategory);
    renderCurrentCard();
  }

  function updateStatusCounters() {
    const dueCount = getDueCardsForCurrentLevel().length;
    const rememberedCount = state.masteredSet.size;
    const relearnCount = state.reviewSet.size;

    if (dom.statDueCount) dom.statDueCount.textContent = String(dueCount);
    if (dom.statRememberedCount) dom.statRememberedCount.textContent = String(rememberedCount);
    if (dom.statRelearnCount) dom.statRelearnCount.textContent = String(relearnCount);
    if (dom.dueTodayBannerNum) dom.dueTodayBannerNum.textContent = String(dueCount);

    if (dom.todayReviewMessage) {
      if (dueCount > 0) {
        dom.todayReviewMessage.innerHTML = currentLang === 'en'
          ? `🌱 You have <strong id="dueTodayBannerNum">${dueCount}</strong> words to review today — just a few minutes!`
          : `🌱 Hôm nay em có <strong id="dueTodayBannerNum">${dueCount}</strong> từ cần ôn — Học trong vài phút nhé!`;
      } else if (rememberedCount > 0) {
        dom.todayReviewMessage.innerHTML = currentLang === 'en'
          ? `🎉 <strong id="dueTodayBannerNum">0</strong> words due today — <strong>${rememberedCount}</strong> mastered!`
          : `🎉 Hôm nay em có <strong id="dueTodayBannerNum">0</strong> từ đến hạn — Đã nhớ <strong>${rememberedCount}</strong> từ!`;
      } else {
        const sugerCount = Math.min(8, state.allCards.length);
        dom.todayReviewMessage.innerHTML = currentLang === 'en'
          ? `🌱 Warm up today with <strong>${sugerCount}</strong> new words in just a few minutes!`
          : `🌱 Hôm nay em có thể khởi động nhẹ <strong>${sugerCount}</strong> từ mới trong vài phút nhé!`;
      }
    }

    if (dom.categoryNav) {
      const allChip = dom.categoryNav.querySelector('[data-filter="all"]');
      const dueChip = dom.categoryNav.querySelector('[data-filter="due"]');
      const reviewChip = dom.categoryNav.querySelector('[data-filter="review"]');
      const masteredChip = dom.categoryNav.querySelector('[data-filter="mastered"]');
      if (allChip) allChip.textContent = tr(`Tất cả (${state.allCards.length})`, `All (${state.allCards.length})`);
      if (dueChip) dueChip.textContent = tr(`🌱 Hôm nay (${dueCount})`, `🌱 Today (${dueCount})`);
      if (reviewChip) reviewChip.textContent = tr(`🔄 Học lại (${relearnCount})`, `🔄 Relearn (${relearnCount})`);
      if (masteredChip) masteredChip.textContent = tr(`✅ Đã nhớ (${rememberedCount})`, `✅ Mastered (${rememberedCount})`);
    }

    // Update drawer filter chip labels
    const dAll = document.querySelector('[data-drawer-filter="all"]');
    const dDue = document.querySelector('[data-drawer-filter="due"]');
    const dRev = document.querySelector('[data-drawer-filter="review"]');
    const dMas = document.querySelector('[data-drawer-filter="mastered"]');
    if (dAll) dAll.textContent = tr(`Tất cả (${state.allCards.length})`, `All (${state.allCards.length})`);
    if (dDue) dDue.textContent = tr(`🌱 Hôm nay (${dueCount})`, `🌱 Today (${dueCount})`);
    if (dRev) dRev.textContent = tr(`🔄 Học lại (${relearnCount})`, `🔄 Relearn (${relearnCount})`);
    if (dMas) dMas.textContent = tr(`✅ Đã nhớ (${rememberedCount})`, `✅ Mastered (${rememberedCount})`);
  }

  function switchLevel(newLevel) {
    if (!LEVEL_LABELS[newLevel]) return;
    state.activeLevel = newLevel;
    localStorage.setItem('ktn_flashcard_active_level', newLevel);

    state.allCards = getLevelCards(newLevel);
    loadProgress();

    state.activeCategory = 'all';
    state.filteredCards = [...state.allCards];
    state.currentIndex = 0;
    state.isFlipped = false;

    if (dom.levelSelect) dom.levelSelect.value = newLevel;
    if (dom.drawerSubtitle) {
      dom.drawerSubtitle.textContent = getLevelLabel(newLevel);
    }

    renderCategoryNav();
    updateStatusCounters();
    renderCurrentCard();
    renderDrawerList();
    showToast(tr(`Đã chuyển sang ${getLevelLabel(newLevel)}`, `Switched to ${getLevelLabel(newLevel)}`));
  }

  // ==============================================================
  // RENDER CURRENT CARD & ADJACENT PRELOAD (Phase 4)
  // ==============================================================
  function getCurrentCard() {
    return state.filteredCards[state.currentIndex] || state.allCards[0];
  }

  const preloadedSet = new Set();
  function preloadAdjacentCards() {
    const indices = [state.currentIndex + 1, state.currentIndex - 1];
    indices.forEach(idx => {
      if (idx >= 0 && idx < state.filteredCards.length) {
        const c = state.filteredCards[idx];
        if (c && c.front_img && !preloadedSet.has(c.front_img)) {
          preloadedSet.add(c.front_img);
          const imgF = new Image();
          imgF.src = c.front_img;
          if (c.back_img) {
            const imgB = new Image();
            imgB.src = c.back_img;
          }
        }
      }
    });
  }

  function getCardAudioStatus(card) {
    if (!card) return 'PENDING_REVIEW';
    try {
      const rawOverrides = localStorage.getItem('ktn_audio_audit_overrides_v2');
      if (rawOverrides) {
        const map = JSON.parse(rawOverrides);
        const key = `${(state.activeLevel || 'lo1').toUpperCase()}#${card.id}`;
        if (map && map[key] && map[key].status) {
          return map[key].status;
        }
      }
    } catch (_) {}
    if (card.audio_status) return card.audio_status;
    return card.audio_type === 'native_exact' ? 'APPROVED' : 'PENDING_REVIEW';
  }

  function isCardAudioApproved(card) {
    return getCardAudioStatus(card) === 'APPROVED';
  }

  function updateAudioButtonsForCard(card) {
    const status = getCardAudioStatus(card);
    const approved = status === 'APPROVED';
    clearAudioPlayingVisual();
    [dom.btnAudioFront, dom.btnAudioBack, dom.btnWriteAudio].forEach(btn => {
      if (!btn) return;
      btn.classList.toggle('is-unverified-audio', !approved);
      btn.setAttribute('aria-disabled', approved ? 'false' : 'true');
      btn.dataset.audioApproved = approved ? 'true' : 'false';
      btn.dataset.audioStatus = status;
      btn.title = approved
        ? tr('Phát âm tiếng Trung bản xứ đã kiểm định', 'Verified native Mandarin pronunciation')
        : tr('Đang cập nhật phát âm chuẩn cho từ này', 'Updating native pronunciation for this word');
    });
    if (dom.audioFrontLabel) {
      dom.audioFrontLabel.hidden = approved;
      dom.audioFrontLabel.textContent = tr('Đang cập nhật phát âm', 'Audio updating');
    }
    if (dom.audioBackLabel) {
      dom.audioBackLabel.textContent = approved ? tr('Cách đọc', 'Listen') : tr('Đang cập nhật phát âm', 'Audio updating');
    }
  }

  let scratchFrontCanvas = null;
  let scratchBackCanvas = null;
  const illustrationCropCache = new Map();
  const MAX_ILLUSTRATION_CROP_CACHE = 150;

  function syncFrontCardFullIllustration(card) {
    if (!dom.cardFrontCanvas || !dom.cardFrontImg || !dom.cardBackImg) return;
    if (dom.cardScene) {
      dom.cardScene.style.setProperty('--card-aspect', 'calc(660 / 940)');
    }
    if (!card) {
      dom.cardFrontCanvas.classList.remove('is-ready');
      return;
    }

    const tryComposite = () => {
      const current = getCurrentCard();
      if (!current || current.id !== card.id) return;
      const imF = dom.cardFrontImg;
      const imB = dom.cardBackImg;
      if (imF.complete && imF.naturalWidth > 0 && imF.naturalHeight > 0 && dom.cardScene) {
        dom.cardScene.style.setProperty('--card-aspect', `${imF.naturalWidth} / ${imF.naturalHeight}`);
      }
      if (
        !['lo1', 'lo2', 'lo3'].includes(state.activeLevel) ||
        !imF.complete ||
        !imB.complete ||
        imF.naturalWidth !== 660 ||
        imF.naturalHeight !== 940 ||
        imB.naturalWidth !== 660 ||
        imB.naturalHeight !== 940
      ) {
        dom.cardFrontCanvas.classList.remove('is-ready');
        return;
      }

      try {
        const cacheKey = `${imF.currentSrc || imF.src}|${imB.currentSrc || imB.src}`;
        let metrics = illustrationCropCache.get(cacheKey);
        if (!metrics) {
          if (!scratchFrontCanvas) {
            scratchFrontCanvas = document.createElement('canvas');
            scratchFrontCanvas.width = 660;
            scratchFrontCanvas.height = 940;
            scratchBackCanvas = document.createElement('canvas');
            scratchBackCanvas.width = 660;
            scratchBackCanvas.height = 940;
          }
          const fCtx = scratchFrontCanvas.getContext('2d', { willReadFrequently: true });
          const bCtx = scratchBackCanvas.getContext('2d', { willReadFrequently: true });
          fCtx.clearRect(0, 0, 660, 940);
          bCtx.clearRect(0, 0, 660, 940);
          fCtx.drawImage(imF, 0, 0, 660, 940);
          bCtx.drawImage(imB, 0, 0, 660, 940);

          const fData = fCtx.getImageData(0, 0, 660, 940).data;
          const bData = bCtx.getImageData(0, 0, 660, 940).data;

          const isNonWhite = (data, x, y) => {
            const i = (y * 660 + x) * 4;
            return data[i] < 242 || data[i + 1] < 242 || data[i + 2] < 242;
          };

          // 1. Find right character min_x in imF (y=150..840, x=260..360)
          let charMinX = 310;
          for (let x = 260; x < 360; x += 2) {
            let hitRed = false;
            for (let y = 150; y < 840; y += 2) {
              const i = (y * 660 + x) * 4;
              if (fData[i] > 180 && fData[i + 1] < 100 && fData[i + 2] < 95) {
                hitRed = true;
                break;
              }
            }
            if (hitRed) {
              charMinX = x;
              break;
            }
          }
          const leftLimit = Math.max(255, charMinX - 6);

          // 2. Find front left illustration bbox in x=48..leftLimit, y=160..780
          let fx0 = 660, fy0 = 940, fx1 = 0, fy1 = 0;
          for (let y = 160; y < 780; y += 2) {
            for (let x = 48; x < leftLimit; x += 2) {
              if (isNonWhite(fData, x, y)) {
                if (x < fx0) fx0 = x;
                if (x > fx1) fx1 = x;
                if (y < fy0) fy0 = y;
                if (y > fy1) fy1 = y;
              }
            }
          }

          // Check for isolated stray red fragment near bottom-left (x=48..335, y=846..876 when y=838..844 is white)
          let hasStrayBottomFragment = false;
          let gapAboveBottom = true;
          for (let y = 838; y <= 844; y += 2) {
            for (let x = 48; x < 335; x += 2) {
              if (isNonWhite(fData, x, y)) {
                gapAboveBottom = false;
                break;
              }
            }
          }
          if (gapAboveBottom) {
            for (let y = 846; y <= 876; y += 2) {
              for (let x = 48; x < 335; x += 2) {
                if (isNonWhite(fData, x, y)) {
                  hasStrayBottomFragment = true;
                  break;
                }
              }
            }
          }

          if (fx1 <= fx0 || fy1 <= fy0) {
            metrics = { noop: true };
          } else {
            const fw = Math.max(1, fx1 - fx0 + 1);
            const fh = Math.max(1, fy1 - fy0 + 1);

            let topEdgeCount = 0;
            let botEdgeCount = 0;
            for (let x = fx0; x <= fx1; x++) {
              if (isNonWhite(fData, x, fy0) || isNonWhite(fData, x, Math.min(779, fy0 + 1))) topEdgeCount++;
              if (isNonWhite(fData, x, fy1) || isNonWhite(fData, x, Math.max(160, fy1 - 1))) botEdgeCount++;
            }

            // 3. Find back top illustration bbox in x=62..598, y=68..gapY
            let gapY = 490;
            let run = 0;
            for (let y = 220; y < 515; y++) {
              let rowActive = false;
              for (let x = 65; x < 595; x += 2) {
                if (isNonWhite(bData, x, y)) {
                  rowActive = true;
                  break;
                }
              }
              if (!rowActive) {
                run++;
                if (run >= 8 && y > 250) {
                  gapY = y - 3;
                }
              } else {
                if (run >= 8 && y > 340) break;
                run = 0;
              }
            }

            let bx0 = 660, by0 = 940, bx1 = 0, by1 = 0;
            for (let y = 68; y <= gapY; y += 2) {
              for (let x = 62; x < 598; x += 2) {
                if (isNonWhite(bData, x, y)) {
                  if (x < bx0) bx0 = x;
                  if (x > bx1) bx1 = x;
                  if (y < by0) by0 = y;
                  if (y > by1) by1 = y;
                }
              }
            }
            if (bx1 <= bx0 || by1 <= by0) {
              metrics = { noop: true };
            } else {
              const bw = Math.max(1, bx1 - bx0 + 1);
              const bh = Math.max(1, by1 - by0 + 1);
              const hitsTopCropBox = fy0 >= 366 && fy0 <= 384 && topEdgeCount >= 8;
              const hitsBotCropBox = fy1 >= 604 && fy1 <= 622 && botEdgeCount >= 8;
              const isClippedVertically = (hitsTopCropBox || hitsBotCropBox) && (bh / bw > (fh / fw) * 1.06);

              if (!isClippedVertically && !hasStrayBottomFragment) {
                metrics = { noop: true };
              } else {
                metrics = {
                  noop: false,
                  fx0,
                  fy0,
                  fx1,
                  fy1,
                  leftLimit,
                  hasStrayBottomFragment,
                  isClippedVertically,
                  gapY,
                  bx0,
                  by0,
                  bx1,
                  by1,
                };
              }
            }
          }

          if (illustrationCropCache.size >= MAX_ILLUSTRATION_CROP_CACHE) {
            const firstKey = illustrationCropCache.keys().next().value;
            if (firstKey !== undefined) illustrationCropCache.delete(firstKey);
          }
          illustrationCropCache.set(cacheKey, metrics);
        }

        if (metrics.noop) {
          dom.cardFrontCanvas.classList.remove('is-ready');
          return;
        }

        const {
          fx0,
          fy0,
          fx1,
          fy1,
          leftLimit,
          hasStrayBottomFragment,
          isClippedVertically,
          gapY,
          bx0,
          by0,
          bx1,
          by1,
        } = metrics;

        const outCtx = dom.cardFrontCanvas.getContext('2d');
        outCtx.clearRect(0, 0, 660, 940);
        outCtx.drawImage(imF, 0, 0, 660, 940);
        outCtx.fillStyle = '#FFFFFF';

        if (hasStrayBottomFragment) {
          outCtx.fillRect(48, 842, 290, 36);
        }

        if (isClippedVertically) {
          // Erase old clipped left illustration cleanly
          const clearX = Math.max(48, fx0 - 4);
          const clearY = Math.max(156, fy0 - 4);
          const clearW = Math.min(leftLimit + 4, fx1 + 4) - clearX;
          const clearH = Math.min(790, fy1 + 4) - clearY;
          outCtx.fillRect(clearX, clearY, clearW, clearH);

          // Draw full unclipped illustration from back card into left illustration slot
          const cropX = Math.max(58, bx0 - 4);
          const cropY = Math.max(64, by0 - 4);
          const cropW = Math.min(602, bx1 + 4) - cropX;
          const cropH = Math.min(gapY + 2, by1 + 4) - cropY;

          const slotX = 52;
          const slotY = 215;
          const slotW = Math.max(180, leftLimit - slotX);
          const slotH = 545;
          const scale = Math.min(slotW / cropW, slotH / cropH);
          const drawW = Math.round(cropW * scale);
          const drawH = Math.round(cropH * scale);
          const drawX = slotX + Math.round((slotW - drawW) / 2);
          const drawY = slotY + Math.round((slotH - drawH) / 2);

          outCtx.imageSmoothingEnabled = true;
          outCtx.imageSmoothingQuality = 'high';
          outCtx.drawImage(imB, cropX, cropY, cropW, cropH, drawX, drawY, drawW, drawH);
        }
        dom.cardFrontCanvas.classList.add('is-ready');
      } catch (err) {
        dom.cardFrontCanvas.classList.remove('is-ready');
      }
    };

    dom.cardFrontCanvas.classList.remove('is-ready');
    if (dom.cardFrontImg.complete && dom.cardBackImg.complete) {
      tryComposite();
    } else {
      dom.cardFrontImg.onload = tryComposite;
      dom.cardBackImg.onload = tryComposite;
    }
  }

  function renderCurrentCard() {
    const card = getCurrentCard();
    if (!card) return;

    state.isFlipped = false;
    if (dom.flashcard) dom.flashcard.classList.remove('is-flipped');
    if (dom.cardArena) dom.cardArena.classList.remove('is-flipped');

    if (dom.cardFrontImg) {
      if (dom.cardFrontImg.getAttribute('src') !== card.front_img) {
        dom.cardFrontImg.src = card.front_img;
      }
      dom.cardFrontImg.alt = tr(`${card.word} (${card.pinyin}) - Mặt trước`, `${card.word} (${card.pinyin}) - Front`);
    }
    if (dom.cardBackImg) {
      if (dom.cardBackImg.getAttribute('src') !== card.back_img) {
        dom.cardBackImg.src = card.back_img;
      }
      dom.cardBackImg.alt = tr(`${card.word} (${card.meaning_vi}) - Mặt sau`, `${card.word} (${card.meaning_en || card.meaning_vi}) - Back`);
    }

    syncFrontCardFullIllustration(card);
    updateAudioButtonsForCard(card);

    const currentNum = state.currentIndex + 1;
    const totalNum = Math.max(1, state.filteredCards.length);
    const percent = Math.round((currentNum / totalNum) * 100);

    if (dom.progressBarFill) dom.progressBarFill.style.width = percent + '%';
    if (dom.currentCardIndexText) dom.currentCardIndexText.textContent = tr(`Từ ${currentNum} / ${totalNum}`, `Word ${currentNum} / ${totalNum}`);
    if (dom.headerWordCount) dom.headerWordCount.textContent = `${currentNum}/${totalNum}`;

    const rec = state.recordsMap[card.id];
    const nextDays = getNextIntervalDaysForCard(card.id);
    if (dom.rememberedSubHint) {
      dom.rememberedSubHint.textContent = tr(`+${nextDays} ngày`, `+${nextDays}d`);
    }

    if (dom.currentCardStatus) {
      if (rec && rec.reviewStep >= 1) {
        const stepDays = FIXED_REVIEW_DAYS[Math.min(rec.reviewStep - 1, FIXED_REVIEW_DAYS.length - 1)];
        dom.currentCardStatus.textContent = tr(
          `✅ Đã nhớ (bước ${rec.reviewStep} • ${stepDays} ngày)`,
          `✅ Mastered (step ${rec.reviewStep} • ${stepDays}d)`
        );
        dom.currentCardStatus.className = 'status-chip status-mastered';
      } else if (rec && rec.status === 'forgot') {
        dom.currentCardStatus.textContent = tr('🔄 Cần học lại', '🔄 Relearn');
        dom.currentCardStatus.className = 'status-chip status-review';
      } else {
        dom.currentCardStatus.textContent = tr('Chưa học', 'New');
        dom.currentCardStatus.className = 'status-chip';
      }
    }

    if (dom.btnMarkReview) {
      dom.btnMarkReview.classList.toggle('is-active', Boolean(rec && rec.status === 'forgot'));
    }
    if (dom.btnMarkMastered) {
      dom.btnMarkMastered.classList.toggle('is-active', Boolean(rec && rec.reviewStep >= 1));
    }

    // Highlight active item in sidebar/drawer without re-rendering full DOM if already rendered
    if (dom.drawerWordList) {
      dom.drawerWordList.querySelectorAll('.drawer-item').forEach(el => {
        el.classList.toggle('active', Number(el.dataset.cardId) === card.id);
      });
    }

    preloadAdjacentCards();
  }

  // ==============================================================
  // NAVIGATION & AUDIO (Phase 5)
  // ==============================================================
  function nextCard() {
    if (state.currentIndex < state.filteredCards.length - 1) {
      state.currentIndex++;
      renderCurrentCard();
    } else {
      state.currentIndex = 0;
      renderCurrentCard();
      showToast(tr('Đã hoàn thành lượt xem! Quay lại từ đầu.', 'Deck complete! Starting from the beginning.'));
    }
  }

  function prevCard() {
    if (state.currentIndex > 0) {
      state.currentIndex--;
      renderCurrentCard();
    } else {
      state.currentIndex = Math.max(0, state.filteredCards.length - 1);
      renderCurrentCard();
    }
  }

  function toggleFlip() {
    state.isFlipped = !state.isFlipped;
    if (dom.flashcard) dom.flashcard.classList.toggle('is-flipped', state.isFlipped);
    if (dom.cardArena) dom.cardArena.classList.toggle('is-flipped', state.isFlipped);
  }

  function clearAudioPlayingVisual() {
    [dom.btnAudioFront, dom.btnAudioBack, dom.btnWriteAudio].forEach(btn => {
      if (btn) btn.classList.remove('is-playing');
    });
  }

  function playAudio(audioPath) {
    const card = getCurrentCard();
    const isDefaultCardAudio = !audioPath || (card && audioPath === card.audio);
    if (isDefaultCardAudio && card && !isCardAudioApproved(card)) {
      try {
        if (dom.nativeAudioPlayer) {
          dom.nativeAudioPlayer.pause();
          dom.nativeAudioPlayer.removeAttribute('src');
        }
      } catch (_) {}
      clearAudioPlayingVisual();
      showToast(tr(
        '⏳ Đang cập nhật phát âm chuẩn cho từ này — Em vẫn học hình, nghĩa và luyện viết bình thường nhé!',
        '⏳ Native audio for this word is being updated — you can still study the card and practice writing!'
      ));
      return false;
    }
    if (!audioPath && card) {
      audioPath = card.replacement_audio || card.audio || null;
    }
    if (!audioPath || !dom.nativeAudioPlayer) return false;

    // Ngăn phát chồng nhiều tệp âm thanh khi bấm liên tục
    try {
      dom.nativeAudioPlayer.pause();
      dom.nativeAudioPlayer.currentTime = 0;
    } catch (_) {}

    [dom.btnAudioFront, dom.btnAudioBack, dom.btnWriteAudio].forEach(btn => {
      if (btn) btn.classList.add('is-playing');
    });

    dom.nativeAudioPlayer.src = audioPath;
    const playPromise = dom.nativeAudioPlayer.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(err => {
        clearAudioPlayingVisual();
        console.warn('Audio play error:', err);
        showToast(tr('⚠️ Chưa tải được âm thanh cho từ này', '⚠️ Unable to load audio for this word'));
      });
    }

    dom.nativeAudioPlayer.onended = clearAudioPlayingVisual;
    dom.nativeAudioPlayer.onerror = () => {
      clearAudioPlayingVisual();
      showToast(tr('⚠️ Chưa tải được âm thanh cho từ này', '⚠️ Unable to load audio for this word'));
    };
    return true;
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!dom.toastMessage) return;
    dom.toastMessage.textContent = msg;
    dom.toastMessage.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toastMessage.classList.remove('show');
    }, 2200);
  }

  // ==============================================================
  // HANZI WRITING & MỄ TỰ CÁCH (Phase 6)
  // ==============================================================
  function getOfflineStrokeData(ch) {
    if (window.HANZI_STROKE_DATA && window.HANZI_STROKE_DATA[ch]) {
      return window.HANZI_STROKE_DATA[ch];
    }
    if (window.HANZI_STROKES && window.HANZI_STROKES[ch]) {
      return window.HANZI_STROKES[ch];
    }
    return null;
  }

  function createCharDataLoader() {
    return function (ch, onComplete) {
      const local = getOfflineStrokeData(ch);
      if (local) {
        if (dom.strokeOfflineNotice) dom.strokeOfflineNotice.style.display = 'none';
        onComplete(local);
        return;
      }
      fetch(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${encodeURIComponent(ch)}.json`)
        .then(r => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(data => {
          if (dom.strokeOfflineNotice) dom.strokeOfflineNotice.style.display = 'none';
          onComplete(data);
        })
        .catch(() => {
          if (dom.strokeOfflineNotice) {
            dom.strokeOfflineNotice.textContent = tr(
              `⚠️ Chưa có dữ liệu nét viết offline cho chữ "${ch}". Vui lòng kiểm tra kết nối mạng.`,
              `⚠️ Offline stroke data unavailable for "${ch}". Please check your internet connection.`
            );
            dom.strokeOfflineNotice.style.display = 'block';
          }
        });
    };
  }

  function openWriteModal() {
    const card = getCurrentCard();
    if (!card) return;

    const cleanChars = (card.hanzi_chars && card.hanzi_chars.length > 0)
      ? card.hanzi_chars
      : Array.from(card.word).filter(ch => ch >= '\u4e00' && ch <= '\u9fff');

    state.currentCharList = cleanChars.length > 0 ? cleanChars : [card.word];
    if (dom.strokeOfflineNotice) dom.strokeOfflineNotice.style.display = 'none';

    if (state.currentCharList.length > 1) {
      state.isCompoundMode = true;
      state.activeCharIdx = -1;
    } else {
      state.isCompoundMode = false;
      state.activeCharIdx = 0;
    }

    dom.writeWordTitle.textContent = card.word;
    dom.writePinyinTitle.textContent = `/${card.pinyin}/`;
    dom.writeModal.classList.add('open');

    renderWriteCharTabs();
    if (state.isCompoundMode) {
      initCompoundWriters(state.currentCharList);
    } else {
      initHanziWriter(state.currentCharList[0]);
    }
  }

  function closeWriteModal() {
    dom.writeModal.classList.remove('open');
    if (state.activeWriter) {
      try { state.activeWriter.cancelQuiz(); } catch (_) {}
    }
    if (state.compoundWriters && state.compoundWriters.length > 0) {
      state.compoundWriters.forEach(item => {
        try { item.writer.cancelQuiz(); } catch (_) {}
      });
    }
  }

  function renderWriteCharTabs() {
    dom.writeCharTabs.innerHTML = '';
    if (state.currentCharList.length <= 1) {
      dom.writeCharTabs.style.display = 'none';
      return;
    }

    dom.writeCharTabs.style.display = 'flex';

    const compoundBtn = document.createElement('button');
    compoundBtn.type = 'button';
    compoundBtn.className = `char-tab compound-tab ${state.isCompoundMode ? 'active' : ''}`;
    compoundBtn.innerHTML = tr(
      `🀄 Ghép cả từ: <strong>${state.currentCharList.join('')}</strong>`,
      `🀄 Full Word: <strong>${state.currentCharList.join('')}</strong>`
    );
    compoundBtn.addEventListener('click', () => {
      state.isCompoundMode = true;
      state.activeCharIdx = -1;
      renderWriteCharTabs();
      initCompoundWriters(state.currentCharList);
    });
    dom.writeCharTabs.appendChild(compoundBtn);

    state.currentCharList.forEach((ch, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `char-tab ${!state.isCompoundMode && idx === state.activeCharIdx ? 'active' : ''}`;
      btn.textContent = tr(`Chữ ${idx + 1}: ${ch}`, `Char ${idx + 1}: ${ch}`);
      btn.addEventListener('click', () => {
        state.isCompoundMode = false;
        state.activeCharIdx = idx;
        renderWriteCharTabs();
        initHanziWriter(state.currentCharList[state.activeCharIdx]);
      });
      dom.writeCharTabs.appendChild(btn);
    });
  }

  function initCompoundWriters(chars) {
    dom.quizSuccessOverlay.classList.remove('show');
    if (dom.singleMeiziContainer) dom.singleMeiziContainer.style.display = 'none';
    if (dom.compoundMeiziContainer) {
      dom.compoundMeiziContainer.style.display = 'flex';
      dom.compoundMeiziContainer.innerHTML = '';
    }

    state.activeWriter = null;
    state.compoundWriters = [];
    state.compoundQuizActiveIdx = 0;

    const svgGrid = `
      <svg class="meizi-grid-svg" viewBox="0 0 100 100">
        <line x1="0" y1="50" x2="100" y2="50" class="grid-line" />
        <line x1="50" y1="0" x2="50" y2="100" class="grid-line" />
        <line x1="0" y1="0" x2="100" y2="100" class="grid-line" />
        <line x1="100" y1="0" x2="0" y2="100" class="grid-line" />
        <path d="M 6 14 L 6 6 L 14 6" class="corner-bracket" />
        <path d="M 86 6 L 94 6 L 94 14" class="corner-bracket" />
        <path d="M 6 86 L 6 94 L 14 94" class="corner-bracket" />
        <path d="M 86 94 L 94 94 L 94 86" class="corner-bracket" />
      </svg>
    `;

    const isThreePlus = chars.length >= 3;
    const boxSizeClass = isThreePlus ? 'meizi-box-xs' : 'meizi-box-sm';
    const targetSize = isThreePlus ? 96 : 134;

    chars.forEach((ch, idx) => {
      if (idx > 0) {
        const conn = document.createElement('div');
        conn.className = 'meizi-connector';
        conn.innerHTML = '➔';
        dom.compoundMeiziContainer.appendChild(conn);
      }

      const box = document.createElement('div');
      box.className = `meizi-box ${boxSizeClass} ${idx === 0 ? 'quiz-active' : ''}`;
      box.id = `meiziBoxCompound_${idx}`;

      const badge = document.createElement('div');
      badge.className = 'meizi-box-step-badge';
      badge.textContent = tr(`Chữ ${idx + 1}: ${ch}`, `Char ${idx + 1}: ${ch}`);
      box.appendChild(badge);

      box.insertAdjacentHTML('beforeend', svgGrid);

      const canvasWrap = document.createElement('div');
      canvasWrap.className = 'hanzi-writer-canvas';
      canvasWrap.id = `hanziWriterCompoundTarget_${idx}`;
      box.appendChild(canvasWrap);

      dom.compoundMeiziContainer.appendChild(box);

      const writer = HanziWriter.create(canvasWrap, ch, {
        width: targetSize,
        height: targetSize,
        padding: 6,
        showOutline: state.showOutline,
        strokeColor: '#1F2421',
        outlineColor: '#DDD6C8',
        radicalColor: '#B9382B',
        highlightColor: '#2D7F58',
        drawingColor: '#1F2421',
        drawingWidth: 20,
        showHintAfterMisses: 2,
        highlightOnComplete: true,
        delayBetweenStrokes: 170,
        strokeAnimationSpeed: 1.35,
        charDataLoader: createCharDataLoader(),
      });

      state.compoundWriters.push({ writer, char: ch, box, badge });
    });

    setTimeout(() => {
      startAnimateStroke();
    }, 180);
  }

  function initHanziWriter(char) {
    if (!char) return;

    dom.quizSuccessOverlay.classList.remove('show');
    if (dom.singleMeiziContainer) dom.singleMeiziContainer.style.display = 'block';
    if (dom.compoundMeiziContainer) dom.compoundMeiziContainer.style.display = 'none';

    dom.hanziWriterTarget.innerHTML = '';

    state.activeWriter = HanziWriter.create(dom.hanziWriterTarget, char, {
      width: 244,
      height: 244,
      padding: 12,
      showOutline: state.showOutline,
      strokeColor: '#1F2421',
      outlineColor: '#DDD6C8',
      radicalColor: '#B9382B',
      highlightColor: '#2D7F58',
      drawingColor: '#1F2421',
      drawingWidth: 24,
      showHintAfterMisses: 2,
      highlightOnComplete: true,
      delayBetweenStrokes: 200,
      strokeAnimationSpeed: 1.25,
      charDataLoader: createCharDataLoader(),
    });

    setTimeout(() => {
      if (state.activeWriter) {
        state.activeWriter.animateCharacter();
      }
    }, 160);
  }

  function startAnimateStroke() {
    dom.quizSuccessOverlay.classList.remove('show');
    state.isQuizMode = false;

    if (state.isCompoundMode && state.compoundWriters.length > 0) {
      let i = 0;
      function animateNext() {
        if (i < state.compoundWriters.length) {
          const item = state.compoundWriters[i];
          item.box.classList.add('quiz-active');
          item.writer.showCharacter();
          item.writer.animateCharacter({
            onComplete: () => {
              item.box.classList.remove('quiz-active');
              item.box.classList.add('quiz-done');
              i++;
              setTimeout(animateNext, 160);
            },
          });
        } else {
          setTimeout(() => {
            state.compoundWriters.forEach(w => w.box.classList.remove('quiz-done', 'quiz-active'));
          }, 1200);
        }
      }
      state.compoundWriters.forEach(w => {
        w.box.classList.remove('quiz-done', 'quiz-active');
        try { w.writer.cancelQuiz(); } catch (_) {}
      });
      animateNext();
      return;
    }

    if (state.activeWriter) {
      try { state.activeWriter.cancelQuiz(); } catch (_) {}
      state.activeWriter.showCharacter();
      state.activeWriter.animateCharacter();
    }
  }

  function startQuizStroke() {
    dom.quizSuccessOverlay.classList.remove('show');
    state.isQuizMode = true;

    if (state.isCompoundMode && state.compoundWriters.length > 0) {
      state.compoundQuizActiveIdx = 0;
      let totalCompoundMistakes = 0;

      function runCompoundQuizStep(stepIdx) {
        state.compoundWriters.forEach((w, idx) => {
          w.box.classList.toggle('quiz-active', idx === stepIdx);
          w.box.classList.toggle('quiz-done', idx < stepIdx);
        });

        const currentItem = state.compoundWriters[stepIdx];
        showToast(tr(
          `Bước ${stepIdx + 1}/${state.compoundWriters.length}: Bé hãy viết chữ "${currentItem.char}" nhé!`,
          `Step ${stepIdx + 1}/${state.compoundWriters.length}: Trace "${currentItem.char}"!`
        ));

        currentItem.writer.quiz({
          showOutline: state.showOutline,
          onComplete: function (res) {
            totalCompoundMistakes += (res.totalMistakes || 0);
            currentItem.box.classList.remove('quiz-active');
            currentItem.box.classList.add('quiz-done');

            if (stepIdx < state.compoundWriters.length - 1) {
              setTimeout(() => runCompoundQuizStep(stepIdx + 1), 320);
            } else {
              setTimeout(() => {
                const word = state.currentCharList.join('');
                dom.quizMistakeFeedback.textContent = totalCompoundMistakes === 0
                  ? tr(`Tuyệt vời! Bé đã ghép trọn vẹn cả từ "${word}" chuẩn 100%! ✨`, `Awesome! You wrote "${word}" 100% accurately! ✨`)
                  : tr(`Bé đã ghép xong từ "${word}" rất giỏi! (Chỉ cần chú ý ${totalCompoundMistakes} nét)`, `Great job writing "${word}"! (${totalCompoundMistakes} stroke hints)`);
                dom.btnNextCharOrClose.textContent = tr('Hoàn thành từ này ✓', 'Finish Word ✓');
                dom.quizSuccessOverlay.classList.add('show');
              }, 320);
            }
          },
          onMistake: function (strokeData) {
            showToast(tr(
              `Nhắc nhẹ: nét thứ ${strokeData.strokeNum + 1} của chữ "${currentItem.char}", bé thử lại nhé!`,
              `Hint: check stroke #${strokeData.strokeNum + 1} of "${currentItem.char}", try again!`
            ));
          },
        });
      }

      runCompoundQuizStep(0);
      return;
    }

    if (state.activeWriter) {
      showToast(tr('Bé hãy dùng ngón tay hoặc chuột viết theo thứ tự nét nhé!', 'Trace the character following the stroke order!'));
      state.activeWriter.quiz({
        showOutline: state.showOutline,
        onComplete: function (res) {
          handleQuizSuccess(res);
        },
        onMistake: function (strokeData) {
          showToast(tr(
            `Nhắc nhẹ: chưa đúng nét thứ ${strokeData.strokeNum + 1}, bé thử lại nhé!`,
            `Hint: try stroke #${strokeData.strokeNum + 1} again!`
          ));
        },
      });
    }
  }

  function handleQuizSuccess(res) {
    const mistakes = res.totalMistakes || 0;
    dom.quizMistakeFeedback.textContent = mistakes === 0
      ? tr('Tuyệt vời! Bé viết chuẩn 100% không sai nét nào! ✨', 'Awesome! 100% accurate stroke order! ✨')
      : tr(`Bé viết rất tốt! (Chỉ cần chú ý ${mistakes} nét)`, `Great writing! (${mistakes} stroke hints)`);

    if (!state.isCompoundMode && state.activeCharIdx < state.currentCharList.length - 1) {
      dom.btnNextCharOrClose.textContent = tr(
        `Viết chữ "${state.currentCharList[state.activeCharIdx + 1]}" ➔`,
        `Next "${state.currentCharList[state.activeCharIdx + 1]}" ➔`
      );
    } else {
      dom.btnNextCharOrClose.textContent = tr('Hoàn thành từ này ✓', 'Finish Word ✓');
    }
    dom.quizSuccessOverlay.classList.add('show');
  }

  function toggleOutlineStroke() {
    state.showOutline = !state.showOutline;
    dom.btnToggleOutline.classList.toggle('active', state.showOutline);

    if (state.isCompoundMode && state.compoundWriters.length > 0) {
      state.compoundWriters.forEach(item => {
        if (state.showOutline) item.writer.showOutline();
        else item.writer.hideOutline();
      });
      return;
    }

    if (state.activeWriter) {
      if (state.showOutline) state.activeWriter.showOutline();
      else state.activeWriter.hideOutline();
    }
  }

  function resetStroke() {
    dom.quizSuccessOverlay.classList.remove('show');
    if (state.isQuizMode) {
      startQuizStroke();
      showToast(tr('Đã xóa nét — Bé bắt đầu viết lại nhé!', 'Cleared — ready to trace again!'));
      return;
    }
    startAnimateStroke();
  }

  // ==============================================================
  // WORD DRAWER / DESKTOP SIDEBAR (Phase 3 & Phase 4 Thumbnails)
  // ==============================================================
  function openWordDrawer() {
    dom.wordDrawerBackdrop.classList.add('open');
    renderDrawerList();
  }

  function closeWordDrawer() {
    dom.wordDrawerBackdrop.classList.remove('open');
  }

  function renderDrawerList() {
    if (!dom.drawerWordList) return;
    dom.drawerWordList.innerHTML = '';

    let list = state.allCards;
    if (state.drawerFilter === 'due') {
      list = getDueCardsForCurrentLevel();
    } else if (state.drawerFilter === 'review') {
      list = state.allCards.filter(c => state.reviewSet.has(c.id));
    } else if (state.drawerFilter === 'mastered') {
      list = state.allCards.filter(c => state.masteredSet.has(c.id));
    }

    const q = (state.drawerSearchQuery || '').trim().toLowerCase();
    if (q) {
      list = list.filter(c =>
        (c.word && c.word.toLowerCase().includes(q)) ||
        (c.pinyin && c.pinyin.toLowerCase().includes(q)) ||
        (c.meaning_vi && c.meaning_vi.toLowerCase().includes(q)) ||
        (c.meaning_en && c.meaning_en.toLowerCase().includes(q))
      );
    }

    if (list.length === 0) {
      dom.drawerWordList.innerHTML = `<div style="text-align:center;padding:24px;color:#8C827A;font-size:12.5px;">${tr('Chưa có từ nào trong mục này', 'No words in this section yet')}</div>`;
      return;
    }

    const currentCard = getCurrentCard();
    const fragment = document.createDocumentFragment();

    list.forEach(card => {
      const item = document.createElement('div');
      item.className = `drawer-item ${currentCard && currentCard.id === card.id ? 'active' : ''}`;
      item.dataset.cardId = String(card.id);

      const rec = state.recordsMap[card.id];
      let badgeHtml = '';
      if (rec && rec.reviewStep >= 1) {
        const days = FIXED_REVIEW_DAYS[Math.min(rec.reviewStep - 1, FIXED_REVIEW_DAYS.length - 1)];
        badgeHtml = `<span class="drawer-item-badge status-mastered">✅ ${days}d</span>`;
      } else if (rec && rec.status === 'forgot') {
        badgeHtml = `<span class="drawer-item-badge status-review">${tr('🔄 Học lại', '🔄 Relearn')}</span>`;
      }

      // Phase 4: Thư viện từ chỉ tải thumbnail nhẹ (~3KB) + lazy-load
      const thumbSrc = card.thumb_img || card.front_img;
      const meaningPrimary = currentLang === 'en' ? (card.meaning_en || card.meaning_vi) : card.meaning_vi;
      const meaningSecondary = currentLang === 'en' ? '' : (card.meaning_en || '');

      item.innerHTML = `
        <img class="drawer-item-img" src="${thumbSrc}" alt="${card.word}" loading="lazy" decoding="async" width="36" height="50">
        <div class="drawer-item-content">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="drawer-item-word">${card.word}</span>
            <span style="font-size:11px;color:#8C6D62;font-weight:700;">/${card.pinyin}/</span>
          </div>
          <span class="drawer-item-meaning">${meaningPrimary}${meaningSecondary ? ' • ' + meaningSecondary : ''}</span>
        </div>
        ${badgeHtml}
      `;

      item.addEventListener('click', () => {
        const idxInFiltered = state.filteredCards.findIndex(c => c.id === card.id);
        if (idxInFiltered !== -1) {
          state.currentIndex = idxInFiltered;
        } else {
          state.activeCategory = 'all';
          state.filteredCards = [...state.allCards];
          updateActiveNavChip('all');
          state.currentIndex = state.allCards.findIndex(c => c.id === card.id);
        }
        renderCurrentCard();
        closeWordDrawer();
      });

      fragment.appendChild(item);
    });

    dom.drawerWordList.appendChild(fragment);
  }

  // ==============================================================
  // TOUCH SWIPE & NETWORK STATUS & PWA (Phase 3 & Phase 7)
  // ==============================================================
  let touchStartX = 0;
  let touchStartY = 0;

  function initTouchGestures() {
    if (!dom.cardScene) return;
    dom.cardScene.addEventListener('touchstart', e => {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    dom.cardScene.addEventListener('touchend', e => {
      const touchEndX = e.changedTouches[0].screenX;
      const touchEndY = e.changedTouches[0].screenY;
      const diffX = touchEndX - touchStartX;
      const diffY = touchEndY - touchStartY;
      if (Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY)) {
        if (diffX < 0) nextCard();
        else prevCard();
      }
    }, { passive: true });
  }

  function updateNetworkIndicator() {
    if (!dom.networkBadge) return;
    const online = navigator.onLine !== false;
    dom.networkBadge.textContent = online ? '● Online' : tr('⚡ Offline (Thẻ đã lưu)', '⚡ Offline (Saved)');
    dom.networkBadge.classList.toggle('is-offline', !online);
  }

  function applyFlashcardStaticLanguage() {
    document.title = tr(
      'Khổng Tử Nhí • Flashcard & Luyện Viết Chữ Hán (Lộ 1 – Lộ 7)',
      'Little Kongzi • Chinese Flashcards & Hanzi Writing (Tracks 1–7)'
    );
    const brandTitle = document.querySelector('.brand-title');
    if (brandTitle) brandTitle.textContent = tr('Khổng Tử Nhí', 'Little Kongzi');
    if (dom.btnLangToggle) dom.btnLangToggle.textContent = currentLang === 'en' ? 'VI' : 'EN';
    if (dom.btnBackToPortal) {
      const span = dom.btnBackToPortal.querySelector('span');
      if (span) span.textContent = tr('← Trang chủ', '← Home');
      dom.btnBackToPortal.title = tr('Quay lại Trang chủ Khổng Tử Nhí', 'Back to Little Kongzi Portal');
    }
    if (dom.levelSelect) {
      const counts = { lo1: 90, lo2: 109, lo3: 96, lo4: 100, lo5: 92, lo6: 88, lo7: 30 };
      const icons = { lo1: '🌱', lo2: '🌿', lo3: '🌳', lo4: '🌸', lo5: '🏮', lo6: '🐉', lo7: '🦁' };
      Array.from(dom.levelSelect.options).forEach((opt, idx) => {
        const key = opt.value;
        const c = counts[key] || '';
        opt.textContent = tr(`${icons[key] || ''} Lộ ${idx + 1} (${c} thẻ)`, `${icons[key] || ''} Track ${idx + 1} (${c} cards)`).replace(/[▼▾]/g, '').trim();
      });
    }
    if (dom.btnStartTodayReview) dom.btnStartTodayReview.textContent = tr('Bắt đầu ôn', 'Start Review');
    const duePill = dom.statDuePill;
    if (duePill) duePill.innerHTML = `${tr('📅 Cần ôn:', '📅 Due:')} <strong id="statDueCount">${dom.statDueCount?.textContent || '0'}</strong>`;
    const remPill = dom.statRememberedPill;
    if (remPill) remPill.innerHTML = `${tr('✅ Đã nhớ:', '✅ Mastered:')} <strong id="statRememberedCount">${dom.statRememberedCount?.textContent || '0'}</strong>`;
    const rePill = dom.statRelearnPill;
    if (rePill) rePill.innerHTML = `${tr('🔄 Cần học lại:', '🔄 Relearn:')} <strong id="statRelearnCount">${dom.statRelearnCount?.textContent || '0'}</strong>`;
    dom.statDueCount = document.getElementById('statDueCount');
    dom.statRememberedCount = document.getElementById('statRememberedCount');
    dom.statRelearnCount = document.getElementById('statRelearnCount');

    const popTitle = document.querySelector('.shortcuts-popover-title');
    if (popTitle) popTitle.textContent = tr('💡 Hướng dẫn học nhanh', '💡 Quick Guide');
    const popList = document.querySelector('.shortcuts-list');
    if (popList) {
      popList.innerHTML = currentLang === 'en'
        ? '<li><strong>Tap card:</strong> Flip front / back</li><li><strong>Swipe left / right:</strong> Next / previous card</li><li><strong>Keys <kbd>←</kbd> <kbd>→</kbd>:</strong> Previous / next</li><li><strong>Key <kbd>Space</kbd>:</strong> Flip card</li><li><strong>Keys <kbd>1</kbd> / <kbd>2</kbd>:</strong> Forgot / Mastered</li>'
        : '<li><strong>Chạm vào thẻ:</strong> Lật mặt trước / mặt sau</li><li><strong>Vuốt trái / phải:</strong> Chuyển thẻ tiếp / trước</li><li><strong>Phím <kbd>←</kbd> <kbd>→</kbd>:</strong> Chuyển thẻ trước / tiếp</li><li><strong>Phím <kbd>Space</kbd>:</strong> Lật thẻ</li><li><strong>Phím <kbd>1</kbd> / <kbd>2</kbd>:</strong> Quên rồi / Nhớ rồi</li>';
    }
    const writeBtnSpan = dom.btnOpenWrite && dom.btnOpenWrite.querySelector('span');
    if (writeBtnSpan) writeBtnSpan.textContent = tr('Luyện viết', 'Write');
    const forgotTxt = dom.btnMarkReview && dom.btnMarkReview.querySelector('.btn-text');
    if (forgotTxt) forgotTxt.textContent = tr('Quên rồi', 'Forgot');
    if (dom.forgotSubHint) dom.forgotSubHint.textContent = tr('Lặp lại sau 3–5 thẻ', 'Repeat in 3–5 cards');
    const masterTxt = dom.btnMarkMastered && dom.btnMarkMastered.querySelector('.btn-text');
    if (masterTxt) masterTxt.textContent = tr('Nhớ rồi', 'Mastered');
    const dTitle = document.querySelector('.drawer-title');
    if (dTitle) dTitle.textContent = tr('Kho Thẻ Từ Vựng', 'Vocabulary Deck');
    if (dom.drawerSubtitle) dom.drawerSubtitle.textContent = getLevelLabel(state.activeLevel);
    if (dom.drawerSearchInput) dom.drawerSearchInput.placeholder = tr('🔍 Tìm chữ Hán, Pinyin, nghĩa Việt...', '🔍 Search Hanzi, Pinyin, or English...');
    const wBadge = document.querySelector('.write-badge');
    if (wBadge) wBadge.textContent = tr('米字格 • Mễ Tự Cách', '米字格 • Stroke Grid');
    const sTitle = document.querySelector('.success-title');
    if (sTitle) sTitle.textContent = tr('Xuất Sắc!', 'Well Done!');
    const animSpan = dom.btnAnimateStroke && dom.btnAnimateStroke.querySelector('span');
    if (animSpan) animSpan.textContent = tr('Xem nét', 'Replay');
    const quizSpan = dom.btnQuizStroke && dom.btnQuizStroke.querySelector('span');
    if (quizSpan) quizSpan.textContent = tr('Tập viết', 'Practice');
    const resetSpan = dom.btnResetStroke && dom.btnResetStroke.querySelector('span');
    if (resetSpan) resetSpan.textContent = tr('Viết lại', 'Reset');
    const writeTip = document.getElementById('writeTipText');
    if (writeTip) writeTip.textContent = tr('💡 Bé dùng ngón tay tô theo nét trên ô Mễ Tự Cách để tập viết chuẩn bút thuận nhé!', '💡 Trace over the grid with your finger or mouse to practice stroke order!');
    if (dom.btnBackToPortal) {
      try {
        const href = dom.btnBackToPortal.getAttribute('href') || '';
        if (href.indexOf('/custom-page/so-lien-lac-test') !== -1 && href.indexOf('lang=') === -1) {
          if (currentLang === 'en') dom.btnBackToPortal.setAttribute('href', href + (href.indexOf('?') === -1 ? '?lang=en' : '&lang=en'));
        }
      } catch (_) {}
    }

    const ATTR_I18N = {
      'Trạng thái kết nối': 'Connection status',
      'Chọn Lộ bài học': 'Select Track',
      'Hướng dẫn thao tác & phím tắt': 'Quick guide & shortcuts',
      'Trợ giúp phím tắt': 'Keyboard shortcuts help',
      'Hướng dẫn thao tác': 'Quick guide',
      'Danh sách từ vựng': 'Vocabulary list',
      'Mở danh sách từ': 'Open vocabulary list',
      'Ôn tập hôm nay': "Today's review",
      'Số từ đến lịch ôn hôm nay': 'Words due for review today',
      'Số từ đã nhớ và đang giãn lịch': 'Words mastered',
      'Số từ bấm Quên cần học lại': 'Words marked to relearn',
      'Chọn nhóm từ': 'Select word category',
      'Thanh công cụ thẻ từ': 'Flashcard controls',
      'Từ trước (Phím ←)': 'Previous word (←)',
      'Từ trước': 'Previous word',
      'Từ tiếp theo (Phím →)': 'Next word (→)',
      'Từ tiếp': 'Next word',
      'Phát âm tiếng Trung bản xứ': 'Native Mandarin audio',
      'Phát âm': 'Pronounce',
      'Nghe phát âm': 'Play pronunciation',
      'Bấm vào để nghe phát âm tiếng Trung chuẩn': 'Click to hear standard Mandarin pronunciation',
      'Nghe cách đọc': 'Play audio',
      'Lật mặt trước/sau (Phím Space)': 'Flip card front/back (Space)',
      'Lật thẻ': 'Flip card',
      'Tập viết chữ Hán trên ô Mễ Tự Cách': 'Practice writing Hanzi on stroke grid',
      'Luyện viết': 'Write practice',
      'Chưa nhớ từ này — sẽ xuất hiện lại sau 3–5 thẻ và ôn lại vào ngày mai': 'Not yet remembered — appears again in 3–5 cards',
      'Đã nhớ từ này — giãn lịch ôn tập 1 → 3 → 7 → 14 → 30 ngày': 'Mastered — spaced review 1 → 3 → 7 → 14 → 30 days',
      'Kho thẻ từ vựng': 'Vocabulary Deck',
      'Đóng danh sách': 'Close list',
      'Đóng': 'Close',
      'Đóng khung viết': 'Close writing pad',
      'Xem thứ tự nét viết': 'Play stroke order animation',
      'Tập ngón tay vẽ theo nét trên màn hình': 'Practice tracing strokes',
      'Xóa trạng thái bài viết và bắt đầu lại': 'Clear canvas and restart',
      'Viết lại': 'Reset',
      'Bật/Tắt nét mờ gợi ý': 'Toggle ghost stroke outline',
      'Gợi ý nét mờ': 'Ghost outline hint',
    };
    document.querySelectorAll('[title], [aria-label]').forEach((el) => {
      ['title', 'aria-label'].forEach((attr) => {
        const cur = el.getAttribute(attr);
        if (!cur) return;
        const origKey = 'data-orig-' + attr;
        if (!el.hasAttribute(origKey)) el.setAttribute(origKey, cur);
        const origVal = el.getAttribute(origKey) || cur;
        if (currentLang === 'en' && ATTR_I18N[origVal]) {
          el.setAttribute(attr, ATTR_I18N[origVal]);
        } else if (currentLang === 'vi' && ATTR_I18N[origVal]) {
          el.setAttribute(attr, origVal);
        }
      });
    });
  }

  function setFlashcardLang(nextLang) {
    currentLang = persistAppLang(nextLang);
    const path = window.location.pathname || '';
    const host = (window.location.hostname || '').toLowerCase();
    const supportsEn = host === 'khongtunhi.com' || host.endsWith('.khongtunhi.com') || Boolean(window.__KTN_SUPPORTS_EN_ROUTES__) || /^\/en\/flashcards/i.test(path);
    if (supportsEn && window.location.protocol !== 'file:') {
      let cleanQs = '';
      try {
        const sp = new URLSearchParams(window.location.search || '');
        sp.delete('lang');
        const qStr = sp.toString();
        cleanQs = qStr ? '?' + qStr : '';
      } catch (_) {
        cleanQs = window.location.search || '';
      }
      if (currentLang === 'en' && path.indexOf('/flashcards') === 0) {
        window.location.assign('/en' + path + cleanQs);
        return;
      }
      if (currentLang === 'vi' && path.indexOf('/en/flashcards') === 0) {
        window.location.assign(path.slice(3) + cleanQs);
        return;
      }
    }
    applyFlashcardStaticLanguage();
    updateNetworkIndicator();
    renderCategoryNav();
    updateStatusCounters();
    renderCurrentCard();
    renderDrawerList();
  }

  function registerFlashcardServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(err => {
        console.warn('[KTN Flashcards] SW registration skipped:', err.message);
      });
    }
  }

  // ==============================================================
  // EVENT LISTENERS & INITIALIZATION
  // ==============================================================
  function initEvents() {
    dom.cardScene.addEventListener('click', (e) => {
      if (e.target.closest('#btnAudioFront') || e.target.closest('#btnAudioBack')) return;
      toggleFlip();
    });

    dom.btnFlip.addEventListener('click', toggleFlip);
    dom.btnPrev.addEventListener('click', prevCard);
    dom.btnNext.addEventListener('click', nextCard);

    dom.btnAudioFront.addEventListener('click', (e) => {
      e.stopPropagation();
      playAudio();
    });
    dom.btnAudioBack.addEventListener('click', (e) => {
      e.stopPropagation();
      playAudio();
    });
    dom.btnWriteAudio.addEventListener('click', () => playAudio());

    // Phase 2: "Quên rồi" & "Nhớ rồi"
    dom.btnMarkReview.addEventListener('click', markCardForgot);
    dom.btnMarkMastered.addEventListener('click', markCardRemembered);

    if (dom.btnStartTodayReview) {
      dom.btnStartTodayReview.addEventListener('click', startTodayReview);
    }
    if (dom.statDuePill) dom.statDuePill.addEventListener('click', () => applyFilter('due'));
    if (dom.statRememberedPill) dom.statRememberedPill.addEventListener('click', () => applyFilter('mastered'));
    if (dom.statRelearnPill) dom.statRelearnPill.addEventListener('click', () => applyFilter('review'));

    if (dom.levelSelect) {
      dom.levelSelect.value = state.activeLevel;
      dom.levelSelect.addEventListener('change', (e) => switchLevel(e.target.value));
    }

    dom.btnOpenWrite.addEventListener('click', openWriteModal);
    dom.btnCloseWrite.addEventListener('click', closeWriteModal);
    dom.btnAnimateStroke.addEventListener('click', startAnimateStroke);
    dom.btnQuizStroke.addEventListener('click', startQuizStroke);
    dom.btnResetStroke.addEventListener('click', resetStroke);
    dom.btnToggleOutline.addEventListener('click', toggleOutlineStroke);

    dom.btnNextCharOrClose.addEventListener('click', () => {
      if (!state.isCompoundMode && state.activeCharIdx < state.currentCharList.length - 1) {
        state.activeCharIdx++;
        renderWriteCharTabs();
        initHanziWriter(state.currentCharList[state.activeCharIdx]);
      } else {
        closeWriteModal();
        showToast(tr('Bé đã hoàn thành luyện viết từ này!', 'Great job practicing this word!'));
      }
    });

    if (dom.btnLangToggle) {
      dom.btnLangToggle.addEventListener('click', () => {
        setFlashcardLang(currentLang === 'en' ? 'vi' : 'en');
      });
    }

    dom.btnDrawerOpen.addEventListener('click', openWordDrawer);
    dom.btnDrawerClose.addEventListener('click', closeWordDrawer);
    dom.wordDrawerBackdrop.addEventListener('click', (e) => {
      if (e.target === dom.wordDrawerBackdrop) closeWordDrawer();
    });

    if (dom.drawerSearchInput) {
      dom.drawerSearchInput.addEventListener('input', (e) => {
        state.drawerSearchQuery = e.target.value || '';
        renderDrawerList();
      });
    }

    dom.drawerFilterChips.forEach(chip => {
      chip.addEventListener('click', () => {
        dom.drawerFilterChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.drawerFilter = chip.dataset.drawerFilter;
        renderDrawerList();
      });
    });

    if (dom.btnShortcutsHelp && dom.shortcutsHelpPopover) {
      dom.btnShortcutsHelp.addEventListener('click', (e) => {
        e.stopPropagation();
        const isHidden = dom.shortcutsHelpPopover.hasAttribute('hidden');
        if (isHidden) {
          dom.shortcutsHelpPopover.removeAttribute('hidden');
          dom.btnShortcutsHelp.setAttribute('aria-expanded', 'true');
          dom.btnShortcutsHelp.classList.add('is-open');
        } else {
          dom.shortcutsHelpPopover.setAttribute('hidden', '');
          dom.btnShortcutsHelp.setAttribute('aria-expanded', 'false');
          dom.btnShortcutsHelp.classList.remove('is-open');
        }
      });
      document.addEventListener('click', (e) => {
        if (!dom.shortcutsHelpPopover.hasAttribute('hidden') && !e.target.closest('.help-popover-wrap')) {
          dom.shortcutsHelpPopover.setAttribute('hidden', '');
          dom.btnShortcutsHelp.setAttribute('aria-expanded', 'false');
          dom.btnShortcutsHelp.classList.remove('is-open');
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (dom.writeModal.classList.contains('open')) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape' && dom.shortcutsHelpPopover && !dom.shortcutsHelpPopover.hasAttribute('hidden')) {
        dom.shortcutsHelpPopover.setAttribute('hidden', '');
        if (dom.btnShortcutsHelp) {
          dom.btnShortcutsHelp.setAttribute('aria-expanded', 'false');
          dom.btnShortcutsHelp.classList.remove('is-open');
        }
        return;
      }
      if (e.key === 'ArrowRight') nextCard();
      else if (e.key === 'ArrowLeft') prevCard();
      else if (e.key === ' ') {
        e.preventDefault();
        toggleFlip();
      } else if (e.key === '1') {
        markCardForgot();
      } else if (e.key === '2') {
        markCardRemembered();
      }
    });

    window.addEventListener('online', updateNetworkIndicator);
    window.addEventListener('offline', updateNetworkIndicator);

    initTouchGestures();
  }

  function configurePortalBackLink() {
    if (!dom.btnBackToPortal) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const isEmbed = params.get('embed') === 'ktn-react-v2' || (window.parent && window.parent !== window);
      if (isEmbed) {
        document.documentElement.classList.add('is-ktn-embed');
        dom.btnBackToPortal.href = '#/';
      }
      const ret = params.get('returnUrl') || '';
      if (/^https?:\/\/(www\.)?khongtunhi\.com(\/|$)/i.test(ret) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(ret)) {
        dom.btnBackToPortal.href = ret;
      } else if (document.referrer && (/^https?:\/\/(www\.)?khongtunhi\.com(\/|$)/i.test(document.referrer) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(document.referrer))) {
        dom.btnBackToPortal.href = document.referrer;
      }
      dom.btnBackToPortal.addEventListener('click', (e) => {
        if (window.parent && window.parent !== window) {
          e.preventDefault();
          try {
            window.parent.postMessage({ type: 'KTN_FLASHCARD_BACK_HOME' }, '*');
          } catch (_) {}
          try {
            if (window.top && window.top.location.origin === window.location.origin) {
              window.top.location.hash = '#/';
            }
          } catch (_) {}
        }
      });
    } catch (_) {}
  }

  function init() {
    configurePortalBackLink();
    loadProgress();
    if (dom.levelSelect) dom.levelSelect.value = state.activeLevel;
    applyFlashcardStaticLanguage();
    updateNetworkIndicator();
    renderCategoryNav();
    updateStatusCounters();
    applyFilter('all');
    renderDrawerList();
    initEvents();
    registerFlashcardServiceWorker();
    console.log('[KTN Flashcard] Initialized Level:', state.activeLevel, '(' + state.allCards.length + ' cards)');
  }

  // Expose controlled API for testing & verification
  window.KTNFlashcardApp = {
    FIXED_REVIEW_DAYS,
    getState: () => state,
    switchLevel,
    markCardForgot,
    markCardRemembered,
    startTodayReview,
    getDueCardsForCurrentLevel,
    isCardDueToday,
    isCardAudioApproved,
    playAudio,
    loadProgress,
    saveProgress,
    addDaysYMD,
    getTodayYMD,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
