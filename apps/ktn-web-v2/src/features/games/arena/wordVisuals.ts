export type WordVisualCategory =
  | 'animal'
  | 'food'
  | 'drink'
  | 'family'
  | 'people'
  | 'greeting'
  | 'emotion'
  | 'school'
  | 'home'
  | 'object'
  | 'transport'
  | 'place'
  | 'nature'
  | 'weather'
  | 'time'
  | 'number'
  | 'color'
  | 'direction'
  | 'health'
  | 'body'
  | 'sport'
  | 'shopping'
  | 'action'
  | 'grammar'
  | 'culture';

export type WordCueSvgKind =
  // Animals (18)
  | 'panda'
  | 'cat'
  | 'dog'
  | 'rabbit'
  | 'monkey'
  | 'elephant'
  | 'dragon'
  | 'tiger'
  | 'horse'
  | 'fish'
  | 'bird'
  | 'pig'
  | 'chicken'
  | 'cow'
  | 'goat'
  | 'snake'
  | 'mouse'
  | 'duck'
  // Food & Drink (16)
  | 'apple'
  | 'watermelon'
  | 'banana'
  | 'fruit'
  | 'rice'
  | 'noodles'
  | 'egg'
  | 'cake_snack'
  | 'vegetable'
  | 'meat'
  | 'tea'
  | 'coffee'
  | 'milk'
  | 'juice_soda'
  | 'water'
  | 'eat_bowl'
  // Family & People (7)
  | 'family'
  | 'parents'
  | 'grandparents'
  | 'boy_male'
  | 'girl_female'
  | 'child_kid'
  | 'friend'
  // Greeting, Emotion & Communication (7)
  | 'greeting_wave'
  | 'thank_bow'
  | 'heart_love'
  | 'happy_smile'
  | 'sad_cry'
  | 'speak_chat'
  | 'sleep_rest'
  // School, Study & Language (7)
  | 'teacher'
  | 'student_bag'
  | 'book_read'
  | 'pen_write'
  | 'calligraphy'
  | 'math_exam'
  | 'language_globe'
  // Home & Objects (10)
  | 'house_home'
  | 'chair'
  | 'table'
  | 'bed'
  | 'lamp'
  | 'door_window'
  | 'cup_glass'
  | 'phone'
  | 'clothes'
  | 'toy_kite'
  // Transport & Places (7)
  | 'car_taxi'
  | 'train'
  | 'plane'
  | 'bicycle'
  | 'boat'
  | 'park_street'
  | 'landmark_china'
  // Nature & Weather (9)
  | 'sun_hot'
  | 'rain_cloud'
  | 'snow_cold'
  | 'wind'
  | 'rainbow'
  | 'flower_spring'
  | 'tree_leaf'
  | 'mountain_river'
  | 'moon_night'
  // Time, Numbers, Colors & Directions (10)
  | 'calendar_day'
  | 'clock_time'
  | 'numbers'
  | 'compass_dir'
  | 'color_red'
  | 'color_yellow'
  | 'color_blue'
  | 'color_green'
  | 'color_white'
  | 'color_black'
  // Health, Body, Sport, Shopping & Actions (8)
  | 'hospital_doctor'
  | 'body_face'
  | 'body_hand_foot'
  | 'pingpong'
  | 'soccer'
  | 'basketball'
  | 'badminton_sport'
  | 'money_shop'
  // Grammar, Logic & Academy Fallbacks (6)
  | 'negation_no'
  | 'check_yes'
  | 'question_mark'
  | 'size_compare'
  | 'grammar_scroll'
  | 'lantern_academy';

export interface WordVisualMeta {
  emoji: string;
  bgClass: string;
  tagVi: string;
  category: WordVisualCategory;
  conceptKey: string;
  label: string;
  svgKind: WordCueSvgKind;
}

interface ConceptDef {
  conceptKey: string;
  svgKind: WordCueSvgKind;
  category: WordVisualCategory;
  emoji: string;
  bgClass: string;
  tagVi: string;
  label: string;
  hanziExact?: string[];
  hanziParts?: string[];
  phrases?: string[];
  keywords?: string[];
}

