import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { playComboSfx, playSfx } from '@/lib/audioService';
import { ALCHEMY_FORMULAS } from '../data/alchemyFormulas';
import { RADICAL_PREVIEW_META } from '../data/hanziRadicalMap';
import { RADICAL_BY_ID, RADICALS_60 } from '../data/radicals60';
import type { DetectiveMode } from '../data/types';

interface RadicalDetectiveGameProps {
  bestScores: Record<DetectiveMode, number>;
  soundEnabled: boolean;
  onSaveBestScore: (mode: DetectiveMode, score: number) => void;
  onSpeak: (text: string) => void;
}

interface MeaningQuestion {
  targetChar: string;
  pinyin: string;
  radicalId: string;
  meaningVi: string;
  meaningEn: string;
  distractorIds: [string, string, string];
  tipVi: string;
  tipEn: string;
}

const MEANING_QUESTIONS: MeaningQuestion[] = [
  {
    targetChar: '泳',
    pinyin: 'yǒng',
    radicalId: 'shui',
    meaningVi: 'Bơi lội (liên quan đến Nước)',
    meaningEn: 'Swim (related to Water)',
    distractorIds: ['huo', 'mu_wood', 'jin'],
    tipVi: 'Có 氵 (Ba chấm thủy) bên trái → liên quan đến Nước.',
    tipEn: 'Left 氵 (Water) signals swimming/water.',
  },
  {
    targetChar: '桃',
    pinyin: 'táo',
    radicalId: 'mu_wood',
    meaningVi: 'Quả đào (cây ăn quả)',
    meaningEn: 'Peach (tree/wood)',
    distractorIds: ['shui', 'shi_stone', 'quan'],
    tipVi: 'Có bộ 木 (Cây gỗ) bên trái → cây đào, gỗ đào.',
    tipEn: 'Left 木 (Tree) points to a fruit tree.',
  },
  {
    targetChar: '铜',
    pinyin: 'tóng',
    radicalId: 'jin',
    meaningVi: 'Kim loại đồng',
    meaningEn: 'Copper (metal)',
    distractorIds: ['cao', 'yu_fish', 'yi'],
    tipVi: 'Có bộ 钅 (Kim loại) bên trái → tên các kim loại như đồng, sắt, bạc.',
    tipEn: 'Left 钅 marks metals like copper, iron, silver.',
  },
  {
    targetChar: '饿',
    pinyin: 'è',
    radicalId: 'shi_food',
    meaningVi: 'Đói bụng (liên quan ăn uống)',
    meaningEn: 'Hungry (related to Food)',
    distractorIds: ['men', 'bing', 'che'],
    tipVi: 'Có bộ 饣 (Thực - Đồ ăn) bên trái → cảm giác muốn ăn.',
    tipEn: 'Left 饣 (Food) reveals appetite/eating.',
  },
  {
    targetChar: '霜',
    pinyin: 'shuāng',
    radicalId: 'yu_rain',
    meaningVi: 'Sương muối (thời tiết)',
    meaningEn: 'Frost (weather/rain)',
    distractorIds: ['huo', 'bei', 'niao'],
    tipVi: 'Đội mũ 雨 (Vũ - Mưa) trên đầu → hiện tượng thời tiết mưa, tuyết, sương.',
    tipEn: 'Top 雨 (Rain) marks weather phenomena.',
  },
  {
    targetChar: '狮',
    pinyin: 'shī',
    radicalId: 'quan',
    meaningVi: 'Con sư tử (loài thú)',
    meaningEn: 'Lion (animal)',
    distractorIds: ['chong', 'cao', 'mian'],
    tipVi: 'Có 犭 (Khuyển) bên trái → chỉ các loài thú bốn chân.',
    tipEn: 'Left 犭 (Dog/Beast) identifies four-legged animals.',
  },
  {
    targetChar: '烤',
    pinyin: 'kǎo',
    radicalId: 'huo',
    meaningVi: 'Nướng thức ăn (dùng lửa)',
    meaningEn: 'Roast/Bake (uses Fire)',
    distractorIds: ['bing_ice', 'shui', 'er'],
    tipVi: 'Có bộ 火 (Hỏa - Lửa) bên trái → đun nấu, nướng bằng lửa nóng.',
    tipEn: 'Left 火 (Fire) shows heat and roasting.',
  },
  {
    targetChar: '衬衫',
    pinyin: 'chènshān',
    radicalId: 'yi',
    meaningVi: 'Áo sơ mi (trang phục)',
    meaningEn: 'Shirt (clothing)',
    distractorIds: ['shi_food', 'jin', 'shan'],
    tipVi: 'Có bộ 衤 (Y - Quần áo, 2 nét phải) → các loại áo quần, váy.',
    tipEn: 'Left 衤 (Clothes) means garments.',
  },
  {
    targetChar: '篮',
    pinyin: 'lán',
    radicalId: 'zhu',
    meaningVi: 'Cái rổ đan bằng tre',
    meaningEn: 'Bamboo basket',
    distractorIds: ['jin', 'yu_rain', 'tu'],
    tipVi: 'Có mái ⺮ (Trúc - Tre) trên đầu → đồ đan lát làm từ tre nứa.',
    tipEn: 'Top ⺮ (Bamboo) shows items crafted from bamboo.',
  },
  {
    targetChar: '蚁',
    pinyin: 'yǐ',
    radicalId: 'chong',
    meaningVi: 'Con kiến (côn trùng)',
    meaningEn: 'Ant (insect)',
    distractorIds: ['yu_fish', 'ma', 'niao'],
    tipVi: 'Có bộ 虫 (Trùng) bên trái → tên các loài côn trùng, sâu bọ.',
    tipEn: 'Left 虫 (Insect) identifies bugs and ants.',
  },
  {
    targetChar: '诊',
    pinyin: 'zhěn',
    radicalId: 'yan',
    meaningVi: 'Khám hỏi bệnh',
    meaningEn: 'Diagnose/Ask (speech)',
    distractorIds: ['zu', 'shan', 'tian'],
    tipVi: 'Có bộ 讠 (Ngôn - Lời nói) → bác sĩ hỏi han, nói chuyện khám bệnh.',
    tipEn: 'Left 讠 (Speech) signals speaking/consulting.',
  },
  {
    targetChar: '冻',
    pinyin: 'dòng',
    radicalId: 'bing_ice',
    meaningVi: 'Đông lạnh cóng',
    meaningEn: 'Freeze (ice cold)',
    distractorIds: ['huo', 'ri', 'mu_wood'],
    tipVi: 'Chỉ có 2 chấm 冫 (Băng) bên trái → lạnh buốt, đóng băng.',
    tipEn: 'Two ice drops 冫 on the left indicate freezing cold.',
  },
];

