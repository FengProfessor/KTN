import json
import os
import re

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
BUNDLES_DIR = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons")
OVERLAYS_TS = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hskPdfOverlays.ts")
SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"
MEASURED_PATH = os.path.join(SCRATCH_DIR, "measured_overlays_all.json")

TONE_GROUPS = {
    "a": "āáǎà",
    "o": "ōóǒò",
    "e": "ēéěè",
    "i": "īíǐì",
    "u": "ūúǔù",
    "ü": "ǖǘǚǜ",
}

TONE_NUM_MAP = {}
TONE_STRIP_MAP = {}
for base_ch, marked in TONE_GROUPS.items():
    for idx_t, ch in enumerate(marked, start=1):
        TONE_NUM_MAP[ch] = idx_t
        TONE_STRIP_MAP[ch] = base_ch


def strip_tones(s: str) -> str:
    return "".join(TONE_STRIP_MAP.get(c, c) for c in s)


def detect_tone_num(s: str) -> int:
    for c in s:
        if c in TONE_NUM_MAP:
            return TONE_NUM_MAP[c]
    return 0


def pinyin_tone_choices(base: str) -> list[str]:
    lower = base.lower()
    if "a" in lower:
        tidx = lower.index("a")
    elif "o" in lower:
        tidx = lower.index("o")
    elif "e" in lower:
        tidx = lower.index("e")
    elif "iu" in lower:
        tidx = lower.index("iu") + 1
    elif "ui" in lower:
        tidx = lower.index("ui") + 1
    else:
        tidx = max((i for i, ch in enumerate(lower) if ch in TONE_GROUPS), default=-1)
    ch = lower[tidx]
    tones = TONE_GROUPS[ch]
    return [base[:tidx] + tones[t] + base[tidx + 1 :] for t in range(4)]


def make_final_accepted(fin: str, initial: str = "") -> list[str]:
    plain = strip_tones(fin)
    tnum = detect_tone_num(fin)
    cands = [fin]
    if initial in ("j", "q", "x") and "u" in plain:
        # Learners often type ü or v after j/q/x
        ü_ver = fin.replace("u", "ü").replace("ū", "ǖ").replace("ú", "ǘ").replace("ǔ", "ǚ").replace("ù", "ǜ")
        if ü_ver not in cands:
            cands.append(ü_ver)
    if tnum > 0:
        cands.append(f"{plain}{tnum}")
        if initial in ("j", "q", "x") and "u" in plain:
            cands.append(f"{plain.replace('u', 'v')}{tnum}")
    if plain not in cands:
        cands.append(plain)
    if initial in ("j", "q", "x") and "u" in plain:
        vplain = plain.replace("u", "v")
        if vplain not in cands:
            cands.append(vplain)
    return list(dict.fromkeys(cands))


def make_initial_qs(lnum: int, prefix_id: str, page_num: int, start_num: int, items: list[tuple[str, str, str]], audio_slice: dict) -> list[dict]:
    """items = [(official_initial, printed_final, official_full)]"""
    qs = []
    for idx, (ini, pfin, full) in enumerate(items, start=1):
        qs.append({
            "id": f"hsk1-l{lnum}-{prefix_id}-{idx}",
            "num": start_num + idx - 1,
            "type": "write_pinyin_hanzi",
            "pageNum": page_num,
            "blankBeforeZh": f"({idx}) ",
            "blankAfterZh": pfin,
            "blankPinyin": f"Nghe âm tiết và điền thanh mẫu trước “{pfin}”",
            "promptZh": f"____ {pfin}",
            "promptVi": f"Điền thanh mẫu nghe được trước phần vần “{pfin}”.",
            "acceptedAnswers": [ini],
            "hintVi": f"Chỉ gõ chữ cái thanh mẫu đứng đầu âm tiết (ví dụ: {ini}).",
            "explanationVi": f"Băng đọc “{full}” -> thanh mẫu đúng là “{ini}”.",
        })
    return qs