const CONCEPTS: ConceptDef[] = [
  // ======================== GRAMMAR & LOGIC FIRST (avoid false concrete hits) ========================
  {
    conceptKey: 'grammar_scroll',
    svgKind: 'grammar_scroll',
    category: 'grammar',
    emoji: '📜',
    bgClass: 'from-amber-50 to-stone-100 border-amber-200',
    tagVi: 'Ngữ pháp',
    label: 'Ngữ pháp / Thành ngữ',
    hanziExact: [
      '虽然',
      '马虎',
      '把',
      '除了',
      '只要',
      '尽管',
      '即使',
      '比如',
      '不然',
      '不如',
      '一点儿',
      '等',
      '一会儿',
      '以前',
      '从来',
      '越来',
      '后来',
      '就',
      '马上',
      '丙',
    ],
    phrases: [
      'mặc dù',
      'tuy rằng',
      'tuy nhiên',
      'trầm mặc',
      'cẩu thả',
      'qua loa',
      'bố trí',
      'ban bố',
      'tuyên bố',
      'phân bố',
      'bố cục',
      'chẳng hạn',
      'nếu không thì',
      'không bằng',
      'gặp phải',
      'cần phải',
      'bảo ai',
      'sao chép',
      'sao lưu',
      'dù sao',
      'mong sao',
      'đòi hỏi',
      'bắt đầu',
      'khởi đầu',
      'đầu cơ',
      'có mặt',
      'bề mặt',
      'mặt ngoài',
      'mặt hàng',
      'chóng mặt',
      'bản chất',
      'dựa trên',
      'căn cứ vào',
      'làm trước',
      'hồ sơ',
      'vụ án',
      'tấm biển',
      'biển hiệu',
      'nhãn hiệu',
      'sâu xa',
      'gánh nặng',
      'bôn ba',
      'trăm sự',
      'bốn bề',
      'lẫn nhau',
      'hai bên',
      'đôi bên',
      'bẻ đôi',
      'một chút',
      'đợi một chút',
      'chờ đợi',
      'một lát',
      'một chốc',
      'một ít',
      'một vài',
      'một số',
      'một mình',
      'một khi',
      'trước đây',
      'từ trước đến nay',
      'trước kia',
      'trước tiên',
      'trước mắt',
      'sau này',
      'sau đó',
      'về sau',
      'ngay lập tức',
      'right away',
      'hạng ba',
      'hàng bính',
    ],
  },
  {
    conceptKey: 'negation_no',
    svgKind: 'negation_no',
    category: 'grammar',
    emoji: '🚫',
    bgClass: 'from-rose-50 to-stone-100 border-rose-200',
    tagVi: 'Phủ định',
    label: 'Phủ định',
    hanziExact: ['不', '不是', '没有', '没', '别', '不要', '不用', '不能', '不会', '不想', '不喜欢', '不行', '不可', '不可能', '不对', '不好'],
    phrases: ['không phải', 'không có', 'không muốn', 'không biết', 'không thể', 'đừng nên', 'chưa từng', 'không cần', 'không ngừng', 'không sao đâu', 'chưa chắc'],
    keywords: ['không', 'chẳng', 'chưa', 'đừng', 'cấm', 'negation'],
  },
  {
    conceptKey: 'question_mark',
    svgKind: 'question_mark',
    category: 'grammar',
    emoji: '❓',
    bgClass: 'from-violet-50 to-indigo-100 border-violet-200',
    tagVi: 'Câu hỏi',
    label: 'Nghi vấn',
    hanziExact: ['什么', '哪儿', '哪里', '哪', '谁', '为什么', '怎么', '怎么样', '几', '多少', '吗', '呢', '吧'],
    phrases: ['không?', 'thì sao?', 'thế còn?', 'cái gì', 'ở đâu', 'như thế nào', 'tại sao', 'vì sao', 'bao nhiêu', 'mấy giờ', 'làm sao', 'phải không', 'được không', 'hay không', 'thì sao', 'thế còn'],
    keywords: ['nào', 'sao', 'mấy', 'ai', 'đâu', 'hỏi', 'question'],
  },
  {
    conceptKey: 'check_yes',
    svgKind: 'check_yes',
    category: 'grammar',
    emoji: '✅',
    bgClass: 'from-emerald-50 to-teal-100 border-emerald-200',
    tagVi: 'Khẳng định',
    label: 'Đúng / Có',
    hanziExact: ['是', '有', '对', '好', '好的', '可以', '能', '会', '行', '应该', '一定', '当然', '真'],
    phrases: ['đúng rồi', 'có thể', 'nên làm', 'tất nhiên', 'chân thật', 'chân thành', 'thật thà', 'quả thật'],
    keywords: ['đúng', 'phải', 'được', 'vâng', 'correct', 'yes'],
  },

  // ======================== ANIMALS (18) ========================
  {
    conceptKey: 'panda',
    svgKind: 'panda',
    category: 'animal',
    emoji: '🐼',
    bgClass: 'from-emerald-50 to-teal-100 border-emerald-200',
    tagVi: 'Động vật',
    label: 'Gấu trúc',
    hanziExact: ['熊猫', '大熊猫'],
    hanziParts: ['熊猫'],
    phrases: ['gấu trúc', 'giant panda'],
    keywords: ['panda', 'gấu'],
  },
  {
    conceptKey: 'elephant',
    svgKind: 'elephant',
    category: 'animal',
    emoji: '🐘',
    bgClass: 'from-sky-50 to-slate-100 border-sky-200',
    tagVi: 'Động vật',
    label: 'Con voi',
    hanziExact: ['象', '大象', '小象'],
    hanziParts: ['大象'],
    phrases: ['con voi'],
    keywords: ['voi', 'elephant'],
  },
  {
    conceptKey: 'monkey',
    svgKind: 'monkey',
    category: 'animal',
    emoji: '🐒',
    bgClass: 'from-amber-50 to-orange-100 border-amber-200',
    tagVi: 'Động vật',
    label: 'Con khỉ',
    hanziExact: ['猴', '猴子', '小猴'],
    hanziParts: ['猴'],
    phrases: ['con khỉ'],
    keywords: ['khỉ', 'monkey'],
  },
  {
    conceptKey: 'rabbit',
    svgKind: 'rabbit',
    category: 'animal',
    emoji: '🐰',
    bgClass: 'from-rose-50 to-pink-100 border-rose-200',
    tagVi: 'Động vật',
    label: 'Con thỏ',
    hanziExact: ['兔', '兔子', '小兔', '白兔'],
    hanziParts: ['兔'],
    phrases: ['con thỏ'],
    keywords: ['thỏ', 'rabbit', 'bunny'],
  },
  {
    conceptKey: 'dragon',
    svgKind: 'dragon',
    category: 'animal',
    emoji: '🐉',
    bgClass: 'from-emerald-50 to-amber-100 border-emerald-200',
    tagVi: 'Động vật',
    label: 'Con rồng',
    hanziExact: ['龙', '恐龙'],
    phrases: ['con rồng', 'múa rồng', 'khủng long'],
    keywords: ['rồng', 'dragon', 'dinosaur'],
  },
  {
    conceptKey: 'tiger',
    svgKind: 'tiger',
    category: 'animal',
    emoji: '🐯',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Động vật',
    label: 'Con hổ',
    hanziExact: ['虎', '老虎', '狮子', '小虎', '白虎'],
    hanziParts: ['老虎', '狮子'],
    phrases: ['con hổ', 'sư tử'],
    keywords: ['hổ', 'cọp', 'tiger', 'lion'],
  },
  {
    conceptKey: 'cat',
    svgKind: 'cat',
    category: 'animal',
    emoji: '🐱',
    bgClass: 'from-amber-50 to-orange-100 border-amber-200',
    tagVi: 'Động vật',
    label: 'Con mèo',
    hanziExact: ['猫', '小猫'],
    hanziParts: ['猫'],
    phrases: ['con mèo', 'mèo con'],
    keywords: ['mèo', 'cat', 'kitten'],
  },
  {
    conceptKey: 'dog',
    svgKind: 'dog',
    category: 'animal',
    emoji: '🐶',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Động vật',
    label: 'Con chó',
    hanziExact: ['狗', '小狗', '犬'],
    hanziParts: ['狗'],
    phrases: ['con chó', 'chó con'],
    keywords: ['chó', 'cún', 'dog', 'puppy'],
  },
  {
    conceptKey: 'horse',
    svgKind: 'horse',
    category: 'animal',
    emoji: '🐴',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Động vật',
    label: 'Con ngựa',
    hanziExact: ['马', '小马'],
    phrases: ['con ngựa', 'cưỡi ngựa'],
    keywords: ['ngựa', 'horse', 'pony'],
  },
  {
    conceptKey: 'fish',
    svgKind: 'fish',
    category: 'animal',
    emoji: '🐟',
    bgClass: 'from-cyan-50 to-sky-100 border-cyan-200',
    tagVi: 'Động vật',
    label: 'Con cá',
    hanziExact: ['鱼', '金鱼', '小鱼', '钓鱼'],
    hanziParts: ['鱼'],
    phrases: ['con cá', 'cá vàng', 'câu cá', 'goldfish'],
    keywords: ['cá', 'fish'],
  },
  {
    conceptKey: 'bird',
    svgKind: 'bird',
    category: 'animal',
    emoji: '🐦',
    bgClass: 'from-sky-50 to-cyan-100 border-sky-200',
    tagVi: 'Động vật',
    label: 'Con chim',
    hanziExact: ['鸟', '小鸟', '鸽子', '蝴蝶'],
    hanziParts: ['鸟'],
    phrases: ['con chim', 'chim non', 'bươm bướm'],
    keywords: ['chim', 'bird', 'butterfly'],
  },
  {
    conceptKey: 'duck',
    svgKind: 'duck',
    category: 'animal',
    emoji: '🦆',
    bgClass: 'from-yellow-50 to-emerald-100 border-yellow-200',
    tagVi: 'Động vật',
    label: 'Con vịt',
    hanziExact: ['鸭', '鸭子', '小鸭', '烤鸭'],
    hanziParts: ['鸭'],
    phrases: ['con vịt', 'vịt quay', 'peking duck'],
    keywords: ['vịt', 'duck'],
  },
  {
    conceptKey: 'chicken',
    svgKind: 'chicken',
    category: 'animal',
    emoji: '🐔',
    bgClass: 'from-amber-50 to-rose-100 border-amber-200',
    tagVi: 'Động vật',
    label: 'Con gà',
    hanziExact: ['鸡', '小鸡', '公鸡', '母鸡'],
    phrases: ['con gà', 'gà con', 'thịt gà'],
    keywords: ['gà', 'chicken', 'rooster', 'hen'],
  },
  {
    conceptKey: 'pig',
    svgKind: 'pig',
    category: 'animal',
    emoji: '🐷',
    bgClass: 'from-rose-50 to-pink-100 border-rose-200',
    tagVi: 'Động vật',
    label: 'Con lợn',
    hanziExact: ['猪', '小猪'],
    hanziParts: ['猪'],
    phrases: ['con lợn', 'con heo'],
    keywords: ['lợn', 'heo', 'pig'],
  },
  {
    conceptKey: 'cow',
    svgKind: 'cow',
    category: 'animal',
    emoji: '🐮',
    bgClass: 'from-stone-50 to-amber-100 border-stone-200',
    tagVi: 'Động vật',
    label: 'Con bò',
    hanziExact: ['牛', '奶牛', '黄牛', '水牛'],
    phrases: ['con bò', 'bò sữa'],
    keywords: ['bò', 'cow', 'ox'],
  },
  {
    conceptKey: 'goat',
    svgKind: 'goat',
    category: 'animal',
    emoji: '🐐',
    bgClass: 'from-amber-50 to-stone-100 border-amber-200',
    tagVi: 'Động vật',
    label: 'Con dê / cừu',
    hanziExact: ['羊', '山羊', '绵羊', '小羊'],
    phrases: ['con dê', 'con cừu'],
    keywords: ['dê', 'cừu', 'sheep', 'goat'],
  },
  {
    conceptKey: 'snake',
    svgKind: 'snake',
    category: 'animal',
    emoji: '🐍',
    bgClass: 'from-lime-50 to-emerald-100 border-lime-200',
    tagVi: 'Động vật',
    label: 'Con rắn',
    hanziExact: ['蛇'],
    hanziParts: ['蛇'],
    phrases: ['con rắn'],
    keywords: ['rắn', 'snake'],
  },
  {
    conceptKey: 'mouse',
    svgKind: 'mouse',
    category: 'animal',
    emoji: '🐭',
    bgClass: 'from-slate-50 to-stone-100 border-slate-200',
    tagVi: 'Động vật',
    label: 'Con chuột',
    hanziExact: ['鼠', '老鼠'],
    hanziParts: ['鼠'],
    phrases: ['con chuột'],
    keywords: ['chuột', 'mouse', 'rat'],
  },

  // ======================== SPORTS (before home/table/family!) ========================
  {
    conceptKey: 'pingpong',
    svgKind: 'pingpong',
    category: 'sport',
    emoji: '🏓',
    bgClass: 'from-orange-50 to-rose-100 border-orange-200',
    tagVi: 'Thể thao',
    label: 'Bóng bàn',
    hanziExact: ['乒乓球'],
    hanziParts: ['乒乓'],
    phrases: ['bóng bàn', 'table tennis', 'ping pong'],
    keywords: ['pingpong'],
  },
  {
    conceptKey: 'soccer',
    svgKind: 'soccer',
    category: 'sport',
    emoji: '⚽',
    bgClass: 'from-emerald-50 to-sky-100 border-emerald-200',
    tagVi: 'Thể thao',
    label: 'Bóng đá',
    hanziExact: ['足球', '踢足球'],
    hanziParts: ['足球'],
    phrases: ['bóng đá', 'đá bóng'],
    keywords: ['soccer', 'football'],
  },
  {
    conceptKey: 'basketball',
    svgKind: 'basketball',
    category: 'sport',
    emoji: '🏀',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Thể thao',
    label: 'Bóng rổ',
    hanziExact: ['篮球', '打篮球'],
    hanziParts: ['篮球'],
    phrases: ['bóng rổ'],
    keywords: ['basketball'],
  },
  {
    conceptKey: 'badminton_sport',
    svgKind: 'badminton_sport',
    category: 'sport',
    emoji: '🏸',
    bgClass: 'from-sky-50 to-emerald-100 border-sky-200',
    tagVi: 'Thể thao',
    label: 'Thể thao',
    hanziExact: ['羽毛球', '体育', '运动', '跑步', '游泳', '踢', '打球', '比赛', '网球', '排球', '太极拳'],
    hanziParts: ['羽毛球', '体育', '运动'],
    phrases: ['cầu lông', 'thể dục', 'thể thao', 'bơi lội', 'chạy bộ', 'physical education', 'quần vợt', 'bóng chuyền', 'thái cực quyền', 'tai chi', 'nhà thi đấu', 'gymnasium', 'cuộc thi', 'thi đấu', 'competition'],
    keywords: ['badminton', 'sport', 'tennis', 'swim', 'run', 'kick', 'bóng'],
  },

  // ======================== FOOD & DRINK (16) ========================
  {
    conceptKey: 'juice_soda',
    svgKind: 'juice_soda',
    category: 'drink',
    emoji: '🧃',
    bgClass: 'from-orange-50 to-rose-100 border-orange-200',
    tagVi: 'Đồ uống',
    label: 'Nước ép',
    hanziExact: ['果汁', '可乐', '汽水', '饮料', '啤酒', '酒'],
    hanziParts: ['果汁', '饮料'],
    phrases: ['nước ép', 'nước hoa quả', 'nước ép hoa quả', 'nước trái cây', 'fruit juice', 'nước ngọt', 'nước cam', 'nước giải khát'],
    keywords: ['juice', 'soda', 'cola', 'drink', 'uống'],
  },
  {
    conceptKey: 'watermelon',
    svgKind: 'watermelon',
    category: 'food',
    emoji: '🍉',
    bgClass: 'from-rose-50 to-emerald-100 border-rose-200',
    tagVi: 'Hoa quả',
    label: 'Dưa hấu',
    hanziExact: ['西瓜'],
    hanziParts: ['西瓜'],
    phrases: ['dưa hấu'],
    keywords: ['watermelon'],
  },
  {
    conceptKey: 'banana',
    svgKind: 'banana',
    category: 'food',
    emoji: '🍌',
    bgClass: 'from-yellow-50 to-amber-100 border-yellow-200',
    tagVi: 'Hoa quả',
    label: 'Quả chuối',
    hanziExact: ['香蕉'],
    hanziParts: ['香蕉'],
    phrases: ['quả chuối', 'trái chuối'],
    keywords: ['chuối', 'banana'],
  },
  {
    conceptKey: 'apple',
    svgKind: 'apple',
    category: 'food',
    emoji: '🍎',
    bgClass: 'from-rose-50 to-red-100 border-rose-200',
    tagVi: 'Hoa quả',
    label: 'Quả táo',
    hanziExact: ['苹果'],
    hanziParts: ['苹果'],
    phrases: ['quả táo', 'trái táo'],
    keywords: ['táo', 'apple'],
  },
  {
    conceptKey: 'fruit',
    svgKind: 'fruit',
    category: 'food',
    emoji: '🍊',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Hoa quả',
    label: 'Trái cây',
    hanziExact: ['水果', '葡萄', '草莓', '橘子', '橙子', '梨', '桃子', '芒果'],
    hanziParts: ['水果', '葡萄', '草莓', '橘子'],
    phrases: ['trái cây', 'hoa quả', 'quả cam', 'quả nho', 'dâu tây'],
    keywords: ['fruit', 'orange', 'grape', 'strawberry', 'mango', 'peach', 'pear'],
  },
  {
    conceptKey: 'noodles',
    svgKind: 'noodles',
    category: 'food',
    emoji: '🍜',
    bgClass: 'from-amber-50 to-orange-100 border-amber-200',
    tagVi: 'Ẩm thực',
    label: 'Mì / Phở',
    hanziExact: ['面条', '拉面', '面', '米线'],
    hanziParts: ['面条', '拉面'],
    phrases: ['mì sợi', 'ăn mì', 'một bát mì'],
    keywords: ['mì', 'bún', 'phở', 'noodle', 'noodles'],
  },
  {
    conceptKey: 'rice',
    svgKind: 'rice',
    category: 'food',
    emoji: '🍚',
    bgClass: 'from-stone-50 to-amber-100 border-amber-200',
    tagVi: 'Ẩm thực',
    label: 'Cơm',
    hanziExact: ['米饭', '饭', '早饭', '午饭', '晚饭', '炒饭', '米'],
    hanziParts: ['米饭'],
    phrases: ['bữa sáng', 'bữa trưa', 'bữa tối', 'ăn cơm', 'cơm trắng'],
    keywords: ['cơm', 'gạo', 'rice', 'breakfast', 'lunch', 'dinner'],
  },
  {
    conceptKey: 'egg',
    svgKind: 'egg',
    category: 'food',
    emoji: '🥚',
    bgClass: 'from-yellow-50 to-stone-100 border-amber-200',
    tagVi: 'Ẩm thực',
    label: 'Trứng',
    hanziExact: ['鸡蛋', '蛋'],
    hanziParts: ['鸡蛋'],
    phrases: ['trứng gà', 'quả trứng'],
    keywords: ['trứng', 'egg'],
  },
  {
    conceptKey: 'cake_snack',
    svgKind: 'cake_snack',
    category: 'food',
    emoji: '🥐',
    bgClass: 'from-pink-50 to-amber-100 border-pink-200',
    tagVi: 'Ẩm thực',
    label: 'Bánh ngọt',
    hanziExact: ['面包', '蛋糕', '包子', '饺子', '饼干', '糖', '巧克力', '月饼', '冰淇淋', '点心'],
    hanziParts: ['面包', '蛋糕', '饺子', '包子'],
    phrases: ['bánh mì', 'bánh ngọt', 'bánh bao', 'sủi cảo', 'bánh quy', 'kẹo ngọt', 'kem lạnh', 'điểm tâm', 'ăn nhẹ', 'bánh kem', 'bánh ga-tô'],
    keywords: ['bánh', 'kẹo', 'cake', 'bread', 'dumpling', 'candy', 'chocolate'],
  },
  {
    conceptKey: 'vegetable',
    svgKind: 'vegetable',
    category: 'food',
    emoji: '🥬',
    bgClass: 'from-emerald-50 to-lime-100 border-emerald-200',
    tagVi: 'Ẩm thực',
    label: 'Rau củ',
    hanziExact: ['菜', '青菜', '白菜', '蔬菜', '西红柿', '土豆', '胡萝卜'],
    hanziParts: ['青菜', '白菜', '蔬菜'],
    phrases: ['rau xanh', 'cà chua', 'khoai tây', 'cà rốt'],
    keywords: ['rau', 'vegetable', 'tomato', 'potato', 'carrot'],
  },
  {
    conceptKey: 'meat',
    svgKind: 'meat',
    category: 'food',
    emoji: '🍖',
    bgClass: 'from-rose-50 to-orange-100 border-rose-200',
    tagVi: 'Ẩm thực',
    label: 'Thịt',
    hanziExact: ['肉', '牛肉', '猪肉', '羊肉', '鸡肉'],
    hanziParts: ['肉'],
    phrases: ['thịt bò', 'thịt lợn', 'thịt heo', 'thịt gà', 'thịt dê', 'thịt cừu', 'beef', 'pork', 'mutton', 'lamb'],
    keywords: ['thịt', 'meat'],
  },
  {
    conceptKey: 'tea',
    svgKind: 'tea',
    category: 'drink',
    emoji: '🍵',
    bgClass: 'from-emerald-50 to-lime-100 border-emerald-200',
    tagVi: 'Đồ uống',
    label: 'Trà',
    hanziExact: ['茶', '绿茶', '红茶', '喝茶', '奶茶'],
    hanziParts: ['茶'],
    phrases: ['uống trà', 'trà sữa', 'trà xanh', 'green tea'],
    keywords: ['trà', 'chè', 'tea'],
  },
  {
    conceptKey: 'coffee',
    svgKind: 'coffee',
    category: 'drink',
    emoji: '☕',
    bgClass: 'from-amber-50 to-stone-200 border-amber-300',
    tagVi: 'Đồ uống',
    label: 'Cà phê',
    hanziExact: ['咖啡'],
    hanziParts: ['咖啡'],
    phrases: ['cà phê'],
    keywords: ['coffee'],
  },
  {
    conceptKey: 'milk',
    svgKind: 'milk',
    category: 'drink',
    emoji: '🥛',
    bgClass: 'from-sky-50 to-slate-100 border-sky-200',
    tagVi: 'Đồ uống',
    label: 'Sữa',
    hanziExact: ['牛奶', '奶'],
    hanziParts: ['牛奶'],
    phrases: ['sữa bò', 'uống sữa'],
    keywords: ['sữa', 'milk'],
  },
  {
    conceptKey: 'water',
    svgKind: 'water',
    category: 'drink',
    emoji: '💧',
    bgClass: 'from-cyan-50 to-sky-100 border-cyan-200',
    tagVi: 'Đồ uống',
    label: 'Nước',
    hanziExact: ['水', '开水', '喝水', '矿泉水'],
    phrases: ['uống nước', 'nước lọc', 'nước ấm'],
    keywords: ['nước', 'water'],
  },
  {
    conceptKey: 'eat_bowl',
    svgKind: 'eat_bowl',
    category: 'food',
    emoji: '🥣',
    bgClass: 'from-orange-50 to-yellow-100 border-orange-200',
    tagVi: 'Ẩm thực',
    label: 'Ăn uống',
    hanziExact: ['吃', '好吃', '饿', '饱', '做饭', '餐馆', '饭馆', '碗', '筷子', '菜单', '点菜', '服务员'],
    phrases: ['ăn ngon', 'nhà hàng', 'quán ăn', 'đói bụng', 'nấu ăn', 'thực đơn', 'gọi món', 'nhân viên phục vụ', 'bồi bàn'],
    keywords: ['ăn', 'ngon', 'đói', 'no', 'đũa', 'bát', 'eat', 'delicious', 'hungry'],
  },

  // ======================== HOME & OBJECTS (10) ========================
  {
    conceptKey: 'chair',
    svgKind: 'chair',
    category: 'home',
    emoji: '🪑',
    bgClass: 'from-amber-50 to-orange-100 border-amber-200',
    tagVi: 'Đồ vật',
    label: 'Cái ghế',
    hanziExact: ['椅子', '座位', '坐'],
    hanziParts: ['椅子'],
    phrases: ['cái ghế', 'ghế ngồi'],
    keywords: ['ghế', 'chair', 'seat', 'ngồi'],
  },
  {
    conceptKey: 'table',
    svgKind: 'table',
    category: 'home',
    emoji: '🪵',
    bgClass: 'from-amber-50 to-stone-100 border-amber-200',
    tagVi: 'Đồ vật',
    label: 'Cái bàn',
    hanziExact: ['桌子', '书桌', '餐桌'],
    hanziParts: ['桌子', '书桌'],
    phrases: ['cái bàn', 'bàn học', 'bàn ăn'],
    keywords: ['bàn', 'table', 'desk'],
  },
  {
    conceptKey: 'bed',
    svgKind: 'bed',
    category: 'home',
    emoji: '🛏️',
    bgClass: 'from-indigo-50 to-sky-100 border-indigo-200',
    tagVi: 'Nhà cửa',
    label: 'Cái giường',
    hanziExact: ['床', '起床'],
    phrases: ['cái giường', 'thức dậy'],
    keywords: ['giường', 'bed'],
  },
  {
    conceptKey: 'lamp',
    svgKind: 'lamp',
    category: 'home',
    emoji: '💡',
    bgClass: 'from-yellow-50 to-amber-100 border-yellow-200',
    tagVi: 'Đồ vật',
    label: 'Đèn',
    hanziExact: ['灯', '台灯', '电灯'],
    hanziParts: ['灯'],
    phrases: ['bóng đèn', 'đèn bàn', 'bật đèn'],
    keywords: ['đèn', 'lamp', 'light'],
  },
  {
    conceptKey: 'door_window',
    svgKind: 'door_window',
    category: 'home',
    emoji: '🚪',
    bgClass: 'from-amber-50 to-stone-100 border-amber-200',
    tagVi: 'Nhà cửa',
    label: 'Cửa / Phòng',
    hanziExact: ['门', '窗户', '开', '关', '开门', '关门'],
    hanziParts: ['窗户'],
    phrases: ['mở cửa', 'đóng cửa', 'cửa sổ', 'cửa ra vào'],
    keywords: ['cửa', 'door', 'window', 'open', 'close'],
  },
  {
    conceptKey: 'cup_glass',
    svgKind: 'cup_glass',
    category: 'object',
    emoji: '🥤',
    bgClass: 'from-sky-50 to-amber-50 border-sky-200',
    tagVi: 'Đồ vật',
    label: 'Cái cốc',
    hanziExact: ['杯子', '茶杯', '水杯', '瓶子'],
    hanziParts: ['杯子'],
    phrases: ['cái cốc', 'cái ly', 'cốc nước'],
    keywords: ['cốc', 'ly', 'chén', 'cup', 'glass', 'bottle'],
  },
  {
    conceptKey: 'phone',
    svgKind: 'phone',
    category: 'object',
    emoji: '📱',
    bgClass: 'from-sky-50 to-indigo-100 border-sky-200',
    tagVi: 'Công nghệ',
    label: 'Điện thoại',
    hanziExact: ['手机', '电话', '电脑', '电视', '上网', '电影'],
    hanziParts: ['手机', '电话', '电脑', '电视'],
    phrases: ['điện thoại', 'máy tính', 'ti vi', 'xem phim', 'điều hòa', 'lên mạng', 'go online'],
    keywords: ['phone', 'computer', 'television', 'tv', 'internet', 'movie'],
  },
  {
    conceptKey: 'clothes',
    svgKind: 'clothes',
    category: 'object',
    emoji: '👕',
    bgClass: 'from-pink-50 to-sky-100 border-pink-200',
    tagVi: 'Trang phục',
    label: 'Quần áo',
    hanziExact: ['衣服', '裤子', '裙子', '鞋子', '帽子', '穿', '袜子', '眼镜'],
    hanziParts: ['衣服', '裤子', '裙子', '鞋子'],
    phrases: ['quần áo', 'cái quần', 'cái áo', 'đôi giày', 'cái mũ', 'chân váy'],
    keywords: ['áo', 'quần', 'váy', 'giày', 'dép', 'mũ', 'mặc', 'clothes', 'shirt', 'pants', 'shoes', 'hat'],
  },
  {
    conceptKey: 'toy_kite',
    svgKind: 'toy_kite',
    category: 'object',
    emoji: '🪁',
    bgClass: 'from-sky-50 to-amber-100 border-sky-200',
    tagVi: 'Đồ chơi',
    label: 'Đồ chơi',
    hanziExact: ['风筝', '玩具', '礼物'],
    hanziParts: ['风筝', '玩具'],
    phrases: ['cánh diều', 'thả diều', 'đồ chơi', 'quà tặng'],
    keywords: ['diều', 'kite', 'toy', 'gift', 'present'],
  },
  {
    conceptKey: 'house_home',
    svgKind: 'house_home',
    category: 'home',
    emoji: '🏠',
    bgClass: 'from-amber-50 to-orange-100 border-amber-200',
    tagVi: 'Ngôi nhà',
    label: 'Ngôi nhà',
    hanziExact: ['家', '房间', '卧室', '客厅', '厨房', '厕所', '洗手间', '住'],
    hanziParts: ['房间'],
    phrases: ['căn phòng', 'về nhà', 'ngôi nhà', 'phòng ngủ', 'phòng khách', 'nhà / gia đình'],
    keywords: ['nhà', 'phòng', 'home', 'house', 'room', 'apartment'],
  },

  // ======================== TRANSPORT & PLACES (7) ========================
  {
    conceptKey: 'plane',
    svgKind: 'plane',
    category: 'transport',
    emoji: '✈️',
    bgClass: 'from-sky-50 to-indigo-100 border-sky-200',
    tagVi: 'Di chuyển',
    label: 'Máy bay',
    hanziExact: ['飞机', '飞机场', '机场', '飞'],
    hanziParts: ['飞机'],
    phrases: ['máy bay', 'sân bay', 'bay lên'],
    keywords: ['plane', 'airplane', 'airport', 'fly'],
  },
  {
    conceptKey: 'train',
    svgKind: 'train',
    category: 'transport',
    emoji: '🚄',
    bgClass: 'from-sky-50 to-blue-100 border-sky-200',
    tagVi: 'Di chuyển',
    label: 'Tàu hỏa',
    hanziExact: ['火车', '地铁', '高铁', '火车站', '站', '车厢'],
    hanziParts: ['火车', '地铁', '高铁'],
    phrases: ['tàu hỏa', 'tàu điện', 'tàu điện ngầm', 'xe lửa', 'nhà ga', 'toa tàu', 'toa xe'],
    keywords: ['train', 'subway', 'metro', 'station'],
  },
  {
    conceptKey: 'bicycle',
    svgKind: 'bicycle',
    category: 'transport',
    emoji: '🚲',
    bgClass: 'from-emerald-50 to-sky-100 border-emerald-200',
    tagVi: 'Di chuyển',
    label: 'Xe đạp',
    hanziExact: ['自行车', '骑车', '骑'],
    hanziParts: ['自行车'],
    phrases: ['xe đạp', 'đạp xe'],
    keywords: ['bicycle', 'bike'],
  },
  {
    conceptKey: 'boat',
    svgKind: 'boat',
    category: 'transport',
    emoji: '⛵',
    bgClass: 'from-cyan-50 to-blue-100 border-cyan-200',
    tagVi: 'Di chuyển',
    label: 'Thuyền',
    hanziExact: ['船', '小船', '轮船'],
    hanziParts: ['船'],
    phrases: ['con thuyền', 'tàu thủy'],
    keywords: ['thuyền', 'tàu', 'boat', 'ship'],
  },
  {
    conceptKey: 'car_taxi',
    svgKind: 'car_taxi',
    category: 'transport',
    emoji: '🚕',
    bgClass: 'from-amber-50 to-sky-100 border-amber-200',
    tagVi: 'Di chuyển',
    label: 'Ô tô / Đi lại',
    hanziExact: ['车', '汽车', '出租车', '公共汽车', '公交车', '开车', '去', '来', '走', '回'],
    hanziParts: ['汽车', '出租车'],
    phrases: ['ô tô', 'xe hơi', 'xe buýt', 'xe taxi', 'đi học', 'đi làm', 'quay về'],
    keywords: ['xe', 'đi', 'car', 'taxi', 'bus', 'drive', 'go', 'come', 'walk'],
  },
  {
    conceptKey: 'landmark_china',
    svgKind: 'landmark_china',
    category: 'culture',
    emoji: '🏯',
    bgClass: 'from-red-50 to-amber-100 border-red-200',
    tagVi: 'Văn hóa',
    label: 'Trung Quốc',
    hanziExact: ['中国', '北京', '上海', '长城', '天安门', '故宫', '汉语', '中文'],
    hanziParts: ['中国', '北京', '汉语', '中文'],
    phrases: ['trung quốc', 'bắc kinh', 'thượng hải', 'tiếng trung', 'tiếng hán', 'vạn lý trường thành', 'cố cung', 'tử cấm thành', 'forbidden city'],
    keywords: ['china', 'beijing', 'chinese'],
  },
  {
    conceptKey: 'park_street',
    svgKind: 'park_street',
    category: 'place',
    emoji: '🏞️',
    bgClass: 'from-emerald-50 to-sky-100 border-emerald-200',
    tagVi: 'Địa điểm',
    label: 'Địa điểm',
    hanziExact: ['公园', '街道', '路', '地方', '动物园', '图书馆', '邮局', '银行', '城市'],
    hanziParts: ['公园', '街道', '邮局'],
    phrases: ['công viên', 'đường phố', 'địa điểm', 'sở thú', 'thư viện', 'bưu điện', 'thành phố'],
    keywords: ['phố', 'đường', 'nơi', 'chỗ', 'park', 'street', 'road', 'place', 'city', 'zoo'],
  },

  // ======================== FAMILY & PEOPLE (7) ========================
  {
    conceptKey: 'grandparents',
    svgKind: 'grandparents',
    category: 'family',
    emoji: '👴',
    bgClass: 'from-amber-50 to-rose-100 border-amber-200',
    tagVi: 'Gia đình',
    label: 'Ông bà',
    hanziExact: ['爷爷', '奶奶', '外公', '外婆', '老人'],
    hanziParts: ['爷爷', '奶奶', '外公', '外婆'],
    phrases: ['ông nội', 'bà nội', 'ông ngoại', 'bà ngoại', 'ông bà'],
    keywords: ['grandpa', 'grandma', 'grandfather', 'grandmother'],
  },
  {
    conceptKey: 'parents',
    svgKind: 'parents',
    category: 'family',
    emoji: '👨‍👩‍👧',
    bgClass: 'from-rose-50 to-amber-100 border-rose-200',
    tagVi: 'Gia đình',
    label: 'Bố mẹ',
    hanziExact: ['爸爸', '妈妈', '父亲', '母亲', '父母'],
    hanziParts: ['爸爸', '妈妈', '父母'],
    phrases: ['bố mẹ', 'ba mẹ', 'cha mẹ'],
    keywords: ['bố', 'mẹ', 'cha', 'má', 'father', 'mother', 'dad', 'mom', 'parents'],
  },
  {
    conceptKey: 'family',
    svgKind: 'family',
    category: 'family',
    emoji: '👨‍👩‍👧‍👦',
    bgClass: 'from-rose-50 to-amber-100 border-rose-200',
    tagVi: 'Gia đình',
    label: 'Gia đình',
    hanziExact: ['家人', '哥哥', '姐姐', '弟弟', '妹妹', '叔叔', '阿姨'],
    phrases: ['gia đình', 'anh trai', 'chị gái', 'em trai', 'em gái', 'nhà mình'],
    keywords: ['family', 'brother', 'sister'],
  },
  {
    conceptKey: 'boy_male',
    svgKind: 'boy_male',
    category: 'people',
    emoji: '👦',
    bgClass: 'from-sky-50 to-blue-100 border-sky-200',
    tagVi: 'Con người',
    label: 'Bạn nam',
    hanziExact: ['男', '男孩', '男人', '先生', '他', '儿子'],
    phrases: ['con trai', 'bé trai', 'bạn nam', 'ông ấy', 'anh ấy'],
    keywords: ['nam', 'boy', 'man', 'he', 'him'],
  },
  {
    conceptKey: 'girl_female',
    svgKind: 'girl_female',
    category: 'people',
    emoji: '👧',
    bgClass: 'from-pink-50 to-rose-100 border-pink-200',
    tagVi: 'Con người',
    label: 'Bạn nữ',
    hanziExact: ['女', '女孩', '女人', '小姐', '她', '女儿'],
    phrases: ['con gái', 'bé gái', 'bạn nữ', 'cô ấy', 'chị ấy'],
    keywords: ['nữ', 'girl', 'woman', 'female', 'she', 'her'],
  },
  {
    conceptKey: 'child_kid',
    svgKind: 'child_kid',
    category: 'people',
    emoji: '🧒',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Con người',
    label: 'Em bé',
    hanziExact: ['孩子', '小孩', '宝宝', '小朋友', '我', '你'],
    phrases: ['em bé', 'trẻ em', 'trẻ nhỏ', 'con cái', 'con nít', 'tôi / mình'],
    keywords: ['bé', 'child', 'kid', 'children', 'baby', 'tôi', 'mình'],
  },
  {
    conceptKey: 'friend',
    svgKind: 'friend',
    category: 'people',
    emoji: '🤝',
    bgClass: 'from-emerald-50 to-amber-100 border-emerald-200',
    tagVi: 'Bạn bè',
    label: 'Bạn bè',
    hanziExact: ['朋友', '好朋友', '同学', '大家', '人们', '人'],
    hanziParts: ['朋友', '同学'],
    phrases: ['bạn bè', 'bạn thân', 'bạn học', 'mọi người'],
    keywords: ['friend', 'classmate', 'people', 'người'],
  },

  // ======================== SCHOOL, STUDY & LANGUAGE (7) ========================
  {
    conceptKey: 'teacher',
    svgKind: 'teacher',
    category: 'school',
    emoji: '👩‍🏫',
    bgClass: 'from-red-50 to-amber-100 border-red-200',
    tagVi: 'Trường học',
    label: 'Thầy cô',
    hanziExact: ['老师', '教师', '校长'],
    hanziParts: ['老师'],
    phrases: ['giáo viên', 'thầy giáo', 'cô giáo', 'thầy cô'],
    keywords: ['thầy', 'teacher', 'professor'],
  },
  {
    conceptKey: 'student_bag',
    svgKind: 'student_bag',
    category: 'school',
    emoji: '🎒',
    bgClass: 'from-sky-50 to-indigo-100 border-sky-200',
    tagVi: 'Học tập',
    label: 'Học tập',
    hanziExact: ['学生', '学校', '教室', '书包', '上课', '下课', '学习', '学', '年级', '班'],
    hanziParts: ['学校', '学生', '书包', '学习'],
    phrases: ['học sinh', 'trường học', 'lớp học', 'cặp sách', 'vào lớp', 'tan học', 'tiết học'],
    keywords: ['học', 'trường', 'lớp', 'school', 'student', 'study', 'learn', 'class'],
  },
  {
    conceptKey: 'book_read',
    svgKind: 'book_read',
    category: 'school',
    emoji: '📖',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Học tập',
    label: 'Sách / Đọc',
    hanziExact: ['书', '课本', '看书', '读书', '读', '故事', '报纸', '新闻'],
    hanziParts: ['书'],
    phrases: ['đọc sách', 'quyển sách', 'sách giáo khoa', 'tin tức', 'câu chuyện'],
    keywords: ['sách', 'đọc', 'truyện', 'báo', 'book', 'read', 'story', 'news'],
  },
  {
    conceptKey: 'pen_write',
    svgKind: 'pen_write',
    category: 'school',
    emoji: '✏️',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Học tập',
    label: 'Bút / Viết',
    hanziExact: ['笔', '铅笔', '钢笔', '写', '写字', '作业', '本子', '尺子'],
    hanziParts: ['笔', '作业'],
    phrases: ['bút chì', 'bút bi', 'viết chữ', 'bài tập về nhà', 'bài tập', 'thước kẻ'],
    keywords: ['bút', 'viết', 'vở', 'pen', 'pencil', 'write', 'homework'],
  },
  {
    conceptKey: 'calligraphy',
    svgKind: 'calligraphy',
    category: 'culture',
    emoji: '🖌️',
    bgClass: 'from-stone-50 to-amber-100 border-amber-300',
    tagVi: 'Văn hóa',
    label: 'Thư pháp',
    hanziExact: ['书法', '毛笔', '画', '画画', '汉字', '字', '词'],
    hanziParts: ['书法', '毛笔', '汉字'],
    phrases: ['thư pháp', 'bút lông', 'vẽ tranh', 'chữ hán', 'hoa văn'],
    keywords: ['vẽ', 'calligraphy', 'paint', 'draw', 'character'],
  },
  {
    conceptKey: 'math_exam',
    svgKind: 'math_exam',
    category: 'school',
    emoji: '📝',
    bgClass: 'from-indigo-50 to-sky-100 border-indigo-200',
    tagVi: 'Học tập',
    label: 'Kiểm tra',
    hanziExact: ['考试', '考', '题', '问题', '成绩', '数学', '复习'],
    hanziParts: ['考试', '数学'],
    phrases: ['kiểm tra', 'thi cử', 'môn toán', 'toán học', 'mathematics', 'ôn tập', 'bài thi'],
    keywords: ['thi', 'toán', 'exam', 'test', 'math', 'score'],
  },
  {
    conceptKey: 'language_globe',
    svgKind: 'language_globe',
    category: 'school',
    emoji: '🌐',
    bgClass: 'from-cyan-50 to-indigo-100 border-cyan-200',
    tagVi: 'Ngôn ngữ',
    label: 'Ngôn ngữ',
    hanziExact: ['英语', '英文', '语言', '普通话', '世界', '国家', '国', '地球', '越南', '英国', '美国', '埃及'],
    hanziParts: ['英语', '世界', '国家'],
    phrases: ['tiếng anh', 'tiếng việt', 'ngoại ngữ', 'thế giới', 'đất nước', 'quốc gia', 'trái đất', 'việt nam', 'nước anh', 'nước mỹ', 'nước pháp', 'nước đức', 'nước nhật', 'nước nga', 'nước ngoài', 'ai cập'],
    keywords: ['english', 'language', 'world', 'country', 'earth'],
  },

  // ======================== GREETING, EMOTION & COMM (7) ========================
  {
    conceptKey: 'greeting_wave',
    svgKind: 'greeting_wave',
    category: 'greeting',
    emoji: '👋',
    bgClass: 'from-rose-50 to-pink-100 border-rose-200',
    tagVi: 'Giao tiếp',
    label: 'Chào hỏi',
    hanziExact: ['你好', '您好', '再见', '早上好', '晚安', '欢迎', '请问'],
    phrases: ['xin chào', 'tạm biệt', 'chào buổi sáng', 'chào mừng', 'xin hỏi'],
    keywords: ['chào', 'hello', 'hi', 'goodbye', 'bye', 'welcome'],
  },
  {
    conceptKey: 'thank_bow',
    svgKind: 'thank_bow',
    category: 'greeting',
    emoji: '🙏',
    bgClass: 'from-amber-50 to-rose-100 border-amber-200',
    tagVi: 'Lễ phép',
    label: 'Cảm ơn / Xin lỗi',
    hanziExact: ['谢谢', '不客气', '对不起', '没关系', '请'],
    phrases: ['cảm ơn', 'xin lỗi', 'không có gì', 'xin mời'],
    keywords: ['thank', 'sorry', 'please', 'excuse'],
  },
  {
    conceptKey: 'heart_love',
    svgKind: 'heart_love',
    category: 'emotion',
    emoji: '❤️',
    bgClass: 'from-rose-50 to-red-100 border-rose-200',
    tagVi: 'Cảm xúc',
    label: 'Yêu thích',
    hanziExact: ['爱', '喜欢', '心', '关心'],
    phrases: ['yêu thích', 'thương yêu'],
    keywords: ['yêu', 'thích', 'thương', 'love', 'like', 'heart'],
  },
  {
    conceptKey: 'happy_smile',
    svgKind: 'happy_smile',
    category: 'emotion',
    emoji: '😄',
    bgClass: 'from-yellow-50 to-amber-100 border-yellow-200',
    tagVi: 'Cảm xúc',
    label: 'Vui vẻ',
    hanziExact: ['高兴', '快乐', '开心', '笑', '可爱', '有趣', '漂亮', '好看'],
    phrases: ['vui vẻ', 'hạnh phúc', 'đáng yêu', 'xinh đẹp'],
    keywords: ['vui', 'cười', 'đẹp', 'happy', 'glad', 'smile', 'cute', 'pretty'],
  },
  {
    conceptKey: 'sad_cry',
    svgKind: 'sad_cry',
    category: 'emotion',
    emoji: '😢',
    bgClass: 'from-sky-50 to-indigo-100 border-sky-200',
    tagVi: 'Cảm xúc',
    label: 'Buồn / Lo lắng',
    hanziExact: ['难过', '伤心', '哭', '累', '生气', '害怕', '担心', '惭愧', '不好意思'],
    phrases: ['buồn bã', 'lo lắng', 'tức giận', 'sợ hãi', 'hổ thẹn', 'xấu hổ', 'áy náy', 'ngại ngùng', 'nóng vội', 'nóng nảy', 'nóng lòng', 'bi ai', 'gượng gạo', 'khó chịu'],
    keywords: ['buồn', 'khóc', 'mệt', 'giận', 'sad', 'cry', 'tired', 'angry'],
  },
  {
    conceptKey: 'speak_chat',
    svgKind: 'speak_chat',
    category: 'action',
    emoji: '💬',
    bgClass: 'from-sky-50 to-emerald-100 border-sky-200',
    tagVi: 'Giao tiếp',
    label: 'Trò chuyện',
    hanziExact: ['说', '说话', '聊天', '听', '告诉', '回答', '问', '叫', '名字', '唱歌', '歌', '讨论'],
    phrases: ['nói chuyện', 'trò chuyện', 'trả lời', 'tên là', 'lắng nghe', 'ca hát', 'bàn bạc', 'thảo luận', 'bàn luận', 'bàn cãi', 'hỏi han'],
    keywords: ['nói', 'nghe', 'hát', 'nhạc', 'speak', 'talk', 'listen', 'name', 'sing', 'music'],
  },
  {
    conceptKey: 'sleep_rest',
    svgKind: 'sleep_rest',
    category: 'action',
    emoji: '😴',
    bgClass: 'from-indigo-50 to-violet-100 border-indigo-200',
    tagVi: 'Sinh hoạt',
    label: 'Nghỉ ngơi',
    hanziExact: ['睡觉', '睡', '休息', '梦'],
    hanziParts: ['睡觉', '休息'],
    phrases: ['đi ngủ', 'ngủ ngon', 'nghỉ ngơi', 'giấc mơ'],
    keywords: ['ngủ', 'sleep', 'rest', 'nap', 'dream'],
  },

  // ======================== NATURE & WEATHER (9) ========================
  {
    conceptKey: 'rainbow',
    svgKind: 'rainbow',
    category: 'weather',
    emoji: '🌈',
    bgClass: 'from-pink-50 to-sky-100 border-sky-200',
    tagVi: 'Thiên nhiên',
    label: 'Cầu vồng',
    hanziExact: ['彩虹'],
    hanziParts: ['彩虹'],
    phrases: ['cầu vồng'],
    keywords: ['rainbow'],
  },
  {
    conceptKey: 'sun_hot',
    svgKind: 'sun_hot',
    category: 'weather',
    emoji: '☀️',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Thời tiết',
    label: 'Nắng nóng',
    hanziExact: ['太阳', '晴', '晴天', '热', '夏天', '阳光', '暖和'],
    hanziParts: ['太阳'],
    phrases: ['mặt trời', 'trời nắng', 'mùa hè', 'ấm áp'],
    keywords: ['nắng', 'nóng', 'sun', 'sunny', 'hot', 'summer', 'warm'],
  },
  {
    conceptKey: 'rain_cloud',
    svgKind: 'rain_cloud',
    category: 'weather',
    emoji: '🌧️',
    bgClass: 'from-sky-50 to-slate-100 border-sky-200',
    tagVi: 'Thời tiết',
    label: 'Mưa / Mây',
    hanziExact: ['雨', '下雨', '云', '阴天', '天气', '伞', '雨伞'],
    hanziParts: ['下雨', '天气'],
    phrases: ['trời mưa', 'thời tiết', 'đám mây', 'cái ô'],
    keywords: ['mưa', 'mây', 'trời', 'rain', 'cloud', 'weather', 'umbrella'],
  },
  {
    conceptKey: 'snow_cold',
    svgKind: 'snow_cold',
    category: 'weather',
    emoji: '❄️',
    bgClass: 'from-cyan-50 to-blue-100 border-cyan-200',
    tagVi: 'Thời tiết',
    label: 'Tuyết / Lạnh',
    hanziExact: ['雪', '下雪', '冷', '冬天', '冰'],
    hanziParts: ['下雪'],
    phrases: ['tuyết rơi', 'mùa đông', 'lạnh giá'],
    keywords: ['tuyết', 'lạnh', 'rét', 'snow', 'cold', 'winter', 'ice'],
  },
  {
    conceptKey: 'wind',
    svgKind: 'wind',
    category: 'weather',
    emoji: '💨',
    bgClass: 'from-teal-50 to-sky-100 border-teal-200',
    tagVi: 'Thời tiết',
    label: 'Gió / Thu',
    hanziExact: ['风', '刮风', '秋天', '凉快', '空气'],
    hanziParts: ['空气'],
    phrases: ['mùa thu', 'không khí', 'mát mẻ', 'cơn gió'],
    keywords: ['gió', 'wind', 'autumn', 'fall', 'air', 'cool'],
  },
  {
    conceptKey: 'moon_night',
    svgKind: 'moon_night',
    category: 'nature',
    emoji: '🌙',
    bgClass: 'from-indigo-50 to-slate-200 border-indigo-200',
    tagVi: 'Thiên nhiên',
    label: 'Trăng sao',
    hanziExact: ['月亮', '星星', '晚上', '夜', '黑夜'],
    hanziParts: ['月亮', '星星'],
    phrases: ['mặt trăng', 'ngôi sao', 'buổi tối', 'ban đêm'],
    keywords: ['trăng', 'sao', 'đêm', 'tối', 'moon', 'star', 'night', 'evening'],
  },
  {
    conceptKey: 'flower_spring',
    svgKind: 'flower_spring',
    category: 'nature',
    emoji: '🌸',
    bgClass: 'from-pink-50 to-emerald-100 border-pink-200',
    tagVi: 'Thiên nhiên',
    label: 'Hoa lá',
    hanziExact: ['花', '鲜花', '春天', '花园', '梅花', '荷花'],
    phrases: ['bông hoa', 'mùa xuân', 'vườn hoa'],
    keywords: ['hoa', 'flower', 'blossom', 'spring'],
  },
  {
    conceptKey: 'tree_leaf',
    svgKind: 'tree_leaf',
    category: 'nature',
    emoji: '🌳',
    bgClass: 'from-emerald-50 to-lime-100 border-emerald-200',
    tagVi: 'Thiên nhiên',
    label: 'Cây cối',
    hanziExact: ['树', '大树', '草', '小草', '叶子', '森林', '植物'],
    phrases: ['cây xanh', 'lá cây', 'bãi cỏ', 'khu rừng'],
    keywords: ['cây', 'cỏ', 'lá', 'rừng', 'tree', 'grass', 'leaf', 'forest'],
  },
  {
    conceptKey: 'mountain_river',
    svgKind: 'mountain_river',
    category: 'nature',
    emoji: '⛰️',
    bgClass: 'from-teal-50 to-emerald-100 border-teal-200',
    tagVi: 'Thiên nhiên',
    label: 'Núi sông',
    hanziExact: ['山', '爬山', '河', '海', '湖', '大海', '风景'],
    phrases: ['ngọn núi', 'leo núi', 'dòng sông', 'bờ biển', 'phong cảnh'],
    keywords: ['núi', 'sông', 'biển', 'hồ', 'mountain', 'river', 'sea', 'ocean', 'lake'],
  },

  // ======================== TIME, NUMBERS, COLORS & DIRECTIONS (10) ========================
  {
    conceptKey: 'clock_time',
    svgKind: 'clock_time',
    category: 'time',
    emoji: '⏰',
    bgClass: 'from-violet-50 to-sky-100 border-violet-200',
    tagVi: 'Thời gian',
    label: 'Đồng hồ / Giờ',
    hanziExact: ['点', '小时', '分钟', '时间', '时候', '现在', '钟', '表', '手表'],
    hanziParts: ['时间', '时候', '手表'],
    phrases: ['đồng hồ', 'thời gian', 'bây giờ', 'mấy giờ', 'lúc này'],
    keywords: ['giờ', 'phút', 'clock', 'time', 'hour', 'minute', 'watch', 'now'],
  },
  {
    conceptKey: 'calendar_day',
    svgKind: 'calendar_day',
    category: 'time',
    emoji: '📅',
    bgClass: 'from-violet-50 to-purple-100 border-violet-200',
    tagVi: 'Thời gian',
    label: 'Ngày tháng',
    hanziExact: ['天', '日', '月', '年', '今天', '明天', '昨天', '今年', '明年', '去年', '星期', '周末', '生日', '早上', '上午', '中午', '下午'],
    hanziParts: ['今天', '明天', '昨天', '星期', '生日'],
    phrases: ['hôm nay', 'ngày mai', 'hôm qua', 'năm nay', 'năm ngoái', 'sinh nhật', 'cuối tuần', 'chủ nhật', 'thứ hai', 'thứ ba', 'thứ tư', 'thứ năm', 'thứ sáu', 'thứ bảy'],
    keywords: ['ngày', 'tháng', 'tuần', 'năm', 'today', 'tomorrow', 'yesterday', 'week', 'month', 'year', 'birthday', 'day'],
  },
  {
    conceptKey: 'numbers',
    svgKind: 'numbers',
    category: 'number',
    emoji: '🔢',
    bgClass: 'from-indigo-50 to-blue-100 border-indigo-200',
    tagVi: 'Số đếm',
    label: 'Số đếm',
    hanziExact: ['零', '一', '二', '两', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千', '万', '第一', '号'],
    phrases: ['số đếm', 'một trăm', 'một nghìn', 'năm (5)', 'số năm', 'số một', 'số hai', 'số ba', 'số bốn', 'số sáu', 'số bảy', 'số tám', 'số chín', 'số mười'],
    keywords: ['số', 'một', 'hai', 'ba', 'bốn', 'sáu', 'bảy', 'tám', 'chín', 'mười', 'trăm', 'nghìn', 'number', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'hundred'],
  },
  {
    conceptKey: 'compass_dir',
    svgKind: 'compass_dir',
    category: 'direction',
    emoji: '🧭',
    bgClass: 'from-amber-50 to-cyan-100 border-amber-200',
    tagVi: 'Phương hướng',
    label: 'Phương hướng',
    hanziExact: ['东', '西', '南', '北', '左', '右', '前', '后', '上', '下', '里', '外', '中间', '旁边', '对面'],
    phrases: ['phía đông', 'phía tây', 'phía nam', 'phía bắc', 'bên trái', 'bên phải', 'phía trước', 'phía sau', 'bên trong', 'bên ngoài', 'ở giữa'],
    keywords: ['trái', 'phải', 'trên', 'dưới', 'trước', 'sau', 'đông', 'tây', 'nam', 'bắc', 'north', 'south', 'east', 'west', 'left', 'right'],
  },
  {
    conceptKey: 'color_red',
    svgKind: 'color_red',
    category: 'color',
    emoji: '🔴',
    bgClass: 'from-red-50 to-rose-100 border-red-200',
    tagVi: 'Màu sắc',
    label: 'Màu đỏ',
    hanziExact: ['红', '红色', '粉红'],
    hanziParts: ['红色'],
    phrases: ['màu đỏ', 'màu hồng'],
    keywords: ['đỏ', 'hồng', 'red', 'pink'],
  },
  {
    conceptKey: 'color_yellow',
    svgKind: 'color_yellow',
    category: 'color',
    emoji: '🟡',
    bgClass: 'from-yellow-50 to-amber-100 border-yellow-200',
    tagVi: 'Màu sắc',
    label: 'Màu vàng',
    hanziExact: ['黄', '黄色'],
    hanziParts: ['黄色'],
    phrases: ['màu vàng'],
    keywords: ['vàng', 'yellow', 'gold'],
  },
  {
    conceptKey: 'color_blue',
    svgKind: 'color_blue',
    category: 'color',
    emoji: '🔵',
    bgClass: 'from-sky-50 to-blue-100 border-sky-200',
    tagVi: 'Màu sắc',
    label: 'Xanh dương',
    hanziExact: ['蓝', '蓝色'],
    hanziParts: ['蓝色'],
    phrases: ['xanh dương', 'màu xanh dương', 'xanh nước biển', 'xanh da trời'],
    keywords: ['blue'],
  },
  {
    conceptKey: 'color_green',
    svgKind: 'color_green',
    category: 'color',
    emoji: '🟢',
    bgClass: 'from-emerald-50 to-green-100 border-emerald-200',
    tagVi: 'Màu sắc',
    label: 'Xanh lá',
    hanziExact: ['绿', '绿色'],
    hanziParts: ['绿色'],
    phrases: ['màu xanh lá', 'xanh lá', 'xanh lục', 'màu xanh'],
    keywords: ['green'],
  },
  {
    conceptKey: 'color_white',
    svgKind: 'color_white',
    category: 'color',
    emoji: '⚪',
    bgClass: 'from-stone-50 to-slate-100 border-stone-200',
    tagVi: 'Màu sắc',
    label: 'Màu trắng',
    hanziExact: ['白', '白色'],
    hanziParts: ['白色'],
    phrases: ['màu trắng'],
    keywords: ['trắng', 'white'],
  },
  {
    conceptKey: 'color_black',
    svgKind: 'color_black',
    category: 'color',
    emoji: '⚫',
    bgClass: 'from-slate-100 to-stone-200 border-slate-300',
    tagVi: 'Màu sắc',
    label: 'Màu đen',
    hanziExact: ['黑', '黑色'],
    hanziParts: ['黑色'],
    phrases: ['màu đen'],
    keywords: ['đen', 'black'],
  },

  // ======================== HEALTH, BODY & SHOPPING ========================
  {
    conceptKey: 'hospital_doctor',
    svgKind: 'hospital_doctor',
    category: 'health',
    emoji: '🩺',
    bgClass: 'from-emerald-50 to-cyan-100 border-emerald-200',
    tagVi: 'Sức khỏe',
    label: 'Bác sĩ / Y tế',
    hanziExact: ['医院', '医生', '生病', '病', '药', '发烧', '感冒', '疼', '健康', '身体', '针'],
    hanziParts: ['医院', '医生', '生病', '感冒'],
    phrases: ['bệnh viện', 'bác sĩ', 'sức khỏe', 'bị ốm', 'cảm lạnh', 'uống thuốc', 'kim tiêm', 'mũi kim'],
    keywords: ['ốm', 'bệnh', 'thuốc', 'đau', 'doctor', 'hospital', 'sick', 'medicine', 'health'],
  },
  {
    conceptKey: 'body_face',
    svgKind: 'body_face',
    category: 'body',
    emoji: '👀',
    bgClass: 'from-amber-50 to-rose-100 border-amber-200',
    tagVi: 'Cơ thể',
    label: 'Khuôn mặt',
    hanziExact: ['头', '头发', '脸', '眼睛', '鼻子', '嘴巴', '耳朵', '牙', '牙齿', '口'],
    hanziParts: ['眼睛', '鼻子', '嘴巴', '耳朵', '头发'],
    phrases: ['cái mũi', 'nước mũi', 'đôi mắt', 'khuôn mặt', 'mái tóc'],
    keywords: ['mắt', 'mũi', 'tai', 'miệng', 'răng', 'tóc', 'mặt', 'đầu', 'eye', 'nose', 'ear', 'mouth', 'face', 'hair', 'tooth'],
  },
  {
    conceptKey: 'body_hand_foot',
    svgKind: 'body_hand_foot',
    category: 'body',
    emoji: '🖐️',
    bgClass: 'from-orange-50 to-amber-100 border-orange-200',
    tagVi: 'Cơ thể',
    label: 'Tay chân',
    hanziExact: ['手', '脚', '腿', '个子'],
    phrases: ['bàn tay', 'bàn chân', 'cánh tay'],
    keywords: ['tay', 'chân', 'hand', 'foot', 'leg', 'arm'],
  },
  {
    conceptKey: 'money_shop',
    svgKind: 'money_shop',
    category: 'shopping',
    emoji: '🛍️',
    bgClass: 'from-pink-50 to-amber-100 border-pink-200',
    tagVi: 'Mua sắm',
    label: 'Mua sắm',
    hanziExact: ['钱', '块', '元', '买', '卖', '商店', '超市', '贵', '便宜', '东西', '现金', '昂贵', '打折'],
    hanziParts: ['商店', '便宜'],
    phrases: ['cửa hàng', 'siêu thị', 'supermarket', 'bao nhiêu tiền', 'mua sắm', 'tiền bạc', 'tiền mặt', 'đắt đỏ', 'giảm giá'],
    keywords: ['tiền', 'mua', 'bán', 'đắt', 'rẻ', 'shop', 'buy', 'sell', 'money', 'price', 'expensive', 'cheap'],
  },
  {
    conceptKey: 'size_compare',
    svgKind: 'size_compare',
    category: 'object',
    emoji: '📏',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Đo lường',
    label: 'Kích thước / Đo lường',
    hanziExact: ['磅'],
    phrases: ['bàn cân', 'tải trọng', 'kích thước'],
  },
];

// Stage 1: Exact Hanzi lookup map for O(1) resolution
const HANZI_EXACT_MAP = new Map<string, ConceptDef>();
for (const concept of CONCEPTS) {
  if (concept.hanziExact) {
    for (const hz of concept.hanziExact) {
      if (!HANZI_EXACT_MAP.has(hz)) {
        HANZI_EXACT_MAP.set(hz, concept);
      }
    }
  }
}

// Precompile Unicode word-boundary regexes (Stage 2 & 3)
function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileBoundaryRegex(term: string): RegExp {
  const escaped = escapeRegex(term.normalize('NFC').toLowerCase());
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, 'iu');
}