interface ConfusableQuestion {
  promptChar: string;
  pinyin: string;
  meaningVi: string;
  meaningEn: string;
  questionVi: string;
  questionEn: string;
  correctOption: { labelVi: string; labelEn: string; glyph: string };
  wrongOption: { labelVi: string; labelEn: string; glyph: string };
  explainVi: string;
  explainEn: string;
}

const CONFUSABLE_QUESTIONS: ConfusableQuestion[] = [
  {
    promptChar: '国',
    pinyin: 'guó',
    meaningVi: 'Đất nước',
    meaningEn: 'Country',
    questionVi: 'Khung vuông lớn bao quanh chữ 国 là bộ nào?',
    questionEn: 'Which radical forms the large outer box of 国?',
    correctOption: { glyph: '囗', labelVi: 'Bộ Vi (Tường bao quanh)', labelEn: 'Wei (Enclosure)' },
    wrongOption: { glyph: '口', labelVi: 'Bộ Khẩu (Cái miệng)', labelEn: 'Kou (Mouth)' },
    explainVi: '国 ôm 玉 ở bên trong nên khung ngoài là 囗 (Vi), không phải 口.',
    explainEn: '国 encloses 玉 inside, so it uses 囗 (Enclosure), not 口.',
  },
  {
    promptChar: '裤',
    pinyin: 'kù',
    meaningVi: 'Cái quần',
    meaningEn: 'Trousers',
    questionVi: 'Nhìn kỹ số nét bên phải của bộ đứng trái trong chữ 裤:',
    questionEn: 'Look closely at the left radical of 裤 (Trousers):',
    correctOption: { glyph: '衤', labelVi: 'Bộ Y — Quần áo (2 nét phải)', labelEn: 'Yi — Clothes (2 right ticks)' },
    wrongOption: { glyph: '礻', labelVi: 'Bộ Thị — Phước lành (1 chấm)', labelEn: 'Shi — Blessing (1 dot)' },
    explainVi: 'Quần áo 裤 dùng bộ 衤 có 2 nét nhỏ ở vai phải.',
    explainEn: 'Clothing uses 衤 which has two tiny strokes on its right.',
  },
  {
    promptChar: '冷',
    pinyin: 'lěng',
    meaningVi: 'Lạnh buốt',
    meaningEn: 'Cold',
    questionVi: 'Đếm số chấm bên trái chữ 冷 (Lạnh): Băng hay Nước?',
    questionEn: 'Count the drops on the left of 冷 (Cold): Ice or Water?',
    correctOption: { glyph: '冫', labelVi: '2 chấm Băng (Lạnh giá)', labelEn: '2-drop Ice (冫)' },
    wrongOption: { glyph: '氵', labelVi: '3 chấm Thủy (Nước)', labelEn: '3-drop Water (氵)' },
    explainVi: '冷 chỉ có 2 chấm 冫 (Băng giá), khác 3 chấm thủy 氵 trong 河, 洗.',
    explainEn: '冷 has two ice drops 冫, unlike three water drops 氵.',
  },
  {
    promptChar: '都',
    pinyin: 'dōu / dū',
    meaningVi: 'Đều / Kinh đô',
    meaningEn: 'All / Capital city',
    questionVi: 'Bộ 阝 đứng bên phải trong chữ 都 (Kinh đô) là bộ gì?',
    questionEn: 'What does 阝 on the right side of 都 (Capital) mean?',
    correctOption: { glyph: '邑', labelVi: 'Bộ Ấp (Thành phố · đứng phải)', labelEn: 'Yi — City/Town (Right)' },
    wrongOption: { glyph: '阜', labelVi: 'Bộ Phụ (Đồi núi · đứng trái)', labelEn: 'Fu — Hill (Left)' },
    explainVi: 'Nhớ mẹo: Trái 阜 đồi núi (阳) · Phải 邑 thành ấp (都, 邮).',
    explainEn: 'Left 阝 is hill (阳), Right 阝 is town/city (都).',
  },
  {
    promptChar: '阳',
    pinyin: 'yáng',
    meaningVi: 'Ánh mặt trời',
    meaningEn: 'Sun / Sunny',
    questionVi: 'Bộ 阝 đứng bên trái trong chữ 阳 (Mặt trời) là bộ gì?',
    questionEn: 'What does 阝 on the left side of 阳 (Sun) mean?',
    correctOption: { glyph: '阜', labelVi: 'Bộ Phụ (Gò đồi · đứng trái)', labelEn: 'Fu — Hill slope (Left)' },
    wrongOption: { glyph: '邑', labelVi: 'Bộ Ấp (Thành thị · đứng phải)', labelEn: 'Yi — Town (Right)' },
    explainVi: 'Đứng bên trái nên 阝 trong 阳 chính là 阜 (gò đồi cao đón nắng).',
    explainEn: 'Standing on the left, 阝 is 阜 (sunny hillside).',
  },
  {
    promptChar: '很',
    pinyin: 'hěn',
    meaningVi: 'Rất',
    meaningEn: 'Very',
    questionVi: 'Bên trái chữ 很 có hai nét phẩy ngắn — đó là bộ nào?',
    questionEn: 'Two short slants on the left of 很 belong to which radical?',
    correctOption: { glyph: '彳', labelVi: 'Bộ Xích (Bước chân — 2 phẩy)', labelEn: 'Chi (Step — 2 slants)' },
    wrongOption: { glyph: '亻', labelVi: 'Nhân đứng (Người — 1 phẩy)', labelEn: 'Ren (Person — 1 slant)' },
    explainVi: '彳 (Xích) có 2 nét phẩy ngắn; còn 亻 (Nhân đứng trong 你, 他) chỉ có 1 phẩy.',
    explainEn: '彳 has 2 short slants (step), whereas 亻 only has 1 slant (person).',
  },
  {
    promptChar: '晴',
    pinyin: 'qíng',
    meaningVi: 'Trời nắng đẹp',
    meaningEn: 'Sunny sky',
    questionVi: 'Khung 1 gạch ở giữa bên trái chữ 晴 là bộ gì?',
    questionEn: 'What is the left radical with 1 center bar in 晴 (Sunny)?',
    correctOption: { glyph: '日', labelVi: 'Bộ Nhật (Mặt trời — 1 gạch)', labelEn: 'Ri — Sun (1 bar)' },
    wrongOption: { glyph: '目', labelVi: 'Bộ Mục (Con mắt — 2 gạch)', labelEn: 'Mu — Eye (2 bars)' },
    explainVi: 'Trời nắng có Mặt trời 日 (1 nét ngang); Con mắt 目 mới có 2 nét.',
    explainEn: 'Sunny uses Sun 日 (1 inner bar); Eye 目 has 2 inner bars.',
  },
  {
    promptChar: '秋',
    pinyin: 'qiū',
    meaningVi: 'Mùa thu',
    meaningEn: 'Autumn',
    questionVi: 'Nửa bên trái chữ 秋 có nét phẩy đầu — đó là cây gì?',
    questionEn: 'The left part of 秋 (Autumn) has a slanted top stroke — what is it?',
    correctOption: { glyph: '禾', labelVi: 'Bộ Hòa (Cây lúa có bông rũ)', labelEn: 'He — Grain stalk' },
    wrongOption: { glyph: '木', labelVi: 'Bộ Mộc (Cây gỗ không phẩy đầu)', labelEn: 'Mu — Plain tree' },
    explainVi: 'Cây lúa 禾 có bông rũ trên ngọn gặp nắng lửa 火 của mùa thu.',
    explainEn: '禾 (drooping grain stalk) + 火 (warm autumn sun) = 秋.',
  },
  {
    promptChar: '视',
    pinyin: 'shì',
    meaningVi: 'Nhìn, ti-vi (电视)',
    meaningEn: 'Watch, TV',
    questionVi: 'Nhìn kỹ bên trái chữ 视: có mấy chấm bên phải nét sổ?',
    questionEn: 'Inspect the left side of 视 (TV): 1 dot or 2 ticks?',
    correctOption: { glyph: '礻', labelVi: 'Bộ Thị — 1 chấm (礻)', labelEn: 'Shi — 1 dot (礻)' },
    wrongOption: { glyph: '衤', labelVi: 'Bộ Y — 2 nét (衤)', labelEn: 'Yi — 2 ticks (衤)' },
    explainVi: 'Ti-vi không phải quần áo nên dùng 礻 (chỉ có 1 chấm bên phải).',
    explainEn: '视 uses 礻 with just one dot (unlike 衤 for clothing).',
  },
  {
    promptChar: '床',
    pinyin: 'chuáng',
    meaningVi: 'Cái giường',
    meaningEn: 'Bed',
    questionVi: 'Mái nhà nghiêng bọc lấy chữ 木 trong 床 (Giường) là bộ nào?',
    questionEn: 'Which roof shelter encloses 木 in 床 (Bed)?',
    correctOption: { glyph: '广', labelVi: 'Bộ Nghiễm (Mái hiên trơn)', labelEn: 'Guang (Open shelter)' },
    wrongOption: { glyph: '疒', labelVi: 'Bộ Nạch (Bệnh tật có 2 chấm)', labelEn: 'Bing (Illness with 2 ticks)' },
    explainVi: '广 là mái nhà trơn cạnh trái; thêm 2 chấm bên trái mới thành 疒 (bệnh: 病).',
    explainEn: '广 has a smooth left edge (shelter); adding 2 ticks makes 疒 (sickness).',
  },
];