def make_final_qs(lnum: int, prefix_id: str, page_num: int, start_num: int, items: list[tuple[str, str, str]]) -> list[dict]:
    """items = [(printed_initial, official_final, official_full)]"""
    qs = []
    for idx, (pini, ofin, full) in enumerate(items, start=1):
        tnum = detect_tone_num(ofin)
        qs.append({
            "id": f"hsk1-l{lnum}-{prefix_id}-{idx}",
            "num": start_num + idx - 1,
            "type": "write_pinyin_hanzi",
            "pageNum": page_num,
            "blankBeforeZh": f"({idx}) {pini}",
            "blankAfterZh": "",
            "blankPinyin": f"Nghe âm tiết bắt đầu bằng “{pini}” và điền vận mẫu kèm thanh điệu",
            "promptZh": f"{pini} ____",
            "promptVi": f"Điền vận mẫu của âm tiết bắt đầu bằng “{pini}”.",
            "acceptedAnswers": make_final_accepted(ofin, pini),
            "hintVi": f"Có thể gõ kèm dấu thanh (“{ofin}”) hoặc số thanh (“{strip_tones(ofin)}{tnum}”), hoặc không dấu (“{strip_tones(ofin)}”).",
            "explanationVi": f"Băng đọc “{full}” (thanh {tnum}) -> vận mẫu chuẩn là “{ofin}”.",
        })
    return qs


def make_tone_qs(lnum: int, prefix_id: str, page_num: int, start_num: int, items: list[tuple[str, str]]) -> list[dict]:
    """items = [(printed_base, official_syllable)]"""
    qs = []
    for idx, (base, ans) in enumerate(items, start=1):
        tnum = detect_tone_num(ans)
        choices = pinyin_tone_choices(base)
        qs.append({
            "id": f"hsk1-l{lnum}-{prefix_id}-{idx}",
            "num": start_num + idx - 1,
            "type": "listen_mcq",
            "pageNum": page_num,
            "transcriptZh": ans,
            "transcriptPinyin": ans,
            "transcriptVi": f"Băng đọc âm tiết “{ans}” (thanh {tnum}).",
            "options": [{"key": c, "labelZh": c} for c in choices],
            "acceptedAnswers": [ans],
            "hintVi": f"Nghe cao độ thanh {tnum} của âm “{base}” rồi chạm chọn âm có dấu thanh đúng.",
            "explanationVi": f"Băng phát âm “{ans}” mang thanh {tnum} ({choices[tnum - 1]}).",
        })
    return qs


def make_pic_qs(lnum: int, page_num: int, start_num: int, dialogues: list[dict], official_order: list[str]) -> list[dict]:
    opts = [
        {"key": d["key"], "labelZh": d["zh"], "pinyin": d["pinyin"], "vietsub": d["vi"]}
        for d in dialogues
    ]
    by_key = {d["key"]: d for d in dialogues}
    qs = []
    for idx, key in enumerate(official_order, start=1):
        dlg = by_key[key]
        qs.append({
            "id": f"hsk1-l{lnum}-f1-pic{idx}",
            "num": start_num + idx - 1,
            "type": "listen_image_match",
            "pageNum": page_num,
            "promptZh": f"图片 {idx}",
            "promptVi": f"Chọn hội thoại phù hợp với bức tranh số {idx}.",
            "transcriptZh": dlg["zh"],
            "transcriptPinyin": dlg["pinyin"],
            "transcriptVi": dlg["vi"],
            "options": opts,
            "acceptedAnswers": [key],
            "hintVi": "Bấm nút ▶ ở hội thoại bên dưới tranh rồi đối chiếu với tình huống trong ảnh.",
            "explanationVi": f"Tranh số {idx} khớp với hội thoại {key}: {dlg['zh']} ({dlg['vi']}).",
        })
    return qs


