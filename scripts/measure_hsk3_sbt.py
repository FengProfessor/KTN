import json
import os
import sys
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_all_hsk_overlays import (
    detect_hollow_squares,
    find_ink_bands,
    nonwhite_ratio,
    nudge_pill_to_whitespace,
    nudge_pin_to_whitespace,
)

SBT_PDF = r"d:\Vibe\khongtunhi_sofl_style\assets\hsk3\docs\HSK3_SBT.pdf"
KEYS_JSON = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_official_keys.json"
OUT_JSON = r"d:\Vibe\khongtunhi_sofl_style\apps\ktn-web-v2\src\features\learning\data\hsk-lessons\hsk3-l01.json"
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk3_sbt_l01_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)

HSK3_CID = "6b1817bc5c4bbe2a8257d2ef"


def pct(v: float, total: int) -> float:
    return round(float(v) / float(total) * 100.0, 2)


def render_rgb(doc, pdf_page: int):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def detect_wide_parens_blanks(gray, xr_p, yr_p, gap_range=(42, 190)):
    """Detect all (...) parenthesized blanks in region, sorted top-to-bottom."""
    H, W = gray.shape
    x0, x1 = int(xr_p[0] / 100.0 * W), int(xr_p[1] / 100.0 * W)
    y0, y1 = int(yr_p[0] / 100.0 * H), int(yr_p[1] / 100.0 * H)
    roi = (gray[y0:y1, x0:x1] < 200).astype(np.uint8)
    nl, _, stats, _ = cv2.connectedComponentsWithStats(roi)
    parens = []
    for k in range(1, nl):
        cx, cy, cw, ch, _ = stats[k]
        if 3 <= cw <= 14 and 13 <= ch <= 36:
            parens.append((cx + x0, cy + y0, cw, ch))
    parens.sort(key=lambda p: p[0])

    cands = []
    g_min, g_max = gap_range
    for i in range(len(parens)):
        ax, ay, aw, ah = parens[i]
        for j in range(i + 1, len(parens)):
            bx, by, bw, bh = parens[j]
            gap_px = bx - (ax + aw)
            if g_min <= gap_px <= g_max and abs(ay - by) <= 7:
                inner_y0 = (min(ay, by) - y0) + 2
                inner_y1 = (max(ay + ah, by + bh) - y0) - 2
                inner_x0 = (ax + aw - x0) + 2
                inner_x1 = (bx - x0) - 2
                if inner_y1 <= inner_y0 or inner_x1 <= inner_x0:
                    continue
                mid = roi[inner_y0:inner_y1, inner_x0:inner_x1]
                if mid.size > 0 and np.mean(mid == 0) > 0.92:
                    bx_in = ax + aw + 2
                    bw_in = max(24, gap_px - 4)
                    by_in = min(ay, by) - 2
                    bh_in = max(ah, bh) + 4
                    cands.append({
                        "x": pct(bx_in, W),
                        "y": pct(by_in, H),
                        "w": pct(bw_in, W),
                        "h": pct(bh_in, H),
                        "yc": pct(by_in + bh_in * 0.5, H),
                        "gap": gap_px,
                    })
    # Group by Y band (~2.0%) and take the cleanest pair per line
    cands.sort(key=lambda c: (round(c["y"] / 2.2), abs(c["gap"] - 80)))
    dedup = []
    for c in cands:
        if not any(abs(c["y"] - d["y"]) < 2.2 for d in dedup):
            dedup.append(c)
    dedup.sort(key=lambda c: c["y"])
    return dedup


def detect_abc_row(gray, y_band_p, col_ranges_p):
    H, W = gray.shape
    y0, y1 = int(y_band_p[0] / 100.0 * H), int(y_band_p[1] / 100.0 * H)
    raw = []
    for key, (x0p, x1p) in zip(["A", "B", "C"], col_ranges_p):
        x0, x1 = int(W * x0p / 100.0), int(W * x1p / 100.0)
        dark = gray[y0:y1, x0:x1] < 190
        rx = np.where(dark.sum(axis=0) >= 2)[0]
        ry = np.where(dark.sum(axis=1) >= 2)[0]
        if len(rx) == 0 or len(ry) == 0:
            raise RuntimeError(f"Empty option {key} in y={y_band_p} col=({x0p},{x1p})")
        bx0 = max(0, int(rx[0]) + x0 - 6)
        bx1 = min(W, int(rx[-1]) + x0 + 8)
        by0 = max(0, int(ry[0]) + y0 - 4)
        by1 = min(H, int(ry[-1]) + y0 + 5)
        raw.append((key, bx0, by0, bx1, by1))
    ry0 = min(r[2] for r in raw)
    ry1 = max(r[4] for r in raw)
    return [
        {"key": k, "rect": {"x": pct(bx0, W), "y": pct(ry0, H), "w": pct(bx1 - bx0, W), "h": pct(ry1 - ry0, H)}}
        for k, bx0, _, bx1, _ in raw
    ]


def detect_write_lines(gray, xr_p=(48.0, 86.0), yr_p=(38.0, 84.0), expected=3):
    H, W = gray.shape
    x0, x1 = int(W * xr_p[0] / 100.0), int(W * xr_p[1] / 100.0)
    y0, y1 = int(H * yr_p[0] / 100.0), int(H * yr_p[1] / 100.0)
    roi = gray[y0:y1, x0:x1] < 175
    hits = np.where(roi.mean(axis=1) > 0.60)[0] + y0
    cl = []
    for y in hits:
        if not cl or y - cl[-1][-1] > 10:
            cl.append([y, y])
        else:
            cl[-1][-1] = y
    ys = [round(float(np.mean(c)) / H * 100.0, 2) for c in cl]
    if len(ys) != expected:
        raise RuntimeError(f"Expected {expected} write underlines, got {len(ys)}: {ys}")
    return ys


def draw_audit(rgb, page_cfg: dict, out_path: str):
    im = Image.fromarray(rgb)
    draw = ImageDraw.Draw(im, "RGBA")
    H, W = rgb.shape[:2]

    def px(rect):
        return (rect["x"] / 100.0 * W, rect["y"] / 100.0 * H, (rect["x"] + rect["w"]) / 100.0 * W, (rect["y"] + rect["h"]) / 100.0 * H)

    cy = page_cfg.get("cropY")
    if cy:
        top_y = cy["top"] / 100.0 * H
        bot_y = cy["bottom"] / 100.0 * H
        draw.rectangle((0, 0, W, top_y), fill=(120, 113, 108, 120))
        draw.rectangle((0, bot_y, W, H), fill=(120, 113, 108, 120))

    for sp in page_cfg.get("sectionAudioPins", []):
        sx = sp["pos"]["x"] / 100.0 * W
        sy = sp["pos"]["y"] / 100.0 * H
        draw.rounded_rectangle((sx, sy - 11, sx + 125, sy + 11), radius=10, fill=(153, 27, 27, 235), outline=(255, 255, 255, 255), width=2)

    for cue in page_cfg.get("lineCues", []):
        x0, y0, x1, y1 = px(cue["rect"])
        draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 42), outline=(185, 28, 28, 190), width=1)
        draw.line((x0, y1, x1, y1), fill=(185, 28, 28, 255), width=3)

    for qov in page_cfg.get("questionOverlays", []):
        if qov.get("playPos"):
            qx, qy = qov["playPos"]["x"] / 100.0 * W, qov["playPos"]["y"] / 100.0 * H
            draw.ellipse((qx - 13, qy - 13, qx + 13, qy + 13), fill=(153, 27, 27, 240), outline=(255, 255, 255, 255), width=2)
        if qov.get("boxRect"):
            draw.rectangle(px(qov["boxRect"]), fill=(251, 191, 36, 80), outline=(185, 28, 28, 230), width=2)
        for z in qov.get("zones", []):
            draw.rectangle(px(z["rect"]), fill=(22, 163, 74, 45), outline=(22, 163, 74, 210), width=2)
        if qov.get("infoPos"):
            ix, iy = qov["infoPos"]["x"] / 100.0 * W, qov["infoPos"]["y"] / 100.0 * H
            draw.ellipse((ix - 13, iy - 13, ix + 13, iy + 13), fill=(245, 158, 11, 240), outline=(255, 255, 255, 255), width=2)

    im.save(out_path)