const COMPILED_PHRASES: Array<{ regex: RegExp; concept: ConceptDef; len: number }> = [];
const COMPILED_KEYWORDS: Array<{ regex: RegExp; concept: ConceptDef }> = [];

for (const concept of CONCEPTS) {
  if (concept.phrases) {
    for (const phrase of concept.phrases) {
      COMPILED_PHRASES.push({
        regex: compileBoundaryRegex(phrase),
        concept,
        len: phrase.normalize('NFC').length,
      });
    }
  }
  if (concept.keywords) {
    for (const kw of concept.keywords) {
      COMPILED_KEYWORDS.push({ regex: compileBoundaryRegex(kw), concept });
    }
  }
}

COMPILED_PHRASES.sort((a, b) => b.len - a.len);

const SAFE_FALLBACKS: Array<{
  svgKind: WordCueSvgKind;
  category: WordVisualCategory;
  emoji: string;
  bgClass: string;
  tagVi: string;
  label: string;
}> = [
  {
    svgKind: 'lantern_academy',
    category: 'culture',
    emoji: '🏮',
    bgClass: 'from-red-50 to-amber-100 border-red-200',
    tagVi: 'Học viện',
    label: 'Từ vựng KTN',
  },
  {
    svgKind: 'grammar_scroll',
    category: 'grammar',
    emoji: '📜',
    bgClass: 'from-amber-50 to-stone-100 border-amber-200',
    tagVi: 'Ngữ pháp',
    label: 'Thẻ chữ',
  },
  {
    svgKind: 'book_read',
    category: 'school',
    emoji: '📖',
    bgClass: 'from-amber-50 to-yellow-100 border-amber-200',
    tagVi: 'Học tập',
    label: 'Từ vựng',
  },
];