def make_pair_section(lnum: int, page_num: int, sec_id: str, pairs: list[tuple[str, str, str]], audio_slice: dict) -> dict:
    """pairs = [(opt_a, opt_b, correct_key)]"""
    qs = []
    for idx, (a, b, key) in enumerate(pairs, start=1):
        ans_word = a if key == "A" else b
        qs.append({
            "id": f"hsk1-l{lnum}-f1-m1-{idx}",
            "num": 20 + idx,
            "type": "listen_mcq",
            "pageNum": page_num,
            "transcriptZh": f"({idx}) {ans_word}",
            "transcriptPinyin": ans_word,
            "transcriptVi": f"Băng đọc âm tiết thứ {'nhất' if key == 'A' else 'hai'}: “{ans_word}”.",
            "options": [{"key": "A", "labelZh": a}, {"key": "B", "labelZh": b}],
            "acceptedAnswers": [key],
            "hintVi": f"So sánh kỹ thanh mẫu/vận mẫu/thanh điệu giữa “{a}” và “{b}”.",
            "explanationVi": f"Đáp án chuẩn theo sách: ({idx}) {ans_word}. Chạm đúng chữ “{ans_word}” trên trang sách.",
        })
    return {
        "id": sec_id,
        "skill": "listening",
        "badge": f"File 1 · Mục 1 (Trang {page_num:02d})",
        "titleVi": "Mục 1 · Nghe chọn âm tiết đúng trong 2 lựa chọn",
        "titleZh": "听录音，选择听到的音节并大声朗读",
        "pageRange": str(page_num),
        "audioTrackMatch": audio_slice["trackMatch"],
        "guideVi": "Bấm ▶ Nghe File 1 ngay trên loa tiêu đề rồi chạm trực tiếp vào âm tiết nghe được trên trang sách.",
        "questions": qs,
    }