function pickDeterministicOptions<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (seed * 7 + i * 3) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Hide inline Hanzi spoilers like "(女)" or "(木 + 木)" in Mode 2 pre-answer clues */
function stripHanziSpoilers(story: string): string {
  return story
    .replace(/\s*\([^)]*[\u2E80-\u9FFF][^)]*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function shufflePool<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const TOTAL_ROUNDS = 8;

export const RadicalDetectiveGame: React.FC<RadicalDetectiveGameProps> = ({
  bestScores,
  soundEnabled,
  onSaveBestScore,
  onSpeak,
}) => {
  const { isEn, tr } = useI18n();
  const [activeMode, setActiveMode] = useState<DetectiveMode | null>(null);
  const [roundIdx, setRoundIdx] = useState(0);
  const [roundSeed, setRoundSeed] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [selectedSingle, setSelectedSingle] = useState<string | null>(null);
  const [assemblePicks, setAssemblePicks] = useState<string[]>([]);
  const [roundResult, setRoundResult] = useState<{
    isCorrect: boolean;
    explain: string;
  } | null>(null);
  const [finished, setFinished] = useState(false);

  const meaningDeck = useMemo(
    () => shufflePool(MEANING_QUESTIONS).slice(0, TOTAL_ROUNDS),
    [roundSeed]
  );
  const assembleDeck = useMemo(
    () => shufflePool(ALCHEMY_FORMULAS).slice(0, TOTAL_ROUNDS),
    [roundSeed]
  );
  const confusableDeck = useMemo(
    () => shufflePool(CONFUSABLE_QUESTIONS).slice(0, TOTAL_ROUNDS),
    [roundSeed]
  );

  const startMode = (mode: DetectiveMode) => {
    setActiveMode(mode);
    setRoundSeed((s) => s + 1);
    setRoundIdx(0);
    setScore(0);
    setStreak(0);
    setMaxStreak(0);
    setCorrectCount(0);
    setSelectedSingle(null);
    setAssemblePicks([]);
    setRoundResult(null);
    setFinished(false);
  };

  const recordOutcome = (isCorrect: boolean, explain: string) => {
    setRoundResult({ isCorrect, explain });
    if (isCorrect) {
      const nextStreak = streak + 1;
      const gained = 10 + Math.min(10, (nextStreak - 1) * 2);
      const nextScore = score + gained;
      setStreak(nextStreak);
      setMaxStreak((m) => Math.max(m, nextStreak));
      setScore(nextScore);
      setCorrectCount((c) => c + 1);
      if (soundEnabled) playComboSfx(nextStreak);
      if (activeMode && nextScore > (bestScores[activeMode] || 0)) {
        onSaveBestScore(activeMode, nextScore);
      }
    } else {
      setStreak(0);
      if (soundEnabled) playSfx('err');
    }
  };

  const handleNextQuestion = () => {
    if (roundIdx + 1 >= TOTAL_ROUNDS) {
      setFinished(true);
      if (activeMode && score > (bestScores[activeMode] || 0)) {
        onSaveBestScore(activeMode, score);
      }
      if (soundEnabled) playSfx('win');
      return;
    }
    setRoundIdx((i) => i + 1);
    setSelectedSingle(null);
    setAssemblePicks([]);
    setRoundResult(null);
  };

  const currentMeaning = meaningDeck[roundIdx] || meaningDeck[0];
  const meaningOptions = useMemo(() => {
    const ids = [currentMeaning.radicalId, ...currentMeaning.distractorIds];
    return pickDeterministicOptions(ids, roundIdx + 3)
      .map((id) => RADICAL_BY_ID[id])
      .filter(Boolean);
  }, [currentMeaning, roundIdx]);

  const currentAssemble = assembleDeck[roundIdx] || assembleDeck[0];
  const assembleOptions = useMemo(() => {
    const needed = new Set(currentAssemble.ingredients);
    const distractors: string[] = [];
    for (const r of RADICALS_60) {
      if (!needed.has(r.id)) {
        distractors.push(r.id);
      }
    }
    const offset = (roundIdx * 7) % Math.max(1, distractors.length - 4);
    const chosenIds = [
      currentAssemble.ingredients[0],
      currentAssemble.ingredients[1] === currentAssemble.ingredients[0]
        ? distractors[offset]
        : currentAssemble.ingredients[1],
      ...distractors.slice(offset, offset + 4),
    ];
    return pickDeterministicOptions(Array.from(new Set(chosenIds)).slice(0, 6), roundIdx + 11)
      .map((id) => RADICAL_BY_ID[id])
      .filter(Boolean);
  }, [currentAssemble, roundIdx]);

  const currentConfusable = confusableDeck[roundIdx] || confusableDeck[0];
  const confusableOptions = useMemo(() => {
    const opts = [currentConfusable.correctOption, currentConfusable.wrongOption];
    return roundIdx % 2 === 0 ? opts : [opts[1], opts[0]];
  }, [currentConfusable, roundIdx]);

  // Mode Selection Landing — serene & uncluttered
  if (!activeMode) {
    const modes: Array<{
      id: DetectiveMode;
      titleVi: string;
      titleEn: string;
      descVi: string;
      descEn: string;
      iconBg: string;
      icon: React.ReactNode;
    }> = [
      {
        id: 'meaning',
        titleVi: 'Đoán nghĩa chữ lạ',
        titleEn: 'Decode unknown Hanzi',
        descVi: 'Nhìn bộ thủ để đoán chủ đề của chữ mới như 泳, 桃, 铜.',
        descEn: 'Use radical clues to guess what new words mean.',
        iconBg: 'bg-rose-50 text-rose-700',
        icon: <Search className="h-5 w-5" />,
      },
      {
        id: 'assemble',
        titleVi: 'Lắp ráp chiết tự',
        titleEn: 'Assemble etymology',
        descVi: 'Đọc gợi ý rồi chọn đúng 2 mảnh bộ thủ tạo thành chữ.',
        descEn: 'Read the clue and snap 2 radicals together.',
        iconBg: 'bg-amber-50 text-amber-700',
        icon: <Puzzle className="h-5 w-5" />,
      },
      {
        id: 'confusable',
        titleVi: 'Soi cặp dễ nhầm',
        titleEn: 'Look-alike spotter',
        descVi: 'Phân biệt nhanh 口/囗, 衤/礻, 氵/冫, 阝 trái và phải.',
        descEn: 'Spot tricky look-alike pairs like 口/囗 and 衤/礻.',
        iconBg: 'bg-violet-50 text-violet-700',
        icon: <Sparkles className="h-5 w-5" />,
      },
    ];

    return (
      <div data-testid="radical-detective-hub" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {modes.map((m) => (
          <div
            key={m.id}
            data-testid={`detective-mode-${m.id}`}
            className="flex flex-col justify-between rounded-3xl border border-stone-200/60 bg-white p-5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] transition-colors hover:border-stone-300"
          >
            <div>
              <span
                className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl ${m.iconBg}`}
              >
                {m.icon}
              </span>
              <h3 className="mt-3.5 font-display text-base font-semibold text-stone-900">
                {isEn ? m.titleEn : m.titleVi}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed font-normal text-stone-500">
                {isEn ? m.descEn : m.descVi}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-stone-100 pt-3.5">
              <span className="inline-flex items-center gap-1 text-xs font-normal text-stone-400">
                <Award className="h-3.5 w-3.5 text-amber-500" />
                <span>{bestScores[m.id] || 0}</span>
              </span>
              <button
                type="button"
                data-testid={`detective-start-${m.id}`}
                onClick={() => startMode(m.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-red-800 px-4 text-xs font-medium text-white transition-colors hover:bg-red-900"
              >
                <span>{tr('Chơi', 'Play')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Victory Screen
  if (finished) {
    const stars = correctCount >= 7 ? 3 : correctCount >= 4 ? 2 : 1;
    return (
      <div
        data-testid="detective-finish-card"
        className="flex flex-col items-center justify-center gap-4 rounded-3xl border border-stone-200/80 bg-white p-6 text-center shadow-xs sm:p-8"
      >
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <Trophy className="h-7 w-7" />
        </div>
        <div>
          <p className="text-2xl">{'⭐'.repeat(stars)}</p>
          <h2 className="mt-1 font-display text-lg font-semibold text-stone-900">
            {tr('Hoàn thành thử thách!', 'Mission complete!')}
          </h2>
          <p className="mt-1 text-sm font-normal text-stone-500">
            {tr(
              `Đúng ${correctCount}/${TOTAL_ROUNDS} câu · ${score} điểm · Combo tối đa x${maxStreak}`,
              `${correctCount}/${TOTAL_ROUNDS} correct · ${score} pts · Best streak x${maxStreak}`
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => startMode(activeMode)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-red-800 px-4 text-xs font-medium text-white hover:bg-red-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{tr('Chơi lại', 'Play again')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode(null)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 text-xs font-normal text-stone-600 hover:bg-stone-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{tr('Đổi chế độ', 'Switch mode')}</span>
          </button>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(((roundIdx + (roundResult ? 1 : 0)) / TOTAL_ROUNDS) * 100);

  return (
    <div data-testid="radical-detective-stage" className="space-y-3">
      {/* Unified Single-Card Game Arena */}
      <div className="overflow-hidden rounded-3xl border border-stone-200/60 bg-white shadow-[0_1px_3px_rgba(28,25,23,0.06)]">
        {/* Inline Top Strip inside the Card */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveMode(null)}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-normal text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{tr('Chọn lại', 'Modes')}</span>
          </button>

          <div className="flex items-center gap-2">
            <span
              data-testid="detective-round-badge"
              className="text-xs font-normal text-stone-400"
            >
              {roundIdx + 1}/{TOTAL_ROUNDS}
            </span>
            {streak > 0 && (
              <span
                data-testid="detective-combo-badge"
                className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-700"
              >
                <Flame className="h-3 w-3" />
                {streak}
              </span>
            )}
            <span
              data-testid="detective-score-badge"
              className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
            >
              {score} {tr('điểm', 'pts')}
            </span>
          </div>
        </div>

        <div className="h-1 w-full bg-stone-100">
          <div
            className={`h-full transition-all duration-300 ${
              activeMode === 'assemble'
                ? 'bg-amber-500'
                : activeMode === 'confusable'
                  ? 'bg-violet-600'
                  : 'bg-red-700'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Mode 1: Meaning Detective */}
        {activeMode === 'meaning' && (
          <div className="p-5 sm:p-6">
            <div className="text-center">
              <p className="text-xs font-normal text-stone-500">
                {tr('Bộ thủ nào ẩn trong chữ này?', 'Which radical gives this word its clue?')}
              </p>
              <div className="mt-3 inline-flex items-center gap-4 rounded-3xl border border-stone-200/80 bg-[#FAF8F5] px-7 py-3.5">
                <span
                  data-testid="detective-prompt-char"
                  className="font-hanzi text-5xl font-normal text-stone-900 sm:text-6xl"
                >
                  {currentMeaning.targetChar}
                </span>
                <div className="text-left">
                  <p className="text-sm font-normal text-red-800">{currentMeaning.pinyin}</p>
                  <button
                    type="button"
                    onClick={() => onSpeak(currentMeaning.targetChar)}
                    className="mt-1 inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-normal text-stone-600 transition-colors hover:bg-stone-50"
                  >
                    <Volume2 className="h-3 w-3 text-stone-500" />
                    <span>{tr('Nghe', 'Listen')}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {meaningOptions.map((opt) => {
                const picked = selectedSingle === opt.id;
                const isCorrect = opt.id === currentMeaning.radicalId;
                const preview = RADICAL_PREVIEW_META[opt.id];
                const label = preview
                  ? isEn
                    ? preview.meaningEn
                    : preview.meaningVi
                  : isEn
                    ? opt.meaningEn
                    : opt.meaningVi;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(roundResult)}
                    data-testid={`detective-opt-${opt.id}`}
                    onClick={() => {
                      setSelectedSingle(opt.id);
                      recordOutcome(
                        isCorrect,
                        isEn ? currentMeaning.tipEn : currentMeaning.tipVi
                      );
                    }}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition-all ${
                      roundResult
                        ? isCorrect
                          ? 'border-emerald-400 bg-emerald-50/70'
                          : picked
                            ? 'animate-shake border-red-300 bg-red-50/70'
                            : 'border-stone-200/70 bg-stone-50/50 opacity-60'
                        : 'border-stone-200/80 bg-[#FAF8F5] hover:border-stone-300 hover:bg-white'
                    }`}
                  >
                    <span className="font-hanzi flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-2xl font-normal text-stone-900 shadow-2xs">
                      {opt.variants[0] || opt.char}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-stone-900">{label}</p>
                      <p className="text-xs font-normal text-stone-400">
                        {opt.char} · {opt.sinoVi}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {/* Mode 2: Assemble 2 Radicals */}
      {activeMode === 'assemble' && (
          <div className="p-5 sm:p-6">
            <div className="rounded-2xl bg-[#FAF8F5] p-4 text-center">
              <p className="text-xs font-normal text-stone-500">
                {tr('Chọn 2 mảnh bộ thủ tạo thành chữ:', 'Pick 2 radicals to build:')}
              </p>
              <h3 className="mt-1 text-lg font-semibold text-stone-900">
                {isEn ? currentAssemble.meaningEn : currentAssemble.meaningVi}{' '}
                <span className="text-sm font-normal text-red-800">
                  ({currentAssemble.pinyin})
                </span>
              </h3>
              <p
                data-testid="detective-assemble-clue"
                className="mt-1.5 text-xs font-normal text-stone-600"
              >
                {stripHanziSpoilers(isEn ? currentAssemble.storyEn : currentAssemble.storyVi)}
              </p>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3.5 py-1 text-xs font-normal text-stone-500">
                <span>{tr('Đã chọn:', 'Picked:')}</span>
                <span className="font-hanzi text-base text-stone-900">
                  {assemblePicks.length > 0
                    ? assemblePicks.map((id) => RADICAL_BY_ID[id]?.char || id).join(' + ')
                    : '_ + _'}
                </span>
                {assemblePicks.length === 1 && !roundResult && (
                  <button
                    type="button"
                    data-testid="detective-assemble-undo"
                    onClick={() => setAssemblePicks([])}
                    aria-label={tr('Xóa mảnh vừa chọn', 'Clear picked radical')}
                    className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-stone-100 text-stone-500 transition-colors hover:bg-stone-200 hover:text-stone-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {assembleOptions.map((opt) => {
                const isPicked = assemblePicks.includes(opt.id);
                const isNeeded = currentAssemble.ingredients.includes(opt.id);
                const isSamePair =
                  currentAssemble.ingredients[0] === currentAssemble.ingredients[1];
                const preview = RADICAL_PREVIEW_META[opt.id];
                const label = preview
                  ? isEn
                    ? preview.meaningEn
                    : preview.meaningVi
                  : isEn
                    ? opt.meaningEn
                    : opt.meaningVi;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(roundResult)}
                    data-testid={`detective-asm-${opt.id}`}
                    onClick={() => {
                      if (isPicked && !isSamePair) {
                        setAssemblePicks((p) => p.filter((x) => x !== opt.id));
                        return;
                      }
                      const next = [...assemblePicks, opt.id].slice(0, 2);
                      setAssemblePicks(next);
                      if (next.length === 2) {
                        const expectedSorted = [...currentAssemble.ingredients].sort().join('|');
                        const actualSorted = [...next].sort().join('|');
                        const ok = expectedSorted === actualSorted;
                        onSpeak(currentAssemble.result);
                        recordOutcome(
                          ok,
                          `${currentAssemble.visualEq} · ${
                            isEn ? currentAssemble.storyEn : currentAssemble.storyVi
                          }`
                        );
                      }
                    }}
                    className={`flex flex-col items-center justify-center rounded-2xl border p-3 transition-all ${
                      roundResult
                        ? isNeeded
                          ? 'border-emerald-400 bg-emerald-50/70'
                          : isPicked
                            ? 'animate-shake border-red-300 bg-red-50/70'
                            : 'border-stone-200/70 bg-stone-50/50 opacity-55'
                        : isPicked
                          ? 'border-red-500 bg-red-50/60 ring-1 ring-red-200'
                          : 'border-stone-200/80 bg-[#FAF8F5] hover:border-stone-300 hover:bg-white'
                    }`}
                  >
                    <span className="font-hanzi text-2xl font-normal text-stone-900">
                      {opt.char}
                    </span>
                    <span className="mt-1 w-full truncate text-center text-[11px] font-normal text-stone-500">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {/* Mode 3: Confusable Pair Spotter */}
      {activeMode === 'confusable' && (
          <div className="p-5 sm:p-6">
            <div className="text-center">
              <span className="font-hanzi inline-flex h-20 w-20 items-center justify-center rounded-3xl border border-stone-200/80 bg-[#FAF8F5] text-5xl font-normal text-stone-900">
                {currentConfusable.promptChar}
              </span>
              <p className="mt-2 text-xs font-normal text-stone-500">
                <span className="text-red-800">{currentConfusable.pinyin}</span> ·{' '}
                {isEn ? currentConfusable.meaningEn : currentConfusable.meaningVi}
              </p>
              <h3 className="mt-2 text-sm font-medium text-stone-900">
                {isEn ? currentConfusable.questionEn : currentConfusable.questionVi}
              </h3>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {confusableOptions.map((opt) => {
                const isCorrect = opt.glyph === currentConfusable.correctOption.glyph;
                const picked = selectedSingle === opt.glyph;
                return (
                  <button
                    key={opt.glyph}
                    type="button"
                    disabled={Boolean(roundResult)}
                    data-testid={`detective-conf-${opt.glyph}`}
                    onClick={() => {
                      setSelectedSingle(opt.glyph);
                      recordOutcome(
                        isCorrect,
                        isEn ? currentConfusable.explainEn : currentConfusable.explainVi
                      );
                    }}
                    className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                      roundResult
                        ? isCorrect
                          ? 'border-emerald-400 bg-emerald-50/70'
                          : picked
                            ? 'animate-shake border-red-300 bg-red-50/70'
                            : 'border-stone-200/70 bg-stone-50/50 opacity-55'
                        : 'border-stone-200/80 bg-[#FAF8F5] hover:border-stone-300 hover:bg-white'
                    }`}
                  >
                    <span className="font-hanzi flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-3xl font-normal text-stone-900 shadow-2xs">
                      {opt.glyph}
                    </span>
                    <span className="text-sm font-normal text-stone-800">
                      {isEn ? opt.labelEn : opt.labelVi}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Explanation & Next Footer */}
      {roundResult && (
        <div
          data-testid="detective-round-feedback"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            roundResult.isCorrect
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-amber-200 bg-amber-50/70 text-amber-950'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            {roundResult.isCorrect ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            )}
            <p className="text-xs leading-relaxed font-normal">{roundResult.explain}</p>
          </div>
          <button
            type="button"
            data-testid="detective-next-btn"
            onClick={handleNextQuestion}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-red-800 px-3.5 text-xs font-medium text-white transition-colors hover:bg-red-900"
          >
            <span>
              {roundIdx + 1 >= TOTAL_ROUNDS
                ? tr('Xem kết quả', 'Finish')
                : tr('Câu tiếp theo', 'Next')}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