function toMeta(def: ConceptDef): WordVisualMeta {
  return {
    emoji: def.emoji,
    bgClass: def.bgClass,
    tagVi: def.tagVi,
    category: def.category,
    conceptKey: def.conceptKey,
    label: def.label,
    svgKind: def.svgKind,
  };
}

export function formatCueLabel(meaning: string): string {
  if (!meaning) return '';
  const withoutParens = meaning.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const primary = withoutParens.split(/[\/;]/)[0]?.trim() || withoutParens;
  return primary.replace(/[,:.\s]+$/, '').trim() || meaning.trim();
}

export function resolveWordVisual(
  meaning: string,
  _pinyin?: string,
  hanzi?: string,
  id?: string,
  meaningEn?: string
): WordVisualMeta {
  const cleanHanzi = (hanzi || '').trim();

  // Stage 1: Exact / Root Hanzi Lookup
  if (cleanHanzi) {
    const exact = HANZI_EXACT_MAP.get(cleanHanzi);
    if (exact) return toMeta(exact);

    for (const concept of CONCEPTS) {
      if (concept.hanziParts && concept.hanziParts.some((part) => cleanHanzi.includes(part))) {
        return toMeta(concept);
      }
    }
  }

  // Normalize meaning + English gloss for Unicode word-boundary matching
  const primaryLabel = formatCueLabel(meaning || '').normalize('NFC').toLowerCase();
  const rawMeaning = `${meaning || ''} ${meaningEn || ''}`.normalize('NFC').toLowerCase();
  const cleanMeaning = `${primaryLabel} ${meaningEn || ''}`.normalize('NFC').toLowerCase();

  // Explicit meaning-only precedence guards before Stage 2/3
  if (/(?:^|[^\p{L}\p{N}])không\s*\?/iu.test(rawMeaning) || /\?\s*$/.test(primaryLabel)) {
    const qConcept = CONCEPTS.find((c) => c.conceptKey === 'question_mark');
    if (qConcept) return toMeta(qConcept);
  }
  if (/(?:^|[^\p{L}\p{N}])năm\s*\(\s*5\s*\)/iu.test(rawMeaning)) {
    const nConcept = CONCEPTS.find((c) => c.conceptKey === 'numbers');
    if (nConcept) return toMeta(nConcept);
  }

  // Stage 2: Multi-word phrase boundary matches
  for (const entry of COMPILED_PHRASES) {
    if (entry.regex.test(rawMeaning) || entry.regex.test(cleanMeaning)) {
      return toMeta(entry.concept);
    }
  }

  // Stage 3: Single-word Unicode boundary matches (primary label before parenthetical raw text)
  for (const entry of COMPILED_KEYWORDS) {
    if (entry.regex.test(cleanMeaning)) {
      return toMeta(entry.concept);
    }
  }
  for (const entry of COMPILED_KEYWORDS) {
    if (entry.regex.test(rawMeaning)) {
      return toMeta(entry.concept);
    }
  }

  // Stage 4: Clean Academy / Grammar fallback (never random animals or food)
  if (/(lượng từ|trợ từ|phó từ|liên từ|giới từ|đại từ|classifier|measure word|particle)/i.test(rawMeaning)) {
    const fb = SAFE_FALLBACKS[1];
    return {
      emoji: fb.emoji,
      bgClass: fb.bgClass,
      tagVi: fb.tagVi,
      category: fb.category,
      conceptKey: fb.svgKind,
      label: fb.label,
      svgKind: fb.svgKind,
    };
  }

  const seedStr = cleanHanzi || meaning || id || 'ktn';
  const code = Array.from(seedStr).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const fb = SAFE_FALLBACKS[code % SAFE_FALLBACKS.length];
  return {
    emoji: fb.emoji,
    bgClass: fb.bgClass,
    tagVi: fb.tagVi,
    category: fb.category,
    conceptKey: fb.svgKind,
    label: fb.label,
    svgKind: fb.svgKind,
  };
}

export function getWordVisualMeta(word: {
  hanzi: string;
  meaning: string;
  meaningEn?: string;
  pinyin?: string;
  id?: string;
}): WordVisualMeta {
  return resolveWordVisual(word.meaning, word.pinyin, word.hanzi, word.id, word.meaningEn);
}
