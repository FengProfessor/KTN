import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assertZeroDragonCompliance } from '../data/thienThuStageData';
import type { RealmId } from '../types/thienThu.types';
import { buildCuppedPetalGeometry, getSharedStandardMaterial } from './BotanicalAndCraftKit';

export type RadicalWorldId = 'people' | 'nature' | 'animals' | 'home' | 'actions' | 'symbols';

export interface RadicalWorldMeta {
  id: RadicalWorldId;
  labelVi: string;
  accentHex: string;
}

export const RADICAL_WORLD_META: RadicalWorldMeta[] = [
  { id: 'people', labelVi: 'Con người', accentHex: '#E11D48' },
  { id: 'nature', labelVi: 'Thiên nhiên', accentHex: '#0D9488' },
  { id: 'animals', labelVi: 'Động vật & Cây', accentHex: '#CA8A04' },
  { id: 'home', labelVi: 'Nhà cửa & Đồ vật', accentHex: '#D97706' },
  { id: 'actions', labelVi: 'Hành động', accentHex: '#7C3AED' },
  { id: 'symbols', labelVi: 'Biểu tượng', accentHex: '#0284C7' },
];

export interface VividRadicalMeta {
  glyph: string;
  variants: string[];
  pinyin: string;
  hanViet: string;
  meaningVi: string;
  world: RadicalWorldId;
  preferredRealm: RealmId;
  accentHex: string;
  sculptureTitleVi: string;
  storyVi: string;
  confusableTipVi?: string;
}

/**
 * 62 Bộ Thủ Thường Gặp (đồng bộ trọn 60 bộ nền tảng KTN + 丁, 毛) — 0% Rồng.
 */
