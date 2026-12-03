import { RADICALS_60 } from './radicals60';
import type { RadicalItem, RadicalPosition, RadicalWorldId } from './types';

/** Canonical Kangxi numbers (1..214) for the 60 core pictograph radicals */
export const CORE_60_KANGXI_NUMBER: Record<string, number> = {
  ren: 9,
  nv: 38,
  zi: 39,
  kou: 30,
  mu_eye: 109,
  er: 128,
  shou: 64,
  zu: 157,
  xin: 61,
  rou: 130,
  ri: 72,
  yue: 74,
  shui: 85,
  huo: 86,
  mu_wood: 75,
  cao: 140,
  shan: 46,
  tu: 32,
  shi_stone: 112,
  yu_rain: 173,
  quan: 94,
  ma: 187,
  niu: 93,
  yang: 123,
  yu_fish: 195,
  niao: 196,
  chong: 142,
  he: 115,
  mi: 119,
  zhu: 118,
  mian: 40,
  guang: 53,
  men: 169,
  jin: 167,
  yi: 145,
  shi_food: 184,
  si: 120,
  che: 159,
  dao: 18,
  bei: 154,
  yan: 149,
  chuo: 162,
  zou: 156,
  chi: 60,
  li: 19,
  pu: 66,
  jian: 147,
  you: 29,
  bing: 104,
  shi_spirit: 113,
  tian: 102,
  wei: 31,
  da: 37,
  xiao: 42,
  yu_jade: 96,
  bai: 106,
  xue: 116,
  bing_ice: 15,
  fu_left: 170,
  yi_right: 163,
};

/**
 * Compact tuple for the remaining 141 Simplified principal radicals (GF 0011-2009):
 * [sortHint, id, char, variants, pinyin, sinoVi, meaningVi, meaningEn, world, strokes,
 *  posKey, sampleChar, samplePinyin, sampleVi, sampleEn, exWord, exPinyin, exVi, exEn, writeChar?]
 */
type CompactRadicalTuple = [
  number,
  string,
  string,
  string[],
  string,
  string,
  string,
  string,
  RadicalWorldId,
  number,
  RadicalPosition,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string?,
];

const WORLD_PALETTE: Record<RadicalWorldId, string[]> = {
  people: ['#E11D48', '#DB2777', '#F43F5E', '#BE123C'],
  nature: ['#0284C7', '#16A34A', '#0D9488', '#D97706'],
  animals: ['#B45309', '#D97706', '#059669', '#0891B2'],
  home: ['#4F46E5', '#6366F1', '#7C3AED', '#9333EA'],
  actions: ['#DC2626', '#EA580C', '#0891B2', '#4F46E5'],
  symbols: ['#0F766E', '#475569', '#CA8A04', '#7C3AED'],
};

