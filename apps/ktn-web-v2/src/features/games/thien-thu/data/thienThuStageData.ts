import type { RadicalBlockDef, StageSpec } from '../types/thienThu.types';

/**
 * Sửa chuẩn chiết tự bộ thủ cho KTN (khắc phục sai lệch ở dữ liệu kho cũ).
 */
export const VERIFIED_ETYMOLOGY_OVERRIDES: Record<
  string,
  { components: string[]; structureLabelVi: string; noteVi: string }
> = {
  课: {
    components: ['讠', '田', '木'],
    structureLabelVi: 'Ngôn (讠) bên trái + Quả (果 = 田 + 木) bên phải',
    noteVi: 'Chữ Quả 果 gồm Ruộng 田 ở trên và Cây 木 ở dưới, tuyệt đối không dùng chữ Nhật 日.',
  },
  清: {
    components: ['氵', '青'],
    structureLabelVi: 'Thủy (氵) bên trái + Thanh (青) bên phải',
    noteVi: 'Nước trong xanh gồm ba chấm Thủy 氵 và chữ Thanh 青.',
  },
};

const FORBIDDEN_DRAGON_PATTERN = /(?:^|[^\p{L}])(?:rồng|dragon|tiểu\s+long)(?:$|[^\p{L}])|[\u9f99\u9f8d]/iu;

/**
 * Kiểm tra nghiêm ngặt nguyên tắc 0% Rồng trên toàn bộ dữ liệu màn chơi & hội thoại.
 */
export function assertZeroDragonCompliance(data: unknown, path = 'root'): void {
  if (typeof data === 'string') {
    if (FORBIDDEN_DRAGON_PATTERN.test(data)) {
      throw new Error(`[ThienThu ZeroDragonGuard] Phát hiện nội dung cấm liên quan rồng tại ${path}: "${data}"`);
    }
    return;
  }
  if (Array.isArray(data)) {
    data.forEach((item, idx) => assertZeroDragonCompliance(item, `${path}[${idx}]`));
    return;
  }
  if (data && typeof data === 'object') {
    for (const [key, val] of Object.entries(data)) {
      if (FORBIDDEN_DRAGON_PATTERN.test(key)) {
        throw new Error(`[ThienThu ZeroDragonGuard] Phát hiện khóa cấm tại ${path}.${key}`);
      }
      assertZeroDragonCompliance(val, `${path}.${key}`);
    }
  }
}

export const SHARED_RADICAL_DICT: Record<string, Omit<RadicalBlockDef, 'id'>> = {
  日: { glyph: '日', pinyin: 'rì', meaningVi: 'Mặt trời', colorHex: '#F59E0B' },
  月: { glyph: '月', pinyin: 'yuè', meaningVi: 'Mặt trăng', colorHex: '#38BDF8' },
  '氵': { glyph: '氵', pinyin: 'shuǐ', meaningVi: 'Dòng nước', colorHex: '#0EA5E9' },
  目: { glyph: '目', pinyin: 'mù', meaningVi: 'Đôi mắt', colorHex: '#10B981' },
  木: { glyph: '木', pinyin: 'mù', meaningVi: 'Cây xanh', colorHex: '#16A34A' },
  宀: { glyph: '宀', pinyin: 'mián', meaningVi: 'Mái nhà', colorHex: '#B45309' },
  女: { glyph: '女', pinyin: 'nǚ', meaningVi: 'Người mẹ', colorHex: '#EC4899' },
  子: { glyph: '子', pinyin: 'zǐ', meaningVi: 'Em bé', colorHex: '#FB7185' },
  亻: { glyph: '亻', pinyin: 'rén', meaningVi: 'Dáng người', colorHex: '#2563EB' },
  火: { glyph: '火', pinyin: 'huǒ', meaningVi: 'Ngọn lửa', colorHex: '#EF4444' },
  丁: { glyph: '丁', pinyin: 'dīng', meaningVi: 'Chân đèn', colorHex: '#CA8A04' },
  '⺮': { glyph: '⺮', pinyin: 'zhú', meaningVi: 'Trúc xanh', colorHex: '#0D9488' },
  毛: { glyph: '毛', pinyin: 'máo', meaningVi: 'Lông bút', colorHex: '#E2E8F0' },
  门: { glyph: '门', pinyin: 'mén', meaningVi: 'Cánh cửa', colorHex: '#D97706' },
  心: { glyph: '心', pinyin: 'xīn', meaningVi: 'Trái tim', colorHex: '#E11D48' },
  雨: { glyph: '雨', pinyin: 'yǔ', meaningVi: 'Cơn mưa', colorHex: '#38BDF8' },
  田: { glyph: '田', pinyin: 'tián', meaningVi: 'Ruộng đồng', colorHex: '#84CC16' },
};