export const VIVID_RADICAL_62_CATALOG: VividRadicalMeta[] = [
  // === NHÓM 1: CON NGƯỜI & CƠ THỂ (10) ===
  {
    glyph: '人',
    variants: ['亻'],
    pinyin: 'rén',
    hanViet: 'Nhân',
    meaningVi: 'Con người đồng hành',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#2563EB',
    sculptureTitleVi: 'Thư Sinh Áo Chàm Vác Gậy Trúc',
    storyVi: 'Hình dáng người bước đi vững chãi; khi đứng bên trái chữ khác co gọn thành 亻.',
    confusableTipVi: '亻 (1 phẩy + 1 sổ) là Người; 彳 (2 phẩy) là Bước chân.',
  },
  {
    glyph: '女',
    variants: [],
    pinyin: 'nǚ',
    hanViet: 'Nữ',
    meaningVi: 'Người mẹ, con gái',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#EC4899',
    sculptureTitleVi: 'Tượng Gốm Người Mẹ Ôm Đèn Ấm',
    storyVi: 'Dáng người phụ nữ khoanh tay dịu dàng che chở cho gia đình.',
    confusableTipVi: 'Đặt Nữ 女 dưới mái nhà 宀 sẽ hóa thành chữ An 安 bình yên.',
  },
  {
    glyph: '子',
    variants: ['孑'],
    pinyin: 'zǐ',
    hanViet: 'Tử',
    meaningVi: 'Em bé, con nhỏ',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#FB7185',
    sculptureTitleVi: 'Em Bé Chibi Hai Chỏm Tóc Đỏ',
    storyVi: 'Em bé má phúng phính mặc yếm đào thêu sen đang giơ tay đón mẹ.',
    confusableTipVi: 'Khi đứng bên trái (như 孩), nét ngang hất nhẹ lên như cánh tay nâng đỡ.',
  },
  {
    glyph: '口',
    variants: [],
    pinyin: 'kǒu',
    hanViet: 'Khẩu',
    meaningVi: 'Cái miệng, cửa mở',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#F97316',
    sculptureTitleVi: 'Chuông Gốm Miệng Cười Nốt Nhạc',
    storyVi: 'Khung miệng tròn mở tươi tắn cất tiếng hát vang và chào hỏi.',
    confusableTipVi: '口 (Khẩu) nhỏ gọn đứng cạnh; 囗 (Vi) to rộng ôm chữ khác bên trong.',
  },
  {
    glyph: '目',
    variants: [],
    pinyin: 'mù',
    hanViet: 'Mục',
    meaningVi: 'Đôi mắt sáng trong',
    world: 'people',
    preferredRealm: 'water',
    accentHex: '#10B981',
    sculptureTitleVi: 'Bùa Ngọc Mắt Hạnh Nhân Viền Đồng',
    storyVi: 'Ban đầu vẽ con mắt nằm ngang, sau xoay dọc thành chữ 目 với ánh nhìn ấm áp.',
    confusableTipVi: '目 (Mắt) dáng cao có 2 gạch giữa; 日 (Mặt trời) chỉ có 1 gạch giữa.',
  },
  {
    glyph: '耳',
    variants: [],
    pinyin: 'ěr',
    hanViet: 'Nhĩ',
    meaningVi: 'Cái tai lắng nghe',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#F472B6',
    sculptureTitleVi: 'Vỏ Ngọc Vành Tai Đính Trân Châu',
    storyVi: 'Đường cong vành tai lắng nghe âm thanh ngân vang xung quanh.',
  },
  {
    glyph: '手',
    variants: ['扌'],
    pinyin: 'shǒu',
    hanViet: 'Thủ',
    meaningVi: 'Bàn tay khéo léo',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#D97706',
    sculptureTitleVi: 'Bàn Tay Gốm Nâng Hoa Sen & Bút',
    storyVi: 'Năm ngón tay xòe dịu dàng tạo nên các từ chỉ hành động bằng tay (扌).',
  },
  {
    glyph: '足',
    variants: ['⻊'],
    pinyin: 'zú',
    hanViet: 'Túc',
    meaningVi: 'Bàn chân bước đi',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#0284C7',
    sculptureTitleVi: 'Đôi Hài Vải Thêu Mây Đón Gió',
    storyVi: 'Đầu gối và bàn chân bước sải dài trên những bậc đá cổ.',
    confusableTipVi: 'Đứng bên trái động từ chạy nhảy (跑, 踢) viết gọn thành ⻊.',
  },
  {
    glyph: '心',
    variants: ['忄', '⺗'],
    pinyin: 'xīn',
    hanViet: 'Tâm',
    meaningVi: 'Trái tim chân thành',
    world: 'people',
    preferredRealm: 'sky',
    accentHex: '#E11D48',
    sculptureTitleVi: 'Tim Pha Lê Hồng Đào Ba Sao Sáng',
    storyVi: 'Trái tim ấm áp biết yêu thương cùng 3 tia sao rung động cảm xúc.',
    confusableTipVi: 'Đứng bên trái biến thành 忄 (Tâm đứng) trong các từ cảm xúc.',
  },
  {
    glyph: '肉',
    variants: ['⺼', '月'],
    pinyin: 'ròu',
    hanViet: 'Nhục',
    meaningVi: 'Thịt, bộ phận cơ thể',
    world: 'people',
    preferredRealm: 'land',
    accentHex: '#DC2626',
    sculptureTitleVi: 'Đĩa Sứ Thanh Hoa Thịt Kho Ấm',
    storyVi: 'Thịt có thớ vân bên trong; khi ghép vào tên bộ phận cơ thể thường viết mảnh thành 月.',
    confusableTipVi: '月 trong cơ thể (肚, 脚) là Thịt 肉; trong thời gian (明, 期) là Trăng 月.',
  },

  // === NHÓM 2: THIÊN NHIÊN & THỜI TIẾT (10) ===
  {
    glyph: '日',
    variants: [],
    pinyin: 'rì',
    hanViet: 'Nhật',
    meaningVi: 'Mặt trời tỏa nắng',
    world: 'nature',
    preferredRealm: 'water',
    accentHex: '#F59E0B',
    sculptureTitleVi: 'Vầng Dương Hai Lớp Cánh Hoa Nắng',
    storyVi: 'Vầng mặt trời tròn đầy với một chấm sáng ở tâm tỏa ấm cho vạn vật.',
    confusableTipVi: '日 (Mặt trời) thấp hơn và có 1 gạch giữa; 目 (Mắt) cao hơn có 2 gạch.',
  },
  {
    glyph: '月',
    variants: [],
    pinyin: 'yuè',
    hanViet: 'Nguyệt',
    meaningVi: 'Mặt trăng lưỡi liềm',
    world: 'nature',
    preferredRealm: 'water',
    accentHex: '#38BDF8',
    sculptureTitleVi: 'Trăng Ngọc Khắc Mây Treo Sao Bạc',
    storyVi: 'Vầng trăng lưỡi liềm dịu dàng soi bóng mặt hồ đêm Sương Mù.',
    confusableTipVi: 'Đi với chữ thời gian (明, 晴, 期) là Mặt trăng; đi với cơ thể là Thịt.',
  },
  {
    glyph: '水',
    variants: ['氵'],
    pinyin: 'shuǐ',
    hanViet: 'Thủy',
    meaningVi: 'Dòng nước mát lành',
    world: 'nature',
    preferredRealm: 'water',
    accentHex: '#0EA5E9',
    sculptureTitleVi: 'Tam Châu Pha Lê Trên Sóng Bọt',
    storyVi: 'Dòng suối uốn lượn với ba giọt nước nhảy vút (氵) bên trái chữ Hán.',
    confusableTipVi: '氵 có 3 chấm là Nước mát; 冫 chỉ có 2 chấm là Băng giá lạnh.',
  },
  {
    glyph: '火',
    variants: ['灬'],
    pinyin: 'huǒ',
    hanViet: 'Hỏa',
    meaningVi: 'Ngọn lửa hồng ấm',
    world: 'nature',
    preferredRealm: 'land',
    accentHex: '#EF4444',
    sculptureTitleVi: 'Lò Đất Nung Chạm Sóng Ba Tia Lửa',
    storyVi: 'Ngọn lửa bập bùng ở giữa cùng hai tia lửa ấm bay lên hai bên.',
    confusableTipVi: 'Nằm dưới đáy (热 nóng, 煮 nấu) biến thành 4 chấm hỏa 灬.',
  },
  {
    glyph: '木',
    variants: [],
    pinyin: 'mù',
    hanViet: 'Mộc',
    meaningVi: 'Cây xanh vững cội',
    world: 'nature',
    preferredRealm: 'water',
    accentHex: '#16A34A',
    sculptureTitleVi: 'Tùng Bonsai Rễ Bám Sỏi Rêu & Chim Gỗ',
    storyVi: 'Thân cây thẳng, hai cành vươn ngang và đôi rễ cắm sâu giữ đất.',
    confusableTipVi: '木 đỉnh phẳng không có phẩy; 禾 (Lúa) có nét phẩy rũ ở ngọn.',
  },
  {
    glyph: '艸',
    variants: ['艹'],
    pinyin: 'cǎo',
    hanViet: 'Thảo',
    meaningVi: 'Cỏ cây, hoa lá',
    world: 'nature',
    preferredRealm: 'land',
    accentHex: '#22C55E',
    sculptureTitleVi: 'Cặp Mầm Cỏ Non Nở Cúc Trắng',
    storyVi: 'Hai mầm cỏ xanh vươn lên từ đất, nay rút gọn thành mái cỏ 艹 phủ trên đầu.',
  },
  {
    glyph: '山',
    variants: [],
    pinyin: 'shān',
    hanViet: 'Sơn',
    meaningVi: 'Ba ngọn núi cao',
    world: 'nature',
    preferredRealm: 'sky',
    accentHex: '#0D9488',
    sculptureTitleVi: 'Tam Đỉnh Ngọc Thanh Lục Quấn Mây',
    storyVi: 'Ba ngọn núi nhấp nhô sừng sững với đỉnh giữa cao nhất vươn lên trời.',
  },
  {
    glyph: '土',
    variants: [],
    pinyin: 'tǔ',
    hanViet: 'Thổ',
    meaningVi: 'Đất đai màu mỡ',
    world: 'nature',
    preferredRealm: 'land',
    accentHex: '#B45309',
    sculptureTitleVi: 'Mô Đất Hổ Phách Nảy Mầm Xanh',
    storyVi: 'Mô đất nhô lên vững vàng trên mặt bằng rộng để nuôi dưỡng cây xanh.',
    confusableTipVi: '土 (Đất) nét đáy dài hơn nét trên; 士 (Kẻ sĩ) nét trên dài hơn nét đáy.',
  },
  {
    glyph: '石',
    variants: [],
    pinyin: 'shí',
    hanViet: 'Thạch',
    meaningVi: 'Vách đá & tảng cuội',
    world: 'nature',
    preferredRealm: 'land',
    accentHex: '#64748B',
    sculptureTitleVi: 'Mái Đá Nghiêng Che Cuội Rêu Nhung',
    storyVi: 'Vách đá nghiêng che chở hòn đá tròn chắc nịch nằm yên phía dưới.',
  },
  {
    glyph: '雨',
    variants: [],
    pinyin: 'yǔ',
    hanViet: 'Vũ',
    meaningVi: 'Cơn mưa tưới mát',
    world: 'nature',
    preferredRealm: 'sky',
    accentHex: '#38BDF8',
    sculptureTitleVi: 'Mây Bông Trắng Thả Bốn Hạt Pha Lê',
    storyVi: 'Khung vòm bầu trời ôm đám mây thả 4 giọt mưa mát lành xuống ruộng đồng.',
  },

  // === NHÓM 3: ĐỘNG VẬT, MÙA MÀNG & MAO (11) ===
  {
    glyph: '犬',
    variants: ['犭'],
    pinyin: 'quǎn',
    hanViet: 'Khuyển',
    meaningVi: 'Chó con, loài thú',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#D97706',
    sculptureTitleVi: 'Cún Đất Nung Tai Vểnh Đuôi Cong',
    storyVi: 'Chú cún nhỏ tung tăng; khi đứng bên trái biến thành 犭 trong tên nhiều loài thú.',
  },
  {
    glyph: '马',
    variants: [],
    pinyin: 'mǎ',
    hanViet: 'Mã',
    meaningVi: 'Con ngựa phi nhanh',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#EA580C',
    sculptureTitleVi: 'Ngựa Gỗ Bờm Vàng Yên Đỏ Chạm Mây',
    storyVi: 'Bờm ngựa bay trong gió cùng bốn vó phi nước đại đầy khỏe khoắn.',
  },
  {
    glyph: '牛',
    variants: ['牜'],
    pinyin: 'niú',
    hanViet: 'Ngưu',
    meaningVi: 'Con trâu, con bò',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#92400E',
    sculptureTitleVi: 'Bò Con Nâu Đất Đeo Chuông Đồng',
    storyVi: 'Đầu chú bò hiền lành với cặp sừng cong vươn lên và chiếc chuông đồng nhỏ.',
  },
  {
    glyph: '羊',
    variants: ['⺶'],
    pinyin: 'yáng',
    hanViet: 'Dương',
    meaningVi: 'Con cừu bông hiền',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#F59E0B',
    sculptureTitleVi: 'Cừu Bông Trắng Muốt Sừng Xoắn Vàng',
    storyVi: 'Chú cừu nhỏ lông mềm mịn đội cặp sừng xoắn vàng ấm áp.',
  },
  {
    glyph: '鱼',
    variants: [],
    pinyin: 'yú',
    hanViet: 'Ngư',
    meaningVi: 'Con cá bơi lượn',
    world: 'animals',
    preferredRealm: 'water',
    accentHex: '#EF4444',
    sculptureTitleVi: 'Cá Chép Koi Vượt Làn Sóng Ngọc',
    storyVi: 'Đầu nhọn, thân vảy hình ô và chiếc đuôi uốn mềm lướt trên mặt sóng.',
  },
  {
    glyph: '鸟',
    variants: [],
    pinyin: 'niǎo',
    hanViet: 'Điểu',
    meaningVi: 'Chim nhỏ có mào',
    world: 'animals',
    preferredRealm: 'sky',
    accentHex: '#0EA5E9',
    sculptureTitleVi: 'Thanh Tước Ngọc Đậu Nhành Đào Tiên',
    storyVi: 'Chú chim nhỏ mào xinh, mắt tròn long lanh đậu trên cành hoa đào.',
  },
  {
    glyph: '虫',
    variants: [],
    pinyin: 'chóng',
    hanViet: 'Trùng',
    meaningVi: 'Sâu bọ, cánh cam',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#65A30D',
    sculptureTitleVi: 'Bọ Rùa Đỏ & Sâu Xanh Trên Lá Non',
    storyVi: 'Bạn nhỏ côn trùng thân thiện bò trên lá xanh — có trong tên bướm, ong, kiến.',
  },
  {
    glyph: '禾',
    variants: [],
    pinyin: 'hé',
    hanViet: 'Hòa',
    meaningVi: 'Cây lúa trĩu bông',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#CA8A04',
    sculptureTitleVi: 'Khóm Lúa Chín Ba Bông Rũ Hạt Vàng',
    storyVi: 'Như cây 木 nhưng có thêm bông lúa nặng hạt cong rũ ở trên ngọn.',
    confusableTipVi: '禾 có thêm nét phẩy trên ngọn (bông lúa); 木 không có nét phẩy đầu.',
  },
  {
    glyph: '米',
    variants: [],
    pinyin: 'mǐ',
    hanViet: 'Mễ',
    meaningVi: 'Hạt gạo trắng ngọc',
    world: 'animals',
    preferredRealm: 'land',
    accentHex: '#F59E0B',
    sculptureTitleVi: 'Bát Gỗ Hạt Gạo Chữ Thập Mễ Tự',
    storyVi: 'Những hạt gạo trắng tròn xếp tỏa bốn phía quanh chữ thập ô luyện viết.',
  },
  {
    glyph: '竹',
    variants: ['⺮'],
    pinyin: 'zhú',
    hanViet: 'Trúc',
    meaningVi: 'Nhành trúc xanh ngọc',
    world: 'animals',
    preferredRealm: 'sky',
    accentHex: '#0D9488',
    sculptureTitleVi: 'Song Gióng Trúc Ngọc Buộc Chỉ Vàng',
    storyVi: 'Hai thân trúc có đốt nổi với lá trúc rủ mềm; đứng đầu chữ thành ⺮.',
  },
  {
    glyph: '毛',
    variants: [],
    pinyin: 'máo',
    hanViet: 'Mao',
    meaningVi: 'Đầu lông bút mềm',
    world: 'animals',
    preferredRealm: 'sky',
    accentHex: '#E2E8F0',
    sculptureTitleVi: 'Đầu Lông Cừu Sơn Son Thấm Ánh Vàng',
    storyVi: 'Chùm lông mềm uốn xoáy buộc khâu đồng, hợp với Trúc ⺮ thành Bút Thần 笔.',
  },

  // === NHÓM 4: NHÀ CỬA, ĐỒ VẬT & ĐINH (11) ===
  {
    glyph: '宀',
    variants: [],
    pinyin: 'mián',
    hanViet: 'Miên',
    meaningVi: 'Mái nhà chở che',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#B45309',
    sculptureTitleVi: 'Mái Ngói Đất Nung Treo Đèn Lồng Vàng',
    storyVi: 'Mái nhà cong kín hai bên che mưa chắn gió cho cả gia đình ở dưới.',
    confusableTipVi: '宀 mái kín hai bên; 广 mở bên phải; 穴 có thêm khoảng hở hang động.',
  },
  {
    glyph: '广',
    variants: [],
    pinyin: 'guǎng',
    hanViet: 'Nghiễm',
    meaningVi: 'Mái hiên gian nhà',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#4F46E5',
    sculptureTitleVi: 'Mái Hiên Cửa Tiệm Rèm Vải Xanh Chàm',
    storyVi: 'Nóc nhà mái nghiêng mở rộng một bên thoáng đãng cho cửa tiệm và hiên nhà.',
    confusableTipVi: '广 trơn cạnh trái (tiệm 店); thêm 2 chấm trái thành 疒 (bệnh tật).',
  },
  {
    glyph: '门',
    variants: [],
    pinyin: 'mén',
    hanViet: 'Môn',
    meaningVi: 'Đôi cánh cửa gỗ',
    world: 'home',
    preferredRealm: 'sky',
    accentHex: '#B91C1C',
    sculptureTitleVi: 'Cổng Son Đinh Đồng Khoen Hoa Sen',
    storyVi: 'Hai cánh cổng mở ra đón nắng ấm (间) hoặc khép lại ôm nỗi buồn (闷).',
  },
  {
    glyph: '金',
    variants: ['钅'],
    pinyin: 'jīn',
    hanViet: 'Kim',
    meaningVi: 'Vàng bạc, kim loại',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#D97706',
    sculptureTitleVi: 'Vòm Đá Đĩnh Vàng & Quặng Lấp Lánh',
    storyVi: 'Mái đất che những thỏi kim loại sáng óng ẩn trong lòng núi.',
  },
  {
    glyph: '衣',
    variants: ['衤'],
    pinyin: 'yī',
    hanViet: 'Y',
    meaningVi: 'Quần áo, trang phục',
    world: 'home',
    preferredRealm: 'home' as never,
    accentHex: '#0EA5E9',
    sculptureTitleVi: 'Áo Lam Ngọc Vân Mây Trên Giá Gỗ',
    storyVi: 'Cổ áo xếp chéo và tà áo rộng thêu mây lành mềm mại.',
    confusableTipVi: '衤 (Quần áo) có 2 nét ở vai phải; 礻 (Phước lành) chỉ có 1 chấm.',
  },
  {
    glyph: '食',
    variants: ['饣'],
    pinyin: 'shí',
    hanViet: 'Thực',
    meaningVi: 'Cơm trắng, thức ăn',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#EA580C',
    sculptureTitleVi: 'Bát Cơm Trắng Nóng Hổi & Đũa Tre',
    storyVi: 'Nắp ấm úp trên bát cơm thơm ngon bốc khói; đứng bên trái thành 饣.',
  },
  {
    glyph: '糸',
    variants: ['纟'],
    pinyin: 'sī',
    hanViet: 'Mịch',
    meaningVi: 'Sợi tơ, màu sắc',
    world: 'home',
    preferredRealm: 'sky',
    accentHex: '#DB2777',
    sculptureTitleVi: 'Suốt Gỗ Quấn Chỉ Tơ Ngũ Sắc',
    storyVi: 'Sợi tơ tằm xoắn bện óng ánh dùng dệt vải nhuộm sắc màu rực rỡ.',
  },
  {
    glyph: '车',
    variants: [],
    pinyin: 'chē',
    hanViet: 'Xa',
    meaningVi: 'Xe gỗ hai bánh',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#0369A1',
    sculptureTitleVi: 'Xe Gỗ Mái Vải Kem Hai Bánh Đồng',
    storyVi: 'Hình trục ngang, thùng xe và hai bánh tròn lăn trên đường làng.',
  },
  {
    glyph: '刀',
    variants: ['刂'],
    pinyin: 'dāo',
    hanViet: 'Đao',
    meaningVi: 'Con dao khắc gỗ',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#475569',
    sculptureTitleVi: 'Dao Khắc Thủ Công Cán Trắc Trên Giá',
    storyVi: 'Lưỡi dao bo mềm đặt trên giá gỗ; đứng bên phải thành hai nét 刂.',
    confusableTipVi: '刀 đầu khép thấp không nhô lên; 力 có nét phẩy xuyên nhô cao hơn đỉnh.',
  },
  {
    glyph: '贝',
    variants: [],
    pinyin: 'bèi',
    hanViet: 'Bối',
    meaningVi: 'Vỏ sò, báu vật',
    world: 'home',
    preferredRealm: 'water',
    accentHex: '#F472B6',
    sculptureTitleVi: 'Vỏ Sò Hồng Ngọc Hé Lộ Ngọc Trai',
    storyVi: 'Vỏ sò biển lấp lánh từng là tiền tệ quý của người xưa.',
    confusableTipVi: '贝 (Vỏ sò) chấm cuối tách rời; 见 (Nhìn thấy) có chân móc cong dài.',
  },
  {
    glyph: '丁',
    variants: [],
    pinyin: 'dīng',
    hanViet: 'Đinh',
    meaningVi: 'Chân đèn chữ T',
    world: 'home',
    preferredRealm: 'land',
    accentHex: '#CA8A04',
    sculptureTitleVi: 'Giá Đèn Đồng Cổ Đầu Xoắn Tua Đỏ',
    storyVi: 'Giá chữ T bằng đồng ấm sẵn sàng đón ngọn lửa 火 để hóa thành đèn 灯.',
  },

  // === NHÓM 5: HÀNH ĐỘNG & DI CHUYỂN (10) ===
  {
    glyph: '言',
    variants: ['讠'],
    pinyin: 'yán',
    hanViet: 'Ngôn',
    meaningVi: 'Lời nói, âm thanh',
    world: 'actions',
    preferredRealm: 'sky',
    accentHex: '#7C3AED',
    sculptureTitleVi: 'Cuộn Thư Thẻ Trúc Tỏa Sóng Thanh Âm',
    storyVi: 'Miệng nói ra những làn sóng âm thanh dịu dàng (讠 trong 语, 说, 谢).',
  },
  {
    glyph: '辵',
    variants: ['辶'],
    pinyin: 'chuò',
    hanViet: 'Sước',
    meaningVi: 'Bước đi, con đường',
    world: 'actions',
    preferredRealm: 'water',
    accentHex: '#9333EA',
    sculptureTitleVi: 'Thuyền Nhỏ Lướt Đường Sỏi Chữ S',
    storyVi: 'Con đường uốn lượn như chiếc thuyền lướt sóng đưa chữ đi xa (辶).',
  },
  {
    glyph: '走',
    variants: [],
    pinyin: 'zǒu',
    hanViet: 'Tẩu',
    meaningVi: 'Chạy bước dài',
    world: 'actions',
    preferredRealm: 'land',
    accentHex: '#059669',
    sculptureTitleVi: 'Bạn Nhỏ Vung Tay Chạy Trên Thảm Cỏ',
    storyVi: 'Người đánh tay sải bước chân nhanh nhẹn tiến về phía trước.',
  },
  {
    glyph: '彳',
    variants: [],
    pinyin: 'chì',
    hanViet: 'Xích',
    meaningVi: 'Bước nhỏ, lối phố',
    world: 'actions',
    preferredRealm: 'land',
    accentHex: '#6366F1',
    sculptureTitleVi: 'Phố Đá Cuội In Hai Dấu Chân Sáng',
    storyVi: 'Nửa góc ngã tư đường cổ gợi từng bước chân nhỏ nối tiếp nhau.',
    confusableTipVi: '彳 (Xích) có 2 nét phẩy trên; 亻 (Nhân đứng) chỉ có 1 nét phẩy.',
  },
  {
    glyph: '力',
    variants: [],
    pinyin: 'lì',
    hanViet: 'Lực',
    meaningVi: 'Sức mạnh, chăm chỉ',
    world: 'actions',
    preferredRealm: 'land',
    accentHex: '#DC2626',
    sculptureTitleVi: 'Cày Đồng Cổ Cắm Mô Đất Tỏa Hào Quang',
    storyVi: 'Chiếc cày đồng cắm sâu vào đất — biểu tượng cho sức lao động bền bỉ.',
    confusableTipVi: '力 có nét phẩy vươn nhô qua nét ngang; 刀 đầu khép kín không nhô.',
  },
  {
    glyph: '攴',
    variants: ['攵'],
    pinyin: 'pū',
    hanViet: 'Phộc',
    meaningVi: 'Gõ nhịp, dạy học',
    world: 'actions',
    preferredRealm: 'sky',
    accentHex: '#9333EA',
    sculptureTitleVi: 'Thước Gỗ Trắc Buộc Tua Đỏ Gõ Nhịp',
    storyVi: 'Bàn tay cầm chiếc que nhẹ gõ nhịp dạy học và sắp xếp (攵 trong 教, 放).',
  },
  {
    glyph: '见',
    variants: [],
    pinyin: 'jiàn',
    hanViet: 'Kiến',
    meaningVi: 'Nhìn thấy, gặp gỡ',
    world: 'actions',
    preferredRealm: 'sky',
    accentHex: '#2563EB',
    sculptureTitleVi: 'Kính Lúp Đồng & Đôi Mắt Ngọc Ngắm Hoa',
    storyVi: 'Đôi mắt đặt trên hai chân bước tới để nhìn rõ và gặp bạn bè.',
    confusableTipVi: '见 có chân móc cong dài xuống dưới; 贝 kết thúc bằng dấu chấm rời.',
  },
  {
    glyph: '又',
    variants: [],
    pinyin: 'yòu',
    hanViet: 'Hựu',
    meaningVi: 'Bàn tay kết bạn',
    world: 'actions',
    preferredRealm: 'land',
    accentHex: '#EA580C',
    sculptureTitleVi: 'Đôi Tay Ấm Nâng Vòng Hổ Phách Tình Bạn',
    storyVi: 'Bàn tay phải đưa ra nắm tay kết bạn (友) và lặp lại niềm vui (双).',
  },
  {
    glyph: '疒',
    variants: [],
    pinyin: 'nè',
    hanViet: 'Nạch',
    meaningVi: 'Nghỉ ngơi hồi sức',
    world: 'actions',
    preferredRealm: 'land',
    accentHex: '#10B981',
    sculptureTitleVi: 'Giường Gỗ Chăn Bạc Hà & Trà Thảo Mộc',
    storyVi: 'Chiếc giường ấm giúp người mệt mỏi nghỉ ngơi sớm khỏe lại.',
    confusableTipVi: '疒 có 2 nét chấm hất ở cạnh trái; 广 trơn cạnh trái.',
  },
  {
    glyph: '示',
    variants: ['礻'],
    pinyin: 'shì',
    hanViet: 'Thị',
    meaningVi: 'Tốt lành, chúc phúc',
    world: 'actions',
    preferredRealm: 'sky',
    accentHex: '#8B5CF6',
    sculptureTitleVi: 'Bàn Lễ Trái Cây Dải Lụa Đón Tia Sao',
    storyVi: 'Chiếc bàn trang nghiêm bày lễ vật cầu điều bình an tốt lành.',
    confusableTipVi: '礻 (Phước lành) chỉ có 1 nét chấm phải; 衤 (Quần áo) có 2 nét phải.',
  },

  // === NHÓM 6: BIỂU TƯỢNG & ĐỊA HÌNH (10) ===
  {
    glyph: '田',
    variants: [],
    pinyin: 'tián',
    hanViet: 'Điền',
    meaningVi: 'Thửa ruộng bốn ô',
    world: 'symbols',
    preferredRealm: 'land',
    accentHex: '#84CC16',
    sculptureTitleVi: 'Tiểu Cảnh Ruộng Bốn Ô Lúa Mạ Hoa Nước',
    storyVi: 'Bờ đất chữ thập chia cánh đồng thành 4 ô lúa xanh mạ vàng đều tăm tắp.',
  },
  {
    glyph: '囗',
    variants: [],
    pinyin: 'wéi',
    hanViet: 'Vi',
    meaningVi: 'Tường thành bao bọc',
    world: 'symbols',
    preferredRealm: 'land',
    accentHex: '#E11D48',
    sculptureTitleVi: 'Tường Thành Đất Nung Bốn Tháp Ôm Ao Sen',
    storyVi: 'Bức tường vuông rộng ôm trọn khu vườn và chữ khác ở bên trong (国, 园).',
    confusableTipVi: '囗 to rộng bọc chữ bên trong; 口 nhỏ gọn đứng riêng.',
  },
  {
    glyph: '大',
    variants: [],
    pinyin: 'dà',
    hanViet: 'Đại',
    meaningVi: 'To lớn vững chãi',
    world: 'symbols',
    preferredRealm: 'sky',
    accentHex: '#F97316',
    sculptureTitleVi: 'Bạn Thư Đồng Dang Rộng Tay Chân Oai Phong',
    storyVi: 'Người trưởng thành giơ rộng hai tay bước vững trên mặt đất.',
    confusableTipVi: '大 là người dang rộng tay chân; 小 là 3 hạt sỏi nhỏ xíu.',
  },
  {
    glyph: '小',
    variants: ['⺌'],
    pinyin: 'xiǎo',
    hanViet: 'Tiểu',
    meaningVi: 'Nhỏ bé xinh xắn',
    world: 'symbols',
    preferredRealm: 'water',
    accentHex: '#EC4899',
    sculptureTitleVi: 'Ba Viên Sỏi Pha Lê Bé Xíu Trên Lá Non',
    storyVi: 'Ba hạt pha lê nhỏ li ti đặt cạnh nhau trên phiến lá xanh dịu mắt.',
  },
  {
    glyph: '玉',
    variants: ['王'],
    pinyin: 'yù',
    hanViet: 'Ngọc',
    meaningVi: 'Ngọc quý sáng trong',
    world: 'symbols',
    preferredRealm: 'sky',
    accentHex: '#10B981',
    sculptureTitleVi: 'Ba Vòng Ngọc Bích Xâu Chỉ Lụa Vàng',
    storyVi: 'Ba miếng ngọc tròn xâu dây và chấm lấp lánh; đứng trái bỏ chấm thành 王.',
  },
  {
    glyph: '白',
    variants: [],
    pinyin: 'bái',
    hanViet: 'Bạch',
    meaningVi: 'Trắng trong ban mai',
    world: 'symbols',
    preferredRealm: 'sky',
    accentHex: '#94A3B8',
    sculptureTitleVi: 'Trân Châu Tuyết Trắng Tỏa Tia Nắng Sớm',
    storyVi: 'Tia nắng sớm vừa nhô lên trên khung mặt trời 日, sáng trắng tinh khôi.',
  },
  {
    glyph: '穴',
    variants: [],
    pinyin: 'xué',
    hanViet: 'Huyệt',
    meaningVi: 'Hang đá cửa sổ',
    world: 'symbols',
    preferredRealm: 'sky',
    accentHex: '#0F766E',
    sculptureTitleVi: 'Vòm Hang Đá Phủ Rêu Đón Gió Mát',
    storyVi: 'Mái 宀 kết hợp khoảng mở 八 tạo ô cửa vòm đón gió trời (窗, 空).',
    confusableTipVi: '穴 có khoảng hở 八 dưới mái 宀; 宀 chỉ là mái kín.',
  },
  {
    glyph: '冫',
    variants: [],
    pinyin: 'bīng',
    hanViet: 'Băng',
    meaningVi: 'Băng tuyết mát lạnh',
    world: 'symbols',
    preferredRealm: 'sky',
    accentHex: '#38BDF8',
    sculptureTitleVi: 'Cặp Pha Lê Băng Xanh Phủ Tuyết Mịn',
    storyVi: 'Hai tinh thể băng lấp lánh đọng tuyết dịu mắt (như 冰, 冷).',
    confusableTipVi: '冫 (Băng) chỉ có 2 chấm; 氵 (Nước) có 3 chấm.',
  },
  {
    glyph: '阜',
    variants: ['阝'],
    pinyin: 'fù',
    hanViet: 'Phụ',
    meaningVi: 'Gò đất cao (阝 trái)',
    world: 'symbols',
    preferredRealm: 'land',
    accentHex: '#EA580C',
    sculptureTitleVi: 'Bậc Thang Đá Leo Đồi Cỏ Đón Mặt Trời',
    storyVi: 'Bậc đá leo lên triền đồi đón nắng; luôn đứng bên trái dưới dạng 阝 (阳, 队).',
    confusableTipVi: 'Cùng chữ 阝: đứng bên TRÁI là Đồi núi 阜; đứng bên PHẢI là Thành phố 邑.',
  },
  {
    glyph: '邑',
    variants: ['阝'],
    pinyin: 'yì',
    hanViet: 'Ấp',
    meaningVi: 'Làng xóm, đô thị (阝 phải)',
    world: 'symbols',
    preferredRealm: 'land',
    accentHex: '#7C3AED',
    sculptureTitleVi: 'Cụm Nhà Ngói Ấm Bên Tường Làng Đèn Lồng',
    storyVi: 'Khu xóm nhà quây quần vui vẻ; luôn đứng bên phải dưới dạng 阝 (都, 邮).',
    confusableTipVi: 'Nhớ nhanh: Trái 阜 (Đồi núi) · Phải 邑 (Làng phố).',
  },
];