const EXTENDED_141_TUPLES: CompactRadicalTuple[] = [
  // 1 nét (GF 0011-2009: 一 丨 丿 丶 乙/乛 — bỏ 亅)
  [1, 'yi_one', '一', [], 'yī', 'Nhất', 'Số một, vạch ngang', 'One, ground line', 'symbols', 1, 'top', '天', 'tiān', 'Trời', 'Sky', '一下', 'yíxià', 'Một chút', 'A bit'],
  [2, 'gun', '丨', [], 'gǔn', 'Cổn', 'Nét sổ thẳng', 'Vertical line', 'symbols', 1, 'left', '中', 'zhōng', 'Ở giữa', 'Center', '中间', 'zhōngjiān', 'Ở giữa', 'Middle', '中'],
  [3, 'zhu_dot', '丶', [], 'zhǔ', 'Chủ', 'Nét chấm nhỏ', 'Dot mark', 'symbols', 1, 'top', '主', 'zhǔ', 'Chủ nhân', 'Host / main', '主要', 'zhǔyào', 'Chủ yếu', 'Main', '主'],
  [4, 'pie', '丿', [], 'piě', 'Phiệt', 'Nét phẩy, chéo', 'Slant stroke', 'symbols', 1, 'top', '么', 'me', 'Gì / Hậu tố', 'Particle', '什么', 'shénme', 'Cái gì', 'What', '么'],
  [5, 'yi_bend', '乙', ['乛', '乚'], 'yǐ', 'Ất', 'Cong mềm, thiên can hai', 'Hook bend / second', 'symbols', 1, 'bottom', '也', 'yě', 'Cũng', 'Also', '九', 'jiǔ', 'Số chín', 'Nine'],

  // 2 nét (bỏ 二, 入, 匸; thêm 廴 từ 3->2 nét Giản thể)
  [8, 'tou_lid', '亠', [], 'tóu', 'Đầu', 'Chóp đầu, nắp đậy', 'Lid / top cover', 'home', 2, 'top', '京', 'jīng', 'Kinh đô', 'Capital', '北京', 'Běijīng', 'Bắc Kinh', 'Beijing', '京'],
  [10, 'er_legs', '儿', [], 'ér', 'Nhi', 'Đôi chân, trẻ nhỏ', 'Legs / child', 'people', 2, 'bottom', '兄', 'xiōng', 'Anh trai', 'Elder brother', '儿子', 'érzi', 'Con trai', 'Son'],
  [12, 'ba', '八', ['丷'], 'bā', 'Bát', 'Số tám, chia đôi', 'Eight / divide', 'symbols', 2, 'top', '分', 'fēn', 'Chia ra', 'Divide', '八点', 'bā diǎn', '8 giờ', '8 o’clock'],
  [13, 'jiong', '冂', [], 'jiōng', 'Quynh', 'Khung vây, ba mặt', 'Wide border', 'home', 2, 'enclosure', '内', 'nèi', 'Bên trong', 'Inside', '河内', 'Hénèi', 'Hà Nội', 'Hanoi', '内'],
  [14, 'mi_cover', '冖', [], 'mì', 'Mịch', 'Khăn trùm, che phủ', 'Cloth cover', 'home', 2, 'top', '写', 'xiě', 'Viết chữ', 'Write', '写真', 'xiězhēn', 'Ảnh chụp', 'Portrait', '写'],
  [16, 'ji_table', '几', [], 'jǐ', 'Kỷ', 'Cái bàn thấp, mấy', 'Small table / how many', 'home', 2, 'bottom', '风', 'fēng', 'Gió', 'Wind', '几个', 'jǐ gè', 'Mấy cái', 'How many'],
  [17, 'kan_box', '凵', [], 'kǎn', 'Khảm', 'Hố mở, cái khay', 'Open box / pit', 'home', 2, 'bottom', '画', 'huà', 'Vẽ tranh', 'Paint / picture', '画画', 'huàhuà', 'Vẽ tranh', 'Draw', '画'],
  [20, 'bao', '勹', [], 'bāo', 'Bao', 'Ôm bọc lại', 'Wrap / embrace', 'actions', 2, 'enclosure', '句', 'jù', 'Câu văn', 'Sentence', '包子', 'bāozi', 'Bánh bao', 'Steamed bun', '包'],
  [21, 'bi_spoon', '匕', [], 'bǐ', 'Chủy', 'Cái thìa, dao găm', 'Spoon / ladle', 'home', 2, 'right', '北', 'běi', 'Hướng Bắc', 'North', '北京', 'Běijīng', 'Bắc Kinh', 'Beijing', '北'],
  [22, 'fang_box', '匚', ['匸'], 'fāng', 'Phương', 'Hòm vuông, mở phải', 'Right-open box', 'home', 2, 'enclosure', '医', 'yī', 'Y học, bác sĩ', 'Medicine / doctor', '医生', 'yīshēng', 'Bác sĩ', 'Doctor', '医'],
  [24, 'shi_ten', '十', [], 'shí', 'Thập', 'Số mười, ngã tư', 'Ten / cross', 'symbols', 2, 'bottom', '早', 'zǎo', 'Sáng sớm', 'Morning', '十点', 'shí diǎn', '10 giờ', '10 o’clock'],
  [25, 'bu_divine', '卜', ['⺊'], 'bǔ', 'Bốc', 'Bói toán, que bói', 'Divination', 'symbols', 2, 'top', '占', 'zhàn', 'Chiếm giữ', 'Occupy', '萝卜', 'luóbo', 'Củ cải', 'Radish', '占'],
  [26, 'jie_seal', '卩', ['㔾'], 'jié', 'Tiết', 'Con dấu, người quỳ', 'Seal / kneeling', 'symbols', 2, 'right', '却', 'què', 'Nhưng mà', 'Yet / but', '危险', 'wēixiǎn', 'Nguy hiểm', 'Danger', '即'],
  [27, 'han_cliff', '厂', [], 'hǎn', 'Hán', 'Vách đá, nhà xưởng', 'Cliff / factory', 'nature', 2, 'enclosure', '厅', 'tīng', 'Phòng sảnh', 'Hall', '工厂', 'gōngchǎng', 'Nhà máy', 'Factory'],
  [28, 'si_private', '厶', [], 'sī', 'Tư', 'Riêng tư, kén tằm', 'Private / cocoon', 'symbols', 2, 'bottom', '去', 'qù', 'Đi', 'Go', '怎么', 'zěnme', 'Thế nào', 'How', '去'],
  [54, 'yin_stride', '廴', [], 'yǐn', 'Dẫn', 'Bước đi dài', 'Long stride', 'actions', 2, 'enclosure', '建', 'jiàn', 'Xây dựng', 'Build', '建议', 'jiànyì', 'Góp ý', 'Suggest', '建'],

  // 3 nét (bỏ 士, 夊; thêm 丬)
  [34, 'zhi_go', '夂', [], 'zhǐ', 'Truy', 'Bước sau, theo sau', 'Follow slowly', 'actions', 3, 'top', '处', 'chù', 'Nơi chốn', 'Place', '冬', 'dōng', 'Mùa đông', 'Winter', '冬'],
  [36, 'xi_evening', '夕', [], 'xī', 'Tịch', 'Chiều tối, trăng non', 'Evening / dusk', 'nature', 3, 'top', '多', 'duō', 'Nhiều', 'Many', '多少', 'duōshao', 'Bao nhiêu', 'How much'],
  [41, 'cun', '寸', [], 'cùn', 'Thốn', 'Tấc thước, bàn tay', 'Inch / measure', 'actions', 3, 'right', '对', 'duì', 'Đúng, đối với', 'Correct', '对不起', 'duìbuqǐ', 'Xin lỗi', 'Sorry'],
  [43, 'you_lame', '尢', [], 'yóu', 'Uông', 'Chân cong, khác thường', 'Bent leg', 'people', 3, 'enclosure', '就', 'jiù', 'Liền, ngay', 'Right away', '就', 'jiù', 'Thì / Ngay', 'Then', '就'],
  [44, 'shi_body', '尸', [], 'shī', 'Thi', 'Thân thể, mái che', 'Body / shelter', 'people', 3, 'enclosure', '居', 'jū', 'Cư trú', 'Reside', '邻居', 'línjū', 'Hàng xóm', 'Neighbor', '居'],
  [45, 'che_sprout', '屮', [], 'chè', 'Triệt', 'Mầm non, chồi cây', 'Tiny sprout', 'nature', 3, 'top', '草', 'cǎo', 'Cỏ', 'Grass', '出', 'chū', 'Đi ra', 'Go out', '出'],
  [47, 'chuan', '巛', ['川'], 'chuān', 'Xuyên', 'Dòng sông, suối chảy', 'Rivers / stream', 'nature', 3, 'left', '州', 'zhōu', 'Châu, bang', 'Prefecture', '四川', 'Sìchuān', 'Tứ Xuyên', 'Sichuan', '川'],
  [48, 'gong', '工', [], 'gōng', 'Công', 'Thợ thủ công, công việc', 'Work / craft', 'actions', 3, 'left', '左', 'zuǒ', 'Bên trái', 'Left', '工作', 'gōngzuò', 'Công việc', 'Work'],
  [49, 'ji_self', '己', [], 'jǐ', 'Kỷ', 'Bản thân, tự mình', 'Self', 'people', 3, 'right', '记', 'jì', 'Ghi nhớ', 'Remember', '自己', 'zìjǐ', 'Bản thân', 'Self'],
  [50, 'jin_cloth', '巾', [], 'jīn', 'Cân', 'Khăn vải, tấm khăn', 'Towel / cloth', 'home', 3, 'left', '师', 'shī', 'Thầy giáo', 'Teacher', '毛巾', 'máojīn', 'Khăn mặt', 'Towel'],
  [51, 'gan', '干', [], 'gān', 'Can', 'Khô ráo, khiên che', 'Dry / shield', 'symbols', 3, 'right', '平', 'píng', 'Bằng phẳng', 'Flat', '干净', 'gānjìng', 'Sạch sẽ', 'Clean'],
  [52, 'yao_tiny', '幺', [], 'yāo', 'Yêu', 'Sợi tơ nhỏ, bé xíu', 'Tiny thread', 'symbols', 3, 'left', '幼', 'yòu', 'Ấu thơ', 'Young', '幼儿园', 'yòu’éryuán', 'Trường mẫu giáo', 'Kindergarten', '幼'],
  [55, 'gong_hands', '廾', [], 'gǒng', 'Củng', 'Hai tay, chắp nâng', 'Two hands', 'actions', 3, 'bottom', '弄', 'nòng', 'Làm, nghịch', 'Handle', '开', 'kāi', 'Mở ra', 'Open', '开'],
  [56, 'yi_dart', '弋', [], 'yì', 'Dặc', 'Mũi tên, buộc dây', 'Arrow with cord', 'actions', 3, 'enclosure', '式', 'shì', 'Kiểu thức', 'Style', '正式', 'zhèngshì', 'Chính thức', 'Formal', '式'],
  [57, 'gong_bow', '弓', [], 'gōng', 'Cung', 'Cây cung, bắn tên', 'Archery bow', 'actions', 3, 'left', '张', 'zhāng', 'Căng, tờ', 'Stretch / sheet', '弟', 'dì', 'Em trai', 'Younger brother'],
  [58, 'ji_pighead', '彐', ['彑'], 'jì', 'Kệ', 'Đầu nhím, bàn tay', 'Snout / brush hand', 'symbols', 3, 'bottom', '雪', 'xuě', 'Tuyết rơi', 'Snow', '当', 'dāng', 'Đảm đương', 'Act as', '雪'],
  [59, 'shan_hair', '彡', [], 'shān', 'Sam', 'Lông mịn, nét trang trí', 'Bristles / ornament', 'symbols', 3, 'right', '彩', 'cǎi', 'Sắc màu', 'Colorful', '电影', 'diànyǐng', 'Phim ảnh', 'Movie', '影'],
  [90, 'pan_bed', '丬', ['爿'], 'pán', 'Tường', 'Tấm ván, gỗ xẻ trái', 'Split wood', 'home', 3, 'left', '壮', 'zhuàng', 'Khỏe mạnh', 'Strong', '床', 'chuáng', 'Cái giường', 'Bed', '壮'],

  // 4 nét (bỏ 曰, 爻; giản thể hóa 瓦, 韦, 长, 风 = 4 nét)
  [62, 'ge_spear', '戈', [], 'gē', 'Qua', 'Cây giáo, chiến đấu', 'Halberd / spear', 'actions', 4, 'right', '我', 'wǒ', 'Tôi', 'I / me', '我', 'wǒ', 'Tôi / Tớ', 'I / me', '我'],
  [63, 'hu_door', '户', [], 'hù', 'Hộ', 'Cánh cửa đơn, hộ nhà', 'Single door / household', 'home', 4, 'enclosure', '房', 'fáng', 'Căn phòng', 'Room', '窗户', 'chuānghu', 'Cửa sổ', 'Window'],
  [65, 'zhi_branch', '支', [], 'zhī', 'Chi', 'Nhánh tre, chống đỡ', 'Branch / support', 'actions', 4, 'left', '技', 'jì', 'Kỹ năng', 'Skill', '支持', 'zhīchí', 'Ủng hộ', 'Support'],
  [67, 'wen', '文', [], 'wén', 'Văn', 'Hoa văn, chữ viết', 'Script / culture', 'symbols', 4, 'top', '这', 'zhè', 'Này / Đây', 'This', '中文', 'Zhōngwén', 'Tiếng Trung', 'Chinese'],
  [68, 'dou_dipper', '斗', [], 'dǒu', 'Đẩu', 'Cái đấu, đong gạo', 'Measuring scoop', 'symbols', 4, 'right', '料', 'liào', 'Nguyên liệu', 'Material', '科学', 'kēxué', 'Khoa học', 'Science', '科'],
  [69, 'jin_axe', '斤', [], 'jīn', 'Cân', 'Cây rìu, đơn vị cân', 'Axe / half kilo', 'actions', 4, 'right', '新', 'xīn', 'Mới mẻ', 'New', '公斤', 'gōngjīn', 'Kilôgam', 'Kilogram'],
  [70, 'fang', '方', [], 'fāng', 'Phương', 'Hình vuông, phương hướng', 'Square / direction', 'symbols', 4, 'left', '放', 'fàng', 'Đặt, thả', 'Put', '方便', 'fāngbiàn', 'Thuận tiện', 'Convenient'],
  [71, 'wu_none', '无', ['旡'], 'wú', 'Vô', 'Không có', 'Nothing / no', 'symbols', 4, 'right', '既', 'jì', 'Đã... lại...', 'Since', '无论', 'wúlùn', 'Bất kể', 'No matter'],
  [76, 'qian_yawn', '欠', [], 'qiàn', 'Khiếm', 'Há miệng, thiếu hụt', 'Yawn / owe', 'actions', 4, 'right', '欢', 'huān', 'Vui mừng', 'Joyful', '喜欢', 'xǐhuan', 'Thích', 'Like'],
  [77, 'zhi_stop', '止', [], 'zhǐ', 'Chỉ', 'Bàn chân, dừng lại', 'Foot / stop', 'actions', 4, 'left', '步', 'bù', 'Bước chân', 'Step', '跑步', 'pǎobù', 'Chạy bộ', 'Run'],
  [78, 'dai', '歹', [], 'dǎi', 'Đãi', 'Xấu xa, tàn khốc', 'Bad / decay', 'symbols', 4, 'left', '死', 'sǐ', 'Chết, rất', 'Death / extreme', '列', 'liè', 'Xếp hàng', 'Line up', '死'],
  [79, 'shu_club', '殳', [], 'shū', 'Thù', 'Cây gậy, cầm đánh', 'Bamboo staff', 'actions', 4, 'right', '没', 'méi', 'Chưa, không có', 'Not have', '没有', 'méiyǒu', 'Không có', 'Do not have', '没'],
  [80, 'wu_mother', '毋', ['母'], 'wú', 'Vô/Mẫu', 'Chớ đừng, mẹ', 'Do not / mother', 'people', 4, 'bottom', '海', 'hǎi', 'Biển cả', 'Sea', '每', 'měi', 'Mỗi', 'Every', '每'],
  [81, 'bi_compare', '比', [], 'bǐ', 'Tỷ', 'So sánh, kề nhau', 'Compare side-by-side', 'symbols', 4, 'top', '皆', 'jiē', 'Đều', 'All', '比赛', 'bǐsài', 'Thi đấu', 'Match'],
  [82, 'mao', '毛', [], 'máo', 'Mao', 'Lông thú, lông vũ', 'Fur / hair', 'animals', 4, 'bottom', '笔', 'bǐ', 'Cây bút', 'Pen', '羽毛球', 'yǔmáoqiú', 'Cầu lông', 'Badminton'],
  [83, 'shi_clan', '氏', [], 'shì', 'Thị', 'Dòng họ, gia tộc', 'Clan / family name', 'people', 4, 'left', '民', 'mín', 'Nhân dân', 'People', '人民', 'rénmín', 'Nhân dân', 'Citizens', '民'],
  [84, 'qi_air', '气', [], 'qì', 'Khí', 'Hơi thở, không khí', 'Air / vapor', 'nature', 4, 'enclosure', '汽', 'qì', 'Hơi nước', 'Steam', '天气', 'tiānqì', 'Thời tiết', 'Weather'],
  [87, 'zhao_claw', '爪', ['爫'], 'zhǎo', 'Trảo', 'Móng vuốt, tay cầm', 'Claw / hand above', 'animals', 4, 'top', '爱', 'ài', 'Yêu thương', 'Love', '采', 'cǎi', 'Hái lượm', 'Pick'],
  [88, 'fu_father', '父', [], 'fù', 'Phụ', 'Người cha', 'Father', 'people', 4, 'top', '爸', 'bà', 'Bố, ba', 'Dad', '爸爸', 'bàba', 'Bố', 'Father'],
  [91, 'pian', '片', [], 'piàn', 'Phiến', 'Mảnh gỗ mỏng, lát', 'Slice / card', 'symbols', 4, 'left', '版', 'bǎn', 'Bản in', 'Edition', '照片', 'zhàopiàn', 'Bức ảnh', 'Photo'],
  [92, 'ya_tooth', '牙', [], 'yá', 'Nha', 'Răng nanh, răng', 'Tooth / tusk', 'people', 4, 'bottom', '穿', 'chuān', 'Mặc, xuyên', 'Wear', '刷牙', 'shuāyá', 'Đánh răng', 'Brush teeth'],
  [98, 'wa', '瓦', [], 'wǎ', 'Ngõa', 'Viên ngói, đồ gốm', 'Roof tile / pottery', 'home', 4, 'right', '瓶', 'píng', 'Cái bình', 'Bottle', '瓦片', 'wǎpiàn', 'Mảnh ngói', 'Tile'],
  [168, 'chang_long', '长', ['镸'], 'cháng', 'Trường', 'Dài lâu, trưởng thành', 'Long / grow', 'symbols', 4, 'left', '张', 'zhāng', 'Mở ra', 'Open / sheet', '很长', 'hěn cháng', 'Rất dài', 'Very long'],
  [178, 'wei_leather', '韦', [], 'wéi', 'Vi', 'Da mềm, bọc quanh', 'Soft leather', 'symbols', 4, 'right', '伟', 'wěi', 'Vĩ đại', 'Great', '伟大', 'wěidà', 'Vĩ đại', 'Great'],
  [182, 'feng_wind', '风', [], 'fēng', 'Phong', 'Ngọn gió, thổi bay', 'Wind', 'nature', 4, 'left', '飘', 'piāo', 'Bay phất phơ', 'Float', '刮风', 'guāfēng', 'Thổi gió', 'Windy'],
  [183, 'fei_fly', '飞', [], 'fēi', 'Phi', 'Cánh bay, bay lượn', 'Fly', 'actions', 3, 'top', '飞', 'fēi', 'Bay', 'Fly', '飞机', 'fēijī', 'Máy bay', 'Airplane'],

  // 5 nét (bỏ 玄, 用, 禸; thêm mới 业 theo GF 0011-2009; 龙 & 罒 5 nét)
  [97, 'gua', '瓜', [], 'guā', 'Qua', 'Quả dưa, bí', 'Melon / gourd', 'nature', 5, 'right', '瓢', 'piáo', 'Cái gáo', 'Ladle', '西瓜', 'xīguā', 'Dưa hấu', 'Watermelon'],
  [99, 'gan_sweet', '甘', [], 'gān', 'Cam', 'Vị ngọt ngào', 'Sweet', 'symbols', 5, 'right', '甜', 'tián', 'Ngọt', 'Sweet', '很甜', 'hěn tián', 'Rất ngọt', 'Very sweet'],
  [100, 'sheng', '生', [], 'shēng', 'Sinh', 'Sinh sôi, mầm cây', 'Life / grow / give birth', 'nature', 5, 'right', '星', 'xīng', 'Ngôi sao', 'Star', '学生', 'xuésheng', 'Học sinh', 'Student'],
  [103, 'pi_cloth', '疋', [], 'pǐ', 'Thất', 'Cuộn vải, chân bước', 'Bolt of cloth / foot', 'home', 5, 'right', '蛋', 'dàn', 'Quả trứng', 'Egg', '鸡蛋', 'jīdàn', 'Trứng gà', 'Egg'],
  [105, 'bo_legs', '癶', [], 'bō', 'Bát', 'Hai chân, bước tới', 'Outspread legs', 'actions', 5, 'top', '登', 'dēng', 'Leo lên', 'Climb', '登山', 'dēngshān', 'Leo núi', 'Climb mountain', '登'],
  [107, 'pi_skin', '皮', [], 'pí', 'Bì', 'Lớp da, vỏ cây', 'Skin / bark / peel', 'people', 5, 'right', '波', 'bō', 'Sóng nước', 'Wave', '皮肤', 'pífū', 'Làn da', 'Skin'],
  [108, 'min_dish', '皿', [], 'mǐn', 'Mãnh', 'Cái bát, chậu đựng', 'Dish / vessel', 'home', 5, 'bottom', '温', 'wēn', 'Ấm áp', 'Warm', '盘子', 'pánzi', 'Cái đĩa', 'Plate', '盘'],
  [110, 'mao_lance', '矛', [], 'máo', 'Mâu', 'Ngọn giáo, cây mâu', 'Spear', 'actions', 5, 'left', '柔', 'róu', 'Mềm mại', 'Soft', '矛盾', 'máodùn', 'Mâu thuẫn', 'Contradiction'],
  [111, 'shi_arrow', '矢', [], 'shǐ', 'Thỉ', 'Mũi tên, thẳng tắp', 'Arrow', 'actions', 5, 'left', '知', 'zhī', 'Biết', 'Know', '知道', 'zhīdào', 'Biết rõ', 'Know'],
  [117, 'li_stand', '立', [], 'lì', 'Lập', 'Đứng thẳng, lập nên', 'Stand upright', 'actions', 5, 'top', '音', 'yīn', 'Âm thanh', 'Sound', '站立', 'zhànlì', 'Đứng thẳng', 'Stand'],
  [122, 'wang_net', '罒', ['网', '罓'], 'wǎng', 'Võng', 'Tấm lưới, đánh bắt', 'Fishing net', 'home', 5, 'top', '罗', 'luó', 'Lưới chim', 'Net', '上网', 'shàngwǎng', 'Lên mạng', 'Go online', '网'],
  [212, 'long_dragon', '龙', [], 'lóng', 'Long', 'Con rồng', 'Dragon', 'animals', 5, 'right', '笼', 'lóng', 'Cái lồng', 'Cage', '龙', 'lóng', 'Con rồng', 'Dragon'],
  [101, 'ye_work', '业', [], 'yè', 'Nghiệp', 'Sự nghiệp, công việc', 'Work / enterprise', 'actions', 5, 'top', '业', 'yè', 'Sự nghiệp', 'Enterprise', '作业', 'zuòyè', 'Bài tập', 'Homework', '业'],

  // 6 nét (bỏ 舛, 行; 页 & 齐 6 nét)
  [121, 'fou_jar', '缶', [], 'fǒu', 'Phẫu', 'Vò sành, chum vại', 'Earthen jar', 'home', 6, 'left', '缺', 'quē', 'Thiếu hụt', 'Lack', '罐头', 'guàntou', 'Đồ hộp', 'Canned food', '缺'],
  [124, 'yu_feather', '羽', [], 'yǔ', 'Vũ', 'Lông vũ, cánh chim', 'Feathers / wings', 'animals', 6, 'left', '习', 'xí', 'Học tập', 'Practice', '羽毛球', 'yǔmáoqiú', 'Cầu lông', 'Badminton'],
  [125, 'lao_old', '老', ['耂'], 'lǎo', 'Lão', 'Người già, lớn tuổi', 'Elder / old', 'people', 6, 'top', '考', 'kǎo', 'Thi cử', 'Exam', '老师', 'lǎoshī', 'Thầy cô', 'Teacher'],
  [126, 'er_and', '而', [], 'ér', 'Nhi', 'Bộ râu, mà còn', 'And / yet / beard', 'symbols', 6, 'bottom', '耐', 'nài', 'Nhẫn nại', 'Patient', '而且', 'érqiě', 'Hơn nữa', 'Moreover'],
  [127, 'lei_plow', '耒', [], 'lěi', 'Lỗi', 'Cái cày, cày ruộng', 'Plow', 'actions', 6, 'left', '耕', 'gēng', 'Cày cấy', 'Plow', '耗', 'hào', 'Tiêu hao', 'Consume', '耗'],
  [129, 'yu_brush', '聿', [], 'yù', 'Duật', 'Bút lông, viết vẽ', 'Writing brush', 'symbols', 6, 'bottom', '律', 'lǜ', 'Quy luật', 'Law / rhythm', '法律', 'fǎlǜ', 'Pháp luật', 'Law', '律'],
  [131, 'chen', '臣', [], 'chén', 'Thần', 'Vị quan, bề tôi', 'Minister / subject', 'people', 6, 'left', '卧', 'wò', 'Nằm nghỉ', 'Lie down', '大臣', 'dàchén', 'Đại thần', 'Minister', '卧'],
  [132, 'zi_self', '自', [], 'zì', 'Tự', 'Cái mũi, tự mình', 'Self / nose', 'people', 6, 'top', '息', 'xī', 'Hít thở, nghỉ', 'Breath / rest', '自己', 'zìjǐ', 'Tự mình', 'Oneself'],
  [133, 'zhi_arrive', '至', [], 'zhì', 'Chí', 'Đến nơi, đích đến', 'Arrive', 'actions', 6, 'left', '到', 'dào', 'Đến nơi', 'Arrive', '至少', 'zhìshǎo', 'Ít nhất', 'At least'],
  [134, 'jiu_mortar', '臼', [], 'jiù', 'Cữu', 'Cối giã gạo', 'Mortar', 'home', 6, 'top', '舅', 'jiù', 'Cậu (anh em mẹ)', 'Uncle', '舅舅', 'jiùjiu', 'Cậu (em trai mẹ)', 'Maternal uncle', '舅'],
  [135, 'she_tongue', '舌', [], 'shé', 'Thiệt', 'Cái lưỡi', 'Tongue', 'people', 6, 'left', '甜', 'tián', 'Ngọt ngào', 'Sweet', '话', 'huà', 'Lời nói', 'Speech'],
  [137, 'zhou_boat', '舟', [], 'zhōu', 'Chu', 'Con thuyền, thuyền nhỏ', 'Boat / ship', 'home', 6, 'left', '船', 'chuán', 'Con tàu', 'Boat', '龙舟', 'lóngzhōu', 'Thuyền rồng', 'Dragon boat'],
  [138, 'gen_bound', '艮', [], 'gèn', 'Cấn', 'Quay nhìn, cứng rắn', 'Mountain bound / tough', 'symbols', 6, 'right', '眼', 'yǎn', 'Đôi mắt', 'Eye', '很', 'hěn', 'Rất', 'Very', '很'],
  [139, 'se_color', '色', [], 'sè', 'Sắc', 'Sắc mặt, màu sắc', 'Color / look', 'symbols', 6, 'right', '绝', 'jué', 'Tuyệt đối', 'Absolute', '颜色', 'yánsè', 'Màu sắc', 'Color'],
  [141, 'hu_tiger', '虍', [], 'hū', 'Hô', 'Vằn cọp, con hổ', 'Tiger stripes', 'animals', 6, 'enclosure', '虎', 'hǔ', 'Con hổ', 'Tiger', '老虎', 'lǎohǔ', 'Con hổ', 'Tiger', '虎'],
  [143, 'xue_blood', '血', [], 'xuè', 'Huyết', 'Giọt máu, huyết', 'Blood', 'people', 6, 'bottom', '血', 'xuè', 'Máu', 'Blood', '流血', 'liúxuè', 'Chảy máu', 'Bleed'],
  [146, 'xi_west', '西', ['覀'], 'xī', 'Tây', 'Hướng Tây, che phủ', 'West / cover', 'nature', 6, 'top', '要', 'yào', 'Cần, muốn', 'Want', '西瓜', 'xīguā', 'Dưa hấu', 'Watermelon'],
  [181, 'ye_head', '页', [], 'yè', 'Hiệt', 'Cái đầu, trang sách', 'Head / page', 'people', 6, 'right', '顺', 'shùn', 'Thuận lợi', 'Smooth', '一页', 'yí yè', 'Một trang', 'One page'],
  [210, 'qi_even', '齐', [], 'qí', 'Tề', 'Ngay hàng', 'Neat', 'symbols', 6, 'top', '挤', 'jǐ', 'Chen chúc', 'Crowd', '整齐', 'zhěngqí', 'Gọn gàng', 'Neat'],

  // 7 nét (giữ 釆; 麦, 卤, 龟 7 nét Giản thể)
  [148, 'jiao_horn', '角', [], 'jiǎo', 'Giác', 'Cái sừng, góc cạnh', 'Horn / corner', 'animals', 7, 'left', '解', 'jiě', 'Giải thích', 'Solve', '饺子', 'jiǎozi', 'Sủi cảo', 'Dumpling'],
  [150, 'gu_valley', '谷', [], 'gǔ', 'Cốc', 'Thung lũng, khe núi', 'Valley / gorge', 'nature', 7, 'left', '欲', 'yù', 'Mong muốn', 'Desire', '山谷', 'shāngǔ', 'Thung lũng', 'Valley'],
  [151, 'dou_bean', '豆', [], 'dòu', 'Đậu', 'Cái mâm lễ, hạt đậu', 'Bean / vessel', 'nature', 7, 'left', '短', 'duǎn', 'Ngắn', 'Short', '土豆', 'tǔdòu', 'Khoai tây', 'Potato'],
  [152, 'shi_pig', '豕', [], 'shǐ', 'Thỉ', 'Con heo, lợn', 'Pig / swine', 'animals', 7, 'bottom', '家', 'jiā', 'Gia đình', 'Family', '象', 'xiàng', 'Con voi', 'Elephant', '家'],
  [153, 'zhi_badger', '豸', [], 'zhì', 'Trãi', 'Loài thú, thú dài', 'Badger / feline', 'animals', 7, 'left', '貌', 'mào', 'Diện mạo', 'Appearance', '礼貌', 'lǐmào', 'Lễ phép', 'Polite', '貌'],
  [155, 'chi_red', '赤', [], 'chì', 'Xích', 'Màu đỏ, đỏ rực', 'Crimson / bare', 'symbols', 7, 'left', '赫', 'hè', 'Hiển hách', 'Illustrious', '赤道', 'chìdào', 'Xích đạo', 'Equator', '赤'],
  [158, 'shen_body', '身', [], 'shēn', 'Thân', 'Thân hình', 'Body / torso', 'people', 7, 'left', '射', 'shè', 'Bắn cung', 'Shoot', '身体', 'shēntǐ', 'Cơ thể', 'Body'],
  [160, 'xin_bitter', '辛', [], 'xīn', 'Tân', 'Cay đắng, vất vả', 'Bitter / toil', 'symbols', 7, 'right', '辣', 'là', 'Vị cay', 'Spicy', '辛苦', 'xīnkǔ', 'Vất vả', 'Hard work'],
  [161, 'chen_time', '辰', [], 'chén', 'Thần', 'Buổi sáng, rồng trời', 'Morning / fifth branch', 'nature', 7, 'bottom', '农', 'nóng', 'Nông nghiệp', 'Farming', '早上', 'zǎoshang', 'Buổi sáng', 'Morning', '农'],
  [164, 'you_wine', '酉', [], 'yǒu', 'Dậu', 'Chum rượu, gà', 'Wine vessel', 'home', 7, 'left', '酒', 'jiǔ', 'Rượu', 'Wine', '啤酒', 'píjiǔ', 'Bia', 'Beer', '酒'],
  [165, 'bian_pick', '釆', [], 'biàn', 'Biện', 'Phân biệt, dấu chân', 'Distinguish', 'actions', 7, 'left', '番', 'fān', 'Lượt, phiên', 'Turn / times', '悉', 'xī', 'Tường tận', 'Know well', '悉'],
  [166, 'li_village', '里', [], 'lǐ', 'Lý', 'Làng xóm, bên trong', 'Village / inside', 'home', 7, 'bottom', '野', 'yě', 'Hoang dã', 'Wild', '家里', 'jiālǐ', 'Trong nhà', 'At home'],
  [197, 'lu_salt', '卤', [], 'lǔ', 'Lỗ', 'Muối mặn', 'Rock salt', 'nature', 7, 'left', '卤', 'lǔ', 'Đồ kho, muối', 'Braised / brine', '卤味', 'lǔwèi', 'Đồ kho', 'Braised dish'],
  [199, 'mai_wheat', '麦', [], 'mài', 'Mạch', 'Lúa mì', 'Wheat', 'nature', 7, 'left', '麦', 'mài', 'Lúa mì', 'Wheat', '小麦', 'xiǎomài', 'Lúa mì', 'Wheat'],
  [213, 'gui_turtle', '龟', [], 'guī', 'Quy', 'Con rùa', 'Turtle', 'animals', 7, 'bottom', '龟', 'guī', 'Con rùa', 'Turtle', '乌龟', 'wūguī', 'Con rùa', 'Turtle'],

  // 8 nét (thêm mới 龺 theo GF 0011-2009; 齿, 黾 8 nét)
  [171, 'li_slave', '隶', [], 'lì', 'Lệ', 'Theo kịp, phụ thuộc', 'Reach / subordinate', 'people', 8, 'right', '康', 'kāng', 'Khỏe mạnh', 'Healthy', '健康', 'jiànkāng', 'Sức khỏe', 'Health', '康'],
  [172, 'zhui_bird', '隹', [], 'zhuī', 'Chuy', 'Chim nhỏ, đuôi ngắn', 'Short-tailed bird', 'animals', 8, 'right', '难', 'nán', 'Khó khăn', 'Difficult', '准备', 'zhǔnbèi', 'Chuẩn bị', 'Prepare', '难'],
  [174, 'qing_blue', '青', [], 'qīng', 'Thanh', 'Xanh biếc, tươi trẻ', 'Green-blue / young', 'nature', 8, 'right', '晴', 'qíng', 'Trời nắng', 'Sunny', '年轻', 'niánqīng', 'Trẻ tuổi', 'Young'],
  [175, 'fei_not', '非', [], 'fēi', 'Phi', 'Không phải, trái ngược', 'Not / wrong', 'symbols', 8, 'right', '排', 'pái', 'Xếp hàng', 'Row', '非常', 'fēicháng', 'Vô cùng', 'Extremely'],
  [202, 'zhuo_dawn', '龺', [], 'zhuó', 'Trác', 'Nắng mai, rạng đông', 'Rising sun / dawn', 'nature', 8, 'left', '朝', 'zhāo', 'Buổi sáng', 'Morning', '朝代', 'cháodài', 'Triều đại', 'Dynasty', '朝'],
  [205, 'min_frog', '黾', [], 'mǐn', 'Mãnh', 'Con ếch', 'Frog / toad', 'animals', 8, 'bottom', '蝇', 'yíng', 'Con ruồi', 'Fly', '青蛙', 'qīngwā', 'Con ếch', 'Frog', '蛙'],
  [211, 'chi_tooth', '齿', [], 'chǐ', 'Xỉ', 'Răng cửa', 'Teeth', 'people', 8, 'left', '龄', 'líng', 'Tuổi tác', 'Age', '牙齿', 'yáchǐ', 'Răng', 'Teeth'],

  // 9..17 nét (bỏ 鬯, 黹; giữ 鬲, 鬥)
  [176, 'mian_face', '面', [], 'miàn', 'Diện', 'Khuôn mặt, bề mặt, mì', 'Face / surface / noodles', 'people', 9, 'left', '面', 'miàn', 'Mặt / Mì', 'Face / noodles', '面条', 'miàntiáo', 'Mì sợi', 'Noodles'],
  [177, 'ge_leather', '革', [], 'gé', 'Cách', 'Da thú thuộc, đổi mới', 'Leather / reform', 'animals', 9, 'left', '鞋', 'xié', 'Đôi giày', 'Shoes', '鞋', 'xié', 'Giày', 'Shoes'],
  [179, 'jiu_leek', '韭', [], 'jiǔ', 'Cửu', 'Rau hẹ, cây hẹ', 'Leek / chives', 'nature', 9, 'bottom', '韭', 'jiǔ', 'Rau hẹ', 'Chives', '韭菜', 'jiǔcài', 'Hẹ', 'Chives', '菜'],
  [180, 'yin_sound', '音', [], 'yīn', 'Âm', 'Âm thanh, tiếng vang', 'Sound / tone', 'symbols', 9, 'top', '意', 'yì', 'Ý nghĩa', 'Meaning', '音乐', 'yīnyuè', 'Âm nhạc', 'Music'],
  [185, 'shou_head', '首', [], 'shǒu', 'Thủ', 'Cái đầu, đứng đầu', 'Head / first', 'people', 9, 'right', '道', 'dào', 'Con đường', 'Road', '首先', 'shǒuxiān', 'Trước hết', 'First of all'],
  [186, 'xiang', '香', [], 'xiāng', 'Hương', 'Hương thơm, thơm ngát', 'Fragrant', 'nature', 9, 'left', '馨', 'xīn', 'Thơm ngát', 'Fragrant', '很香', 'hěn xiāng', 'Rất thơm', 'Fragrant'],
  [188, 'gu_bone', '骨', [], 'gǔ', 'Cốt', 'Xương cốt', 'Bone', 'people', 9, 'left', '骨', 'gǔ', 'Xương', 'Bone', '骨头', 'gǔtou', 'Xương cốt', 'Bone'],
  [194, 'gui_ghost', '鬼', [], 'guǐ', 'Quỷ', 'Bóng ma', 'Spirit / ghost', 'symbols', 9, 'left', '魂', 'hún', 'Linh hồn', 'Soul', '魔鬼', 'móguǐ', 'Quái vật', 'Monster'],
  [189, 'gao_tall', '高', [], 'gāo', 'Cao', 'Cao vút', 'Tall', 'home', 10, 'top', '高', 'gāo', 'Cao', 'Tall', '高兴', 'gāoxìng', 'Vui vẻ', 'Happy'],
  [190, 'biao_hair', '髟', [], 'biāo', 'Tiêu', 'Tóc dài', 'Long hair', 'people', 10, 'top', '髦', 'máo', 'Tóc mái, hợp mốt', 'Fashionable', '时髦', 'shímáo', 'Hợp mốt', 'Fashionable', '髦'],
  [191, 'dou_fight', '鬥', [], 'dòu', 'Đấu', 'Đấu sức', 'Fight', 'actions', 10, 'enclosure', '鬥', 'dòu', 'Đấu sức (chữ cổ)', 'Fight (archaic)', '鬥', 'dòu', 'Đấu tranh (chữ cổ)', 'Fight (archaic)', '闹'],
  [193, 'ge_cauldron', '鬲', [], 'gé', 'Cách', 'Vạc đồng', 'Cauldron', 'home', 10, 'left', '融', 'róng', 'Hòa tan', 'Melt', '融化', 'rónghuà', 'Tan chảy', 'Melt', '融'],
  [198, 'lu_deer', '鹿', [], 'lù', 'Lộc', 'Con hươu', 'Deer', 'animals', 11, 'enclosure', '鹿', 'lù', 'Con hươu', 'Deer', '长颈鹿', 'chángjǐnglù', 'Hươu cao cổ', 'Giraffe'],
  [200, 'ma_hemp', '麻', [], 'má', 'Ma', 'Cây gai', 'Hemp', 'nature', 11, 'enclosure', '磨', 'mó', 'Mài giũa', 'Grind', '麻烦', 'máfan', 'Phiền phức', 'Trouble'],
  [201, 'huang_yellow', '黄', [], 'huáng', 'Hoàng', 'Màu vàng', 'Yellow', 'symbols', 11, 'left', '黄', 'huáng', 'Màu vàng', 'Yellow', '黄色', 'huángsè', 'Màu vàng', 'Yellow'],
  [202, 'shu_millet', '黍', [], 'shǔ', 'Thử', 'Cây kê', 'Millet', 'nature', 12, 'top', '黏', 'nián', 'Dính dẻo', 'Sticky', '黏土', 'niántǔ', 'Đất sét', 'Clay', '米'],
  [203, 'hei_black', '黑', [], 'hēi', 'Hắc', 'Màu đen', 'Black', 'symbols', 12, 'left', '墨', 'mò', 'Mực tàu', 'Ink', '黑色', 'hēisè', 'Màu đen', 'Black'],
  [206, 'ding', '鼎', [], 'dǐng', 'Đỉnh', 'Cái đỉnh', 'Tripod', 'home', 12, 'top', '鼎', 'dǐng', 'Đỉnh đồng', 'Tripod', '一言九鼎', 'yì yán jiǔ dǐng', 'Trọng lượng', 'Weighty', '目'],
  [207, 'gu_drum', '鼓', [], 'gǔ', 'Cổ', 'Cái trống', 'Drum', 'symbols', 13, 'left', '鼓', 'gǔ', 'Cái trống', 'Drum', '鼓励', 'gǔlì', 'Cổ vũ', 'Encourage'],
  [208, 'shu_mouse', '鼠', [], 'shǔ', 'Thử', 'Con chuột', 'Mouse', 'animals', 13, 'left', '鼠', 'shǔ', 'Chuột', 'Mouse', '老鼠', 'lǎoshǔ', 'Con chuột', 'Mouse'],
  [209, 'bi_nose', '鼻', [], 'bí', 'Tị', 'Cái mũi', 'Nose', 'people', 14, 'left', '鼻', 'bí', 'Cái mũi', 'Nose', '鼻子', 'bízi', 'Cái mũi', 'Nose'],
  [214, 'yue_flute', '龠', [], 'yuè', 'Dược', 'Cây sáo', 'Flute', 'symbols', 17, 'left', '龠', 'yuè', 'Cây sáo cổ', 'Ancient flute', '管龠', 'guǎnyuè', 'Ống sáo cổ', 'Ancient flute', '笛'],
];