def build_f1_sections_for_lesson(lnum: int, slices_by_id: dict) -> tuple[list[dict], bool]:
    """Return (sections_list, prepend_before_existing)."""
    if lnum == 1:
        m2_items = [
            ("d", "à", "dà"), ("g", "ěi", "gěi"), ("p", "án", "pán"), ("b", "ù", "bù"), ("m", "ǎi", "mǎi"),
            ("l", "ěng", "lěng"), ("f", "ó", "fó"), ("h", "ǎo", "hǎo"), ("t", "óng", "tóng"), ("h", "ěn", "hěn"),
            ("b", "ān", "bān"), ("d", "ōu", "dōu"), ("k", "è", "kè"), ("n", "ǐ", "nǐ"), ("m", "áng", "máng"),
        ]
        m3_items = [
            ("t", "ā", "tā"), ("h", "ěn", "hěn"), ("m", "āo", "māo"), ("d", "ì", "dì"), ("f", "áng", "fáng"),
            ("d", "ōng", "dōng"), ("h", "àn", "hàn"), ("g", "ǒu", "gǒu"), ("p", "éng", "péng"), ("g", "ē", "gē"),
            ("k", "āi", "kāi"), ("f", "ēi", "fēi"), ("n", "ù", "nù"), ("l", "ěng", "lěng"), ("b", "ō", "bō"),
        ]
        m4_items = [
            ("lao", "lǎo"), ("neng", "néng"), ("ge", "gè"), ("ba", "bā"),
            ("fen", "fēn"), ("kan", "kàn"), ("bai", "bái"), ("li", "lǐ"),
            ("gong", "gōng"), ("mang", "máng"), ("gou", "gǒu"), ("hou", "hòu"),
        ]
        pics_dlg = [
            {"key": "①", "zh": "A: 你好！ / B: 你好！", "pinyin": "Nǐ hǎo! / Nǐ hǎo!", "vi": "Xin chào! / Xin chào! (hai người chào nhau)"},
            {"key": "②", "zh": "A: 你好！ / B: 你们好！", "pinyin": "Nǐ hǎo! / Nǐmen hǎo!", "vi": "Chào bạn! / Chào hai bạn! (một người chào hai người)"},
            {"key": "③", "zh": "A: 谢谢！ / B: 不客气！", "pinyin": "Xièxie! / Bú kèqi!", "vi": "Cảm ơn! / Không có gì!"},
        ]
        return [
            {
                "id": "hsk1-l1-sec-m2",
                "skill": "listening",
                "badge": "Mục 2 · Trang 04",
                "titleVi": "Mục 2 · Nghe viết thanh mẫu nghe được",
                "titleZh": "听录音，写出听到的声母并大声朗读",
                "pageRange": "04",
                "audioTrackMatch": "听读练",
                "guideVi": "Bấm ▶ cạnh Mục 2 và gõ chữ cái thanh mẫu đứng đầu mỗi âm tiết vào ô trên dòng kẻ.",
                "questions": make_initial_qs(1, "f1-m2", 4, 1, m2_items, slices_by_id["p04-m2"]),
            },
            {
                "id": "hsk1-l1-sec-m3",
                "skill": "listening",
                "badge": "Mục 3 · Trang 04",
                "titleVi": "Mục 3 · Nghe viết vận mẫu nghe được",
                "titleZh": "听录音，写出听到的韵母并大声朗读",
                "pageRange": "04",
                "audioTrackMatch": "听读练",
                "guideVi": "Bấm ▶ cạnh Mục 3 và điền phần vần (vận mẫu) vào sau mỗi thanh mẫu.",
                "questions": make_final_qs(1, "f1-m3", 4, 16, m3_items),
            },
            {
                "id": "hsk1-l1-sec-m4",
                "skill": "listening",
                "badge": "Mục 4 · Trang 04",
                "titleVi": "Mục 4 · Nghe và chọn thanh điệu đúng",
                "titleZh": "听录音，写出听到的声调并大声朗读",
                "pageRange": "04",
                "audioTrackMatch": "听读练",
                "guideVi": "Bấm thẳng lên từng âm tiết (lao, neng, ge...) để chọn thanh điệu 1–4 nghe được.",
                "questions": make_tone_qs(1, "f1-m4", 4, 31, m4_items),
            },
            {
                "id": "hsk1-l1-sec-m5",
                "skill": "listening",
                "badge": "Mục 5 · Trang 04",
                "titleVi": "Mục 5 · Xem tranh chọn hội thoại phù hợp",
                "titleZh": "看图片，选择正确的对话",
                "pageRange": "04",
                "audioTrackMatch": "听读练",
                "guideVi": "Chạm vào ô vuông ở góc trên bên trái mỗi ảnh để chọn hội thoại ①, ② hoặc ③.",
                "questions": make_pic_qs(1, 4, 43, pics_dlg, ["①", "③", "②"]),
            },
        ], False

    if lnum == 2:
        m1_items = [
            ("q", "ián", "qián"), ("j", "īn", "jīn"), ("x", "iǎng", "xiǎng"),
            ("j", "iào", "jiào"), ("x", "iè", "xiè"), ("q", "ǐng", "qǐng"),
            ("j", "ǐ", "jǐ"), ("q", "ù", "qù"), ("x", "ià", "xià"),
        ]
        m2_items = [
            ("j", "iàn", "jiàn"), ("x", "iě", "xiě"), ("q", "ù", "qù"), ("j", "iào", "jiào"), ("q", "ǐng", "qǐng"),
            ("x", "ué", "xué"), ("j", "iǎo", "jiǎo"), ("x", "īng", "xīng"), ("j", "iě", "jiě"), ("q", "ián", "qián"),
            ("x", "iàn", "xiàn"), ("q", "ǐ", "qǐ"), ("j", "iā", "jiā"), ("x", "iū", "xiū"), ("q", "uán", "quán"),
        ]
        m3_items = [
            ("xue", "xué"), ("jiao", "jiào"), ("qun", "qún"), ("jiu", "jiǔ"),
            ("xin", "xīn"), ("qing", "qǐng"), ("xia", "xià"), ("jia", "jiā"),
            ("qu", "qù"), ("ji", "jī"), ("xiao", "xiǎo"), ("jie", "jiě"),
        ]
        pics_dlg = [
            {"key": "①", "zh": "A: 老师，再见！ / B: 再见！", "pinyin": "Lǎoshī, zàijiàn! / Zàijiàn!", "vi": "Thưa cô/thầy, tạm biệt ạ! / Tạm biệt!"},
            {"key": "②", "zh": "A: 对不起。 / B: 没关系。", "pinyin": "Duìbuqǐ. / Méi guānxi.", "vi": "Xin lỗi. / Không sao đâu."},
            {"key": "③", "zh": "A: 很高兴认识你。 / B: 认识你我也很高兴。", "pinyin": "Hěn gāoxìng rènshi nǐ. / Rènshi nǐ wǒ yě hěn gāoxìng.", "vi": "Rất vui được làm quen với bạn. / Rất vui được quen bạn."},
            {"key": "④", "zh": "A: 大家好，我叫白家月。 / B: 白家月，你好。", "pinyin": "Dàjiā hǎo, wǒ jiào Bái Jiāyuè. / Bái Jiāyuè, nǐ hǎo.", "vi": "Chào mọi người, mình tên Bạch Gia Nguyệt. / Chào Bạch Gia Nguyệt."},
        ]
        return [
            {
                "id": "hsk1-l2-sec-m1",
                "skill": "listening",
                "badge": "Mục 1 · Trang 08",
                "titleVi": "Mục 1 · Nghe viết thanh mẫu j/q/x",
                "titleZh": "听录音，写出听到的声母并大声朗读",
                "pageRange": "08",
                "audioTrackMatch": "听读练",
                "guideVi": "Bấm ▶ cạnh Mục 1 và điền thanh mẫu j, q hoặc x nghe được vào chỗ trống.",
                "questions": make_initial_qs(2, "f1-m1", 8, 1, m1_items, slices_by_id["p08-m1"]),
            },
            {
                "id": "hsk1-l2-sec-m2",
                "skill": "listening",
                "badge": "Mục 2 · Trang 08",
                "titleVi": "Mục 2 · Nghe viết vận mẫu i/ü",
                "titleZh": "听录音，写出听到的韵母并大声朗读",
                "pageRange": "08",
                "audioTrackMatch": "听读练",
                "guideVi": "Điền vận mẫu nghe được vào dòng kẻ sau j, q, x (chú ý quy tắc bỏ hai chấm của ü sau j/q/x).",
                "questions": make_final_qs(2, "f1-m2", 8, 10, m2_items),
            },
            {
                "id": "hsk1-l2-sec-m3",
                "skill": "listening",
                "badge": "Mục 3 · Trang 08",
                "titleVi": "Mục 3 · Nghe và chọn thanh điệu đúng",
                "titleZh": "听录音，写出听到的声调并大声朗读",
                "pageRange": "08",
                "audioTrackMatch": "听读练",
                "guideVi": "Chạm vào từng âm tiết để chọn thanh điệu 1–4 nghe được.",
                "questions": make_tone_qs(2, "f1-m3", 8, 25, m3_items),
            },
            {
                "id": "hsk1-l2-sec-m4",
                "skill": "listening",
                "badge": "Mục 4 · Trang 08",
                "titleVi": "Mục 4 · Xem tranh chọn hội thoại phù hợp",
                "titleZh": "看图片，选择正确的对话",
                "pageRange": "08",
                "audioTrackMatch": "听读练",
                "guideVi": "Chạm vào ô vuông ở góc trên bên trái mỗi ảnh để chọn hội thoại ①–④.",
                "questions": make_pic_qs(2, 8, 37, pics_dlg, ["③", "①", "④", "②"]),
            },
        ], False

    if lnum == 3:
        m1_items = [
            ("s", "ān", "sān"), ("ch", "ī", "chī"), ("z", "ǒu", "zǒu"), ("zh", "èng", "zhèng"),
            ("z", "ì", "zì"), ("ch", "àng", "chàng"), ("r", "én", "rén"), ("s", "uì", "suì"),
            ("c", "ài", "cài"), ("sh", "uǐ", "shuǐ"), ("r", "ì", "rì"), ("zh", "ōng", "zhōng"),
        ]
        m2_items = [
            ("z", "ū", "zū"), ("zh", "ī", "zhī"), ("c", "ài", "cài"), ("z", "ì", "zì"), ("ch", "āo", "chāo"),
            ("r", "èn", "rèn"), ("sh", "àng", "shàng"), ("z", "ěn", "zěn"), ("r", "ì", "rì"), ("s", "ān", "sān"),
            ("ch", "uān", "chuān"), ("r", "è", "rè"), ("zh", "uō", "zhuō"), ("c", "óng", "cóng"), ("sh", "éi", "shéi"),
        ]
        m3_items = [
            ("che", "chē"), ("ren", "rén"), ("chang", "chàng"), ("zao", "zǎo"), ("shou", "shǒu"),
            ("zhen", "zhēn"), ("sui", "suì"), ("sheng", "shēng"), ("ri", "rì"), ("zhong", "zhōng"),
            ("shui", "shuǐ"), ("zuo", "zuò"), ("chuang", "chuáng"), ("shu", "shū"), ("si", "sì"),
        ]
        pics_dlg = [
            {"key": "①", "zh": "A: 我是法国人。 / B: 我也是法国人。", "pinyin": "Wǒ shì Fǎguó rén. / Wǒ yě shì Fǎguó rén.", "vi": "Tôi là người Pháp. / Tôi cũng là người Pháp."},
            {"key": "②", "zh": "A: 这是我女朋友。 / B: 你好，很高兴认识你。", "pinyin": "Zhè shì wǒ nǚpéngyou. / Nǐ hǎo, hěn gāoxìng rènshi nǐ.", "vi": "Đây là bạn gái tôi. / Chào bạn, rất vui được quen bạn."},
            {"key": "③", "zh": "A: 王老师是你的中文老师吗？ / B: 是的。", "pinyin": "Wáng lǎoshī shì nǐ de Zhōngwén lǎoshī ma? / Shì de.", "vi": "Thầy/cô Vương có phải giáo viên tiếng Trung của bạn không? / Đúng vậy."},
            {"key": "④", "zh": "A: 喂，你工作忙吗？ / B: 我工作不忙。", "pinyin": "Wèi, nǐ gōngzuò máng ma? / Wǒ gōngzuò bù máng.", "vi": "Alô, công việc bạn có bận không? / Công việc tôi không bận."},
        ]
        return [
            {
                "id": "hsk1-l3-sec-m1",
                "skill": "listening",
                "badge": "Mục 1 · Trang 11",
                "titleVi": "Mục 1 · Nghe viết thanh mẫu đầu lưỡi & uốn lưỡi",
                "titleZh": "听录音，写出听到的声母并大声朗读",
                "pageRange": "11",
                "audioTrackMatch": "听读练",
                "guideVi": "Điền thanh mẫu z/c/s hoặc zh/ch/sh/r nghe được vào chỗ trống.",
                "questions": make_initial_qs(3, "f1-m1", 11, 1, m1_items, slices_by_id["p11-m1"]),
            },
            {
                "id": "hsk1-l3-sec-m2",
                "skill": "listening",
                "badge": "Mục 2 · Trang 11",
                "titleVi": "Mục 2 · Nghe viết vận mẫu nghe được",
                "titleZh": "听录音，写出听到的韵母并大声朗读",
                "pageRange": "11",
                "audioTrackMatch": "听读练",
                "guideVi": "Điền vận mẫu kèm thanh điệu nghe được vào sau mỗi thanh mẫu.",
                "questions": make_final_qs(3, "f1-m2", 11, 13, m2_items),
            },
            {
                "id": "hsk1-l3-sec-m3",
                "skill": "listening",
                "badge": "Mục 3 · Trang 12",
                "titleVi": "Mục 3 · Nghe và chọn thanh điệu đúng",
                "titleZh": "听录音，写出听到的声调并大声朗读",
                "pageRange": "12",
                "audioTrackMatch": "听读练",
                "guideVi": "Chạm vào từng âm tiết để chọn thanh điệu 1–4 nghe được.",
                "questions": make_tone_qs(3, "f1-m3", 12, 28, m3_items),
            },
            {
                "id": "hsk1-l3-sec-m4",
                "skill": "listening",
                "badge": "Mục 4 · Trang 12",
                "titleVi": "Mục 4 · Xem tranh chọn hội thoại phù hợp",
                "titleZh": "看图片，选择正确的对话",
                "pageRange": "12",
                "audioTrackMatch": "听读练",
                "guideVi": "Chạm vào ô vuông ở góc trên bên trái mỗi ảnh để chọn hội thoại ①–④.",
                "questions": make_pic_qs(3, 12, 43, pics_dlg, ["③", "④", "①", "②"]),
            },
        ], False

    if lnum == 4:
        pairs4 = [
            ("pā", "bā", "A"), ("zì", "cì", "A"), ("náng", "láng", "B"), ("jǔ", "qǔ", "A"),
            ("mén", "méng", "A"), ("rù", "lù", "A"), ("kè", "rè", "A"), ("qǐn", "qǐng", "B"),
        ]
        return [make_pair_section(4, 15, "hsk1-l4-sec-f1-m1", pairs4, slices_by_id["p15-m1"])], True

    if lnum == 5:
        pairs5 = [
            ("gē", "kē", "A"), ("jiǎng", "qiǎng", "B"), ("cóng", "sóng", "B"), ("nìng", "lìng", "A"),
            ("jiā", "xiā", "A"), ("zuàn", "cuàn", "B"), ("tōu", "gōu", "A"), ("zhí", "shí", "B"),
        ]
        return [make_pair_section(5, 23, "hsk1-l5-sec-f1-m1", pairs5, slices_by_id["p23-m1"])], True

    if lnum == 6:
        pairs6 = [
            ("nà piān", "nàbiān", "B"), ("dōngxi", "dōngxī", "A"), ("chāoshì", "cháoshī", "A"),
            ("wǎnfàn", "wǎnfēng", "A"), ("shǒují", "shǒujī", "B"), ("diànhuà", "biànhuà", "A"),
        ]
        return [make_pair_section(6, 32, "hsk1-l6-sec-f1-m1", pairs6, slices_by_id["p32-m1"])], True

    return [], False