// Sửa preferredRealm của '衣' cho đúng RealmId hợp lệ
for (const entry of VIVID_RADICAL_62_CATALOG) {
  if ((entry.preferredRealm as string) === 'home') {
    entry.preferredRealm = 'land';
  }
}

assertZeroDragonCompliance(VIVID_RADICAL_62_CATALOG, 'VIVID_RADICAL_62_CATALOG');

export const VIVID_RADICAL_BY_GLYPH: Record<string, VividRadicalMeta> = Object.fromEntries(
  VIVID_RADICAL_62_CATALOG.map((item) => [item.glyph, item])
);

export const RADICAL_VARIANT_ALIAS: Record<string, string> = {
  '氵': '水',
  '亻': '人',
  '⺮': '竹',
  '艹': '艸',
  '灬': '火',
  '扌': '手',
  '⻊': '足',
  '忄': '心',
  '⺗': '心',
  '⺼': '肉',
  '犭': '犬',
  '牜': '牛',
  '⺶': '羊',
  '钅': '金',
  '衤': '衣',
  '饣': '食',
  '纟': '糸',
  '刂': '刀',
  '讠': '言',
  '辶': '辵',
  '攵': '攴',
  '礻': '示',
  '⺌': '小',
  '王': '玉',
  '阝': '阜',
  '孑': '子',
};

const _tmpColor = new THREE.Color();

/**
 * Tô màu đỉnh cho BufferGeometry (đất sét/gốm/ngọc dùng chung vật liệu tối đa 3 draw calls).
 */
export function paintGeometry(
  geo: THREE.BufferGeometry,
  colorHex: string,
  tintJitter = 0.03
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (g.attributes.uv) g.deleteAttribute('uv');

  _tmpColor.set(colorHex);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const shade = 1 + Math.sin(pos.getY(i) * 9.0 + pos.getX(i) * 5.0) * tintJitter;
    cols[i * 3] = Math.min(1, Math.max(0, _tmpColor.r * shade));
    cols[i * 3 + 1] = Math.min(1, Math.max(0, _tmpColor.g * shade));
    cols[i * 3 + 2] = Math.min(1, Math.max(0, _tmpColor.b * shade));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/**
 * Gộp nhiều hình học đã tô màu đỉnh thành 1 BufferGeometry duy nhất.
 */
export function mergeColoredGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) {
    return paintGeometry(new THREE.BoxGeometry(0.01, 0.01, 0.01), '#FFFFFF', 0);
  }
  const prepared = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (!g.attributes.color) {
      return paintGeometry(g, '#E5E7EB', 0);
    }
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  if (!merged) return prepared[0] ?? paintGeometry(new THREE.BoxGeometry(0.01, 0.01, 0.01), '#FFF', 0);
  return merged;
}

export interface ColoredBuckets {
  matte: THREE.BufferGeometry[];
  glossy: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
  animMatte: THREE.BufferGeometry[];
  animGlossy: THREE.BufferGeometry[];
  animGlow: THREE.BufferGeometry[];
}

function addPart(
  list: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  hex: string,
  opts?: {
    pos?: [number, number, number];
    rot?: [number, number, number];
    scale?: [number, number, number];
    jitter?: number;
  }
): void {
  const g = geo.clone();
  if (opts?.scale) g.scale(opts.scale[0], opts.scale[1], opts.scale[2]);
  if (opts?.rot) {
    if (opts.rot[0]) g.rotateX(opts.rot[0]);
    if (opts.rot[1]) g.rotateY(opts.rot[1]);
    if (opts.rot[2]) g.rotateZ(opts.rot[2]);
  }
  if (opts?.pos) g.translate(opts.pos[0], opts.pos[1], opts.pos[2]);
  list.push(paintGeometry(g, hex, opts?.jitter ?? 0.025));
  g.dispose();
}

function getMatteMaterial(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('rad-vc-matte', {
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.04,
  });
}

function getGlossyMaterial(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('rad-vc-glossy', {
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.24,
  });
}

function getGlowMaterial(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('rad-vc-glow', {
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.06,
    emissive: '#FBBF24',
    emissiveIntensity: 0.36,
  });
}

function buildTinyCloudPuffs(
  list: THREE.BufferGeometry[],
  cx: number,
  cy: number,
  cz: number,
  s = 1,
  hex = '#FFF7E8'
): void {
  for (const [ox, oy, oz, r] of [
    [0, 0.02, 0, 0.11],
    [-0.1, 0, 0.02, 0.082],
    [0.1, 0, -0.02, 0.082],
  ]) {
    addPart(list, new THREE.SphereGeometry(r * s, 12, 10), hex, {
      pos: [cx + ox * s, cy + oy * s, cz + oz * s],
      scale: [1.12, 0.72, 1.0],
    });
  }
}