function decodeTuple(t: CompactRadicalTuple): RadicalItem {
  const [
    sortHint,
    id,
    char,
    variants,
    pinyin,
    sinoVi,
    meaningVi,
    meaningEn,
    world,
    strokes,
    pos,
    sampleChar,
    samplePinyin,
    sampleVi,
    sampleEn,
    exWord,
    exPinyin,
    exVi,
    exEn,
    writeChar,
  ] = t;
  const palette = WORLD_PALETTE[world];
  const accentColor = palette[sortHint % palette.length];
  return {
    id,
    order: sortHint,
    kangxiNumber: sortHint,
    isCore60: false,
    char,
    writeChar: writeChar || char,
    variants,
    pinyin,
    sinoVi,
    meaningVi,
    meaningEn,
    world,
    strokes,
    positions: [pos],
    positionExamples: {
      [pos]: {
        char: sampleChar,
        pinyin: samplePinyin,
        meaningVi: sampleVi,
        meaningEn: sampleEn,
      },
    },
    pictographStoryVi: `Bộ chuẩn #${sortHint} (${sinoVi}): biểu tượng "${meaningVi.toLowerCase()}" (${strokes} nét).`,
    pictographStoryEn: `Simplified radical #${sortHint} (${sinoVi}): denotes "${meaningEn.toLowerCase()}" (${strokes} strokes).`,
    examples: [
      {
        word: exWord,
        pinyin: exPinyin,
        meaningVi: exVi,
        meaningEn: exEn,
      },
      {
        word: sampleChar,
        pinyin: samplePinyin,
        meaningVi: sampleVi,
        meaningEn: sampleEn,
      },
    ],
    accentColor,
  };
}