def main():
    with open(MEASURED_PATH, "r", encoding="utf-8") as f:
        measured = json.load(f)

    # Clean ellipsis placeholders in measured_overlays_all.json
    for lkey, cfg in measured.items():
        for pg in cfg.get("pages", []):
            for qov in pg.get("questionOverlays", []):
                if qov.get("placeholder") in ("...", "…"):
                    qov.pop("placeholder", None)
    with open(MEASURED_PATH, "w", encoding="utf-8") as f:
        json.dump(measured, f, ensure_ascii=False, indent=2)

    audio_report = json.load(open(os.path.join(SCRATCH_DIR, "audio_audit_all_report.json"), "r", encoding="utf-8"))

    # Curated vietsubNote fixes verified against official publisher key
    fixed_notes = {
        "hsk1-l01-p04-m3": [
            "Đáp án vận mẫu theo từng hàng (tổng 15 âm):",
            "Hàng 1: tā (-ā) · hěn (-ěn) · māo (-āo) · dì (-ì) · fáng (-áng)",
            "Hàng 2: dōng (-ōng) · hàn (-àn) · gǒu (-ǒu) · péng (-éng) · gē (-ē)",
            "Hàng 3: kāi (-āi) · fēi (-ēi) · nù (-ù) · lěng (-ěng) · bō (-ō)",
        ],
        "hsk1-l01-p04-m4": [
            "Đáp án thanh điệu 12 âm tiết:",
            "Hàng 1: lǎo (thanh 3) · néng (thanh 2) · gè (thanh 4) · bā (thanh 1)",
            "Hàng 2: fēn (thanh 1) · kàn (thanh 4) · bái (thanh 2) · lǐ (thanh 3)",
            "Hàng 3: gōng (thanh 1) · máng (thanh 2) · gǒu (thanh 3) · hòu (thanh 4)",
        ],
        "hsk1-l04-p15-m1": [
            "Đáp án âm tiết nghe được trong 8 cặp (1–8):",
            "(1) pā (bật hơi p ≠ b) · (2) zì (đầu lưỡi z ≠ c) · (3) láng (âm l ≠ n) · (4) jǔ (tròn môi j ≠ q)",
            "(5) mén (vận mẫu -en ≠ -eng) · (6) rù (uốn lưỡi r ≠ l) · (7) kè (bật hơi k ≠ r) · (8) qǐng (vần -ing ≠ -in)",
        ],
        "hsk1-l06-p32-m1": [
            "(1) nà piān (bài đó) — nàbiān (那边 · bên kia) → băng đọc: nàbiān",
            "(2) dōngxi (东西 · đồ vật) — dōngxī (东西 · Đông Tây) → băng đọc: dōngxi",
            "(3) chāoshì (超市 · siêu thị) — cháoshī (潮湿 · ẩm ướt) → băng đọc: chāoshì",
            "(4) wǎnfàn (晚饭 · cơm tối) — wǎnfēng (晚风 · gió tối) → băng đọc: wǎnfàn",
            "(5) shǒují (thanh 2) — shǒujī (手机 · điện thoại di động) → băng đọc: shǒujī",
            "(6) diànhuà (电话 · điện thoại) — biànhuà (变化 · thay đổi) → băng đọc: diànhuà",
        ],
    }

    for lkey, m_ov in sorted(measured.items()):
        jpath = os.path.join(BUNDLES_DIR, f"{lkey}.json")
        bundle = json.load(open(jpath, "r", encoding="utf-8"))

        # Collect existing curated practicePin notes
        old_notes = {}
        for opg in bundle["overlay"]["pages"]:
            for opp in opg.get("practicePins", []):
                old_notes[opp["id"]] = opp.get("vietsubNotes", [])

        # Merge notes into freshly measured overlay
        new_pages = []
        for mpg in m_ov["pages"]:
            pg = json.loads(json.dumps(mpg))
            for pp in pg.get("practicePins", []):
                pid = pp["id"]
                if pid in fixed_notes:
                    pp["vietsubNotes"] = fixed_notes[pid]
                elif old_notes.get(pid):
                    pp["vietsubNotes"] = old_notes[pid]
            new_pages.append(pg)

        bundle["overlay"]["titleVi"] = m_ov["titleVi"]
        bundle["overlay"]["pages"] = new_pages

        # Sync File 1 worksheet sections for HSK 1 L01..L06
        if lkey.startswith("hsk1-l0") and int(lkey[-2:]) <= 6:
            lnum = int(lkey[-2:])
            slices_by_id = {s["id"]: s for s in audio_report["lessons"][lkey]}
            f1_secs, prepend = build_f1_sections_for_lesson(lnum, slices_by_id)
            if lnum <= 3:
                bundle["worksheet"]["subtitleVi"] = "Điền thanh mẫu/vận mẫu, chọn thanh điệu và ghép tranh hội thoại trực tiếp trên trang SBT."
                bundle["worksheet"]["sections"] = f1_secs
            else:
                existing_secs = [
                    s for s in bundle["worksheet"]["sections"]
                    if not str(s.get("id", "")).startswith(f"hsk1-l{lnum}-sec-f1-")
                ]
                bundle["worksheet"]["sections"] = (f1_secs + existing_secs) if prepend else existing_secs

        with open(jpath, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, indent=2)

    # Also update HSK1_L4_OVERLAY in hskPdfOverlays.ts with tr.15 cropY + pin pos + voice_reading + p15-m1 notes (keep exam questions = 20)
    with open(OVERLAYS_TS, "r", encoding="utf-8") as f:
        ts_src = f.read()

    m4_p15 = measured["hsk1-l04"]["pages"][0]
    ts_p15_patch = {
        "pdfPage": m4_p15["pdfPage"],
        "printedPage": m4_p15["printedPage"],
        "skill": m4_p15["skill"],
        "sectionBadge": m4_p15["sectionBadge"],
        "sectionGuideVi": m4_p15["sectionGuideVi"],
        "cropY": m4_p15["cropY"],
        "inlineAction": m4_p15["inlineAction"],
        "sectionAudioPins": [
            {**sp, "id": sp["id"].replace("hsk1-l04-", "hsk1-l4-")}
            for sp in m4_p15["sectionAudioPins"]
        ],
        "practicePins": [
            {
                **pp,
                "vietsubNotes": fixed_notes.get(pp["id"], []),
            }
            for pp in m4_p15["practicePins"]
        ],
        "questionOverlays": [],
    }
    # Preserve original p15-m2..m4 notes from bundle
    b4 = json.load(open(os.path.join(BUNDLES_DIR, "hsk1-l04.json"), "r", encoding="utf-8"))
    b4_notes = {pp["id"]: pp["vietsubNotes"] for pp in b4["overlay"]["pages"][0]["practicePins"]}
    for pp in ts_p15_patch["practicePins"]:
        pp["vietsubNotes"] = b4_notes.get(pp["id"], pp["vietsubNotes"])

    # Replace first page object inside HSK1_L4_OVERLAY pages array (between "pages": [ and {"pdfPage": 26)
    pat = re.compile(
        r'(const HSK1_L4_OVERLAY: HskPdfOverlayConfig = \{.*?"pages": \[\s*)\{.*?\}(?=\s*,\s*\{\s*"pdfPage": 26)',
        re.DOTALL,
    )
    assert pat.search(ts_src), "Could not locate page 15 block in HSK1_L4_OVERLAY"
    formatted_p15 = json.dumps(ts_p15_patch, ensure_ascii=False, indent=2)
    indented_p15 = "\n".join("    " + line if idx > 0 else line for idx, line in enumerate(formatted_p15.splitlines()))
    ts_next = pat.sub(lambda m: m.group(1) + indented_p15, ts_src, count=1)
    with open(OVERLAYS_TS, "w", encoding="utf-8") as f:
        f.write(ts_next)

    print("[SYNC] Updated all 30 bundles + hskPdfOverlays.ts tr.15 successfully!")


if __name__ == "__main__":
    main()