function buildCrescentGeo(radius: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, -Math.PI * 0.44, Math.PI * 0.44, false);
  shape.absarc(-radius * 0.36, 0, radius * 0.78, Math.PI * 0.4, -Math.PI * 0.4, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.22,
    bevelSize: thickness * 0.22,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function buildHeartGeo(scale = 1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.14 * scale);
  s.bezierCurveTo(0.22 * scale, 0.02 * scale, 0.22 * scale, 0.22 * scale, 0, 0.11 * scale);
  s.bezierCurveTo(-0.22 * scale, 0.22 * scale, -0.22 * scale, 0.02 * scale, 0, -0.14 * scale);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.075 * scale,
    bevelEnabled: true,
    bevelThickness: 0.022 * scale,
    bevelSize: 0.02 * scale,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function buildMiniLotusCrown(list: THREE.BufferGeometry[], cx: number, cy: number, cz: number, s = 1, hex = '#F9A8D4'): void {
  const petal = buildCuppedPetalGeometry(0.11 * s, 0.065 * s, 0.024 * s);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    addPart(list, petal, hex, {
      pos: [cx + Math.cos(a) * 0.03 * s, cy, cz + Math.sin(a) * 0.03 * s],
      rot: [-0.72, a, 0],
    });
  }
  petal.dispose();
}

function buildCuteBonsai(
  matte: THREE.BufferGeometry[],
  offsetX = 0,
  offsetZ = 0,
  scale = 1,
  foliageHex = '#3E8E3E'
): void {
  addPart(matte, new THREE.CylinderGeometry(0.032 * scale, 0.052 * scale, 0.24 * scale, 10), '#7C4A26', {
    pos: [offsetX, 0.12 * scale, offsetZ],
    rot: [0, 0, 0.12],
  });
  addPart(matte, new THREE.CylinderGeometry(0.025 * scale, 0.034 * scale, 0.18 * scale, 10), '#7C4A26', {
    pos: [offsetX - 0.03 * scale, 0.26 * scale, offsetZ],
    rot: [0, 0, -0.24],
  });
  for (const [rx, rz, ry] of [
    [-0.06, 0.02, 0.7],
    [0.06, -0.02, -0.7],
    [0, 0.07, 0.5],
  ]) {
    addPart(matte, new THREE.CylinderGeometry(0.015 * scale, 0.022 * scale, 0.13 * scale, 8), '#6A3D1F', {
      pos: [offsetX + rx * scale, 0.035 * scale, offsetZ + rz * scale],
      rot: [0, 0, ry],
    });
  }
  for (const [fx, fy, fz, fr] of [
    [0, 0.39, 0, 0.16],
    [-0.13, 0.31, 0.04, 0.115],
    [0.13, 0.33, -0.03, 0.11],
  ]) {
    addPart(matte, new THREE.SphereGeometry(fr * scale, 14, 10), foliageHex, {
      pos: [offsetX + fx * scale, fy * scale, offsetZ + fz * scale],
      scale: [1.22, 0.58, 1.15],
    });
  }
}

function buildGateFrame(
  matte: THREE.BufferGeometry[],
  glossy: THREE.BufferGeometry[],
  scale = 1,
  roofHex = '#489F8B',
  woodHex = '#B91C1C'
): void {
  for (const sx of [-0.18, 0.18]) {
    addPart(matte, new THREE.BoxGeometry(0.055 * scale, 0.42 * scale, 0.06 * scale), woodHex, {
      pos: [sx * scale, 0.21 * scale, 0],
    });
    addPart(matte, new THREE.CylinderGeometry(0.048 * scale, 0.054 * scale, 0.05 * scale, 12), '#D6D3D1', {
      pos: [sx * scale, 0.025 * scale, 0],
    });
  }
  addPart(matte, new THREE.BoxGeometry(0.46 * scale, 0.055 * scale, 0.08 * scale), woodHex, {
    pos: [0, 0.42 * scale, 0],
  });
  addPart(glossy, new THREE.BoxGeometry(0.54 * scale, 0.065 * scale, 0.18 * scale), roofHex, {
    pos: [0, 0.47 * scale, 0],
  });
  addPart(glossy, new THREE.CylinderGeometry(0.02 * scale, 0.03 * scale, 0.56 * scale, 8), '#EAB308', {
    pos: [0, 0.51 * scale, 0],
    rot: [0, 0, Math.PI / 2],
  });
}

/**
 * Dựng điêu khắc 3D sống động cho từng bộ trong 62 Bộ Thủ KTN (+ biến thể), bám sát 6 bảng ảnh Gemini.
 */