const CORE_60_ENRICHED: RadicalItem[] = RADICALS_60.map((r) => ({
  ...r,
  kangxiNumber: CORE_60_KANGXI_NUMBER[r.id] || r.order,
  isCore60: true,
}));

const EXTENDED_141_ITEMS: RadicalItem[] = EXTENDED_141_TUPLES.map(decodeTuple);

/** Complete 201 Simplified Radicals (GF 0011-2009 / Tân Hoa Từ điển) sorted by strokes & numbered 1..201 */
export const RADICALS_ALL_201: RadicalItem[] = [...CORE_60_ENRICHED, ...EXTENDED_141_ITEMS]
  .sort(
    (a, b) =>
      a.strokes - b.strokes ||
      (a.kangxiNumber || a.order) - (b.kangxiNumber || b.order) ||
      a.id.localeCompare(b.id)
  )
  .map((item, idx) => {
    const seqNum = idx + 1;
    if (item.isCore60 !== false) {
      return { ...item, kangxiNumber: seqNum };
    }
    return {
      ...item,
      kangxiNumber: seqNum,
      pictographStoryVi: `Bộ chuẩn #${seqNum} (${item.sinoVi}): biểu tượng "${item.meaningVi.toLowerCase()}" (${item.strokes} nét).`,
      pictographStoryEn: `Simplified radical #${seqNum} (${item.sinoVi}): denotes "${item.meaningEn.toLowerCase()}" (${item.strokes} strokes).`,
    };
  });