def verify_ink(rgb, page_cfg: dict):
    for sp in page_cfg.get("sectionAudioPins", []):
        sx, sy = sp["pos"]["x"], sp["pos"]["y"]
        r = nonwhite_ratio(rgb, sx, sy - 0.85, sx + 13.0, sy + 0.85)
        assert r <= 2.5, f"p.{page_cfg['printedPage']} {sp['id']} pin overlap {r:.1f}%"
    for qov in page_cfg.get("questionOverlays", []):
        if qov.get("playPos"):
            qx, qy = qov["playPos"]["x"], qov["playPos"]["y"]
            r = nonwhite_ratio(rgb, qx - 2.3, qy - 1.4, qx + 2.3, qy + 1.4)
            assert r <= 2.5, f"p.{page_cfg['printedPage']} {qov['questionId']} playPos overlap {r:.1f}%"
        if qov.get("infoPos"):
            ix, iy = qov["infoPos"]["x"], qov["infoPos"]["y"]
            r = nonwhite_ratio(rgb, ix - 2.3, iy - 1.4, ix + 2.3, iy + 1.4)
            assert r <= 2.5, f"p.{page_cfg['printedPage']} {qov['questionId']} infoPos overlap {r:.1f}%"


def main():
    with open(KEYS_JSON, "r", encoding="utf-8") as f:
        keys_raw = json.load(f)
    print("Official key L1 check:\n" + keys_raw["pages"][0][:200])

    doc = fitz.open(SBT_PDF)
    pages = []

    # ---- Page 1: Chữ Hán & Thanh đa âm (inline writing photo) ----
    rgb1, _ = render_rgb(doc, 1)
    pages.append({
        "pdfPage": 1,
        "printedPage": 1,
        "skill": "writing",
        "sectionBadge": "Trang 01 · Luyện chữ Hán (问 / 间 · 发)",
        "sectionGuideVi": "Tập tô các từ/câu phân biệt chữ 问 / 间 và đọc to ví dụ chữ đa âm 发 (cháng fà / fāxiàn), rồi chụp ảnh trang viết gửi thầy/cô.",
        "cropY": {"top": 5.5, "bottom": 87.5},
        "inlineAction": "photo_writing",
        "questionOverlays": [],
    })

    # ---- Page 3: 小语讲堂 二、词语汇聚 Mục 3 (5 fill-in-the-blank items) ----
    rgb3, gray3 = render_rgb(doc, 3)
    p3_blanks = detect_wide_parens_blanks(gray3, (22.0, 76.0), (30.0, 50.0), (42, 160))
    assert len(p3_blanks) == 5, f"p.003 expected 5 blanks, got {len(p3_blanks)}: {p3_blanks}"
    p3_choices = ["男人", "女人", "年轻", "年轻人", "姐妹", "重要"]
    p3_qovs = []
    for i, b in enumerate(p3_blanks):
        ix, iy = nudge_pin_to_whitespace(rgb3, 91.5, b["yc"])
        p3_qovs.append({
            "questionId": f"hsk3-l01-v{i+1}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "blank_pick",
            "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
            "pickChoices": p3_choices,
        })
    pages.append({
        "pdfPage": 3,
        "printedPage": 3,
        "skill": "reading",
        "sectionBadge": "Trang 03 · Chọn từ điền chỗ trống (Câu 1–5)",
        "sectionGuideVi": "Chạm trực tiếp vào dấu ngoặc trống để chọn từ thích hợp điền vào câu (đọc trước bảng cụm từ phía trên để chọn nhanh).",
        "cropY": {"top": 4.0, "bottom": 52.0},
        "questionOverlays": p3_qovs,
    })

    # ---- Page 4: Nghe Phần 1 (Câu 1–3, □ square_box A-D + playPos + underline cues) ----
    rgb4, gray4 = render_rgb(doc, 4)
    p4_sq = detect_hollow_squares(gray4, x_min_p=78.0, x_max_p=92.0, y_min_p=55.0, y_max_p=82.0)
    assert len(p4_sq) == 3, f"p.004 expected 3 squares, got {len(p4_sq)}"
    sp_p1 = nudge_pill_to_whitespace(rgb4, 68.5, 18.2, w_p=13.0)
    p4_qovs = []
    for i, sq in enumerate(p4_sq):
        px_x, px_y = nudge_pin_to_whitespace(rgb4, 14.5, sq["yc"])
        ix, iy = nudge_pin_to_whitespace(rgb4, 91.5, sq["yc"])
        p4_qovs.append({
            "questionId": f"hsk3-l01-q{i+1}",
            "playPos": {"x": px_x, "y": px_y},
            "infoPos": {"x": ix, "y": iy},
            "kind": "square_box",
            "boxRect": {"x": sq["x"], "y": sq["y"], "w": sq["w"], "h": sq["h"]},
            "pickChoices": ["A", "B", "C", "D"],
        })
    p4_cues = [
        {
            "id": "hsk3-l01-sbt-ex1-l1",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 61.8,
            "endSec": 64.8,
            "rect": {"x": 24.5, "y": 55.1, "w": 22.5, "h": 1.9},
            "speaker": "Ví dụ · Nam",
            "textZh": "喂，请问张经理在吗？",
            "pinyin": "Wèi, qǐngwèn Zhāng jīnglǐ zài ma?",
            "textVi": "Alo, xin hỏi Giám đốc Trương có ở đó không ạ?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-ex1-l2",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 64.9,
            "endSec": 78.5,
            "rect": {"x": 25.5, "y": 59.0, "w": 38.0, "h": 1.9},
            "speaker": "Ví dụ · Nữ",
            "textZh": "他正在开会，您半个小时以后再打，好吗？",
            "pinyin": "Tā zhèngzài kāihuì, nín bàn ge xiǎoshí yǐhòu zài dǎ, hǎo ma?",
            "textVi": "Anh ấy đang họp, anh vui lòng gọi lại sau nửa tiếng nữa nhé!",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q1-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 90.0,
            "endSec": 110.9,
            "rect": {"x": 18.8, "y": 64.1, "w": 62.5, "h": 2.0},
            "speaker": "Câu 1",
            "textZh": "男：我不知道护照在哪儿，你帮我找找。 女：你别着急，我看看是不是在书包里。",
            "pinyin": "Wǒ bù zhīdào hùzhào zài nǎr, nǐ bāng wǒ zhǎozhao. / Nǐ bié zháojí, wǒ kànkan shì bu shì zài shūbāo lǐ.",
            "textVi": "Nam: Anh không biết hộ chiếu ở đâu rồi, em tìm giúp anh. · Nữ: Anh đừng lo, để em xem có phải trong cặp sách không.",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q2-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 116.9,
            "endSec": 132.3,
            "rect": {"x": 18.8, "y": 67.8, "w": 62.5, "h": 2.0},
            "speaker": "Câu 2",
            "textZh": "女：这是你的行李箱吗？ 男：是的，我出去旅游的时候都带着它。",
            "pinyin": "Zhè shì nǐ de xínglixiāng ma? / Shì de, wǒ chūqù lǚyóu de shíhou dōu dàizhe tā.",
            "textVi": "Nữ: Đây là va li của anh à? · Nam: Đúng vậy, mỗi lần đi du lịch tôi đều mang theo nó.",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q3-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 138.5,
            "endSec": 165.0,
            "rect": {"x": 18.8, "y": 71.6, "w": 62.5, "h": 2.0},
            "speaker": "Câu 3",
            "textZh": "男：那是我们新来的老师吗？看上去很年轻。 女：是，这个新来的老师三十多岁，但是看起来像大学生。",
            "pinyin": "Nà shì wǒmen xīn lái de lǎoshī ma? Kàn shàngqù hěn niánqīng. / Shì, sānshí duō suì, dànshì kàn qǐlái xiàng dàxuéshēng.",
            "textVi": "Nam: Kia là thầy/cô giáo mới đến phải không? Trông trẻ quá. · Nữ: Đúng rồi, hơn 30 tuổi rồi nhưng trông như sinh viên đại học.",
            "style": "underline",
        },
    ]
    pages.append({
        "pdfPage": 4,
        "printedPage": 4,
        "skill": "listening",
        "sectionBadge": "Trang 04 · Nghe Phần 1 (Câu 1–3)",
        "sectionGuideVi": "Chạm nút ▶ bên trái từng câu để nghe và xem dòng gạch chân + phụ đề chạy theo băng, rồi chạm ô vuông bên phải chọn tranh A–D.",
        "cropY": {"top": 6.5, "bottom": 85.0},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sbt-p1", "label": "Nghe Phần 1", "align": "left", "pos": {"x": sp_p1[0], "y": sp_p1[1]}, "trackMatch": "hsk3-sbt-01.mp3", "startSec": 50.0},
        ],
        "lineCues": p4_cues,
        "questionOverlays": p4_qovs,
    })

    # ---- Page 5: Nghe Phần 2 & 3 (Câu 4–10, text_zones A/B/C + playPos + underline cues) ----
    rgb5, gray5 = render_rgb(doc, 5)
    p5_cols = [(21.0, 39.5), (40.5, 60.5), (61.5, 88.0)]
    p5_rows_y = [(33.5, 36.2), (37.0, 39.8), (40.6, 43.4), (69.5, 72.2), (73.2, 76.0), (76.9, 79.6), (80.5, 83.4)]
    p5_qovs = []
    for idx, yb in enumerate(p5_rows_y):
        zones = detect_abc_row(gray5, yb, p5_cols)
        yc = round(zones[0]["rect"]["y"] + zones[0]["rect"]["h"] * 0.5, 2)
        px_x, px_y = nudge_pin_to_whitespace(rgb5, 14.5, yc)
        ix, iy = nudge_pin_to_whitespace(rgb5, 91.5, yc)
        p5_qovs.append({
            "questionId": f"hsk3-l01-q{idx+4}",
            "playPos": {"x": px_x, "y": px_y},
            "infoPos": {"x": ix, "y": iy},
            "kind": "text_zones",
            "zones": zones,
        })
    sp_p2 = nudge_pill_to_whitespace(rgb5, 65.5, 11.2, w_p=13.0)
    sp_p3 = nudge_pill_to_whitespace(rgb5, 65.5, 47.6, w_p=13.0)
    p5_cues = [
        {
            "id": "hsk3-l01-sbt-ex2-l1",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 181.5,
            "endSec": 188.2,
            "rect": {"x": 23.8, "y": 22.0, "w": 44.5, "h": 1.9},
            "speaker": "Ví dụ P.2 · Nữ",
            "textZh": "我需要搬一些椅子到楼上办公室，你能来帮忙吗？",
            "pinyin": "Wǒ xūyào bān yìxiē yǐzi dào lóushàng bàngōngshì, nǐ néng lái bāngmáng ma?",
            "textVi": "Tôi cần chuyển mấy chiếc ghế lên văn phòng tầng trên, bạn giúp tôi được không?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-ex2-l2",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 188.3,
            "endSec": 194.2,
            "rect": {"x": 23.8, "y": 24.8, "w": 29.5, "h": 1.9},
            "speaker": "Ví dụ P.2 · Nam",
            "textZh": "没问题，我再叫几个人来帮你。",
            "pinyin": "Méi wèntí, wǒ zài jiào jǐ ge rén lái bāng nǐ.",
            "textVi": "Không thành vấn đề, để tôi gọi thêm vài người đến phụ bạn.",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-ex2-l3",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 194.2,
            "endSec": 212.6,
            "rect": {"x": 23.8, "y": 27.5, "w": 24.0, "h": 1.9},
            "speaker": "Ví dụ P.2 · Hỏi",
            "textZh": "问：他们要把椅子搬到哪儿？",
            "pinyin": "Wèn: Tāmen yào bǎ yǐzi bān dào nǎr?",
            "textVi": "Hỏi: Họ định chuyển ghế đi đâu? (Đáp án B: 办公室)",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q4-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 230.2,
            "endSec": 262.8,
            "rect": {"x": 18.0, "y": 33.7, "w": 60.0, "h": 2.0},
            "speaker": "Câu 4",
            "textZh": "男：哪个是你的箱子？我帮你拿。 女：那个画着花的红箱子就是，你看，在最下面。 问：男的要帮女的做什么？",
            "pinyin": "Nǎge shì nǐ de xiāngzi? Wǒ bāng nǐ ná. / Nàge huàzhe huā de hóng xiāngzi jiùshì... / Nán de yào bāng nǚ de zuò shénme?",
            "textVi": "Nam: Cái nào là va li của em, để anh xách giúp? · Nữ: Cái va li đỏ vẽ hoa ở dưới cùng kia ạ. · Hỏi: Người nam muốn giúp người nữ làm gì?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q5-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 275.0,
            "endSec": 305.1,
            "rect": {"x": 18.0, "y": 37.4, "w": 60.0, "h": 2.0},
            "speaker": "Câu 5",
            "textZh": "女：你站在中间吧，你最高。 男：还是女孩儿站在中间吧，男孩儿站旁边。 问：男的觉得应该让谁站在中间？",
            "pinyin": "Nǐ zhàn zài zhōngjiān ba, nǐ zuì gāo. / Háishi nǚháir zhàn zài zhōngjiān ba... / Nán de juéde yīnggāi ràng shéi zhàn zài zhōngjiān?",
            "textVi": "Nữ: Cậu đứng giữa đi, cậu cao nhất. · Nam: Để bạn nữ đứng giữa đi, bạn nam đứng bên cạnh. · Hỏi: Người nam thấy nên để ai đứng ở giữa?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q6-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 317.3,
            "endSec": 354.6,
            "rect": {"x": 18.0, "y": 41.0, "w": 60.0, "h": 2.0},
            "speaker": "Câu 6",
            "textZh": "男：飞机早就到了，她为什么还没出来？ 女：可能还在等行李吧，你看那个拿着大包的女人是不是她？ 问：说话人在做什么？",
            "pinyin": "Fēijī zǎo jiù dào le, tā wèishénme hái méi chūlái? / Kěnéng hái zài děng xíngli ba... / Shuōhuàrén zài zuò shénme?",
            "textVi": "Nam: Máy bay tới lâu rồi sao cô ấy chưa ra? · Nữ: Chắc đang đợi lấy hành lý đấy... · Hỏi: Người nói đang làm gì?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-ex3-l1",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 369.0,
            "endSec": 377.5,
            "rect": {"x": 23.8, "y": 60.6, "w": 46.5, "h": 1.9},
            "speaker": "Ví dụ P.3 · Đoạn mẫu",
            "textZh": "那个年轻人刚来公司不久，很有工作热情，人也很聪明。",
            "pinyin": "Nàge niánqīngrén gāng lái gōngsī bùjiǔ, hěn yǒu gōngzuò rèqíng, rén yě hěn cōngming.",
            "textVi": "Chàng trai trẻ đó mới vào công ty chưa lâu, rất nhiệt huyết với công việc và cũng rất thông minh.",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-ex3-l2",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 384.0,
            "endSec": 405.7,
            "rect": {"x": 23.8, "y": 63.5, "w": 31.8, "h": 1.9},
            "speaker": "Ví dụ P.3 · Hỏi",
            "textZh": "问：关于那个年轻人，可以知道什么？",
            "pinyin": "Wèn: Guānyú nàge niánqīngrén, kěyǐ zhīdào shénme?",
            "textVi": "Hỏi: Có thể biết gì về người trẻ tuổi đó? (Đáp án A: 很聪明)",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q7-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 423.4,
            "endSec": 449.9,
            "rect": {"x": 18.0, "y": 69.8, "w": 60.0, "h": 2.0},
            "speaker": "Câu 7",
            "textZh": "我的好朋友下个星期从国外回来，我想去机场接他。 问：说话人下周为什么要去机场？",
            "pinyin": "Wǒ de hǎo péngyou xià ge xīngqī cóng guówài huílái, wǒ xiǎng qù jīchǎng jiē tā.",
            "textVi": "Bạn thân của tôi tuần sau từ nước ngoài về, tôi muốn ra sân bay đón bạn ấy. · Hỏi: Tuần sau người nói ra sân bay làm gì?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q8-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 462.1,
            "endSec": 497.9,
            "rect": {"x": 18.0, "y": 73.6, "w": 60.0, "h": 2.0},
            "speaker": "Câu 8",
            "textZh": "虽然只出去住两天，但妻子自己就带了两个箱子的东西，丈夫还要再找一个行李箱带他的衣服。 问：他们一共要带几个行李箱？",
            "pinyin": "Qīzi zìjǐ jiù dài le liǎng ge xiāngzi, zhàngfu hái yào zài zhǎo yí ge xínglixiāng... / Tāmen yígòng yào dài jǐ ge xínglixiāng?",
            "textVi": "Chỉ đi 2 ngày nhưng vợ đã mang 2 va li đồ, chồng còn cần thêm 1 va li nữa để đựng quần áo. · Hỏi: Tổng cộng họ mang mấy chiếc va li?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q9-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 510.1,
            "endSec": 557.7,
            "rect": {"x": 18.0, "y": 77.3, "w": 60.0, "h": 2.0},
            "speaker": "Câu 9 (Đoạn 9–10)",
            "textZh": "今天下午我在学校门口接新来的王老师，我看过他的照片… 问：说话人在学校门口做什么？",
            "pinyin": "Jīntiān xiàwǔ wǒ zài xuéxiào ménkǒu jiē xīn lái de Wáng lǎoshī... / Shuōhuàrén zài xuéxiào ménkǒu zuò shénme?",
            "textVi": "Chiều nay tôi ra cổng trường đón thầy/cô Vương mới đến, tôi đã xem qua ảnh... · Hỏi: Người nói làm gì ở cổng trường?",
            "style": "underline",
        },
        {
            "id": "hsk3-l01-sbt-q10-line",
            "trackMatch": "hsk3-sbt-01.mp3",
            "startSec": 569.5,
            "endSec": 647.3,
            "rect": {"x": 17.5, "y": 81.0, "w": 65.0, "h": 2.0},
            "speaker": "Câu 10 (Nghe lại đoạn 9–10)",
            "textZh": "他看起来比照片上年轻很多，头发也比照片上长，我以为他是一个学生呢。 问：新来的老师看起来怎么样？",
            "pinyin": "Tā kàn qǐlái bǐ zhàopiàn shàng niánqīng hěn duō... / Xīn lái de lǎoshī kàn qǐlái zěnmeyàng?",
            "textVi": "Trông trẻ hơn ảnh nhiều, tóc cũng dài hơn, tôi cứ tưởng là sinh viên. · Hỏi: Thầy/cô giáo mới trông thế nào?",
            "style": "underline",
        },
    ]
    pages.append({
        "pdfPage": 5,
        "printedPage": 5,
        "skill": "listening",
        "sectionBadge": "Trang 05 · Nghe Phần 2 & 3 (Câu 4–10)",
        "sectionGuideVi": "Chạm nút ▶ bên trái từng câu để nghe và xem gạch chân đỏ kèm phụ đề, rồi chạm chọn A, B hoặc C trực tiếp trên trang.",
        "cropY": {"top": 4.0, "bottom": 86.5},
        "sectionAudioPins": [
            {"id": "hsk3-l01-sbt-p2", "label": "Nghe Phần 2", "align": "left", "pos": {"x": sp_p2[0], "y": sp_p2[1]}, "trackMatch": "hsk3-sbt-01.mp3", "startSec": 171.5},
            {"id": "hsk3-l01-sbt-p3", "label": "Nghe Phần 3", "align": "left", "pos": {"x": sp_p3[0], "y": sp_p3[1]}, "trackMatch": "hsk3-sbt-01.mp3", "startSec": 367.0},
        ],
        "lineCues": p5_cues,
        "questionOverlays": p5_qovs,
    })

    # ---- Page 6: Đọc Phần 1 (Câu 11–15, blank_pick A-F) ----
    rgb6, gray6 = render_rgb(doc, 6)
    p6_blanks = detect_wide_parens_blanks(gray6, (70.0, 90.0), (58.0, 86.0), (35, 110))
    assert len(p6_blanks) == 5, f"p.006 expected 5 blanks, got {len(p6_blanks)}"
    p6_qovs = []
    for i, b in enumerate(p6_blanks):
        ix, iy = nudge_pin_to_whitespace(rgb6, 91.5, b["yc"])
        p6_qovs.append({
            "questionId": f"hsk3-l01-q{11+i}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "blank_pick",
            "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
            "pickChoices": ["A", "B", "C", "D", "E", "F"],
        })
    pages.append({
        "pdfPage": 6,
        "printedPage": 6,
        "skill": "reading",
        "sectionBadge": "Trang 06 · Đọc Phần 1 (Câu 11–15 · Nối câu)",
        "sectionGuideVi": "Đọc 6 câu trả lời A–F phía trên, rồi chạm trực tiếp vào dấu ngoặc trống ở câu 11–15 để chọn chữ cái phù hợp.",
        "cropY": {"top": 5.5, "bottom": 86.5},
        "questionOverlays": p6_qovs,
    })

    # ---- Page 7: Đọc Phần 2 (Câu 16–20, blank_pick A-F) ----
    rgb7, gray7 = render_rgb(doc, 7)
    p7_blanks = detect_wide_parens_blanks(gray7, (22.0, 66.0), (35.0, 80.0), (38, 120))
    assert len(p7_blanks) == 5, f"p.007 expected 5 blanks, got {len(p7_blanks)}: {p7_blanks}"
    p7_qovs = []
    for i, b in enumerate(p7_blanks):
        ix, iy = nudge_pin_to_whitespace(rgb7, 91.5, b["yc"])
        p7_qovs.append({
            "questionId": f"hsk3-l01-q{16+i}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "blank_pick",
            "boxRect": {"x": b["x"], "y": b["y"], "w": b["w"], "h": b["h"]},
            "pickChoices": ["A", "B", "C", "D", "E", "F"],
        })
    pages.append({
        "pdfPage": 7,
        "printedPage": 7,
        "skill": "reading",
        "sectionBadge": "Trang 07 · Đọc Phần 2 (Câu 16–20 · Chọn từ điền trống)",
        "sectionGuideVi": "Chạm vào từng dấu ngoặc ( ) trong câu 16–20 để chọn từ A–F phù hợp với ngữ cảnh.",
        "cropY": {"top": 4.0, "bottom": 82.0},
        "questionOverlays": p7_qovs,
    })

    # ---- Page 8: Đọc Phần 3 (Câu 21–24, text_zones A/B/C) ----
    rgb8, gray8 = render_rgb(doc, 8)
    p8_cols = [(24.0, 43.0), (43.5, 64.0), (64.5, 89.0)]
    p8_rows_y = [(41.5, 43.6), (54.4, 56.5), (72.8, 74.8), (79.0, 81.2)]
    p8_qovs = []
    for idx, yb in enumerate(p8_rows_y):
        zones = detect_abc_row(gray8, yb, p8_cols)
        yc = round(zones[0]["rect"]["y"] + zones[0]["rect"]["h"] * 0.5, 2)
        ix, iy = nudge_pin_to_whitespace(rgb8, 91.5, yc)
        p8_qovs.append({
            "questionId": f"hsk3-l01-q{21+idx}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "text_zones",
            "zones": zones,
        })
    pages.append({
        "pdfPage": 8,
        "printedPage": 8,
        "skill": "reading",
        "sectionBadge": "Trang 08 · Đọc Phần 3 (Câu 21–24 · Đọc hiểu đoạn văn)",
        "sectionGuideVi": "Đọc kỹ đoạn văn ngắn rồi chạm trực tiếp vào đáp án A, B hoặc C ngay trên trang sách.",
        "cropY": {"top": 5.5, "bottom": 84.5},
        "questionOverlays": p8_qovs,
    })

    # ---- Page 9: Viết Phần 1 (Câu 25–27, blank_input chữ Hán theo Pinyin) ----
    rgb9, gray9 = render_rgb(doc, 9)
    p9_blanks = detect_wide_parens_blanks(gray9, (22.0, 68.0), (33.0, 56.0), (50, 190))
    assert len(p9_blanks) == 3, f"p.009 expected 3 blanks, got {len(p9_blanks)}: {p9_blanks}"
    p9_qovs = []
    for i, b in enumerate(p9_blanks):
        ix, iy = nudge_pin_to_whitespace(rgb9, 91.5, b["yc"])
        p9_qovs.append({
            "questionId": f"hsk3-l01-q{25+i}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "blank_input",
            "boxRect": {"x": b["x"], "y": round(b["y"] - 0.15, 2), "w": b["w"], "h": round(b["h"] + 0.55, 2)},
        })
    pages.append({
        "pdfPage": 9,
        "printedPage": 9,
        "skill": "writing",
        "sectionBadge": "Trang 09 · Viết Phần 1 (Câu 25–27 · Gõ chữ theo Pinyin)",
        "sectionGuideVi": "Nhìn Pinyin phía trên dấu ngoặc rồi gõ đúng 1 chữ Hán vào ô (chú ý bộ thủ và nét chữ).",
        "cropY": {"top": 4.0, "bottom": 58.0},
        "questionOverlays": p9_qovs,
    })

    # ---- Page 10: Viết Phần 2 (Câu 28–30 · Look at picture, make sentence + photo_writing) ----
    rgb10, gray10 = render_rgb(doc, 10)
    p10_lines = detect_write_lines(gray10, (48.0, 86.0), (38.0, 84.0), 3)
    p10_qovs = []
    for i, ly in enumerate(p10_lines):
        by = round(ly - 2.9, 2)
        ix, iy = nudge_pin_to_whitespace(rgb10, 91.5, round(ly - 1.4, 2))
        p10_qovs.append({
            "questionId": f"hsk3-l01-q{28+i}",
            "infoPos": {"x": ix, "y": iy},
            "kind": "blank_input",
            "boxRect": {"x": 50.0, "y": by, "w": 32.5, "h": 2.9},
        })
    pages.append({
        "pdfPage": 10,
        "printedPage": 10,
        "skill": "writing",
        "sectionBadge": "Trang 10 · Viết Phần 2 (Câu 28–30 · Nhìn tranh đặt câu)",
        "sectionGuideVi": "Nhìn tranh và từ gợi ý để gõ câu tiếng Trung hoàn chỉnh vào dòng kẻ, hoặc viết ra vở rồi chụp ảnh gửi thầy/cô chấm.",
        "cropY": {"top": 5.5, "bottom": 85.0},
        "inlineAction": "photo_writing",
        "questionOverlays": p10_qovs,
    })

    for pg in pages:
        rgb_p, _ = render_rgb(doc, pg["pdfPage"])
        verify_ink(rgb_p, pg)
        draw_audit(rgb_p, pg, os.path.join(AUDIT_DIR, f"sbt_p{pg['printedPage']:03d}.png"))

    # ---- Build complete Vietnamese worksheet matching official NXB answers ----
    sec_vocab = {
        "id": "hsk3-l01-vocab",
        "skill": "reading",
        "badge": "Tiểu Ngữ giảng đường · Tr.03",
        "titleVi": "Chọn từ thích hợp điền vào chỗ trống",
        "titleZh": "二、词语汇聚（第1—5题）",
        "pageRange": "03",
        "guideVi": "Đọc ngữ cảnh của 5 câu ở trang 03 và chọn đúng danh từ / tính từ còn thiếu.",
        "questions": [
            {
                "id": "hsk3-l01-v1",
                "num": 1,
                "type": "read_fill_blank",
                "pageNum": 3,
                "promptZh": "站在服务台前面的短头发的（ ）就是小李。",
                "promptVi": "Người tóc ngắn đứng trước quầy phục vụ chính là Tiểu Lý.",
                "acceptedAnswers": ["男人", "女人", "年轻人"],
                "hintVi": "Đáp án chính thức chấp nhận 男人 / 女人 / 年轻人 (chỉ người).",
                "explanationVi": "Chỉ người đứng trước quầy phục vụ → 男人 / 女人 / 年轻人.",
            },
            {
                "id": "hsk3-l01-v2",
                "num": 2,
                "type": "read_fill_blank",
                "pageNum": 3,
                "promptZh": "她们是（ ），所以长得很像。",
                "promptVi": "Họ là chị em gái, nên trông rất giống nhau.",
                "acceptedAnswers": ["姐妹"],
                "hintVi": "Chữ 她们 (chỉ nữ giới) và rất giống nhau.",
                "explanationVi": "她们是姐妹，所以长得很像 (Họ là chị em gái) → 姐妹.",
            },
            {
                "id": "hsk3-l01-v3",
                "num": 3,
                "type": "read_fill_blank",
                "pageNum": 3,
                "promptZh": "他虽然70多岁了，但看起来还是很（ ）。",
                "promptVi": "Tuy ông ấy đã hơn 70 tuổi nhưng trông vẫn rất trẻ.",
                "acceptedAnswers": ["年轻"],
                "hintVi": "Trái nghĩa với tuổi cao (>70 tuổi).",
                "explanationVi": "70多岁 nhưng vẫn trông 年轻 (trẻ trung) → 年轻.",
            },
            {
                "id": "hsk3-l01-v4",
                "num": 4,
                "type": "read_fill_blank",
                "pageNum": 3,
                "promptZh": "穿红色上衣的这个（ ）是我朋友的妻子。",
                "promptVi": "Người phụ nữ mặc áo đỏ này là vợ của bạn tôi.",
                "acceptedAnswers": ["女人"],
                "hintVi": "Người làm vợ (妻子) là danh từ chỉ nữ.",
                "explanationVi": "Vợ của bạn tôi → 女人 (người phụ nữ).",
            },
            {
                "id": "hsk3-l01-v5",
                "num": 5,
                "type": "read_fill_blank",
                "pageNum": 3,
                "promptZh": "我的箱子里有很多（ ）的东西。",
                "promptVi": "Trong va li của tôi có rất nhiều đồ quan trọng.",
                "acceptedAnswers": ["重要"],
                "hintVi": "Tính từ bổ nghĩa cho 东西 (đồ vật).",
                "explanationVi": "重要的东西 (đồ đạc quan trọng) → 重要.",
            },
        ],
    }

    sec_listen = {
        "id": "hsk3-l01-listen",
        "skill": "listening",
        "badge": "Nghe hiểu · Tr.04–05",
        "titleVi": "Nghe hiểu (Phần 1, 2, 3 — Câu 1–10)",
        "titleZh": "一、听力（第1—10题）",
        "pageRange": "04–05",
        "guideVi": "Chọn tranh A–D cho câu 1–3 và chọn phương án A–C cho câu 4–10.",
        "questions": [
            {
                "id": "hsk3-l01-q1",
                "num": 1,
                "type": "listen_image_match",
                "pageNum": 4,
                "promptVi": "Câu 1 · Chọn bức tranh phù hợp.",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 90.0, "endSec": 110.9},
                "transcriptZh": "男：我不知道护照在哪儿，你帮我找找。女：你别着急，我看看是不是在书包里。",
                "transcriptVi": "Nam: Anh không biết hộ chiếu ở đâu rồi, em tìm giúp anh. · Nữ: Anh đừng lo, để em xem có trong cặp sách không.",
                "acceptedAnswers": ["A"],
                "hintVi": "Nghe từ khóa 护照 (hộ chiếu) và 书包里 (trong cặp sách).",
                "explanationVi": "Người đàn ông đang tìm hộ chiếu trong cặp/túi xách → chọn hình A.",
            },
            {
                "id": "hsk3-l01-q2",
                "num": 2,
                "type": "listen_image_match",
                "pageNum": 4,
                "promptVi": "Câu 2 · Chọn bức tranh phù hợp.",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 116.9, "endSec": 132.3},
                "transcriptZh": "女：这是你的行李箱吗？男：是的，我出去旅游的时候都带着它。",
                "transcriptVi": "Nữ: Đây là va li của anh à? · Nam: Đúng vậy, mỗi khi đi du lịch tôi đều mang theo nó.",
                "acceptedAnswers": ["C"],
                "hintVi": "Hình C là chiếc va li (行李箱).",
                "explanationVi": "Hội thoại nhắc tới 行李箱 (va li kéo) → chọn hình C.",
            },
            {
                "id": "hsk3-l01-q3",
                "num": 3,
                "type": "listen_image_match",
                "pageNum": 4,
                "promptVi": "Câu 3 · Chọn bức tranh phù hợp.",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 138.5, "endSec": 165.0},
                "transcriptZh": "男：那是我们新来的老师吗？看上去很年轻。女：是，这个新来的老师三十多岁，但是看起来像大学生。",
                "transcriptVi": "Nam: Kia có phải giáo viên mới của chúng ta không? Trông rất trẻ. · Nữ: Đúng rồi, hơn 30 tuổi nhưng trông như sinh viên đại học.",
                "acceptedAnswers": ["B"],
                "hintVi": "Hình B là cô giáo trẻ đứng trước lớp vẫy tay chào.",
                "explanationVi": "Nhắc tới 新来的老师 (giáo viên mới trẻ trung) → chọn hình B.",
            },
            {
                "id": "hsk3-l01-q4",
                "num": 4,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 4 · A 买箱子 · B 找箱子 · C 拿箱子",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 230.2, "endSec": 262.8},
                "transcriptZh": "男：哪个是你的箱子？我帮你拿。女：那个画着花的红箱子就是。问：男的要帮女的做什么？",
                "transcriptVi": "Nam: Cái nào là va li của em, để anh xách giúp? · Nữ: Cái va li đỏ vẽ hoa kia kìa. · Hỏi: Người nam muốn giúp người nữ làm gì?",
                "acceptedAnswers": ["C"],
                "hintVi": "Nghe câu đầu tiên: 我帮你拿 (tôi xách/cầm giúp bạn).",
                "explanationVi": "Người nam nói 我帮你拿 (giúp lấy/xách va li) → C 拿箱子.",
            },
            {
                "id": "hsk3-l01-q5",
                "num": 5,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 5 · A 男孩儿 · B 女孩儿 · C 最高的人",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 275.0, "endSec": 305.1},
                "transcriptZh": "女：你站在中间吧，你最高。男：还是女孩儿站在中间吧，男孩儿站旁边。问：男的觉得应该让谁站在中间？",
                "transcriptVi": "Nữ: Cậu đứng giữa đi, cậu cao nhất. · Nam: Để bạn nữ đứng giữa đi, bạn nam đứng bên cạnh. · Hỏi: Người nam thấy nên để ai đứng ở giữa?",
                "acceptedAnswers": ["B"],
                "hintVi": "Nghe câu trả lời của người nam: 还是女孩儿站在中间吧.",
                "explanationVi": "Người nam đề nghị bạn nữ đứng ở giữa → B 女孩儿.",
            },
            {
                "id": "hsk3-l01-q6",
                "num": 6,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 6 · A 接人 · B 画画 · C 等行李",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 317.3, "endSec": 354.6},
                "transcriptZh": "男：飞机早就到了，她为什么还没出来？女：可能还在等行李吧。问：说话人在做什么？",
                "transcriptVi": "Nam: Máy bay tới lâu rồi, sao cô ấy chưa ra nhỉ? · Nữ: Có lẽ vẫn đang đợi lấy hành lý. · Hỏi: Người nói đang làm gì?",
                "acceptedAnswers": ["A"],
                "hintVi": "Họ đang đứng ngoài sảnh sân bay chờ đón người (接人).",
                "explanationVi": "Đang đợi đón người bay đến ngoài cửa sân bay → A 接人.",
            },
            {
                "id": "hsk3-l01-q7",
                "num": 7,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 7 · A 去考试 · B 去国外 · C 接朋友",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 423.4, "endSec": 449.9},
                "transcriptZh": "我的好朋友下个星期从国外回来，我想去机场接他。问：说话人下周为什么要去机场？",
                "transcriptVi": "Bạn thân tôi tuần sau từ nước ngoài về, tôi muốn ra sân bay đón bạn ấy. · Hỏi: Tuần sau người nói ra sân bay làm gì?",
                "acceptedAnswers": ["C"],
                "hintVi": "Nghe vế sau: 想去机场接他 (ra sân bay đón bạn).",
                "explanationVi": "Đi sân bay đón bạn thân từ nước ngoài về → C 接朋友.",
            },
            {
                "id": "hsk3-l01-q8",
                "num": 8,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 8 · A 一个 · B 两个 · C 三个",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 462.1, "endSec": 497.9},
                "transcriptZh": "虽然只出去住两天，但妻子自己就带了两个箱子的东西，丈夫还要再找一个行李箱带他的衣服。问：他们一共要带几个行李箱？",
                "transcriptVi": "Tuy chỉ đi 2 ngày nhưng người vợ mang hẳn 2 va li đồ, người chồng còn cần thêm 1 cái va li nữa. · Hỏi: Tổng cộng họ mang mấy chiếc va li?",
                "acceptedAnswers": ["C"],
                "hintVi": "Vợ 2 cái (两个) + chồng thêm 1 cái (再找一个) = 3 cái.",
                "explanationVi": "2 + 1 = 3 chiếc va li → C 三个.",
            },
            {
                "id": "hsk3-l01-q9",
                "num": 9,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 9 · A 看照片 · B 坐公交车 · C 接新老师",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 510.1, "endSec": 557.7},
                "transcriptZh": "今天下午我在学校门口接新来的王老师，我看过他的照片…问：说话人在学校门口做什么？",
                "transcriptVi": "Chiều nay tôi ở cổng trường đón thầy/cô Vương mới đến, tôi đã xem ảnh rồi... · Hỏi: Người nói làm gì ở cổng trường?",
                "acceptedAnswers": ["C"],
                "hintVi": "Nghe câu đầu tiên: 在学校门口接新来的王老师.",
                "explanationVi": "Ra cổng trường đón giáo viên mới → C 接新老师.",
            },
            {
                "id": "hsk3-l01-q10",
                "num": 10,
                "type": "listen_mcq",
                "pageNum": 5,
                "promptVi": "Câu 10 · A 比照片上瘦 · B 比照片上年轻 · C 头发比照片上短",
                "audioSlice": {"trackMatch": "hsk3-sbt-01.mp3", "startSec": 569.5, "endSec": 647.3},
                "transcriptZh": "他看起来比照片上年轻很多，头发也比照片上长，我以为他是一个学生呢。问：新来的老师看起来怎么样？",
                "transcriptVi": "Trông trẻ hơn ảnh nhiều, tóc cũng dài hơn ảnh, tôi cứ tưởng là sinh viên. · Hỏi: Giáo viên mới trông như thế nào?",
                "acceptedAnswers": ["B"],
                "hintVi": "Nghe rõ: 比照片上年轻很多 (trẻ hơn trong ảnh rất nhiều).",
                "explanationVi": "Cấu trúc so sánh: 比照片上年轻 → B 比照片上年轻.",
            },
        ],
    }

    sec_read = {
        "id": "hsk3-l01-read",
        "skill": "reading",
        "badge": "Đọc hiểu · Tr.06–08",
        "titleVi": "Đọc hiểu (Nối câu · Điền từ · Đọc đoạn văn)",
        "titleZh": "二、阅读（第11—24题）",
        "pageRange": "06–08",
        "guideVi": "Hoàn thành 14 câu Đọc hiểu từ câu 11 đến 24 ngay trên trang sách.",
        "questions": [
            {"id": "hsk3-l01-q11", "num": 11, "type": "read_sentence_match", "pageNum": 6, "promptZh": "那是谁？我怎么没有见过她？", "promptVi": "Đó là ai thế? Sao tôi chưa từng gặp cô ấy?", "acceptedAnswers": ["D"], "hintVi": "Tìm câu trả lời giới thiệu quan hệ với cô ấy (妹妹).", "explanationVi": "D: 那是我妹妹，我带她来的 (Đó là em gái tôi, tôi đưa em ấy đến) → chọn D."},
            {"id": "hsk3-l01-q12", "num": 12, "type": "read_sentence_match", "pageNum": 6, "promptZh": "照片上哪个是你哥哥？我没找到。", "promptVi": "Trong ảnh ai là anh trai bạn? Tôi tìm không ra.", "acceptedAnswers": ["C"], "hintVi": "Chỉ vị trí trong ảnh (左边第二个).", "explanationVi": "C: 左边第二个。他跟我长得不像 (Người thứ hai từ trái sang) → chọn C."},
            {"id": "hsk3-l01-q13", "num": 13, "type": "read_sentence_match", "pageNum": 6, "promptZh": "谢谢您，这就是我的箱子。", "promptVi": "Cảm ơn ngài, đây chính là va li của tôi.", "acceptedAnswers": ["F"], "hintVi": "Lời đáp lại lời cảm ơn (不客气) kèm hỏi 护照.", "explanationVi": "F: 不客气，我可以看一下您的护照吗？ → chọn F."},
            {"id": "hsk3-l01-q14", "num": 14, "type": "read_sentence_match", "pageNum": 6, "promptZh": "她看起来好像比你高一些。", "promptVi": "Cô ấy trông có vẻ cao hơn bạn một chút.", "acceptedAnswers": ["A"], "hintVi": "Tìm câu nói về chiều cao (身高一米七).", "explanationVi": "A: 我们身高都是一米七，但是她比我瘦 → chọn A."},
            {"id": "hsk3-l01-q15", "num": 15, "type": "read_sentence_match", "pageNum": 6, "promptZh": "我的箱子不见了，里面有很多重要的东西。", "promptVi": "Va li của tôi mất rồi, bên trong có nhiều đồ quan trọng.", "acceptedAnswers": ["B"], "hintVi": "An ủi đừng lo (别着急) và ra quầy phục vụ hỏi.", "explanationVi": "B: 别着急，我去服务台问问，会找到的 → chọn B."},
            {"id": "hsk3-l01-q16", "num": 16, "type": "read_fill_blank", "pageNum": 7, "promptZh": "我的手机在国外不能用，你有（ ）的事情可以给我妈妈打电话。", "promptVi": "Điện thoại tôi không dùng được ở nước ngoài, có việc quan trọng cứ gọi cho mẹ tôi.", "acceptedAnswers": ["C"], "hintVi": "Tính từ bổ nghĩa cho 事情 (việc).", "explanationVi": "C 重要 (quan trọng) phù hợp cụm 重要的事情 → chọn C."},
            {"id": "hsk3-l01-q17", "num": 17, "type": "read_fill_blank", "pageNum": 7, "promptZh": "箱子就放在这里吧，谢谢你们的（ ）。", "promptVi": "Va li cứ để đây nhé, cảm ơn sự giúp đỡ của các bạn.", "acceptedAnswers": ["D"], "hintVi": "Sau 的 cần danh từ chỉ sự giúp đỡ.", "explanationVi": "D 帮助 (sự giúp đỡ): 谢谢你们的帮助 → chọn D."},
            {"id": "hsk3-l01-q18", "num": 18, "type": "read_fill_blank", "pageNum": 7, "promptZh": "别着急，你的箱子（ ）可以找到。", "promptVi": "Đừng lo lắng, va li của bạn nhất định/sẽ tìm thấy thôi.", "acceptedAnswers": ["F"], "hintVi": "Động từ năng nguyện đứng trước 可以找到.", "explanationVi": "F 应该 (chắc là / nên): 应该可以找到 → chọn F."},
            {"id": "hsk3-l01-q19", "num": 19, "type": "read_fill_blank", "pageNum": 7, "promptZh": "A: 这是我爱人的弟弟… B: 他们长得很（ ）。", "promptVi": "A: Đây là em trai chồng/vợ tôi... B: Hai người trông rất giống nhau.", "acceptedAnswers": ["A"], "hintVi": "Cụm từ cố định 长得很像.", "explanationVi": "A 像 (giống): 他们长得很像 → chọn A."},
            {"id": "hsk3-l01-q20", "num": 20, "type": "read_fill_blank", "pageNum": 7, "promptZh": "A: 你怎么这么高兴？ B: 我（ ）钱包丢了，但是在书包里找到了。", "promptVi": "Tôi cứ tưởng ví bị mất rồi, ai ngờ lại tìm thấy trong cặp.", "acceptedAnswers": ["B"], "hintVi": "Tưởng lầm khác với sự thật dùng 以为.", "explanationVi": "B 以为 (cứ tưởng rằng) → chọn B."},
            {"id": "hsk3-l01-q21", "num": 21, "type": "read_passage_mcq", "pageNum": 8, "promptZh": "照片上的人：A 个子很高 · B 长得很黑 · C 他好像见过", "promptVi": "Người trong ảnh thế nào? (Đoạn văn nói người đó dáng thấp, áo đỏ, tóc dài và đen, tôi hình như đã gặp cô ấy ở đâu rồi).", "acceptedAnswers": ["C"], "hintVi": "Đọc câu cuối: 我好像在哪儿见过她.", "explanationVi": "Đáp án C: 他好像见过 (Anh/cô ấy hình như đã từng gặp)."},
            {"id": "hsk3-l01-q22", "num": 22, "type": "read_passage_mcq", "pageNum": 8, "promptZh": "关于李先生，可以知道什么？", "promptVi": "Về ông Lý, có thể biết điều gì? (Ông tưởng mất hộ chiếu nhưng vợ về nhà đã giúp tìm thấy trong va li).", "acceptedAnswers": ["B"], "hintVi": "Chú ý cụm 妻子一回家就帮他找到了.", "explanationVi": "Hộ chiếu đã tìm thấy (đồ của ông ấy đã tìm thấy) → B 他的东西找到了."},
            {"id": "hsk3-l01-q23", "num": 23, "type": "read_passage_mcq", "pageNum": 8, "promptZh": "关于照片，可以知道什么？", "promptVi": "Về bức ảnh có thể biết gì? (Tôi đứng giữa, bên trái là cô gái mặc áo đen quần đỏ, bên phải là cậu bé cao mặc áo trắng).", "acceptedAnswers": ["B"], "hintVi": "Đọc kỹ trang phục cô gái bên trái: 黑色的上衣、红色的裤子.", "explanationVi": "B: 女孩儿穿着红裤子 (Cô gái mặc quần đỏ) → chính xác."},
            {"id": "hsk3-l01-q24", "num": 24, "type": "read_passage_mcq", "pageNum": 8, "promptZh": "关于他右边的男孩儿，可以知道什么？", "promptVi": "Về cậu bé bên phải có thể biết gì? (Cao, mặc áo trắng, tay cầm một chiếc túi to, trông hơi không vui).", "acceptedAnswers": ["C"], "hintVi": "Tìm cụm 手里拿着一个大包.", "explanationVi": "C: 拿着一个大包 (Tay cầm một túi lớn) → chọn C."},
        ],
    }

    sec_write = {
        "id": "hsk3-l01-write",
        "skill": "writing",
        "badge": "Viết chữ & Đặt câu · Tr.09–10",
        "titleVi": "Viết chữ theo Pinyin & Nhìn tranh đặt câu (Câu 25–30)",
        "titleZh": "三、书写（第25—30题）",
        "pageRange": "09–10",
        "guideVi": "Gõ 1 chữ Hán tương ứng ở câu 25–27; đặt câu hoàn chỉnh (hoặc viết vở chụp ảnh) ở câu 28–30.",
        "questions": [
            {"id": "hsk3-l01-q25", "num": 25, "type": "write_pinyin_hanzi", "pageNum": 9, "blankBeforeZh": "他看上去很着（", "blankAfterZh": "）。", "blankPinyin": "Tā kàn shàngqù hěn zháo(jí).", "promptVi": "Anh ấy trông có vẻ rất sốt ruột / lo lắng.", "acceptedAnswers": ["急"], "hintVi": "Gõ \"ji\" chọn chữ 急 trong từ 着急 (zháojí).", "explanationVi": "Từ 着急 viết gồm 着 và 急 → điền chữ 急."},
            {"id": "hsk3-l01-q26", "num": 26, "type": "write_pinyin_hanzi", "pageNum": 9, "blankBeforeZh": "这是我的（", "blankAfterZh": "）照号码。", "blankPinyin": "Zhè shì wǒ de (hù)zhào hàomǎ.", "promptVi": "Đây là số hộ chiếu của tôi.", "acceptedAnswers": ["护"], "hintVi": "Gõ \"hu\" chọn chữ 护 (bộ Tài gẩy 扌 + 户) trong từ 护照.", "explanationVi": "Hộ chiếu là 护照 (hùzhào) → điền chữ 护."},
            {"id": "hsk3-l01-q27", "num": 27, "type": "write_pinyin_hanzi", "pageNum": 9, "blankBeforeZh": "这件事很（", "blankAfterZh": "）要，你不要忘了。", "blankPinyin": "Zhè jiàn shì hěn (zhòng)yào, nǐ bú yào wàng le.", "promptVi": "Chuyện này rất quan trọng, bạn đừng quên nhé.", "acceptedAnswers": ["重"], "hintVi": "Gõ \"zhong\" chọn chữ 重 trong từ 重要.", "explanationVi": "Quan trọng là 重要 (zhòngyào) → điền chữ 重."},
            {"id": "hsk3-l01-q28", "num": 28, "type": "write_pinyin_hanzi", "pageNum": 10, "promptZh": "用“以为”看图造句", "promptVi": "Nhìn tranh 2 cô gái khoác vai thân thiết, đặt câu với từ “以为” (cứ tưởng).", "acceptedAnswers": ["她们长得很像，我还以为她们是姐妹呢", "她们长得很像，我以为她们是姐妹", "她们太像了，我还以为她们是姐妹呢。"], "hintVi": "Ví dụ tham khảo: 她们长得很像，我还以为她们是姐妹呢 (Họ giống nhau quá, tôi cứ tưởng là chị em gái). Thầy/cô sẽ chấm trực tiếp câu bạn viết.", "explanationVi": "Mẫu câu chuẩn dùng 以为 chỉ suy đoán nhầm: 她们长得很像，我还以为她们是姐妹呢。"},
            {"id": "hsk3-l01-q29", "num": 29, "type": "write_pinyin_hanzi", "pageNum": 10, "promptZh": "用“应该”看图造句", "promptVi": "Nhìn tranh chờ người ở sân bay/ga tàu, đặt câu với từ “应该” (chắc là / nên).", "acceptedAnswers": ["飞机应该快到了", "他们应该快出来了", "他应该快到了"], "hintVi": "Ví dụ tham khảo: 他们应该快出来了 (Chắc các bạn ấy sắp ra rồi). Thầy/cô sẽ chấm trực tiếp câu bạn viết.", "explanationVi": "Mẫu câu chuẩn dùng 应该 dự đoán tình huống: 他们应该快出来了 / 飞机应该快到了。"},
            {"id": "hsk3-l01-q30", "num": 30, "type": "write_pinyin_hanzi", "pageNum": 10, "promptZh": "用“好像”看图造句", "promptVi": "Nhìn tranh cô gái ngồi cạnh va li ôm mặt lo lắng, đặt câu với từ “好像” (hình như / có vẻ).", "acceptedAnswers": ["她的护照好像丢了", "她好像很难过", "她的行李好像不见了", "她好像把护照弄丢了"], "hintVi": "Ví dụ tham khảo: 她的护照好像丢了 / 她好像很难过 (Hình như hộ chiếu của cô ấy bị mất rồi). Thầy/cô sẽ chấm trực tiếp câu bạn viết.", "explanationVi": "Mẫu câu chuẩn dùng 好像 miêu tả phỏng đoán: 她的护照好像丢了 / 她好像很难过。"},
        ],
    }

    bundle = {
        "key": f"{HSK3_CID}:1",
        "courseId": HSK3_CID,
        "lessonNum": 1,
        "overlay": {
            "key": f"{HSK3_CID}:1",
            "courseId": HSK3_CID,
            "lessonNum": 1,
            "documentMode": "sbt",
            "titleVi": "Bài 1: 我们去机场接你们 — Sách bài tập trang 01–10",
            "pages": pages,
        },
        "worksheet": {
            "key": f"{HSK3_CID}:1",
            "courseId": HSK3_CID,
            "lessonNum": 1,
            "titleZh": "我们去机场接你们",
            "titleVi": "Bài 1: Anh chị sẽ đến sân bay đón các em",
            "subtitleVi": "Trọn bộ 35 câu Từ vựng · Nghe · Đọc · Viết (trang 01–10 SBT, đã cắt gọn mã quét & phần không làm bài) khớp 100% đáp án chuẩn.",
            "sections": [sec_vocab, sec_listen, sec_read, sec_write],
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=2)
    q_total = sum(len(s["questions"]) for s in bundle["worksheet"]["sections"])
    ov_total = sum(len(pg["questionOverlays"]) for pg in pages)
    print(f"Saved {OUT_JSON}: {len(pages)} pages, {ov_total} overlays, {q_total} questions")


if __name__ == "__main__":
    main()