export function buildVividRadicalSculpture(glyph: string): THREE.Group {
  const canonical = RADICAL_VARIANT_ALIAS[glyph] ?? glyph;
  const b: ColoredBuckets = {
    matte: [],
    glossy: [],
    glow: [],
    animMatte: [],
    animGlossy: [],
    animGlow: [],
  };

  let animMode:
    | 'bob'
    | 'spinY'
    | 'spinZ'
    | 'sway'
    | 'pendulum'
    | 'rain'
    | 'pulse'
    | 'orbit' = 'bob';
  let animPivotPos: [number, number, number] = [0, 0, 0];

  switch (canonical) {
    // ================= 1. CON NGƯỜI & CƠ THỂ =================
    case '人': {
      animMode = 'bob';
      // Chân & giầy đi bộ
      addPart(b.animMatte, new THREE.CylinderGeometry(0.036, 0.032, 0.12, 10), '#1E293B', { pos: [-0.055, 0.06, 0.03], rot: [0.3, 0, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.036, 0.032, 0.12, 10), '#1E293B', { pos: [0.055, 0.07, -0.03], rot: [-0.35, 0, 0] });
      // Thân áo xanh chàm
      addPart(b.animMatte, new THREE.ConeGeometry(0.145, 0.24, 16), '#3B4D8C', { pos: [0, 0.19, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.095, 0.105, 0.04, 14), '#1E3A8A', { pos: [0, 0.16, 0] });
      // Đầu + tóc + nón nan
      addPart(b.animMatte, new THREE.SphereGeometry(0.11, 18, 14), '#FDE2C4', { pos: [0, 0.37, 0.01] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.108, 16, 12), '#292524', { pos: [0, 0.4, -0.02] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.19, 0.09, 20), '#E2C07D', { pos: [0, 0.48, -0.01], rot: [-0.1, 0, 0] });
      // Gậy trúc & bình hồ lô đeo vai
      addPart(b.animMatte, new THREE.CylinderGeometry(0.015, 0.015, 0.44, 10), '#4D7C0F', { pos: [0.02, 0.33, -0.04], rot: [0.15, 0, 1.15] });
      addPart(b.animGlossy, new THREE.SphereGeometry(0.052, 12, 10), '#D97706', { pos: [-0.16, 0.22, -0.03] });
      addPart(b.animGlossy, new THREE.SphereGeometry(0.038, 12, 10), '#D97706', { pos: [-0.16, 0.29, -0.03] });
      break;
    }
    case '女': {
      animMode = 'sway';
      // Váy Hán phục hồng san hô – kem
      addPart(b.matte, new THREE.ConeGeometry(0.16, 0.26, 18), '#FB7185', { pos: [0, 0.13, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.085, 0.12, 0.12, 16), '#FDE6D8', { pos: [0, 0.21, 0.01] });
      // Đầu & búi tóc hoa mai
      addPart(b.matte, new THREE.SphereGeometry(0.102, 18, 14), '#FDE2C4', { pos: [0, 0.34, 0] });
      addPart(b.matte, new THREE.SphereGeometry(0.105, 16, 12), '#3B2314', { pos: [0, 0.365, -0.02] });
      addPart(b.matte, new THREE.SphereGeometry(0.055, 14, 10), '#3B2314', { pos: [0, 0.46, -0.01] });
      addPart(b.glow, new THREE.SphereGeometry(0.028, 10, 8), '#FACC15', { pos: [0.05, 0.45, 0.02] });
      // Đèn lồng nhỏ tỏa sáng ấm trên tay
      animPivotPos = [0, 0.18, 0.13];
      addPart(b.animGlow, new THREE.SphereGeometry(0.058, 14, 10), '#FEF08A', { pos: [0, -0.02, 0], scale: [0.88, 1.15, 0.88] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.04, 0.04, 0.018, 10), '#B45309', { pos: [0, 0.045, 0] });
      break;
    }
    case '子': {
      animMode = 'bob';
      // Chân + thân em bé mặc yếm đào thêu sen
      addPart(b.animMatte, new THREE.CylinderGeometry(0.036, 0.032, 0.11, 10), '#FDE2C4', { pos: [-0.05, 0.06, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.036, 0.032, 0.11, 10), '#FDE2C4', { pos: [0.05, 0.06, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.115, 16, 12), '#FDA4AF', { pos: [0, 0.19, 0], scale: [1.05, 1.12, 0.9] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.042, 10, 8), '#F9A8D4', { pos: [0, 0.18, 0.095], scale: [1, 0.8, 0.4] });
      // Tay dang rộng hớn hở
      addPart(b.animMatte, new THREE.CylinderGeometry(0.026, 0.024, 0.14, 10), '#FDE2C4', { pos: [-0.14, 0.25, 0.02], rot: [0, 0, 1.1] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.026, 0.024, 0.14, 10), '#FDE2C4', { pos: [0.14, 0.25, 0.02], rot: [0, 0, -1.1] });
      // Đầu & 2 chỏm tóc dải đỏ
      addPart(b.animMatte, new THREE.SphereGeometry(0.115, 18, 14), '#FDE2C4', { pos: [0, 0.36, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.05, 12, 10), '#292524', { pos: [-0.095, 0.45, -0.01] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.05, 12, 10), '#292524', { pos: [0.095, 0.45, -0.01] });
      addPart(b.animGlossy, new THREE.TorusGeometry(0.038, 0.012, 8, 14), '#E11D48', { pos: [-0.085, 0.43, -0.01], rot: [0.4, 0, 0.6] });
      addPart(b.animGlossy, new THREE.TorusGeometry(0.038, 0.012, 8, 14), '#E11D48', { pos: [0.085, 0.43, -0.01], rot: [0.4, 0, -0.6] });
      break;
    }
    case '口': {
      animMode = 'sway';
      animPivotPos = [0, 0.22, 0];
      // Chuông gốm tròn cười rạng rỡ
      addPart(b.animMatte, new THREE.SphereGeometry(0.18, 20, 16), '#D28C5A', { pos: [0, 0, 0] });
      addPart(b.animMatte, new THREE.TorusGeometry(0.175, 0.022, 8, 22), '#BA7444', { pos: [0, -0.02, 0], rot: [Math.PI / 2, 0, 0] });
      addPart(b.animMatte, new THREE.TorusGeometry(0.045, 0.016, 8, 14), '#BA7444', { pos: [0, 0.19, 0] });
      // Miệng cười tối bên trong
      addPart(b.animMatte, new THREE.SphereGeometry(0.075, 12, 10), '#451A03', { pos: [0, -0.06, 0.14], scale: [1.15, 0.65, 0.5] });
      // Nốt nhạc vàng nhỏ
      addPart(b.animGlow, new THREE.SphereGeometry(0.028, 10, 8), '#FBBF24', { pos: [0.21, 0.14, 0.05] });
      addPart(b.animGlow, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 8), '#FBBF24', { pos: [0.23, 0.18, 0.05] });
      break;
    }
    case '目': {
      animMode = 'sway';
      // Khung bùa đồng cổ hạnh nhân
      addPart(b.glossy, new THREE.TorusGeometry(0.2, 0.028, 10, 26), '#C08A38', { pos: [0, 0.26, 0], scale: [1.2, 0.78, 0.9] });
      addPart(b.glossy, new THREE.TorusGeometry(0.042, 0.014, 8, 14), '#C08A38', { pos: [0, 0.43, 0] });
      // Tròng ngọc lục bảo
      addPart(b.glossy, new THREE.SphereGeometry(0.13, 18, 14), '#D1FAE5', { pos: [0, 0.26, 0], scale: [1.1, 0.85, 0.52] });
      animPivotPos = [0, 0.26, 0.04];
      addPart(b.animGlossy, new THREE.SphereGeometry(0.072, 16, 12), '#059669', { pos: [0, 0, 0.01], scale: [1, 1, 0.5] });
      addPart(b.animGlow, new THREE.SphereGeometry(0.026, 10, 8), '#FEF9C3', { pos: [0.022, 0.022, 0.042] });
      break;
    }
    case '耳': {
      animMode = 'sway';
      // Vỏ ốc ngọc vành tai trắng hồng + khuyên trân châu
      addPart(b.glossy, new THREE.SphereGeometry(0.18, 18, 14), '#FCE7F3', { pos: [0, 0.26, 0], scale: [0.82, 1.24, 0.42] });
      addPart(b.glossy, new THREE.TorusGeometry(0.12, 0.028, 10, 20), '#F9A8D4', { pos: [-0.01, 0.27, 0.03], scale: [0.82, 1.16, 0.7] });
      addPart(b.glow, new THREE.SphereGeometry(0.055, 14, 12), '#FFFDF9', { pos: [-0.02, 0.14, 0.06] });
      animPivotPos = [0, 0.28, 0];
      addPart(b.animGlow, new THREE.TorusGeometry(0.24, 0.01, 6, 20, Math.PI * 0.45), '#FBBF24', { pos: [0.04, 0, 0], rot: [0, 0, -0.7] });
      addPart(b.animGlow, new THREE.TorusGeometry(0.24, 0.01, 6, 20, Math.PI * 0.45), '#FBBF24', { pos: [-0.04, 0, 0], rot: [0, 0, Math.PI - 0.7] });
      break;
    }
    case '手': {
      animMode = 'bob';
      // Bàn tay gốm trắng ấm xòe nâng hoa sen & bút
      addPart(b.matte, new THREE.CylinderGeometry(0.11, 0.09, 0.14, 16), '#FDE8D7', { pos: [-0.02, 0.09, 0], rot: [0.35, 0, -0.35], scale: [1.3, 1, 0.6] });
      for (let i = 0; i < 4; i += 1) {
        const x = -0.09 + i * 0.058;
        addPart(b.matte, new THREE.CylinderGeometry(0.02, 0.024, 0.14, 10), '#FDE8D7', { pos: [x, 0.16, 0.07 + Math.abs(i - 1.5) * 0.01], rot: [0.85, 0, (1.5 - i) * 0.12] });
      }
      animPivotPos = [0, 0.18, 0];
      buildMiniLotusCrown(b.animGlossy, -0.03, 0.02, 0.01, 1.1, '#F9A8D4');
      addPart(b.animMatte, new THREE.CylinderGeometry(0.018, 0.022, 0.34, 10), '#78350F', { pos: [0.08, 0.1, -0.02], rot: [0.2, 0, -0.85] });
      break;
    }
    case '足': {
      animMode = 'bob';
      // Bậc đá + đôi hài thêu mây + gió vàng
      addPart(b.matte, new THREE.BoxGeometry(0.36, 0.08, 0.3), '#94A3B8', { pos: [0, 0.04, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.28, 0.06, 0.24), '#CBD5E1', { pos: [0, 0.1, -0.02] });
      animPivotPos = [0, 0.16, 0];
      for (const sx of [-0.07, 0.07]) {
        addPart(b.animMatte, new THREE.SphereGeometry(0.068, 12, 10), '#3B82F6', { pos: [sx, 0.02, sx < 0 ? 0.02 : -0.02], scale: [0.78, 0.65, 1.75] });
        addPart(b.animGlossy, new THREE.BoxGeometry(0.06, 0.024, 0.16), '#F59E0B', { pos: [sx, 0.045, sx < 0 ? 0.02 : -0.02] });
      }
      addPart(b.animGlow, new THREE.TorusGeometry(0.08, 0.014, 8, 16, Math.PI * 1.4), '#FBBF24', { pos: [0.16, 0.08, -0.06], rot: [0, 0.5, 0.4] });
      break;
    }
    case '心': {
      animMode = 'orbit';
      buildMiniLotusCrown(b.glossy, 0, 0.08, 0, 1.45, '#F59E0B');
      addPart(b.glossy, buildHeartGeo(1.08), '#FB7185', { pos: [0, 0.25, 0] });
      animPivotPos = [0, 0.41, 0];
      addPart(b.animGlow, new THREE.TorusGeometry(0.21, 0.008, 6, 28), '#FDE047', { pos: [0, 0, 0], rot: [Math.PI / 2, 0.12, 0] });
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2;
        addPart(b.animGlow, new THREE.OctahedronGeometry(0.032, 0), '#FEF08A', { pos: [Math.cos(a) * 0.21, 0.01, Math.sin(a) * 0.21] });
      }
      break;
    }
    case '肉': {
      animMode = 'bob';
      // Đĩa sứ thanh hoa + thịt kho men bóng
      addPart(b.glossy, new THREE.CylinderGeometry(0.24, 0.16, 0.045, 22), '#F8FAFC', { pos: [0, 0.03, 0] });
      addPart(b.glossy, new THREE.TorusGeometry(0.21, 0.012, 8, 24), '#2563EB', { pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0] });
      animPivotPos = [0, 0.13, 0];
      addPart(b.animGlossy, new THREE.BoxGeometry(0.18, 0.11, 0.18), '#B45309', { pos: [0, 0, 0] });
      addPart(b.animMatte, new THREE.BoxGeometry(0.182, 0.028, 0.182), '#FDBA74', { pos: [0, 0.01, 0] });
      addPart(b.animGlossy, new THREE.BoxGeometry(0.182, 0.032, 0.182), '#991B1B', { pos: [0, 0.045, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.022, 8, 8), '#22C55E', { pos: [0, 0.072, 0] });
      break;
    }

    // ================= 2. THIÊN NHIÊN & THỜI TIẾT =================
    case '日': {
      animMode = 'spinZ';
      buildTinyCloudPuffs(b.matte, 0, 0.09, 0.03, 1.05, '#FEF3C7');
      animPivotPos = [0, 0.3, 0];
      addPart(b.animGlow, new THREE.SphereGeometry(0.15, 18, 14), '#FDE047', { pos: [0, 0, 0] });
      addPart(b.animGlossy, new THREE.TorusGeometry(0.165, 0.022, 8, 24), '#D97706', { pos: [0, 0, 0] });
      const rayPetal = buildCuppedPetalGeometry(0.11, 0.075, 0.025);
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        addPart(b.animGlow, rayPetal, '#F59E0B', {
          pos: [Math.cos(a) * 0.18, Math.sin(a) * 0.18, -0.01],
          rot: [0, 0, a - Math.PI / 2],
        });
      }
      rayPetal.dispose();
      break;
    }
    case '月': {
      animMode = 'sway';
      animPivotPos = [0, 0.27, 0];
      addPart(b.animGlossy, buildCrescentGeo(0.22, 0.065), '#A7F3D0', { pos: [0, 0, 0], rot: [0, 0, 0.25] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.06, 10, 8), '#ECFEFF', { pos: [-0.08, -0.08, 0.038], scale: [1.3, 0.65, 0.4] });
      addPart(b.animGlow, new THREE.OctahedronGeometry(0.048, 0), '#FEF9C3', { pos: [0.13, 0.06, 0.02] });
      break;
    }
    case '水': {
      animMode = 'bob';
      // Vòng sóng bọt ngọc lam trắng
      addPart(b.glossy, new THREE.TorusGeometry(0.18, 0.036, 10, 24), '#99F6E4', { pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0] });
      addPart(b.glossy, new THREE.TorusGeometry(0.11, 0.026, 8, 18), '#ECFEFF', { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0] });
      animPivotPos = [0, 0.26, 0];
      for (const [dx, dy, dz, s] of [
        [0, 0.06, 0, 0.085],
        [-0.12, -0.05, 0.04, 0.065],
        [0.12, -0.02, -0.03, 0.07],
      ]) {
        addPart(b.animGlossy, new THREE.SphereGeometry(s, 14, 12), '#38BDF8', { pos: [dx, dy, dz], scale: [0.78, 1.42, 0.78] });
      }
      break;
    }
    case '火': {
      animMode = 'pulse';
      // Lò đất nung chạm sóng nước + than hồng
      addPart(b.matte, new THREE.CylinderGeometry(0.2, 0.16, 0.13, 20), '#C26D4A', { pos: [0, 0.07, 0] });
      addPart(b.matte, new THREE.TorusGeometry(0.19, 0.022, 8, 22), '#B45309', { pos: [0, 0.13, 0], rot: [Math.PI / 2, 0, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16), '#451A03', { pos: [0, 0.12, 0] });
      animPivotPos = [0, 0.16, 0];
      for (const [fx, fh, fr, rz, col] of [
        [0, 0.34, 0.088, 0, '#FEF08A'],
        [-0.09, 0.23, 0.06, 0.26, '#F97316'],
        [0.09, 0.24, 0.06, -0.26, '#FB923C'],
      ] as const) {
        addPart(b.animGlow, new THREE.ConeGeometry(fr, fh, 12), col, { pos: [fx, fh * 0.45, 0], rot: [0, 0, rz] });
      }
      break;
    }
    case '木': {
      animMode = 'sway';
      // Sỏi rêu + Tùng bonsai + chim gỗ nhỏ
      addPart(b.matte, new THREE.SphereGeometry(0.18, 14, 10), '#78716C', { pos: [0, 0.04, 0], scale: [1.2, 0.45, 1.05] });
      addPart(b.matte, new THREE.SphereGeometry(0.15, 12, 8), '#4D7C0F', { pos: [0, 0.065, 0], scale: [1.1, 0.35, 0.95] });
      animPivotPos = [0, 0.07, 0];
      buildCuteBonsai(b.animMatte, 0.02, 0, 1.08, '#4E9A44');
      addPart(b.animMatte, new THREE.SphereGeometry(0.036, 10, 8), '#D97706', { pos: [-0.11, 0.08, 0.06], scale: [1.2, 0.9, 0.9] });
      break;
    }
    case '艸': {
      animMode = 'sway';
      addPart(b.matte, new THREE.CylinderGeometry(0.19, 0.21, 0.05, 18), '#84CC16', { pos: [0, 0.025, 0] });
      animPivotPos = [0, 0.05, 0];
      for (const [bx, rz] of [
        [-0.06, 0.22],
        [0.06, -0.22],
        [0, 0.05],
        [-0.12, 0.45],
        [0.12, -0.45],
      ]) {
        addPart(b.animMatte, new THREE.ConeGeometry(0.028, 0.3, 6), '#22C55E', { pos: [bx, 0.14, 0], rot: [0, 0, rz] });
      }
      for (const [fx, fy] of [
        [-0.1, 0.32],
        [0.11, 0.29],
      ]) {
        addPart(b.animGlossy, new THREE.CylinderGeometry(0.048, 0.048, 0.018, 10), '#FFFDF9', { pos: [fx, fy, 0], rot: [0.4, 0, 0] });
        addPart(b.animGlow, new THREE.SphereGeometry(0.024, 10, 8), '#FACC15', { pos: [fx, fy, 0.015] });
      }
      break;
    }
    case '山': {
      animMode = 'orbit';
      for (const [px, h, r] of [
        [0, 0.44, 0.13],
        [-0.12, 0.3, 0.095],
        [0.12, 0.28, 0.095],
      ]) {
        addPart(b.glossy, new THREE.ConeGeometry(r, h, 5), '#4E9A8A', { pos: [px, h * 0.5, 0] });
      }
      animPivotPos = [0, 0.22, 0];
      buildTinyCloudPuffs(b.animMatte, 0.08, 0.02, 0.1, 0.65, '#FFFDF9');
      buildTinyCloudPuffs(b.animMatte, -0.1, -0.04, -0.06, 0.55, '#FFFDF9');
      break;
    }
    case '土': {
      animMode = 'bob';
      addPart(b.matte, new THREE.CylinderGeometry(0.22, 0.25, 0.055, 18), '#B45309', { pos: [0, 0.03, 0] });
      addPart(b.matte, new THREE.ConeGeometry(0.15, 0.28, 12), '#D97706', { pos: [0, 0.18, 0], scale: [1, 1, 0.9] });
      animPivotPos = [0.11, 0.08, 0.05];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.012, 0.014, 0.08, 6), '#4D7C0F', { pos: [0, 0.04, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.036, 8, 6), '#65A30D', { pos: [0.025, 0.08, 0], scale: [1.4, 0.5, 0.8] });
      break;
    }
    case '石': {
      animMode = 'bob';
      addPart(b.matte, new THREE.CylinderGeometry(0.2, 0.22, 0.05, 16), '#65A30D', { pos: [0, 0.025, 0] });
      addPart(b.matte, new THREE.DodecahedronGeometry(0.11, 0), '#78716C', { pos: [0.11, 0.16, -0.02], scale: [0.85, 1.3, 0.9] });
      addPart(b.matte, new THREE.DodecahedronGeometry(0.14, 0), '#A8A29E', { pos: [-0.02, 0.34, 0], rot: [0, 0, -0.32], scale: [1.65, 0.55, 1.1] });
      animPivotPos = [-0.05, 0.11, 0.03];
      addPart(b.animMatte, new THREE.SphereGeometry(0.11, 14, 10), '#78716C', { pos: [0, 0, 0], scale: [1.08, 0.82, 1.0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.085, 12, 8), '#4D7C0F', { pos: [0, 0.04, 0], scale: [1.0, 0.6, 0.9] });
      break;
    }
    case '雨': {
      animMode = 'rain';
      buildTinyCloudPuffs(b.matte, 0, 0.36, 0, 1.25, '#ECFDF5');
      addPart(b.matte, new THREE.BoxGeometry(0.32, 0.025, 0.04), '#94A3B8', { pos: [0, 0.46, 0] });
      animPivotPos = [0, 0.18, 0];
      for (const [rx, ry] of [
        [-0.12, 0.04],
        [-0.04, -0.03],
        [0.04, 0.05],
        [0.12, -0.02],
      ]) {
        addPart(b.animGlossy, new THREE.SphereGeometry(0.034, 10, 8), '#0284C7', { pos: [rx, ry, 0.02], scale: [0.7, 1.45, 0.7] });
      }
      break;
    }

    // ================= 3. ĐỘNG VẬT, MÙA MÀNG & MAO =================
    case '犬': {
      animMode = 'bob';
      animPivotPos = [0, 0, 0];
      addPart(b.animMatte, new THREE.SphereGeometry(0.115, 14, 12), '#C27441', { pos: [-0.02, 0.13, 0], scale: [1.35, 0.88, 0.85] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.095, 14, 12), '#D48A56', { pos: [0.09, 0.25, 0] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.032, 0.075, 8), '#9A542A', { pos: [0.07, 0.34, -0.05], rot: [-0.2, 0, 0.15] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.032, 0.075, 8), '#9A542A', { pos: [0.07, 0.34, 0.05], rot: [0.2, 0, 0.15] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.02, 8, 6), '#1C1917', { pos: [0.18, 0.24, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.02, 0.018, 0.11, 8), '#C27441', { pos: [-0.15, 0.21, 0], rot: [0, 0, 0.6] });
      for (const [lx, lz] of [
        [-0.09, -0.05],
        [-0.09, 0.05],
        [0.06, -0.05],
        [0.06, 0.05],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.022, 0.1, 8), '#B46535', { pos: [lx, 0.05, lz] });
      }
      break;
    }
    case '马': {
      animMode = 'sway';
      animPivotPos = [0, 0.12, 0];
      addPart(b.animMatte, new THREE.SphereGeometry(0.115, 14, 12), '#C68642', { pos: [0, 0.08, 0], scale: [1.45, 0.85, 0.8] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.048, 0.068, 0.16, 10), '#C68642', { pos: [0.12, 0.18, 0], rot: [0, 0, -0.45] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.072, 12, 10), '#D99B56', { pos: [0.18, 0.24, 0], scale: [1.25, 0.85, 0.8] });
      // Bờm vàng + yên đỏ
      addPart(b.animGlossy, new THREE.BoxGeometry(0.12, 0.04, 0.04), '#FBBF24', { pos: [0.09, 0.22, 0], rot: [0, 0, -0.45] });
      addPart(b.animMatte, new THREE.BoxGeometry(0.13, 0.04, 0.17), '#DC2626', { pos: [-0.01, 0.15, 0] });
      for (const [lx, lz, rz] of [
        [-0.1, -0.05, 0.28],
        [-0.1, 0.05, 0.2],
        [0.1, -0.05, -0.35],
        [0.1, 0.05, -0.25],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.022, 0.018, 0.14, 8), '#A66A2D', { pos: [lx, -0.03, lz], rot: [0, 0, rz] });
      }
      break;
    }
    case '牛': {
      animMode = 'bob';
      animPivotPos = [0, 0, 0];
      addPart(b.animMatte, new THREE.SphereGeometry(0.13, 14, 12), '#5C3A28', { pos: [-0.02, 0.15, 0], scale: [1.35, 0.92, 0.95] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.1, 14, 12), '#6D4732', { pos: [0.11, 0.24, 0] });
      addPart(b.animMatte, new THREE.TorusGeometry(0.075, 0.018, 8, 14, Math.PI), '#E7E5E4', { pos: [0.09, 0.34, 0], rot: [Math.PI, 0, Math.PI / 2] });
      addPart(b.animGlossy, new THREE.SphereGeometry(0.035, 10, 8), '#F59E0B', { pos: [0.15, 0.14, 0] });
      for (const [lx, lz] of [
        [-0.1, -0.06],
        [-0.1, 0.06],
        [0.07, -0.06],
        [0.07, 0.06],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.028, 0.026, 0.11, 8), '#462A1B', { pos: [lx, 0.055, lz] });
      }
      break;
    }
    case '羊': {
      animMode = 'bob';
      animPivotPos = [0, 0, 0];
      // Thân bông tròn nhiều cục mây trắng + đầu & sừng vàng xoắn
      for (const [fx, fy, fz, r] of [
        [0, 0.19, 0, 0.145],
        [-0.08, 0.2, 0.05, 0.095],
        [-0.08, 0.2, -0.05, 0.095],
        [0.04, 0.23, 0.04, 0.09],
      ]) {
        addPart(b.animMatte, new THREE.SphereGeometry(r, 12, 10), '#FFFDF9', { pos: [fx, fy, fz] });
      }
      addPart(b.animMatte, new THREE.SphereGeometry(0.082, 14, 10), '#FDE6C4', { pos: [0.14, 0.25, 0] });
      for (const sz of [-0.075, 0.075]) {
        addPart(b.animGlossy, new THREE.TorusGeometry(0.046, 0.018, 8, 14, Math.PI * 1.45), '#F59E0B', { pos: [0.12, 0.3, sz], rot: [0, Math.PI / 2, 0.2] });
      }
      for (const [lx, lz] of [
        [-0.07, -0.05],
        [-0.07, 0.05],
        [0.06, -0.05],
        [0.06, 0.05],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.022, 0.018, 0.1, 8), '#D6B692', { pos: [lx, 0.05, lz] });
      }
      break;
    }
    case '鱼': {
      animMode = 'bob';
      addPart(b.glossy, new THREE.TorusGeometry(0.15, 0.042, 10, 22, Math.PI * 1.45), '#5EEAD4', { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0.4] });
      animPivotPos = [0, 0.25, 0];
      addPart(b.animGlossy, new THREE.SphereGeometry(0.11, 16, 12), '#F97316', { pos: [0, 0, 0], scale: [1.55, 0.85, 0.72] });
      addPart(b.animGlossy, new THREE.SphereGeometry(0.095, 12, 10), '#FFFDF9', { pos: [0.02, 0.02, 0.018], scale: [1.15, 0.72, 0.65] });
      addPart(b.animGlossy, new THREE.ConeGeometry(0.075, 0.14, 6), '#EF4444', { pos: [-0.18, 0.02, 0], rot: [0, 0, Math.PI / 2 + 0.3], scale: [1, 1, 0.35] });
      break;
    }
    case '鸟': {
      animMode = 'sway';
      addPart(b.matte, new THREE.CylinderGeometry(0.022, 0.03, 0.36, 10), '#7C4A26', { pos: [0, 0.12, 0], rot: [0, 0, -1.1] });
      addPart(b.glossy, new THREE.SphereGeometry(0.042, 10, 8), '#FDA4AF', { pos: [-0.14, 0.09, 0.04] });
      addPart(b.glossy, new THREE.SphereGeometry(0.042, 10, 8), '#FDA4AF', { pos: [0.14, 0.21, -0.02] });
      animPivotPos = [0, 0.24, 0];
      addPart(b.animGlossy, new THREE.SphereGeometry(0.105, 16, 12), '#2DD4BF', { pos: [0, 0, 0], scale: [1.22, 0.92, 0.88] });
      addPart(b.animGlossy, new THREE.SphereGeometry(0.078, 14, 10), '#5EEAD4', { pos: [0.09, 0.09, 0] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.024, 0.06, 8), '#F59E0B', { pos: [0.17, 0.09, 0], rot: [0, 0, -Math.PI / 2] });
      addPart(b.animGlossy, new THREE.ConeGeometry(0.045, 0.16, 6), '#0D9488', { pos: [-0.15, 0.05, 0], rot: [0, 0, 1.15] });
      break;
    }
    case '虫': {
      animMode = 'bob';
      addPart(b.matte, new THREE.CylinderGeometry(0.02, 0.026, 0.18, 10), '#65A30D', { pos: [0, 0.09, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.22, 0.22, 0.024, 18), '#4ADE80', { pos: [0, 0.18, 0] });
      animPivotPos = [0, 0.23, 0];
      // Bọ rùa đỏ
      addPart(b.animGlossy, new THREE.SphereGeometry(0.072, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), '#EF4444', { pos: [-0.08, -0.03, 0.02] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.028, 10, 8), '#1E293B', { pos: [-0.02, -0.01, 0.02] });
      // Sâu xanh mũm mĩm 3 đốt
      for (let i = 0; i < 3; i += 1) {
        addPart(b.animMatte, new THREE.SphereGeometry(0.042, 10, 8), '#84CC16', { pos: [0.05 + i * 0.04, -0.01 + (i === 0 ? 0.03 : 0), -0.03] });
      }
      break;
    }
    case '禾': {
      animMode = 'sway';
      animPivotPos = [0, 0.04, 0];
      for (const [rx, rz, a] of [
        [0, 0, 0.32],
        [-0.05, 0.02, 0.52],
        [0.05, -0.02, 0.18],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.012, 0.02, 0.28, 8), '#65A30D', { pos: [rx, 0.14, rz], rot: [0, 0, a - 0.2] });
        addPart(b.animGlossy, new THREE.SphereGeometry(0.048, 10, 8), '#F59E0B', { pos: [rx - 0.04, 0.34, rz], rot: [0, 0, a + 0.55], scale: [0.62, 1.85, 0.62] });
      }
      break;
    }
    case '米': {
      animMode = 'spinY';
      addPart(b.matte, new THREE.CylinderGeometry(0.22, 0.14, 0.15, 22), '#B45309', { pos: [0, 0.08, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20), '#FFFDF9', { pos: [0, 0.15, 0] });
      animPivotPos = [0, 0.18, 0];
      // 4 hạt gạo chữ thập nổi bật
      addPart(b.animGlossy, new THREE.BoxGeometry(0.24, 0.028, 0.035), '#F8FAFC', { pos: [0, 0, 0] });
      addPart(b.animGlossy, new THREE.BoxGeometry(0.035, 0.028, 0.24), '#F8FAFC', { pos: [0, 0, 0] });
      for (const [gx, gz] of [
        [-0.08, -0.08],
        [0.08, -0.08],
        [-0.08, 0.08],
        [0.08, 0.08],
      ]) {
        addPart(b.animGlossy, new THREE.SphereGeometry(0.036, 10, 8), '#FFFFFF', { pos: [gx, 0, gz], scale: [0.8, 0.7, 1.3] });
      }
      break;
    }
    case '竹': {
      animMode = 'sway';
      animPivotPos = [0, 0.04, 0];
      for (const [bx, h, rz] of [
        [-0.08, 0.42, 0.05],
        [0.08, 0.36, -0.05],
      ]) {
        addPart(b.animMatte, new THREE.CylinderGeometry(0.032, 0.038, h, 10), '#22C55E', { pos: [bx, h * 0.5, 0], rot: [0, 0, rz] });
        addPart(b.animGlossy, new THREE.TorusGeometry(0.038, 0.009, 6, 12), '#15803D', { pos: [bx, h * 0.52, 0], rot: [Math.PI / 2, 0, 0] });
        addPart(b.animMatte, new THREE.ConeGeometry(0.04, 0.16, 4), '#4ADE80', { pos: [bx + (bx < 0 ? -0.08 : 0.08), h * 0.78, 0.02], rot: [0, 0, bx < 0 ? 1.05 : -1.05], scale: [0.4, 1, 0.9] });
      }
      addPart(b.animGlow, new THREE.TorusGeometry(0.095, 0.012, 8, 16), '#FACC15', { pos: [0, 0.14, 0], rot: [Math.PI / 2, 0, 0], scale: [1.3, 0.75, 1] });
      break;
    }
    case '毛': {
      animMode = 'sway';
      animPivotPos = [0, 0.25, 0];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.038, 0.048, 0.24, 14), '#B91C1C', { pos: [0, 0.1, 0], rot: [0, 0, -0.35] });
      addPart(b.animGlossy, new THREE.CylinderGeometry(0.052, 0.048, 0.045, 14), '#D97706', { pos: [-0.04, -0.01, 0], rot: [0, 0, -0.35] });
      addPart(b.animGlow, new THREE.ConeGeometry(0.07, 0.22, 16), '#FEF9C3', { pos: [-0.09, -0.14, 0], rot: [0, 0, Math.PI - 0.35] });
      break;
    }

    // ================= 4. NHÀ CỬA, ĐỒ VẬT & ĐINH =================
    case '宀': {
      animMode = 'pendulum';
      // Mái ngói đất nung cong vút đỉnh búp sen + đèn lồng đung đưa
      for (const side of [-1, 1]) {
        addPart(b.matte, new THREE.BoxGeometry(0.24, 0.045, 0.3), '#C26D4A', { pos: [side * 0.11, 0.32, 0], rot: [0, 0, -side * 0.45] });
      }
      addPart(b.glossy, new THREE.SphereGeometry(0.045, 12, 10), '#F9A8D4', { pos: [0, 0.42, 0] });
      animPivotPos = [0, 0.32, 0];
      addPart(b.animGlow, new THREE.SphereGeometry(0.075, 14, 10), '#FEF08A', { pos: [0, -0.12, 0], scale: [0.9, 1.15, 0.9] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.05, 0.05, 0.018, 12), '#991B1B', { pos: [0, -0.04, 0] });
      break;
    }
    case '广': {
      animMode = 'sway';
      addPart(b.matte, new THREE.BoxGeometry(0.045, 0.38, 0.045), '#78350F', { pos: [-0.15, 0.19, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.045, 0.38, 0.045), '#78350F', { pos: [0.15, 0.19, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.4, 0.04, 0.24), '#B45309', { pos: [0, 0.39, 0], rot: [-0.22, 0, 0] });
      animPivotPos = [0, 0.34, 0.06];
      for (const sx of [-0.09, 0, 0.09]) {
        addPart(b.animMatte, new THREE.BoxGeometry(0.078, 0.15, 0.018), '#1D4ED8', { pos: [sx, -0.08, 0] });
      }
      break;
    }
    case '门': {
      animMode = 'sway';
      buildGateFrame(b.matte, b.glossy, 0.92, '#489F8B', '#B91C1C');
      animPivotPos = [-0.15, 0.2, 0];
      addPart(b.animMatte, new THREE.BoxGeometry(0.14, 0.32, 0.028), '#DC2626', { pos: [0.08, 0, 0.02], rot: [0, 0.45, 0] });
      addPart(b.animGlow, new THREE.SphereGeometry(0.06, 12, 10), '#FEF08A', { pos: [0.15, 0, -0.02] });
      break;
    }
    case '金': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.TorusGeometry(0.22, 0.055, 10, 20, Math.PI * 1.15), '#A8A29E', { pos: [0, 0.14, -0.02], rot: [0, 0, -0.25] });
      animPivotPos = [0, 0.08, 0.02];
      // Đĩnh vàng cổ
      for (const [gx, gy, gz, sc] of [
        [0, 0, 0, 1],
        [-0.08, 0.09, -0.02, 0.78],
      ]) {
        addPart(b.animGlossy, new THREE.CylinderGeometry(0.11 * sc, 0.065 * sc, 0.07 * sc, 12), '#F59E0B', { pos: [gx, gy, gz], scale: [1.35, 1, 0.75] });
        addPart(b.animGlow, new THREE.SphereGeometry(0.042 * sc, 10, 8), '#FDE047', { pos: [gx, gy + 0.04 * sc, gz] });
      }
      break;
    }
    case '衣': {
      animMode = 'sway';
      addPart(b.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.4, 10), '#78350F', { pos: [-0.16, 0.2, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.4, 10), '#78350F', { pos: [0.16, 0.2, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.02, 0.02, 0.42, 10), '#78350F', { pos: [0, 0.39, 0], rot: [0, 0, Math.PI / 2] });
      animPivotPos = [0, 0.38, 0];
      addPart(b.animMatte, new THREE.ConeGeometry(0.13, 0.26, 12), '#0EA5E9', { pos: [0, -0.15, 0], scale: [1.1, 1, 0.55] });
      addPart(b.animMatte, new THREE.BoxGeometry(0.32, 0.085, 0.05), '#0EA5E9', { pos: [0, -0.06, 0] });
      addPart(b.animGlossy, new THREE.BoxGeometry(0.04, 0.2, 0.06), '#FACC15', { pos: [0, -0.13, 0.02] });
      break;
    }
    case '食': {
      animMode = 'bob';
      addPart(b.glossy, new THREE.CylinderGeometry(0.16, 0.095, 0.13, 20), '#FFFDF9', { pos: [-0.05, 0.07, 0.03] });
      addPart(b.matte, new THREE.SphereGeometry(0.125, 16, 10), '#F8FAFC', { pos: [-0.05, 0.14, 0.03], scale: [1.0, 0.55, 1.0] });
      addPart(b.glossy, new THREE.CylinderGeometry(0.095, 0.11, 0.14, 16), '#E2E8F0', { pos: [0.14, 0.08, -0.04] });
      addPart(b.matte, new THREE.CylinderGeometry(0.01, 0.006, 0.28, 8), '#78350F', { pos: [0.06, 0.02, 0.16], rot: [0, 0.2, Math.PI / 2] });
      animPivotPos = [-0.05, 0.26, 0.03];
      addPart(b.animMatte, new THREE.SphereGeometry(0.04, 10, 8), '#F8FAFC', { pos: [0, 0, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.03, 10, 8), '#F8FAFC', { pos: [0.02, 0.07, 0] });
      break;
    }
    case '糸': {
      animMode = 'spinY';
      animPivotPos = [0, 0.2, 0];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 18), '#78350F', { pos: [0, -0.17, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 18), '#78350F', { pos: [0, 0.17, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.05, 0.05, 0.34, 12), '#92400E', { pos: [0, 0, 0] });
      for (const [ry, hex] of [
        [-0.12, '#EC4899'],
        [-0.06, '#38BDF8'],
        [0, '#22C55E'],
        [0.06, '#FACC15'],
        [0.12, '#EF4444'],
      ] as const) {
        addPart(b.animGlossy, new THREE.TorusGeometry(0.082, 0.026, 8, 18), hex, { pos: [0, ry, 0], rot: [Math.PI / 2, 0, 0] });
      }
      break;
    }
    case '车': {
      animMode = 'bob';
      animPivotPos = [0, 0, 0];
      addPart(b.animMatte, new THREE.BoxGeometry(0.24, 0.08, 0.18), '#92400E', { pos: [-0.02, 0.14, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.11, 0.11, 0.24, 14, 1, false, 0, Math.PI), '#F5E8CE', { pos: [-0.02, 0.19, 0], rot: [0, Math.PI / 2, 0] });
      addPart(b.animMatte, new THREE.BoxGeometry(0.22, 0.018, 0.02), '#78350F', { pos: [0.14, 0.11, -0.06], rot: [0, 0, -0.2] });
      addPart(b.animMatte, new THREE.BoxGeometry(0.22, 0.018, 0.02), '#78350F', { pos: [0.14, 0.11, 0.06], rot: [0, 0, -0.2] });
      for (const sz of [-0.11, 0.11]) {
        addPart(b.animGlossy, new THREE.TorusGeometry(0.095, 0.018, 8, 18), '#D97706', { pos: [-0.03, 0.1, sz] });
      }
      break;
    }
    case '刀': {
      animMode = 'sway';
      addPart(b.matte, new THREE.BoxGeometry(0.26, 0.03, 0.12), '#78350F', { pos: [0, 0.015, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8), '#78350F', { pos: [-0.08, 0.13, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8), '#78350F', { pos: [0.08, 0.13, 0] });
      animPivotPos = [0, 0.24, 0];
      addPart(b.animGlossy, new THREE.BoxGeometry(0.24, 0.07, 0.016), '#CBD5E1', { pos: [-0.04, 0, 0], rot: [0, 0, 0.55] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.028, 0.15, 10), '#991B1B', { pos: [0.1, 0.09, 0], rot: [0, 0, -1.0] });
      break;
    }
    case '贝': {
      animMode = 'sway';
      addPart(b.matte, new THREE.SphereGeometry(0.17, 16, 12), '#FBCFE8', { pos: [0, 0.09, 0], scale: [1.15, 0.35, 1.05] });
      addPart(b.glow, new THREE.SphereGeometry(0.068, 16, 14), '#FFFDF9', { pos: [0, 0.13, 0.02] });
      animPivotPos = [0, 0.11, -0.14];
      addPart(b.animMatte, new THREE.SphereGeometry(0.17, 16, 12), '#F9A8D4', { pos: [0, 0.12, 0.12], rot: [-0.85, 0, 0], scale: [1.15, 0.32, 1.05] });
      break;
    }
    case '丁': {
      animMode = 'pendulum';
      addPart(b.glossy, new THREE.CylinderGeometry(0.12, 0.14, 0.036, 16), '#78350F', { pos: [0, 0.02, 0] });
      addPart(b.glossy, new THREE.CylinderGeometry(0.024, 0.032, 0.4, 12), '#C08A38', { pos: [0.04, 0.22, 0] });
      addPart(b.glossy, new THREE.BoxGeometry(0.36, 0.038, 0.042), '#C08A38', { pos: [0, 0.41, 0] });
      animPivotPos = [-0.13, 0.39, 0];
      addPart(b.animGlossy, new THREE.TorusGeometry(0.026, 0.008, 6, 12), '#D97706', { pos: [0, -0.04, 0] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.028, 0.15, 10), '#DC2626', { pos: [0, -0.14, 0] });
      break;
    }

    // ================= 5. HÀNH ĐỘNG & DI CHUYỂN =================
    case '言': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.BoxGeometry(0.3, 0.08, 0.18), '#92400E', { pos: [0, 0.08, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.28, 0.03, 0.22), '#F5E1A4', { pos: [0, 0.16, 0], rot: [0.42, 0, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.032, 0.032, 0.26, 10), '#78350F', { pos: [-0.15, 0.16, 0], rot: [0.42, 0, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.032, 0.032, 0.26, 10), '#78350F', { pos: [0.15, 0.16, 0], rot: [0.42, 0, 0] });
      animPivotPos = [0, 0.2, 0];
      addPart(b.animGlow, new THREE.TorusGeometry(0.24, 0.01, 6, 20, Math.PI * 0.6), '#FBBF24', { pos: [0.02, 0, 0], rot: [Math.PI / 2, 0, -0.9] });
      addPart(b.animGlow, new THREE.TorusGeometry(0.24, 0.01, 6, 20, Math.PI * 0.6), '#FBBF24', { pos: [-0.02, 0, 0], rot: [Math.PI / 2, 0, Math.PI - 0.9] });
      break;
    }
    case '辵': {
      animMode = 'bob';
      addPart(b.matte, new THREE.TorusGeometry(0.14, 0.055, 8, 16, Math.PI), '#E2C07D', { pos: [0, 0.05, -0.05], rot: [Math.PI / 2, 0, 0] });
      addPart(b.matte, new THREE.TorusGeometry(0.14, 0.055, 8, 16, Math.PI), '#E2C07D', { pos: [0, 0.05, 0.05], rot: [Math.PI / 2, 0, Math.PI] });
      animPivotPos = [0, 0.11, 0];
      addPart(b.animMatte, new THREE.SphereGeometry(0.065, 12, 8), '#9E5A2B', { pos: [0, 0, 0], scale: [1.55, 0.55, 0.72] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.04, 0.04, 0.08, 10, 1, false, 0, Math.PI), '#EAB308', { pos: [0, 0.02, 0], rot: [0, Math.PI / 2, 0] });
      break;
    }
    case '走': {
      animMode = 'bob';
      addPart(b.matte, new THREE.CylinderGeometry(0.2, 0.22, 0.06, 18), '#4ADE80', { pos: [0, 0.03, 0] });
      animPivotPos = [0, 0.06, 0];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.075, 0.095, 0.16, 12), '#F97316', { pos: [0, 0.16, 0] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.095, 16, 12), '#FDE2C4', { pos: [0, 0.31, 0.01] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.095, 14, 10), '#451A03', { pos: [0, 0.33, -0.02] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.022, 0.14, 8), '#FDE2C4', { pos: [-0.12, 0.23, 0.02], rot: [0, 0, 1.0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.022, 0.14, 8), '#FDE2C4', { pos: [0.12, 0.23, -0.02], rot: [0, 0, -1.0] });
      break;
    }
    case '彳': {
      animMode = 'bob';
      addPart(b.matte, new THREE.CylinderGeometry(0.2, 0.22, 0.06, 18), '#D6B88E', { pos: [0, 0.03, 0] });
      for (const [cx, cz] of [
        [-0.08, 0.07],
        [0.08, -0.07],
        [-0.06, -0.08],
        [0.09, 0.06],
      ]) {
        addPart(b.matte, new THREE.CylinderGeometry(0.055, 0.06, 0.02, 8), '#BA9466', { pos: [cx, 0.068, cz] });
      }
      animPivotPos = [0, 0.08, 0];
      addPart(b.animGlow, new THREE.SphereGeometry(0.042, 10, 8), '#FEF08A', { pos: [-0.05, 0, 0.04], scale: [0.8, 0.35, 1.5] });
      addPart(b.animGlow, new THREE.SphereGeometry(0.042, 10, 8), '#FEF08A', { pos: [0.05, 0, -0.04], scale: [0.8, 0.35, 1.5] });
      break;
    }
    case '力': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.SphereGeometry(0.2, 16, 12), '#D97706', { pos: [0, 0.07, 0], scale: [1.15, 0.55, 1.1] });
      addPart(b.glossy, new THREE.ConeGeometry(0.07, 0.16, 4), '#94A3B8', { pos: [-0.02, 0.14, 0], rot: [Math.PI + 0.35, 0, 0] });
      addPart(b.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8), '#78350F', { pos: [0.06, 0.28, -0.04], rot: [-0.4, 0, -0.35] });
      animPivotPos = [0, 0.18, 0];
      addPart(b.animGlow, new THREE.TorusGeometry(0.18, 0.012, 8, 22), '#F59E0B', { pos: [0, 0, 0] });
      break;
    }
    case '攴': {
      animMode = 'pendulum';
      animPivotPos = [-0.08, 0.08, 0];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.018, 0.022, 0.38, 10), '#7C2D12', { pos: [0.08, 0.16, 0], rot: [0, 0, -0.45] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.028, 0.13, 8), '#DC2626', { pos: [0.16, 0.22, 0] });
      addPart(b.animGlow, new THREE.SphereGeometry(0.032, 10, 8), '#FEF08A', { pos: [0, 0, 0] });
      break;
    }
    case '见': {
      animMode = 'sway';
      addPart(b.matte, new THREE.SphereGeometry(0.045, 10, 8), '#EC4899', { pos: [0.06, 0.05, 0.1] });
      addPart(b.glossy, new THREE.SphereGeometry(0.075, 14, 12), '#D1FAE5', { pos: [0.02, 0.12, -0.04] });
      addPart(b.glossy, new THREE.SphereGeometry(0.075, 14, 12), '#D1FAE5', { pos: [0.14, 0.12, -0.04] });
      addPart(b.matte, new THREE.SphereGeometry(0.036, 10, 8), '#065F46', { pos: [0.02, 0.12, 0.025] });
      addPart(b.matte, new THREE.SphereGeometry(0.036, 10, 8), '#065F46', { pos: [0.14, 0.12, 0.025] });
      animPivotPos = [-0.08, 0.26, 0.02];
      addPart(b.animGlossy, new THREE.TorusGeometry(0.1, 0.02, 8, 20), '#B45309', { pos: [0, 0, 0], rot: [0.3, 0.3, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.018, 0.022, 0.18, 8), '#78350F', { pos: [-0.08, -0.14, 0.02], rot: [0, 0, 0.55] });
      break;
    }
    case '又': {
      animMode = 'orbit';
      for (const side of [-1, 1]) {
        addPart(b.matte, new THREE.BoxGeometry(0.18, 0.1, 0.09), side < 0 ? '#FDE2C4' : '#D99B66', {
          pos: [side * 0.08, 0.12, 0],
          rot: [0, 0, side * 0.25],
        });
      }
      animPivotPos = [0, 0.28, 0];
      addPart(b.animGlow, new THREE.TorusGeometry(0.085, 0.024, 10, 20), '#F59E0B', { pos: [0, 0, 0], rot: [0.4, 0, 0] });
      break;
    }
    case '疒': {
      animMode = 'bob';
      // Giường gỗ êm ái + tách trà thảo mộc
      addPart(b.matte, new THREE.BoxGeometry(0.32, 0.08, 0.22), '#92400E', { pos: [-0.03, 0.08, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.04, 0.18, 0.24), '#78350F', { pos: [-0.18, 0.14, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.24, 0.055, 0.2), '#6EE7B7', { pos: [-0.01, 0.14, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.07, 0.045, 0.14), '#FFFDF9', { pos: [-0.13, 0.15, 0] });
      addPart(b.glossy, new THREE.CylinderGeometry(0.042, 0.032, 0.05, 12), '#F5E8CE', { pos: [0.16, 0.05, 0.08] });
      animPivotPos = [0.16, 0.12, 0.08];
      addPart(b.animMatte, new THREE.SphereGeometry(0.028, 8, 6), '#F8FAFC', { pos: [0, 0, 0] });
      break;
    }
    case '示': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.BoxGeometry(0.34, 0.045, 0.2), '#92400E', { pos: [0, 0.14, 0] });
      for (const [lx, lz] of [
        [-0.13, -0.07],
        [0.13, -0.07],
        [-0.13, 0.07],
        [0.13, 0.07],
      ]) {
        addPart(b.matte, new THREE.BoxGeometry(0.03, 0.14, 0.03), '#78350F', { pos: [lx, 0.07, lz] });
      }
      addPart(b.glossy, new THREE.CylinderGeometry(0.08, 0.06, 0.025, 14), '#F8FAFC', { pos: [0, 0.17, 0] });
      addPart(b.glossy, new THREE.SphereGeometry(0.035, 10, 8), '#EF4444', { pos: [-0.02, 0.2, 0.02] });
      addPart(b.glossy, new THREE.SphereGeometry(0.035, 10, 8), '#F59E0B', { pos: [0.03, 0.2, -0.01] });
      animPivotPos = [0, 0.29, 0];
      addPart(b.animGlow, new THREE.OctahedronGeometry(0.045, 0), '#FEF08A', { pos: [-0.08, 0, 0] });
      addPart(b.animGlow, new THREE.OctahedronGeometry(0.045, 0), '#FEF08A', { pos: [0.08, 0.02, 0] });
      break;
    }

    // ================= 6. BIỂU TƯỢNG & ĐỊA HÌNH =================
    case '田': {
      animMode = 'bob';
      addPart(b.matte, new THREE.BoxGeometry(0.36, 0.06, 0.36), '#78350F', { pos: [0, 0.03, 0] });
      addPart(b.matte, new THREE.BoxGeometry(0.13, 0.035, 0.13), '#F59E0B', { pos: [-0.085, 0.075, -0.085] });
      addPart(b.matte, new THREE.BoxGeometry(0.13, 0.035, 0.13), '#22C55E', { pos: [0.085, 0.075, -0.085] });
      addPart(b.matte, new THREE.BoxGeometry(0.13, 0.035, 0.13), '#84CC16', { pos: [-0.085, 0.075, 0.085] });
      addPart(b.glossy, new THREE.BoxGeometry(0.13, 0.032, 0.13), '#38BDF8', { pos: [0.085, 0.072, 0.085] });
      animPivotPos = [0, 0.12, 0];
      for (const [rx, rz] of [
        [-0.09, -0.09],
        [0.09, -0.09],
        [-0.09, 0.09],
      ]) {
        addPart(b.animMatte, new THREE.ConeGeometry(0.025, 0.08, 6), rx < 0 && rz < 0 ? '#FACC15' : '#4ADE80', { pos: [rx, 0, rz] });
      }
      break;
    }
    case '囗': {
      animMode = 'bob';
      for (const [wx, wz, sx, sz] of [
        [0, -0.17, 0.38, 0.04],
        [0, 0.17, 0.38, 0.04],
        [-0.17, 0, 0.04, 0.38],
        [0.17, 0, 0.04, 0.38],
      ]) {
        addPart(b.matte, new THREE.BoxGeometry(sx, 0.12, sz), '#D97757', { pos: [wx, 0.06, wz] });
      }
      for (const [tx, tz] of [
        [-0.17, -0.17],
        [0.17, -0.17],
        [-0.17, 0.17],
        [0.17, 0.17],
      ]) {
        addPart(b.matte, new THREE.BoxGeometry(0.07, 0.18, 0.07), '#C26D4A', { pos: [tx, 0.09, tz] });
        addPart(b.matte, new THREE.ConeGeometry(0.06, 0.06, 4), '#7C2D12', { pos: [tx, 0.21, tz], rot: [0, Math.PI / 4, 0] });
      }
      addPart(b.glossy, new THREE.BoxGeometry(0.28, 0.03, 0.28), '#5EEAD4', { pos: [0, 0.02, 0] });
      animPivotPos = [0, 0.06, 0];
      buildMiniLotusCrown(b.animGlossy, 0, 0, 0, 0.75, '#F9A8D4');
      break;
    }
    case '大': {
      animMode = 'bob';
      animPivotPos = [0, 0, 0];
      addPart(b.animMatte, new THREE.CylinderGeometry(0.034, 0.03, 0.14, 10), '#1E293B', { pos: [-0.07, 0.07, 0], rot: [0, 0, -0.24] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.034, 0.03, 0.14, 10), '#1E293B', { pos: [0.07, 0.07, 0], rot: [0, 0, 0.24] });
      addPart(b.animMatte, new THREE.ConeGeometry(0.12, 0.2, 14), '#60A5FA', { pos: [0, 0.2, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.022, 0.16, 8), '#60A5FA', { pos: [-0.15, 0.26, 0], rot: [0, 0, 1.1] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.024, 0.022, 0.16, 8), '#60A5FA', { pos: [0.15, 0.26, 0], rot: [0, 0, -1.1] });
      addPart(b.animMatte, new THREE.SphereGeometry(0.1, 16, 12), '#FDE2C4', { pos: [0, 0.36, 0] });
      addPart(b.animMatte, new THREE.CylinderGeometry(0.07, 0.085, 0.09, 12), '#78350F', { pos: [0, 0.44, 0] });
      break;
    }
    case '小': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.CylinderGeometry(0.19, 0.19, 0.025, 16), '#65A30D', { pos: [0, 0.04, 0], scale: [1.3, 1, 0.85] });
      animPivotPos = [0, 0.09, 0];
      for (const [gx, gz, hex] of [
        [-0.07, 0.02, '#F9A8D4'],
        [0.06, 0.04, '#FDE047'],
        [0, -0.05, '#FBCFE8'],
      ] as const) {
        addPart(b.animGlossy, new THREE.DodecahedronGeometry(0.055, 0), hex, { pos: [gx, 0, gz] });
      }
      break;
    }
    case '玉': {
      animMode = 'sway';
      animPivotPos = [0, 0.18, 0];
      for (let i = 0; i < 3; i += 1) {
        addPart(b.animGlossy, new THREE.TorusGeometry(0.085, 0.032, 10, 20), '#6EE7B7', {
          pos: [-0.08 + i * 0.08, 0.02 - i * 0.02, -0.02 + i * 0.02],
          rot: [0.35, -0.4, 0],
        });
      }
      addPart(b.animGlow, new THREE.TorusGeometry(0.09, 0.01, 6, 16), '#F59E0B', { pos: [0.08, 0.08, 0], rot: [0.4, 0.3, 0] });
      addPart(b.animGlow, new THREE.OctahedronGeometry(0.03, 0), '#FEF9C3', { pos: [-0.14, -0.08, 0.08] });
      break;
    }
    case '白': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.CylinderGeometry(0.14, 0.16, 0.04, 16), '#E2E8F0', { pos: [0, 0.02, 0] });
      addPart(b.glossy, new THREE.SphereGeometry(0.16, 22, 18), '#FFFDF9', { pos: [0, 0.2, 0] });
      animPivotPos = [0, 0.22, 0];
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        addPart(b.animGlow, new THREE.ConeGeometry(0.02, 0.12, 6), '#FEF08A', {
          pos: [Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0],
          rot: [0, 0, a - Math.PI / 2],
        });
      }
      break;
    }
    case '穴': {
      animMode = 'sway';
      addPart(b.matte, new THREE.TorusGeometry(0.18, 0.065, 10, 18, Math.PI), '#78716C', { pos: [0, 0.12, 0] });
      addPart(b.matte, new THREE.TorusGeometry(0.16, 0.04, 8, 14, Math.PI * 0.7), '#4D7C0F', { pos: [0, 0.15, 0.02], rot: [0, 0, 0.45] });
      animPivotPos = [0, 0.18, 0];
      addPart(b.animGlossy, new THREE.TorusGeometry(0.11, 0.014, 6, 16, Math.PI * 1.15), '#5EEAD4', { pos: [0, 0, 0.05], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case '冫': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.SphereGeometry(0.2, 14, 10), '#F8FAFC', { pos: [0, 0.04, 0], scale: [1.15, 0.35, 1.05] });
      animPivotPos = [0, 0.08, 0];
      addPart(b.animGlossy, new THREE.ConeGeometry(0.075, 0.34, 6), '#BAE6FD', { pos: [-0.07, 0.16, 0], rot: [0, 0, 0.08] });
      addPart(b.animGlossy, new THREE.ConeGeometry(0.058, 0.24, 6), '#7DD3FC', { pos: [0.08, 0.11, 0.02], rot: [0, 0, -0.14] });
      break;
    }
    case '阜': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.SphereGeometry(0.21, 16, 12), '#65A30D', { pos: [0, 0.1, 0], scale: [1.1, 0.85, 1.0] });
      for (let i = 0; i < 4; i += 1) {
        addPart(b.matte, new THREE.BoxGeometry(0.12, 0.032, 0.06), '#D6D3D1', { pos: [0, 0.04 + i * 0.045, 0.14 - i * 0.055] });
      }
      animPivotPos = [0, 0.32, -0.06];
      addPart(b.animGlow, new THREE.SphereGeometry(0.085, 14, 12), '#FDE047', { pos: [0, 0, 0] });
      break;
    }
    case '邑': {
      animMode = 'pulse';
      addPart(b.matte, new THREE.BoxGeometry(0.36, 0.05, 0.28), '#B45309', { pos: [0, 0.025, 0] });
      for (const [hx, hz, sc] of [
        [-0.08, -0.04, 0.85],
        [0.08, -0.02, 0.78],
        [0, 0.06, 0.72],
      ]) {
        addPart(b.matte, new THREE.BoxGeometry(0.14 * sc, 0.12 * sc, 0.12 * sc), '#FDE6C4', { pos: [hx, 0.05 + 0.06 * sc, hz] });
        addPart(b.matte, new THREE.ConeGeometry(0.11 * sc, 0.08 * sc, 4), '#78350F', { pos: [hx, 0.05 + 0.15 * sc, hz], rot: [0, Math.PI / 4, 0] });
      }
      animPivotPos = [0, 0.08, 0.13];
      addPart(b.animGlow, new THREE.SphereGeometry(0.028, 8, 8), '#FBBF24', { pos: [-0.09, 0, 0] });
      addPart(b.animGlow, new THREE.SphereGeometry(0.028, 8, 8), '#FBBF24', { pos: [0.09, 0, 0] });
      break;
    }
    default: {
      animMode = 'spinY';
      animPivotPos = [0, 0.24, 0];
      addPart(b.animGlossy, new THREE.OctahedronGeometry(0.16, 0), '#10B981', { pos: [0, 0, 0] });
      break;
    }
  }

  const root = new THREE.Group();

  const staticGroup = new THREE.Group();
  if (b.matte.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.matte), getMatteMaterial());
    m.castShadow = true;
    m.receiveShadow = true;
    staticGroup.add(m);
    for (const g of b.matte) g.dispose();
  }
  if (b.glossy.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.glossy), getGlossyMaterial());
    m.castShadow = true;
    staticGroup.add(m);
    for (const g of b.glossy) g.dispose();
  }
  if (b.glow.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.glow), getGlowMaterial());
    staticGroup.add(m);
    for (const g of b.glow) g.dispose();
  }
  root.add(staticGroup);

  const animPivot = new THREE.Group();
  animPivot.position.set(animPivotPos[0], animPivotPos[1], animPivotPos[2]);
  if (b.animMatte.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.animMatte), getMatteMaterial());
    m.castShadow = true;
    animPivot.add(m);
    for (const g of b.animMatte) g.dispose();
  }
  if (b.animGlossy.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.animGlossy), getGlossyMaterial());
    m.castShadow = true;
    animPivot.add(m);
    for (const g of b.animGlossy) g.dispose();
  }
  if (b.animGlow.length > 0) {
    const m = new THREE.Mesh(mergeColoredGeometries(b.animGlow), getGlowMaterial());
    animPivot.add(m);
    for (const g of b.animGlow) g.dispose();
  }
  root.add(animPivot);

  const baseY = animPivotPos[1];
  root.userData.animateRadical = (t: number) => {
    switch (animMode) {
      case 'bob':
        animPivot.position.y = baseY + Math.sin(t * 3.1) * 0.025;
        break;
      case 'spinY':
        animPivot.rotation.y = t * 0.9;
        break;
      case 'spinZ':
        animPivot.rotation.z = t * 0.45;
        break;
      case 'sway':
        animPivot.rotation.z = Math.sin(t * 2.4) * 0.1;
        break;
      case 'pendulum':
        animPivot.rotation.z = Math.sin(t * 2.8) * 0.14;
        break;
      case 'rain':
        animPivot.position.y = baseY - ((t * 0.18) % 0.09);
        break;
      case 'pulse':
        animPivot.scale.setScalar(1 + Math.sin(t * 3.6) * 0.07);
        break;
      case 'orbit':
        animPivot.rotation.y = t * 1.2;
        animPivot.position.y = baseY + Math.sin(t * 2.6) * 0.018;
        break;
    }
  };

  return root;
}