/** O(1) lookup across all 201 Simplified radicals */
export const ALL_RADICAL_BY_ID: Record<string, RadicalItem> = Object.fromEntries(
  RADICALS_ALL_201.map((r) => [r.id, r])
);

export function getRadicalAccentColor(id: string): string {
  return ALL_RADICAL_BY_ID[id]?.accentColor || '#B91C1C';
}

export type StrokeBucketId = 'all' | '1-2' | '3' | '4' | '5-6' | '7-8' | '9+';

export const STROKE_BUCKETS: Array<{ id: StrokeBucketId; labelVi: string; labelEn: string }> = [
  { id: 'all', labelVi: 'Mọi nét', labelEn: 'All' },
  { id: '1-2', labelVi: '1–2 nét', labelEn: '1–2 str' },
  { id: '3', labelVi: '3 nét', labelEn: '3 str' },
  { id: '4', labelVi: '4 nét', labelEn: '4 str' },
  { id: '5-6', labelVi: '5–6 nét', labelEn: '5–6 str' },
  { id: '7-8', labelVi: '7–8 nét', labelEn: '7–8 str' },
  { id: '9+', labelVi: '9+ nét', labelEn: '9+ str' },
];

export function matchesStrokeBucket(strokes: number, bucket: StrokeBucketId): boolean {
  switch (bucket) {
    case '1-2':
      return strokes <= 2;
    case '3':
      return strokes === 3;
    case '4':
      return strokes === 4;
    case '5-6':
      return strokes === 5 || strokes === 6;
    case '7-8':
      return strokes === 7 || strokes === 8;
    case '9+':
      return strokes >= 9;
    default:
      return true;
  }
}