export function makeRadicalBlock(glyph: string, suffix = ''): RadicalBlockDef {
  const base = SHARED_RADICAL_DICT[glyph] ?? {
    glyph,
    pinyin: '',
    meaningVi: 'Bộ thủ',
    colorHex: '#0D9488',
  };
  return {
    id: `${glyph}${suffix ? `_${suffix}` : ''}`,
    ...base,
  };
}

export const THIEN_THU_PILOT_STAGES: StageSpec[] = [
  {
    id: 'stage_1_1',
    order: 1,
    realm: 'water',
    realmLabelVi: 'Thủy Giới · Sông Sương Mù',
    titleVi: 'Ải 1: Bến Đò Sương Mù',
    subtitleVi: 'Chèo Thanh Ngọc Thuyền thắp sáng mặt sông, bảo vệ mái nhà Mẹ Tần',
    vehicleNameVi: 'Thanh Ngọc Thuyền',
    vehicleId: 'thanh_ngoc_thuyen',
    dayDurationSec: 50,
    nightDurationSec: 40,
    targetForgeGoal: 3,
    accentHex: '#0D9488',
    scrollFrames: [
      {
        speakerVi: 'Tiểu Thư Đồng & Bộ Đôi Đồng Hành',
        textVi:
          'Màn sương mực tràn xuống Bến Đò Sương Mù khiến ngọn đèn nhà Mẹ Tần leo lét. Hãy vớt Mặt Trời (日) và Mặt Trăng (月) để thắp chữ Minh (明) xua tan bóng tối!',
        highlightGlyph: '明',
        highlightPinyin: 'míng',
        highlightMeaningVi: 'Minh — Sáng tỏ như nhật nguyệt',
        moodBgClass: 'from-cyan-950 via-teal-900 to-slate-900',
      },
      {
        speakerVi: 'Thỏ Ngọc Chỉ Đường',
        textVi:
          'Ban ngày vớt bộ thủ chất lên khoang thuyền, ban đêm ghé bến đúc chữ vá lại từng nét khiên bảo vệ xóm chài nhé!',
        highlightGlyph: '林',
        highlightPinyin: 'lín',
        highlightMeaningVi: 'Lâm — Rừng tre chắn sóng',
        moodBgClass: 'from-teal-950 via-emerald-900 to-slate-900',
      },
    ],
    radicalsPool: [
      makeRadicalBlock('日'),
      makeRadicalBlock('月'),
      makeRadicalBlock('氵'),
      makeRadicalBlock('目'),
      makeRadicalBlock('木'),
    ],
    recipes: [
      {
        id: 'recipe_ming',
        resultGlyph: '明',
        pinyin: 'míng',
        hanViet: 'Minh',
        meaningVi: 'Sáng tỏ',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Mặt trời 日 bên trái + Mặt trăng 月 bên phải',
        components: ['日', '月'],
        effectLabelVi: 'Thắp sáng đèn hoa sen đẩy lùi sương mù!',
        misconceptionHintVi:
          'Để Nhật (日) bên trái, Nguyệt (月) bên phải thành chữ Minh (明) sáng rực rỡ nhé!',
        worldHealBonus: 0.35,
      },
      {
        id: 'recipe_lei_water',
        resultGlyph: '泪',
        pinyin: 'lèi',
        hanViet: 'Lệ',
        meaningVi: 'Giọt lệ mừng vui',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Dòng nước 氵 + Đôi mắt 目',
        components: ['氵', '目'],
        effectLabelVi: 'Sưởi ấm ký ức đoàn tụ của Mẹ Tần!',
        misconceptionHintVi:
          'Nước mắt vui mừng cần ba chấm Thủy (氵) đứng trước Đôi mắt (目) nhé!',
        worldHealBonus: 0.3,
      },
      {
        id: 'recipe_lin',
        resultGlyph: '林',
        pinyin: 'lín',
        hanViet: 'Lâm',
        meaningVi: 'Rừng tre vững chãi',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Hai cây xanh 木 sánh vai',
        components: ['木', '木'],
        effectLabelVi: 'Dựng hàng tre ngọc che chắn cho bến đò!',
        worldHealBonus: 0.35,
      },
    ],
    reverseSplits: [],
    houses: [
      {
        id: 'house_me_tan',
        villagerNameVi: 'Nhà Mẹ Tần',
        shieldGlyph: '明',
        shieldPinyin: 'míng',
        shieldMeaningVi: 'Sáng tỏ',
        thoughtGlyph: '明',
        totalStrokes: 4,
        position: [-7.2, -6.8],
        style: 'stilt',
      },
      {
        id: 'house_ben_tre',
        villagerNameVi: 'Lều Bến Tre',
        shieldGlyph: '林',
        shieldPinyin: 'lín',
        shieldMeaningVi: 'Rừng tre',
        thoughtGlyph: '林',
        totalStrokes: 4,
        position: [8.6, -7.2],
        style: 'stilt',
      },
    ],
    memoryBambooSlipVi:
      'Thẻ Tre Chương 1: Ánh sáng không tự nhiên mà có — chính nét chữ Minh (明) bạn giữ cho Mẹ Tần đã thắp lại niềm tin đầu tiên trên sông sương.',
    parentReport: {
      headlineVi: 'Con đã làm quen ghép bộ thủ Trái–Phải qua câu chuyện Bến Đò Sương Mù.',
      bulletsVi: [
        'Hiểu nghĩa hội ý chữ 明 (Minh): Mặt trời 日 + Mặt trăng 月 cùng chiếu sáng.',
        'Nhận biết bộ Thủy 氵 đi cùng chữ 目 (Mắt) tạo thành chữ 泪 (Nước mắt), và hai cây 木 cạnh nhau thành chữ 林 (Rừng).',
        'Rèn phản xạ giữ bình tĩnh khi điều khiển thuyền qua dòng chảy và bảo vệ mái nhà trước bóng tối.',
      ],
      practiceQuestionVi:
        'Bố mẹ có thể hỏi con: "Đố con chữ Minh (明) sáng tỏ gồm hai vầng sáng nào ghép cạnh nhau?"',
    },
  },
  {
    id: 'stage_2_2',
    order: 2,
    realm: 'land',
    realmLabelVi: 'Lục Giới · Ruộng Bậc Thang',
    titleVi: 'Ải 2: Vực Cầu Gãy & Xóm Bếp',
    subtitleVi: 'Lái Lộc Xa Tiểu Hùng phóng qua cầu gãy, giữ mái ấm cho Cụ Cẩn & Mẹ Con',
    vehicleNameVi: 'Lộc Xa Tiểu Hùng',
    vehicleId: 'loc_xa_tieu_hung',
    dayDurationSec: 50,
    nightDurationSec: 40,
    targetForgeGoal: 3,
    accentHex: '#D97706',
    scrollFrames: [
      {
        speakerVi: 'Tiểu Hùng Cầm Lái Lộc Xa',
        textVi:
          'Từ sông bước lên triền ruộng bậc thang vàng óng! Cây cầu nối hai triền đồi đã gãy nhịp — cứ lấy đà phóng qua dốc gỗ để gom bộ thủ dựng lại Xóm Bếp nhé!',
        highlightGlyph: '安',
        highlightPinyin: 'ān',
        highlightMeaningVi: 'An — Bình yên dưới mái nhà',
        moodBgClass: 'from-amber-950 via-orange-900 to-stone-900',
      },
      {
        speakerVi: 'Lời Nhắc Nhẹ Của Cô Thư Đồng',
        textVi:
          'Trên cạn phải ghép đúng Trên–Dưới: Mái nhà 宀 che ở trên chữ Nữ 女 mới thành chữ An (安); Mẹ 女 bên trái ôm Con 子 bên phải thành chữ Hảo (好)!',
        highlightGlyph: '好',
        highlightPinyin: 'hǎo',
        highlightMeaningVi: 'Hảo — Tốt lành sum vầy',
        moodBgClass: 'from-yellow-950 via-amber-900 to-stone-900',
      },
    ],
    radicalsPool: [
      makeRadicalBlock('宀'),
      makeRadicalBlock('女'),
      makeRadicalBlock('子'),
      makeRadicalBlock('亻'),
      makeRadicalBlock('木'),
      makeRadicalBlock('火'),
      makeRadicalBlock('丁'),
    ],
    recipes: [
      {
        id: 'recipe_an',
        resultGlyph: '安',
        pinyin: 'ān',
        hanViet: 'An',
        meaningVi: 'Bình yên',
        structure: 'top-bottom',
        structureLabelVi: 'Ghép Trên–Dưới: Mái nhà 宀 ở trên + Chữ Nữ 女 ở dưới',
        components: ['宀', '女'],
        effectLabelVi: 'Dựng mái che bình yên cho nhà hai mẹ con!',
        misconceptionHintVi:
          'Mái nhà 宀 phải nằm che chở ở phía trên chữ Nữ 女 mới thành chữ An (安) bình yên nhé!',
        worldHealBonus: 0.35,
      },
      {
        id: 'recipe_hao',
        resultGlyph: '好',
        pinyin: 'hǎo',
        hanViet: 'Hảo',
        meaningVi: 'Tốt lành, yêu thương',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Người mẹ 女 bên trái + Em bé 子 bên phải',
        components: ['女', '子'],
        effectLabelVi: 'Gọi tiếng cười ấm áp vang khắp triền đồi!',
        misconceptionHintVi:
          'Đặt người Mẹ 女 bên trái ôm con nhỏ 子 bên phải để ghép thành chữ Hảo (好) nhé!',
        worldHealBonus: 0.3,
      },
      {
        id: 'recipe_xiu',
        resultGlyph: '休',
        pinyin: 'xiū',
        hanViet: 'Hưu',
        meaningVi: 'Nghỉ ngơi thanh thản',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Dáng người 亻 tựa gốc cây 木',
        components: ['亻', '木'],
        effectLabelVi: 'Tỏa bóng mát quanh hiên nhà Cụ Cẩn!',
        misconceptionHintVi:
          'Người 亻 đứng bên trái tựa vào thân cây 木 bên phải sẽ tạo thành chữ Hưu (休) nghỉ ngơi!',
        worldHealBonus: 0.35,
      },
      {
        id: 'recipe_deng',
        resultGlyph: '灯',
        pinyin: 'dēng',
        hanViet: 'Đăng',
        meaningVi: 'Ngọn đèn ấm',
        structure: 'left-right',
        structureLabelVi: 'Ghép Trái–Phải: Ngọn lửa 火 + Chân đèn 丁',
        components: ['火', '丁'],
        effectLabelVi: 'Thắp sáng con đường bậc thang xóm bếp!',
        worldHealBonus: 0.25,
      },
    ],
    reverseSplits: [],
    houses: [
      {
        id: 'house_me_con',
        villagerNameVi: 'Nhà Mẹ Con',
        shieldGlyph: '安',
        shieldPinyin: 'ān',
        shieldMeaningVi: 'Bình yên',
        thoughtGlyph: '安',
        totalStrokes: 6,
        position: [-5.4, -1.6],
        style: 'terrace-cottage',
      },
      {
        id: 'house_cu_can',
        villagerNameVi: 'Hiên Cụ Cẩn',
        shieldGlyph: '休',
        shieldPinyin: 'xiū',
        shieldMeaningVi: 'Nghỉ ngơi',
        thoughtGlyph: '休',
        totalStrokes: 6,
        position: [5.4, -2.6],
        style: 'terrace-cottage',
      },
    ],
    memoryBambooSlipVi:
      'Thẻ Tre Chương 2: Đôi bánh xe hươu gỗ nhảy qua vực thẳm để giữ chữ 安 — bình yên luôn bắt đầu từ một mái nhà biết chở che.',
    parentReport: {
      headlineVi: 'Con đã phân biệt cấu trúc Trên–Dưới và Trái–Phải trên địa hình Lục Giới.',
      bulletsVi: [
        'Biết đặt đúng vị trí bộ thủ: 宀 (Mái nhà) ở trên 女 thành 安 (Bình yên); 女 bên trái 子 thành 好 (Tốt lành).',
        'Hiểu chữ 休 (Nghỉ ngơi) qua hình ảnh dáng người 亻 tựa vào gốc cây 木.',
        'Luyện sự tập trung khi vượt dốc cầu gãy và tránh đá lăn giữa các bậc ruộng.',
      ],
      practiceQuestionVi:
        'Bố mẹ hãy hỏi con: "Vì sao bộ Mái nhà 宀 lại luôn phải đặt ở phía trên chữ Nữ 女 trong chữ An (安)?"',
    },
  },
  {
    id: 'stage_6_1_pilot',
    order: 3,
    realm: 'sky',
    realmLabelVi: 'Thiên Giới · Biển Mây Khuê Văn',
    titleVi: 'Ải 3: Biển Mây & Khuê Văn Đài',
    subtitleVi: 'Cưỡi Bạch Hạc lướt Ống Phong Đạo, dùng Bút Thần mở lòng Mặc Chủ',
    vehicleNameVi: 'Bạch Hạc Thư Pháp',
    vehicleId: 'bach_hac_thu_phap',
    dayDurationSec: 50,
    nightDurationSec: 40,
    targetForgeGoal: 3,
    accentHex: '#E11D48',
    scrollFrames: [
      {
        speakerVi: 'Cưỡi Bạch Hạc Trên Biển Mây Đào',
        textVi:
          'Đỉnh Khuê Văn Đài hiện ra dưới ánh Sao Khuê! Cậu bé Mặc Chủ đang tự khép trái tim 心 trong cánh cửa mực đen 门 (chữ Muộn 闷). Hãy ghép Trúc ⺮ và Lông 毛 thành Bút Thần (笔)!',
        highlightGlyph: '笔',
        highlightPinyin: 'bǐ',
        highlightMeaningVi: 'Bút Thần tách mây giông & mở khóa nỗi buồn',
        moodBgClass: 'from-rose-950 via-indigo-950 to-slate-900',
      },
      {
        speakerVi: 'Phép Màu Nắng Ấm Khuê Văn Đài',
        textVi:
          'Khi tách chữ 闷 ra lấy Cánh cửa 门 và đón Ánh nắng 日 vào giữa, chữ Gian (间) sẽ tỏa sáng đánh thức nụ cười của Mặc Chủ cùng dấu Đại Ấn Chu Sa!',
        highlightGlyph: '间',
        highlightPinyin: 'jiān',
        highlightMeaningVi: 'Gian — Nắng ấm chan hòa qua khung cửa',
        moodBgClass: 'from-amber-950 via-rose-950 to-indigo-950',
      },
    ],
    radicalsPool: [
      makeRadicalBlock('⺮'),
      makeRadicalBlock('毛'),
      makeRadicalBlock('日'),
      makeRadicalBlock('木'),
      makeRadicalBlock('门'),
    ],
    recipes: [
      {
        id: 'recipe_bi',
        resultGlyph: '笔',
        pinyin: 'bǐ',
        hanViet: 'Bút',
        meaningVi: 'Bút Thần',
        structure: 'top-bottom',
        structureLabelVi: 'Ghép Trên–Dưới: Cán trúc ⺮ ở trên + Đầu lông 毛 ở dưới',
        components: ['⺮', '毛'],
        effectLabelVi: 'Đánh thức Bút Thần sẵn sàng tách mây giông 雷 và chữ 闷!',
        misconceptionHintVi:
          'Thân trúc ⺮ nằm ở trên, đầu lông bút mềm 毛 ở dưới mới thành cây Bút Thần (笔) nhé!',
        worldHealBonus: 0.3,
      },
      {
        id: 'recipe_jian',
        resultGlyph: '间',
        pinyin: 'jiān',
        hanViet: 'Gian',
        meaningVi: 'Ánh nắng qua khung cửa',
        structure: 'enclose',
        structureLabelVi: 'Bao ngoài–Trong: Khung cửa 门 ôm lấy Mặt trời 日',
        components: ['门', '日'],
        effectLabelVi: 'Mở cửa Khuê Văn Đài, chữa lành hoàn toàn cho cậu bé Mặc Chủ!',
        misconceptionHintVi:
          'Khung cửa 门 bao lấy Mặt trời 日 ở giữa để rọi nắng ấm thành chữ Gian (间) nhé!',
        worldHealBonus: 0.45,
      },
      {
        id: 'recipe_jing',
        resultGlyph: '晶',
        pinyin: 'jīng',
        hanViet: 'Tinh',
        meaningVi: 'Sao Khuê lấp lánh',
        structure: 'triple',
        structureLabelVi: 'Tam hợp (品): Ba vầng mặt trời 日 cùng rạng',
        components: ['日', '日', '日'],
        effectLabelVi: 'Thắp sáng ba tầng mái Khuê Văn Đài!',
        worldHealBonus: 0.35,
      },
      {
        id: 'recipe_sen',
        resultGlyph: '森',
        pinyin: 'sēn',
        hanViet: 'Sâm',
        meaningVi: 'Rừng tùng mây ngàn',
        structure: 'triple',
        structureLabelVi: 'Tam hợp (品): Ba cây tùng 木 hợp sức giữ trời xanh',
        components: ['木', '木', '木'],
        effectLabelVi: 'Dựng tán tùng bất khuất che chở Đảo Đào Nguyên!',
        worldHealBonus: 0.35,
      },
    ],
    reverseSplits: [
      {
        id: 'split_lei',
        corruptedGlyph: '雷',
        pinyin: 'léi',
        hanViet: 'Lôi',
        meaningVi: 'Mây giông sấm mực',
        yieldsComponents: ['雨', '田'],
        storyHintVi: 'Tách mây giông 雷 thành Cơn mưa lành (雨) và Cánh đồng mây (田)!',
        position: [-4.4, 0.65],
      },
      {
        id: 'split_men_core',
        corruptedGlyph: '闷',
        pinyin: 'mèn',
        hanViet: 'Muộn',
        meaningVi: 'Nỗi buồn khép cửa',
        yieldsComponents: ['门', '心'],
        storyHintVi:
          'Vung Bút Thần 笔 mở khung cửa 门, thả tự do cho Trái tim (心) của Mặc Chủ!',
        position: [2.05, -0.85],
        isBossCore: true,
      },
    ],
    houses: [
      {
        id: 'khue_van_dai',
        villagerNameVi: 'Khuê Văn Đài',
        shieldGlyph: '间',
        shieldPinyin: 'jiān',
        shieldMeaningVi: 'Ánh nắng qua cửa',
        thoughtGlyph: '间',
        totalStrokes: 7,
        position: [4.05, -1.45],
        style: 'khue-van-pavilion',
      },
      {
        id: 'dao_nguyen_am',
        villagerNameVi: 'Đảo Đào Nguyên',
        shieldGlyph: '森',
        shieldPinyin: 'sēn',
        shieldMeaningVi: 'Rừng tùng xanh',
        thoughtGlyph: '森',
        totalStrokes: 6,
        position: [-5.4, -0.8],
        style: 'terrace-cottage',
      },
    ],
    memoryBambooSlipVi:
      'Thẻ Tre Chương 6: Khi mở cánh cửa 门 thay cho nỗi buồn khép kín của chữ 闷 để đón mặt trời 日 (间), cả mực đen cũng hóa thành hương trà buổi sớm.',
    parentReport: {
      headlineVi: 'Con đã chinh phục cấu trúc Bao quanh, Tam hợp (品) và phép Tách chữ ngược bằng Bút Thần.',
      bulletsVi: [
        'Hiểu cách phân tích ngược chữ phức: 闷 (Buồn bực) = Cánh cửa 门 nhốt Trái tim 心; khi thay 心 bằng Mặt trời 日 sẽ thành 间 (Sáng sủa, rộng mở).',
        'Nắm chắc quy tắc chữ Tam hợp: 3 chữ 日 thành 晶 (Lấp lánh); 3 chữ 木 thành 森 (Rừng rậm).',
        'Nhận thông điệp cảm xúc tích cực: không sợ vết mực sai, dám mở lòng sẻ chia cùng bạn bè.',
      ],
      practiceQuestionVi:
        'Bố mẹ có thể trò chuyện với con: "Vì sao chỉ cần thay Trái tim 心 bằng Mặt trời 日 bên trong khung cửa 门 thì Mặc Chủ hết buồn ngay?"',
    },
  },
];

assertZeroDragonCompliance(VERIFIED_ETYMOLOGY_OVERRIDES, 'VERIFIED_ETYMOLOGY_OVERRIDES');
assertZeroDragonCompliance(THIEN_THU_PILOT_STAGES, 'THIEN_THU_PILOT_STAGES');

export function getPilotStageById(stageId: StageSpec['id']): StageSpec {
  return THIEN_THU_PILOT_STAGES.find((s) => s.id === stageId) ?? THIEN_THU_PILOT_STAGES[0];
}
