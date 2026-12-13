#!/usr/bin/env python3
"""
Build & measure the complete HSK 3 Mock Test bundle (70 questions, 13 pages,
pages 167-181 of HSK3_SBT.pdf + hsk3-sbt-mock.mp3) with pixel-accurate OpenCV
coordinates, zero CamScanner QR exposure, authentic Hanzi + Pinyin + Vietnamese,
and full visual audit PNGs for all 13 pages.
"""
from __future__ import annotations

import json
import os
import re
import sys
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw
from pypinyin import Style, pinyin

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_all_hsk_overlays import nudge_pill_to_whitespace, nudge_pin_to_whitespace, nonwhite_ratio
from measure_hsk3_sbt import detect_wide_parens_blanks, pct
from measure_hsk3_sbt_all import split_line_into_3_options

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
PDF_PATH = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SBT.pdf")
AUDIO_CACHE = (
    r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2"
    r"\scratch\hsk3_mock_audio_cache.json"
)
KEYS_JSON = (
    r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2"
    r"\scratch\hsk3_official_keys.json"
)
OUT_JSON = os.path.join(
    ROOT,
    "apps",
    "ktn-web-v2",
    "src",
    "features",
    "learning",
    "data",
    "hsk-lessons",
    "hsk3-mock.json",
)
AUDIT_DIR = (
    r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2"
    r"\scratch\hsk3_mock_audit"
)

HSK3_CID = "6b1817bc5c4bbe2a8257d2ef"
TRACK = "hsk3-sbt-mock.mp3"


def to_py(zh: str) -> str:
    lines = []
    for line in zh.splitlines():
        line = line.strip()
        if not line:
            continue
        tokens = pinyin(line, style=Style.TONE, heteronym=False)
        lines.append(" ".join(t[0] for t in tokens if t and t[0].strip()))
    return "\n".join(lines)


def render(doc: fitz.Document, pdf_page: int):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def parse_mock_official_keys() -> dict[int, str]:
    keys_data = json.load(open(KEYS_JSON, encoding="utf-8"))
    last_page = keys_data["pages"][-1]
    raw = last_page["text"] if isinstance(last_page, dict) else str(last_page)
    ans = {}
    for m in re.finditer(r"(?m)^\s*(\d+)\.\s*([^\s]+)\s*$", raw):
        qn = int(m.group(1))
        if 1 <= qn <= 65:
            ans[qn] = m.group(2).strip()
    assert len(ans) == 65, f"Expected 65 official mock answers, got {len(ans)}"
    return ans


def detect_squares(gray: np.ndarray, skip_first: bool = False, count: int = 5):
    H, W = gray.shape
    ink = cv2.morphologyEx((gray < 230).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(ink, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp = x / W * 100.0, y / H * 100.0
        if 72.0 <= xp <= 90.0 and 45.0 <= yp <= 90.0 and 18 <= w <= 58 and 18 <= h <= 58 and 0.78 <= w / h <= 1.28:
            inner = gray[y + 5 : y + h - 5, x + 5 : x + w - 5]
            if inner.size > 0 and np.mean(inner > 205) > 0.70:
                boxes.append({
                    "x": pct(x - 3, W),
                    "y": pct(y - 3, H),
                    "w": pct(w + 6, W),
                    "h": pct(h + 6, H),
                    "yc": pct(y + h * 0.5, H),
                })
    boxes.sort(key=lambda b: b["y"])
    dedup = []
    for b in boxes:
        if not dedup or abs(b["y"] - dedup[-1]["y"]) > 1.5:
            dedup.append(b)
    if skip_first:
        dedup = dedup[1:]
    assert len(dedup) == count, f"Expected {count} squares, got {len(dedup)}: {dedup}"
    # Find leftmost x of question numbers in y band of these squares (exclude left page badge < 17.5% on p.167)
    num_xs = []
    min_num_x = 0.188 if skip_first else 0.05
    for b in dedup:
        yb0 = max(0, int((b["y"] + 0.1) * H / 100.0))
        yb1 = min(H, int((b["y"] + b["h"] - 0.1) * H / 100.0))
        col_has = (gray[yb0:yb1, int(W * min_num_x) : int(W * 0.30)] < 192).any(axis=0)
        xs = np.where(col_has)[0]
        num_xs.append(round((int(W * min_num_x) + int(xs[0])) * 100.0 / W, 2) if len(xs) else 19.3)
    return dedup, num_xs


def detect_listen_abc_rows(gray: np.ndarray, expected: int = 10):
    H, W = gray.shape
    prof = (gray[:, int(W * 0.12) : int(W * 0.92)] < 192).sum(axis=1)
    rows = []
    ins, st = False, 0
    for r, c in enumerate(prof):
        if c >= 4 and not ins:
            ins, st = True, r
        elif c < 4 and ins:
            if r - st >= 6 and int(H * 0.28) <= st <= int(H * 0.86):
                col_has = (gray[st:r, int(W * 0.12) : int(W * 0.28)] < 192).any(axis=0)
                xs = np.where(col_has)[0]
                if len(xs):
                    num_x = round((int(W * 0.12) + int(xs[0])) * 100.0 / W, 2)
                    a_start_px = int(W * (num_x + 3.2) / 100.0)
                    zones = split_line_into_3_options(gray, st, r, a_start_px, int(W * 0.92))
                    if zones:
                        rows.append({
                            "y0": pct(st, H),
                            "y1": pct(r, H),
                            "yc": pct((st + r) * 0.5, H),
                            "numX": num_x,
                            "zones": zones,
                        })
            ins = False
    assert len(rows) == expected, f"Expected {expected} listen A/B/C rows, got {len(rows)}"
    return rows


def detect_r3_option_rows(gray: np.ndarray, expected: int, skip_first: bool = False):
    H, W = gray.shape
    prof = (gray[:, int(W * 0.14) : int(W * 0.92)] < 192).sum(axis=1)
    rows = []
    ins, st = False, 0
    for r, c in enumerate(prof):
        if c >= 4 and not ins:
            ins, st = True, r
        elif c < 4 and ins:
            if r - st >= 6 and int(H * 0.13) <= st <= int(H * 0.88):
                cols = np.where((gray[st:r, int(W * 0.14) : int(W * 0.92)] < 192).any(axis=0))[0]
                if len(cols):
                    x0p = (int(W * 0.14) + int(cols[0])) / W * 100.0
                    x1p = (int(W * 0.14) + int(cols[-1])) / W * 100.0
                    if 19.0 <= x0p <= 26.0 and (x1p - x0p) >= 28.0:
                        zones = split_line_into_3_options(gray, st, r, int(W * 0.20), int(W * 0.92))
                        if zones:
                            rows.append({
                                "y0": pct(st, H),
                                "y1": pct(r, H),
                                "yc": pct((st + r) * 0.5, H),
                                "zones": zones,
                            })
            ins = False
    if skip_first:
        rows = rows[1:]
    assert len(rows) == expected, f"Expected {expected} R3 option rows, got {len(rows)}"
    return rows


def detect_paren_inner(gray: np.ndarray, y0p: float, y1p: float, x_min_p: float = 20.0, x_max_p: float = 90.0):
    """Find widest clear whitespace inside parentheses on a specific Hanzi row [y0p, y1p]."""
    H, W = gray.shape
    y0, y1 = int(H * y0p / 100.0), int(H * y1p / 100.0)
    col = (gray[y0:y1, :] < 190).any(axis=0)
    x0, x1 = int(W * x_min_p / 100.0), int(W * x_max_p / 100.0)
    best = (0, 0, 0)
    in_w, ws = False, 0
    for x in range(x0, x1):
        if not col[x] and not in_w:
            in_w, ws = True, x
        elif col[x] and in_w:
            in_w = False
            if x - ws > best[0]:
                best = (x - ws, ws, x)
    return {
        "x": round((best[1] + 2) * 100.0 / W, 2),
        "y": round(y0p - 0.15, 2),
        "w": round((best[2] - best[1] - 4) * 100.0 / W, 2),
        "h": round((y1p - y0p) + 0.35, 2),
    }


def detect_write_lines(gray: np.ndarray, expected: int, skip_first: bool = False):
    H, W = gray.shape
    roi = gray[int(H * 0.12) : int(H * 0.90), int(W * 0.50) : int(W * 0.72)] < 220
    hits = np.where(roi.mean(axis=1) > 0.70)[0] + int(H * 0.12)
    cl = []
    for y in hits:
        if not cl or y - cl[-1][-1] > 10:
            cl.append([y, y])
        else:
            cl[-1][-1] = y
    ys = [round(float(np.mean(c)) / H * 100.0, 2) for c in cl if (c[-1] - c[0]) <= 10]
    if skip_first:
        ys = ys[1:]
    assert len(ys) == expected, f"Expected {expected} write lines, got {len(ys)}: {ys}"
    out = []
    for cy_p in ys:
        ly = int(cy_p / 100.0 * H)
        lr = (gray[max(0, ly - 1) : min(H, ly + 2), int(W * 0.45) : int(W * 0.90)] < 220).any(axis=0)
        cs = np.where(lr)[0]
        lx0 = round((int(W * 0.45) + int(cs[0])) / W * 100.0, 2) if len(cs) else 49.0
        lx1 = round((int(W * 0.45) + int(cs[-1])) / W * 100.0, 2) if len(cs) else 80.0
        h_p = 2.9
        y_box = round(cy_p - h_p + 0.35, 2)
        out.append({
            "x": lx0,
            "y": y_box,
            "w": round(lx1 - lx0, 2),
            "h": h_p,
            "yc": round(y_box + h_p * 0.5, 2),
        })
    return out


def clean_margin_pt(rgb: np.ndarray, cy: float, pref_xs=(91.5, 89.5, 93.5, 11.5, 9.5)):
    cx, cy_adj = nudge_pin_to_whitespace(rgb, pref_xs[0], cy, rx=2.2, ry=1.4, max_ink=1.8)
    if nonwhite_ratio(rgb, cx - 2.2, cy_adj - 1.5, cx + 2.2, cy_adj + 1.5) <= 1.8:
        return {"x": cx, "y": cy_adj}
    for px in pref_xs:
        cx2, cy2 = nudge_pin_to_whitespace(rgb, px, cy, rx=2.2, ry=1.4, max_ink=1.8)
        if nonwhite_ratio(rgb, cx2 - 2.2, cy2 - 1.5, cx2 + 2.2, cy2 + 1.5) <= 2.5:
            return {"x": cx2, "y": cy2}
    return {"x": pref_xs[0], "y": round(cy, 2)}


def clean_pill_pos(rgb: np.ndarray, x0: float, y0: float):
    cx, cy = nudge_pill_to_whitespace(rgb, x0, y0, w_p=15.0, ry=1.4, max_ink=2.0)
    return {"x": cx, "y": cy}


def draw_audit(rgb: np.ndarray, page_cfg: dict, out_path: str):
    im = Image.fromarray(rgb)
    draw = ImageDraw.Draw(im, "RGBA")
    H, W = rgb.shape[:2]

    def px(rect):
        return (
            rect["x"] / 100.0 * W,
            rect["y"] / 100.0 * H,
            (rect["x"] + rect["w"]) / 100.0 * W,
            (rect["y"] + rect["h"]) / 100.0 * H,
        )

    cy = page_cfg.get("cropY")
    if cy:
        draw.rectangle((0, 0, W, cy["top"] / 100.0 * H), fill=(120, 113, 108, 125))
        draw.rectangle((0, cy["bottom"] / 100.0 * H, W, H), fill=(120, 113, 108, 125))

    for sp in page_cfg.get("sectionAudioPins", []):
        sx, sy = sp["pos"]["x"] / 100.0 * W, sp["pos"]["y"] / 100.0 * H
        draw.rounded_rectangle(
            (sx, sy - 11, sx + 125, sy + 11),
            radius=9,
            fill=(153, 27, 27, 230),
            outline=(255, 255, 255, 255),
            width=2,
        )

    for cue in page_cfg.get("lineCues", []):
        x0, y0, x1, y1 = px(cue["rect"])
        draw.rectangle((x0, y0, x1, y1), fill=(251, 191, 36, 45), outline=(185, 28, 28, 185), width=1)
        draw.line((x0, y1, x1, y1), fill=(185, 28, 28, 245), width=3)

    for qov in page_cfg.get("questionOverlays", []):
        if qov.get("playPos"):
            qx, qy = qov["playPos"]["x"] / 100.0 * W, qov["playPos"]["y"] / 100.0 * H
            draw.ellipse((qx - 11, qy - 11, qx + 11, qy + 11), fill=(153, 27, 27, 235), outline=(255, 255, 255, 255), width=2)
        if qov.get("boxRect"):
            draw.rectangle(px(qov["boxRect"]), fill=(251, 191, 36, 70), outline=(185, 28, 28, 225), width=2)
        for z in qov.get("zones", []):
            draw.rectangle(px(z["rect"]), fill=(22, 163, 74, 42), outline=(22, 163, 74, 210), width=2)
        if qov.get("infoPos"):
            ix, iy = qov["infoPos"]["x"] / 100.0 * W, qov["infoPos"]["y"] / 100.0 * H
            draw.ellipse((ix - 11, iy - 11, ix + 11, iy + 11), fill=(37, 99, 235, 235), outline=(255, 255, 255, 255), width=2)

    im.save(out_path)


# (num, pdfPage, startSec, endSec, zh, vi, exp_reason)
LISTEN_ITEMS = [
    # Part 1A (Q1-5 on p.167, printed 168)
    (1, 167, 110.15, 127.10, "我的字典怎么不见了？\n我刚才看见了，好像在桌子上呢。",
     "Nam: Quyển từ điển của mình đâu mất rồi?\nNữ: Lúc nãy mình thấy đấy, hình như đang ở trên bàn kia kìa.",
     "Hội thoại nhắc đến quyển từ điển (字典) đang đặt trên bàn, khớp với tranh B chụp quyển sách/từ điển mở sẵn trên bàn."),
    (2, 167, 133.20, 156.30, "你长头发挺好看的，为什么你不喜欢？\n我觉得洗起来不方便，还是短头发更好一点。",
     "Nam: Tóc dài của cậu đẹp thế, sao cậu lại không thích?\nNữ: Mình thấy gội không tiện lắm, vẫn để tóc ngắn tốt hơn một chút.",
     "Hai người nói về mái tóc dài và tóc ngắn (长头发 / 短头发), khớp với tranh C chụp cô gái đang vuốt tóc."),
    (3, 167, 162.45, 183.05, "我记不清楚这张照片是什么时候照的了。\n差不多四十年前，你上大学的时候。",
     "Bà: Tôi không nhớ rõ tấm ảnh này chụp vào lúc nào nữa.\nÔng: Khoảng bốn mươi năm trước, hồi bà đang học đại học đấy.",
     "Hai ông bà nhắc đến tấm ảnh cũ chụp từ thời đại học (照片), khớp với tranh A hai ông bà cùng xem ảnh."),
    (4, 167, 189.40, 210.70, "好久没看见你女儿了，她又长高了。\n是啊，她现在一米五了，比她哥哥还高。",
     "Nữ: Lâu rồi không gặp con gái chị, cháu lại cao thêm rồi nhỉ.\nNam: Ừ, giờ cháu cao 1 mét 50 rồi, cao hơn cả anh trai nó đấy.",
     "Hội thoại nhắc đến cô con gái đã lớn và cao 1m50 (女儿又长高了), khớp với tranh F chụp bạn nữ sinh đứng ôm tập sách."),
    (5, 167, 217.00, 234.80, "你放假打算去哪儿？\n去海边或者草原吧，我还没决定呢。",
     "Nam: Kỳ nghỉ này cậu định đi đâu?\nNữ: Đi biển hoặc thảo nguyên gì đó, mình vẫn chưa quyết định nữa.",
     "Hai người bàn kế hoạch đi du lịch dịp nghỉ lễ (去海边或者草原), khớp với tranh E chiếc vali mở sẵn xếp đồ đi du lịch."),
    # Part 1B (Q6-10 on p.168, printed 169)
    (6, 168, 246.50, 275.40, "今天的菜做得真好吃，你做菜的水平又提高了！\n这几个菜是我跟南方同事新学的，你爱吃就多吃点儿。",
     "Nữ: Món ăn hôm nay nấu ngon quá, tay nghề nấu nướng của anh lại lên rồi!\nNam: Mấy món này anh mới học từ đồng nghiệp miền Nam đấy, em thích ăn thì ăn nhiều vào nhé.",
     "Hội thoại nói về bữa cơm ngon mới học nấu (做菜水平又提高了), khớp với tranh B đôi bạn đang ngồi ăn cơm cùng nhau."),
    (7, 168, 281.65, 299.40, "这件衬衫大小合适吗？\n还可以，就是这个颜色我不太喜欢。",
     "Nữ: Chiếc áo sơ mi này kích cỡ vừa không anh?\nNam: Cũng ổn, chỉ là màu này anh không thích lắm.",
     "Hội thoại nhắc đến việc chọn kích cỡ và màu sắc chiếc áo (衬衫大小、颜色), khớp với tranh E hai người đang xem áo trong cửa hàng."),
    (8, 168, 305.60, 331.30, "买完了吗？快点走吧，超市要关门了。\n别着急，今天是周末，超市比平时晚一个小时才关。",
     "Nam: Mua xong chưa em? Đi nhanh thôi, siêu thị sắp đóng cửa rồi.\nNữ: Đừng vội, hôm nay là cuối tuần, siêu thị đóng cửa muộn hơn ngày thường một tiếng cơ mà.",
     "Hai người đang mua sắm trong siêu thị và nói chuyện giờ đóng cửa (超市), khớp với tranh D đẩy xe đi siêu thị."),
    (9, 168, 337.60, 354.30, "今天的作业都写完了吗？\n早就写完了，而且我都检查了一遍。",
     "Nữ: Bài tập hôm nay con làm xong hết chưa?\nNam: Làm xong từ lâu rồi ạ, con còn kiểm tra lại một lượt rồi.",
     "Hội thoại hỏi về việc hoàn thành bài tập (今天的作业写完了), khớp với tranh A cậu bé ngồi làm bài tập ở bàn học."),
    (10, 168, 360.55, 379.75, "你刚才干什么去了？\n我去拿了把雨伞，天阴了，一会儿可能要下雨。",
     "Nữ: Lúc nãy cậu đi làm gì thế?\nNam: Mình đi lấy cây ô, trời âm u rồi, lát nữa có thể sẽ mưa.",
     "Người nói vừa đi lấy ô chuẩn bị khi trời sắp mưa (去拿了把雨伞), khớp với tranh C chụp chiếc ô gấp màu đen."),
    # Part 2 (Q11-20 on p.169, printed 170)
    (11, 169, 445.80, 482.60, "我一会儿去图书馆借汉语词典，你去不去？\n去，我也要还两本书，我先打个电话，然后咱们就走。\n他们一会儿准备去哪儿？",
     "Nam: Lát nữa mình qua thư viện mượn cuốn từ điển tiếng Hán, cậu có đi không?\nNữ: Đi chứ, mình cũng cần trả hai quyển sách. Để mình gọi một cuộc điện thoại đã rồi bọn mình đi luôn.\nCâu hỏi: Lát nữa họ định đi đâu?",
     "Người nam rủ đến thư viện mượn từ điển và người nữ cũng cần đi trả sách (去图书馆借词典、还书) → C (图书馆)."),
    (12, 169, 494.85, 537.20, "小王，这几天经常在体育馆看见你，你来打篮球吗？\n不是，我下个月要参加羽毛球比赛，所以最近每天都来打羽毛球。\n男的最近常来体育馆做什么？",
     "Nữ: Tiểu Vương, mấy hôm nay hay gặp cậu ở nhà thi đấu thế, cậu đến chơi bóng rổ à?\nNam: Không phải, tháng sau mình tham gia giải cầu lông nên dạo này ngày nào cũng đến đánh cầu lông.\nCâu hỏi: Dạo này người nam thường đến nhà thi đấu làm gì?",
     "Tiểu Vương đến nhà thi đấu hằng ngày để luyện đánh cầu lông chuẩn bị cho cuộc thi tháng sau (打羽毛球) → C."),
    (13, 169, 549.60, 580.75, "你怎么了？看起来身体不太舒服。\n我可能感冒了，昨天没睡好，现在还有点发烧。\n女的怎么了？",
     "Nam: Cậu sao thế? Trông người có vẻ không được khỏe.\nNữ: Có lẽ mình bị cảm rồi, hôm qua ngủ không ngon, giờ còn hơi sốt nữa.\nCâu hỏi: Người nữ bị làm sao?",
     "Người nữ nói có lẽ bị cảm và hiện tại hơi sốt (发烧) → B."),
    (14, 169, 593.00, 630.65, "火车票是明天十一点半的，我们十点出发怎么样？\n行，但我的行李有点多，还是打车去火车站吧。\n男的为什么要打车去火车站？",
     "Nữ: Vé tàu là 11 rưỡi trưa mai, chúng ta 10 giờ xuất phát nhé?\nNam: Được, nhưng hành lý của anh hơi nhiều, vẫn nên bắt taxi ra ga tàu đi.\nCâu hỏi: Tại sao người nam muốn bắt taxi ra ga tàu?",
     "Người nam giải thích lý do muốn đi taxi là vì hành lý hơi nhiều (行李有点多) → A (行李多)."),
    (15, 169, 643.05, 670.90, "前面有个咖啡馆，我们去喝点东西吧。\n我不想喝咖啡，我想喝奶茶。\n女的想喝什么？",
     "Nam: Đằng trước có quán cà phê kìa, chúng mình vào uống chút gì đi.\nNữ: Em không muốn uống cà phê đâu, em muốn uống trà sữa.\nCâu hỏi: Người nữ muốn uống gì?",
     "Người nữ từ chối cà phê và nói rõ muốn uống trà sữa (想喝奶茶) → C (奶茶)."),
    (16, 169, 683.25, 724.30, "你出院以后应该多休息，这段时间最好不要运动。\n好，我会注意的。\n这个药饭后吃，一天两次。\n我记住了，谢谢您。\n他们现在最可能在哪儿？",
     "Bác sĩ: Sau khi xuất viện cô nên nghỉ ngơi nhiều, thời gian này tốt nhất không nên vận động.\nBệnh nhân: Vâng, tôi sẽ chú ý ạ.\nBác sĩ: Thuốc này uống sau bữa ăn, ngày hai lần.\nBệnh nhân: Tôi nhớ rồi, cảm ơn bác sĩ.\nCâu hỏi: Họ hiện có khả năng cao nhất đang ở đâu?",
     "Hai người trao đổi về việc xuất viện và dặn dò cách uống thuốc (出院、吃药) → đang ở bệnh viện → B (医院)."),
    (17, 169, 736.55, 789.20, "这个周末咱们带儿子去水上公园玩吧。\n好，儿子早就想去游泳了。\n我听说水上公园旁边新开了一个动物园，那应该很有意思，我们可以先去游泳，再去看大熊猫。\n他们周末打算做什么？",
     "Nam: Cuối tuần này nhà mình đưa con trai đi công viên nước chơi nhé.\nNữ: Hay đấy, con trai muốn đi bơi từ lâu rồi. Em nghe nói cạnh công viên nước mới mở một sở thú, chắc vui lắm, nhà mình đi bơi trước rồi qua xem gấu trúc lớn nhé.\nCâu hỏi: Cuối tuần họ định làm gì?",
     "Hai vợ chồng thống nhất đưa con trai đi chơi ở công viên nước (去水上公园) → C."),
    (18, 169, 801.70, 843.05, "这本书怎么样？好看吗？\n挺有意思的，我已经看完了。\n那你能借给我看看吗？\n当然可以，可是你下周得还给我。\n男的让女的下周做什么？",
     "Nữ: Quyển sách này thế nào? Có hay không?\nNam: Khá thú vị đấy, mình đọc xong rồi.\nNữ: Thế cậu cho mình mượn đọc được không?\nNam: Tất nhiên rồi, nhưng tuần sau cậu phải trả lại cho mình nhé.\nCâu hỏi: Người nam bảo người nữ tuần sau phải làm gì?",
     "Người nam đồng ý cho mượn sách nhưng dặn tuần sau phải trả lại (下周得还给我) → A (把书还给他)."),
    (19, 169, 855.35, 913.25, "我想去北京旅游，你觉得什么时候去比较好？\n秋天吧，在我看来北京的秋天最漂亮。\n现在去怎么样？北京的夏天热吗？\n白天有点热，但是早上和晚上挺凉快的。\n女的觉得什么时候去北京比较好？",
     "Nam: Tôi muốn đi du lịch Bắc Kinh, cô thấy đi vào lúc nào thì hợp lý?\nNữ: Mùa thu nhé, theo tôi mùa thu ở Bắc Kinh là đẹp nhất.\nNam: Đi bây giờ thì sao? Mùa hè Bắc Kinh có nóng không?\nNữ: Ban ngày hơi nóng chút, nhưng sáng sớm và buổi tối khá mát mẻ.\nCâu hỏi: Người nữ cho rằng đi Bắc Kinh vào lúc nào thì tốt hơn?",
     "Người nữ khuyên nên đi du lịch Bắc Kinh vào mùa thu vì đẹp nhất (秋天最漂亮) → B (秋天)."),
    (20, 169, 925.50, 950.20, "昨天学校的新年晚会，你去了吗？\n去了，我到的时候你正在表演节目。\n你觉得我的节目怎么样？\n你唱得好听极了，有机会的话，我还想再听你唱一次。\n男的觉得女的表演得怎么样？",
     "Nữ: Đêm hội năm mới hôm qua của trường cậu có đi không?\nNam: Có chứ, lúc mình tới thì cậu đang biểu diễn tiết mục rồi.\nNữ: Cậu thấy tiết mục của mình thế nào?\nNam: Cậu hát hay cực kỳ luôn, nếu có cơ hội mình vẫn muốn nghe cậu hát thêm lần nữa.\nCâu hỏi: Người nam thấy người nữ biểu diễn thế nào?",
     "Người nam khen người nữ hát cực kỳ hay (唱得好听极了) → A (唱得很好听)."),
    # Part 3 (Q21-30 on p.170, printed 171)
    (21, 170, 1043.80, 1070.75, "我哥哥下个星期从国外回来，我们到时候去机场接他吧。\n说话人下周要去机场做什么？",
     "Anh trai tôi tuần sau từ nước ngoài về, đến lúc đó chúng ta cùng ra sân bay đón anh ấy nhé.\nCâu hỏi: Tuần sau người nói sẽ ra sân bay làm gì?",
     "Người nói hẹn tuần sau ra sân bay đón anh trai từ nước ngoài trở về (去机场接哥哥) → C (接哥哥)."),
    (22, 170, 1083.05, 1126.80, "我有一个学中文的好办法，那就是多看中文的故事书。故事书不但有意思，而且看完不容易忘记，对提高中文水平很有帮助。\n说话人是怎么学中文的？",
     "Tôi có một cách học tiếng Trung rất hay, đó là đọc nhiều sách truyện tiếng Trung. Sách truyện không chỉ thú vị mà đọc xong cũng khó quên, rất có ích cho việc nâng cao trình độ tiếng Trung.\nCâu hỏi: Người nói học tiếng Trung bằng cách nào?",
     "Người nói chia sẻ bí quyết học tiếng Trung là đọc nhiều sách truyện tiếng Trung (多看中文的故事书) → B (看故事书)."),
    (23, 170, 1139.35, 1173.55, "下周一的会议时间变了，从下午三点变成了上午十点，但开会地点没变，还在第四会议室。\n会议什么时候开？",
     "Thời gian cuộc họp thứ Hai tuần sau thay đổi rồi, từ 3 giờ chiều đổi thành 10 giờ sáng, nhưng địa điểm họp không đổi, vẫn ở phòng họp số 4.\nCâu hỏi: Cuộc họp diễn ra lúc nào?",
     "Giờ họp mới đổi sang 10 giờ sáng thứ Hai tuần sau (下周一上午十点) → C (周一上午十点)."),
    (24, 170, 1186.00, 1219.45, "我朋友的生日快到了，我知道他最喜欢白色，所以打算送他一件白色的上衣。\n说话人准备送朋友什么生日礼物？",
     "Sắp đến sinh nhật bạn tôi rồi. Tôi biết cậu ấy thích nhất màu trắng nên định tặng cậu ấy một chiếc áo màu trắng.\nCâu hỏi: Người nói định tặng bạn quà sinh nhật gì?",
     "Người nói dự định tặng bạn một chiếc áo màu trắng (一件白色的上衣) → C (白色的上衣)."),
    (25, 170, 1231.60, 1269.55, "服务员根据客人的要求，把热菜、凉菜和水果一起上了，而且上得很快，大家对他们的服务非常满意。\n大家为什么非常满意？",
     "Nhân viên phục vụ theo đúng yêu cầu của khách mang các món nóng, món nguội và hoa quả lên cùng lúc, hơn nữa lên món rất nhanh, mọi người đều vô cùng hài lòng với dịch vụ của họ.\nCâu hỏi: Tại sao mọi người lại vô cùng hài lòng?",
     "Mọi người hài lòng vì phục vụ theo đúng yêu cầu và lên món rất nhanh (上得很快) → B (上菜很快)."),
    (26, 170, 1281.95, 1322.30, "考试前的复习非常重要。我一般先复习以前做错的题，然后看一看笔记，如果还有时间，再做些新练习。\n说话人考试前怎么复习？",
     "Ôn tập trước kỳ thi rất quan trọng. Tôi thường ôn lại những câu trước đây làm sai trước, sau đó xem qua vở ghi chép, nếu còn thời gian thì làm thêm ít bài tập mới.\nCâu hỏi: Trước kỳ thi người nói ôn tập như thế nào?",
     "Thứ tự ôn thi của người nói là ôn lại các câu từng làm sai trước tiên (先复习以前做错的题) → C (先复习错题)."),
    (27, 170, 1334.50, 1370.15, "我儿子小时候常常生病，这几年开始锻炼，身体看起来比以前健康多了，也更高了。\n说话人的儿子现在跟以前比怎么样？",
     "Con trai tôi hồi nhỏ hay ốm vặt, mấy năm nay bắt đầu tập luyện nên cơ thể trông khỏe mạnh hơn trước nhiều, cũng cao hơn nữa.\nCâu hỏi: Con trai của người nói bây giờ so với trước đây thế nào?",
     "Nhờ chăm chỉ tập luyện mấy năm nay, cậu bé khỏe mạnh hơn trước nhiều (比以前健康多了) → B (更健康了)."),
    (28, 170, 1382.65, 1421.30, "今天超市的水果特别新鲜，还很便宜。我花了三十五块钱买了一个西瓜、两斤苹果和三斤香蕉。\n说话人觉得这些水果怎么样？",
     "Hoa quả ở siêu thị hôm nay đặc biệt tươi ngon mà còn rất rẻ nữa. Tôi tốn 35 tệ mua được một quả dưa hấu, hai cân táo và ba cân chuối.\nCâu hỏi: Người nói thấy chỗ hoa quả này thế nào?",
     "Người nói nhận xét hoa quả siêu thị hôm nay đặc biệt tươi và rẻ (特别新鲜，还很便宜) → A (很新鲜)."),
    (29, 170, 1438.90, 1470.80, "手机是我每天最常用的东西，它让我的学习和生活越来越方便了。除了用手机打电话、写邮件和上网以外，我还常用手机看电影。现在我坐车或者锻炼的时候，一般都会拿出手机看一会儿电影，真是太方便了。\n29. 说话人觉得手机为什么方便？",
     "Điện thoại là vật dụng tôi dùng nhiều nhất mỗi ngày, nó giúp việc học tập và cuộc sống của tôi ngày càng tiện lợi hơn. Ngoài gọi điện, viết email và lên mạng ra, tôi còn thường dùng điện thoại xem phim. Giờ lúc đi xe hay tập thể dục, tôi thường lấy điện thoại ra xem phim một lúc, thật sự quá tiện.\nCâu hỏi 29: Người nói thấy điện thoại tiện lợi ở điểm nào?",
     "Trong đoạn nói rõ ngoài gọi điện, viết thư, lên mạng thì điện thoại còn dùng để xem phim (还常用手机看电影) → A (可以看电影)."),
    (30, 170, 1482.90, 1549.55, "手机是我每天最常用的东西，它让我的学习和生活越来越方便了。除了用手机打电话、写邮件和上网以外，我还常用手机看电影。现在我坐车或者锻炼的时候，一般都会拿出手机看一会儿电影，真是太方便了。\n30. 说话人什么时候用手机看电影？",
     "Điện thoại là vật dụng tôi dùng nhiều nhất mỗi ngày, nó giúp việc học tập và cuộc sống của tôi ngày càng tiện lợi hơn. Ngoài gọi điện, viết email và lên mạng ra, tôi còn thường dùng điện thoại xem phim. Giờ lúc đi xe hay tập thể dục, tôi thường lấy điện thoại ra xem phim một lúc, thật sự quá tiện.\nCâu hỏi 30: Người nói xem phim bằng điện thoại vào lúc nào?",
     "Đoạn văn nói rõ người nói thường lấy điện thoại xem phim khi đi xe hoặc lúc tập thể dục (坐车或者锻炼的时候) → A (坐车时)."),
]

# Reading Q31-60 + Writing Q61-70
RW_ITEMS = {
    # Reading Part 1 (31-35, p.172)
    31: ("请问，国家网球场在哪儿？", "Xin hỏi, sân quần vợt quốc gia ở đâu ạ?",
         "Tìm câu trả lời chỉ đường hoặc vị trí.", "C · “你看见前面的红绿灯了吗？就在那儿。” (Bạn thấy đèn xanh đèn đỏ phía trước không? Ở ngay chỗ đó) khớp câu hỏi đường."),
    32: ("这个蛋糕你怎么只吃了一口，是不好吃吗？", "Bánh kem này sao bạn mới ăn một miếng vậy, không ngon à?",
         "Tìm câu giải thích lý do chỉ ăn một miếng bánh.", "A · “它太甜了，我不喜欢。” (Nó ngọt quá, mình không thích) trả lời đúng nguyên nhân."),
    33: ("运动会已经结束了？", "Đại hội thể thao kết thúc rồi à?",
         "Tìm câu nói về thời gian/diễn biến của đại hội.", "F · “下午开始得晚，还得一个多小时呢。” (Buổi chiều bắt đầu muộn, còn phải hơn một tiếng nữa mới xong)."),
    34: ("我妈妈不同意我去留学，我很难过。", "Mẹ mình không đồng ý cho mình đi du học, mình buồn quá.",
         "Tìm câu an ủi và giải thích tâm lý người mẹ.", "D · “她是担心你，你再和她说说吧。” (Mẹ là lo cho bạn thôi, bạn thử nói chuyện lại với bác xem)."),
    35: ("你去银行做什么？", "Bạn đi ngân hàng làm gì thế?",
         "Tìm câu nêu việc cần làm ở ngân hàng.", "B · “我要办一张信用卡。” (Mình đi làm một chiếc thẻ tín dụng)."),

    # Reading Part 1 (36-40, p.173)
    36: ("我找不到校园卡了。", "Mình tìm mãi không thấy thẻ sinh viên đâu cả.",
         "Tìm câu chỉ vị trí thẻ có thể đang ở đó.", "B · “老师的桌子上放着一张，你可以去看看是不是你的。” (Trên bàn thầy có để một chiếc, cậu qua xem phải của cậu không)."),
    37: ("我家住五层，你快上来吧。", "Nhà mình ở tầng 5, cậu mau lên đi nhé.",
         "Tìm câu đáp lại chuyện đi lên tầng 5.", "A · “你等我一会儿，我走楼梯，不坐电梯。” (Chờ mình chút, mình đi cầu thang bộ, không đi thang máy)."),
    38: ("这些纸箱子还要吗？", "Mấy chiếc thùng giấy này còn dùng nữa không?",
         "Tìm câu xử lý mấy chiếc thùng giấy.", "D · “小李要搬家了，都拿给他吧。” (Tiểu Lý sắp chuyển nhà rồi, mang hết sang cho cậu ấy đi)."),
    39: ("今天我请客，你想吃什么？", "Hôm nay mình mời, cậu muốn ăn gì?",
         "Tìm câu gợi ý món ăn.", "C · “我们去尝尝西北菜怎么样？” (Bọn mình đi ăn thử món Tây Bắc xem sao?)."),
    40: ("那边有草地，我们过去休息一下吧。", "Bên kia có bãi cỏ kìa, chúng mình qua đó nghỉ một lát đi.",
         "Tìm câu đồng tình muốn nghỉ ngơi.", "E · “行，一直走路，我也有点儿累了。” (Được đấy, đi bộ mãi mình cũng hơi mệt rồi)."),

    # Reading Part 2 (41-45, p.174)
    41: ("这只鸟的嘴长得真（ ）。", "Mỏ của con chim này mọc trông thật ( ).",
         "Cần một tính từ đứng sau phó từ mức độ 真.", "D (奇怪 - kỳ lạ): 这只鸟的嘴长得真奇怪 (Mỏ con chim này mọc trông thật kỳ lạ)."),
    42: ("（ ）我，这件事对公司不会有影响的。", "( ) tôi đi, chuyện này sẽ không có ảnh hưởng gì đến công ty đâu.",
         "Cần động từ mang nghĩa tin tưởng.", "A (相信 - tin tưởng): 相信我 (Hãy tin tôi đi)."),
    43: ("你别忘了把那些水果放进（ ）里去。", "Đừng quên cất chỗ hoa quả kia vào trong ( ) nhé.",
         "Tìm danh từ nơi bảo quản hoa quả tươi.", "B (冰箱 - tủ lạnh): 放进冰箱里去 (bỏ vào trong tủ lạnh)."),
    44: ("我想去大城市工作，（ ）更多一些。", "Tôi muốn lên thành phố lớn làm việc, ( ) sẽ nhiều hơn một chút.",
         "Tìm danh từ phù hợp với cơ hội việc làm ở thành phố lớn.", "C (机会 - cơ hội): 机会更多一些 (có nhiều cơ hội hơn)."),
    45: ("小时候，爷爷奶奶经常带我去河边坐（ ）。", "Hồi nhỏ, ông bà nội thường dẫn tôi ra bờ sông đi ( ).",
         "Tìm phương tiện đi lại ở trên sông sau động từ 坐.", "F (船 - thuyền): 坐船 (đi thuyền)."),

    # Reading Part 2 (46-50, p.175)
    46: ("A：你不（ ）我了？我是你的老同学啊！\nB：你是李明？真没想到能在这儿遇见你！",
         "A: Cậu không ( ) tớ nữa à? Tớ là bạn học cũ của cậu đây!\nB: Cậu là Lý Minh à? Thật không ngờ lại gặp cậu ở đây!",
         "Cần động từ mang nghĩa nhận ra người quen.", "C (认得 - nhận ra): 你不认得我了？ (Cậu không nhận ra tớ à?)."),
    47: ("A：房间里太脏了，需要（ ）一下了。\nB：我现在有点儿忙，还是晚上再干吧。",
         "A: Trong phòng bẩn quá rồi, cần ( ) một chút.\nB: Giờ tớ hơi bận, tối làm sau vậy.",
         "Cần động từ vệ sinh phòng ốc.", "E (打扫 - dọn dẹp): 打扫一下 (dọn dẹp một chút)."),
    48: ("A：你的脸怎么这么红？\nB：可能是因为我刚才喝了几口（ ）吧。",
         "A: Sao mặt cậu đỏ thế?\nB: Chắc tại lúc nãy tớ vừa uống mấy ngụm ( ) đấy.",
         "Tìm đồ uống khiến mặt bị đỏ.", "A (酒 - rượu): 喝了几口酒 (uống mấy ngụm rượu)."),
    49: ("A：第一次出国，你要（ ）好自己。\nB：放心吧，我已经不是小孩子了。",
         "A: Lần đầu ra nước ngoài, con phải tự ( ) tốt cho bản thân.\nB: Mẹ yên tâm đi, con không còn là trẻ con nữa đâu.",
         "Tìm động từ đi với 好自己.", "F (照顾 - chăm sóc): 照顾好自己 (chăm sóc tốt cho bản thân)."),
    50: ("A：你对什么感兴趣？\nB：我喜欢听（ ），也爱唱歌。",
         "A: Bạn hứng thú với điều gì?\nB: Mình thích nghe ( ), cũng thích hát nữa.",
         "Tìm danh từ đi sau động từ 听.", "B (音乐 - âm nhạc): 听音乐 (nghe nhạc)."),

    # Reading Part 3 (51-55, p.176)
    51: ("我在这里问过几次路，他们总是告诉我向左走或者向右走，看来这里的人不习惯说东南西北。\n★ 那里的人：",
         "Tôi từng hỏi đường ở đây mấy lần, mọi người luôn chỉ tôi rẽ trái hoặc rẽ phải, xem ra người ở đây không quen nói Đông Tây Nam Bắc.\nCâu hỏi: Người ở nơi đó:",
         "Đọc câu trước cụm 看来这里的人不习惯说东南西北.", "C (习惯说左右): Họ luôn chỉ đi bên trái hay bên phải (向左走或者向右走), tức quen nói trái/phải."),
    52: ("李老师不但记得我的生日，还为我准备了礼物。他这么关心我，我真的很开心！\n★ 他：",
         "Thầy Lý không chỉ nhớ sinh nhật của tôi mà còn chuẩn bị quà cho tôi nữa. Thầy quan tâm tôi như vậy, tôi thật sự rất vui!\nCâu hỏi: Anh ấy:",
         "Đọc cảm xúc ở câu cuối đoạn văn.", "A (很开心): Câu cuối viết rõ 我真的很开心! (tôi thật sự rất vui)."),
    53: ("我今天早上要出去锻炼的时候，发现运动鞋不见了。我昨天回家以后放在门口了，怎么睡一觉就没有了？\n★ 他今天早上打算做什么？",
         "Sáng nay lúc chuẩn bị ra ngoài tập thể dục, tôi phát hiện đôi giày thể thao biến mất rồi. Hôm qua về nhà tôi để ở cửa, sao ngủ một giấc đã không thấy đâu?\nCâu hỏi: Sáng nay anh ấy định làm gì?",
         "Xem hành động ngay đầu câu: 今天早上要出去…", "A (去运动): Đoạn mở đầu nói rõ 要出去锻炼 (ra ngoài tập thể dục/vận động)."),
    54: ("中国有句话叫“有借有还，再借不难”，意思是说，借了别人的东西一定要还回去，这样以后再借就比较容易。\n★ 根据这段话，借的东西：",
         "Trung Quốc có câu “Có vay có trả, lần sau vay lại chẳng khó”, nghĩa là mượn đồ của người khác nhất định phải trả lại, như vậy sau này mượn nữa mới dễ.\nCâu hỏi: Theo đoạn văn này, đồ đã mượn:",
         "Tìm mệnh đề giải thích ý nghĩa sau chữ 意思是说.", "B (应该还回去): Đoạn văn nhấn mạnh 借了别人的东西一定要还回去 (đồ mượn nhất định phải trả lại)."),
    55: ("遇到问题时，有的人愿意自己想办法，可我觉得跟别人聊聊，特别是跟合适的人聊，能更快找到解决问题的办法。\n★ 他觉得遇到问题时，应该：",
         "Khi gặp vấn đề, có người thích tự nghĩ cách, nhưng tôi thấy trò chuyện với người khác, nhất là với người phù hợp, sẽ tìm ra cách giải quyết nhanh hơn.\nCâu hỏi: Anh ấy thấy khi gặp vấn đề nên làm gì?",
         "Chú ý ý kiến riêng của người nói sau chữ 可我觉得…", "A (跟别人聊聊): Người nói cho rằng 跟别人聊聊 giúp nhanh tìm ra cách giải quyết hơn."),

    # Reading Part 3 (56-60, p.177)
    56: ("我最大的爱好就是旅游，只要有时间，我就会去旅游。旅游让我认识了一些新朋友，也让我看到外面的世界有多大，还让我学到了很多书上学不到的新东西。\n★ 旅游让他：",
         "Sở thích lớn nhất của tôi là du lịch, hễ có thời gian là tôi đi du lịch. Du lịch giúp tôi quen thêm vài người bạn mới, thấy thế giới bên ngoài rộng lớn nhường nào, lại còn học được nhiều điều mới mà sách vở không dạy.\nCâu hỏi: Du lịch giúp anh ấy:",
         "Đọc vế cuối liệt kê lợi ích của du lịch.", "C (学到了新东西): Đoạn văn viết rõ 学到了很多书上学不到的新东西 (học được nhiều điều mới)."),
    57: ("你知道北京的“大碗茶”吗？好多老北京人都爱喝。口渴的时候，喝上一碗，舒服极了。以前，北京的路边经常能看到卖大碗茶的，经过那里的人只需要花几分钱，就能买一碗。现在如果想喝大碗茶，要去茶馆才能喝到了。\n★ 以前，一碗大碗茶：",
         "Bạn có biết món “trà bát lớn” ở Bắc Kinh không? Rất nhiều người Bắc Kinh xưa thích uống. Khi khát, uống một bát vào cực kỳ sảng khoái. Trước đây, ven đường Bắc Kinh hay thấy bán trà bát lớn, người đi ngang qua chỉ cần bỏ mấy xu là mua được một bát. Giờ muốn uống phải vào quán trà mới có.\nCâu hỏi: Trước đây, một bát trà bát lớn:",
         "Tìm thông tin có từ 以前 và giá bán 只需要花几分钱.", "A (很便宜): Trước đây bán ven đường chỉ mất mấy xu (只需要花几分钱) → rất rẻ."),
    58: ("你知道北京的“大碗茶”吗？……现在如果想喝大碗茶，要去茶馆才能喝到了。\n★ 现在在哪儿能喝到大碗茶？",
         "Bạn có biết món “trà bát lớn” ở Bắc Kinh không?… Giờ nếu muốn uống trà bát lớn thì phải tới quán trà mới uống được.\nCâu hỏi: Bây giờ có thể uống trà bát lớn ở đâu?",
         "Đọc câu cuối: 现在如果想喝大碗茶，要去…", "B (茶馆): Câu cuối nêu rõ phải đến quán trà (要去茶馆才能喝到了)."),
    59: ("我们是一家在南京的旅游公司，正在找能在办公室工作的外国人，主要工作是给外国游客打电话、写邮件，回答他们的问题。我们的要求是：18岁以上，会说中文，了解中国文化，工作认真、努力。如果您感兴趣，可以给我们打电话或者发邮件。\n★ 这个工作主要做什么？",
         "Chúng tôi là một công ty du lịch ở Nam Kinh, đang tìm người nước ngoài làm việc văn phòng, công việc chính là gọi điện, viết email cho du khách nước ngoài và giải đáp câu hỏi của họ. Yêu cầu: trên 18 tuổi, biết nói tiếng Trung, hiểu văn hóa Trung Quốc, làm việc nghiêm túc, chăm chỉ.\nCâu hỏi: Công việc này chủ yếu làm gì?",
         "Xem phần ngay sau cụm 主要工作是…", "C (回答游客的问题): Công việc chính là gọi điện, viết email và giải đáp thắc mắc của du khách (回答他们的问题)."),
    60: ("我们是一家在南京的旅游公司，正在找能在办公室工作的外国人……我们的要求是：18岁以上，会说中文，了解中国文化，工作认真、努力。\n★ 这个工作要求：",
         "Chúng tôi là công ty du lịch ở Nam Kinh… Yêu cầu của chúng tôi là: từ 18 tuổi trở lên, biết nói tiếng Trung, am hiểu văn hóa Trung Quốc, làm việc nghiêm túc, nỗ lực.\nCâu hỏi: Công việc này yêu cầu gì?",
         "Đọc phần sau 我们的要求是.", "A (会说中文): Một trong các yêu cầu được liệt kê rõ ràng là 会说中文 (biết nói tiếng Trung)."),

    # Writing Part 1 (61-65, p.179)
    61: ("我（ yǎng ）了一只小猫和一只小狗。", "Tôi nuôi một chú mèo con và một chú cún con.",
         "Từ nghĩa là nuôi nấng (vật nuôi), đọc thanh 3 là yǎng.", "Nuôi vật nuôi là 养 (yǎng): 我养了一只小猫和一只小狗。"),
    62: ("我站在那些（ shù ）中间，你帮我拍张照吧。", "Tớ đứng giữa mấy cái cây kia nhé, cậu chụp giúp tớ một tấm ảnh đi.",
         "Danh từ chỉ cây cối, có bộ Mộc 木, đọc thanh 4 shù.", "Cây cối là 树 (shù): 站在那些树中间。"),
    63: ("你离（ kāi ）教室的时候记得把灯关了。", "Khi rời khỏi phòng học cậu nhớ tắt đèn đi nhé.",
         "Từ ghép với 离 thành 离开 (rời khỏi).", "Rời khỏi là 离开 (líkāi) → điền chữ 开."),
    64: ("我们等了三个多小时，飞机终（ yú ）起飞了。", "Chúng tôi đợi hơn ba tiếng đồng hồ, cuối cùng máy bay cũng cất cánh rồi.",
         "Từ ghép với 终 thành 终于 (cuối cùng).", "Cuối cùng là 终于 (zhōngyú) → điền chữ 于."),
    65: ("儿子从小就害（ pà ）水，所以到现在都不会游泳。", "Con trai tôi từ nhỏ đã sợ nước, nên tới giờ vẫn không biết bơi.",
         "Từ ghép với 害 thành 害怕 (sợ hãi).", "Sợ hãi là 害怕 (hàipà) → điền chữ 怕."),

    # Writing Part 2 (66-70, p.180-181)
    66: ("看图用词语“见面”造句。", "Nhìn tranh bốn người bạn vui vẻ gặp nhau, đặt câu hoàn chỉnh với từ “见面” (gặp mặt).",
         "Từ gợi ý: 见面 (jiànmiàn - gặp mặt). Có thể gõ câu trực tiếp hoặc chụp ảnh vở gửi thầy/cô.",
         "Mẫu câu tham khảo dùng 见面: 他们好久不见，今天终于见面了。/ 朋友们高高兴兴地见面了。"),
    67: ("看图用词语“画家”造句。", "Nhìn tranh cô gái đứng vẽ bên giá vẽ, đặt câu hoàn chỉnh với từ “画家” (họa sĩ).",
         "Từ gợi ý: 画家 (huàjiā - họa sĩ). Có thể gõ câu trực tiếp hoặc chụp ảnh vở gửi thầy/cô.",
         "Mẫu câu tham khảo dùng 画家: 她是一位有名的画家。/ 这位年轻的画家正在画画儿。"),
    68: ("看图用词语“可爱”造句。", "Nhìn tranh chú mèo con tròn mắt ngồi ngoan, đặt câu hoàn chỉnh với từ “可爱” (đáng yêu).",
         "Từ gợi ý: 可爱 (kě'ài - đáng yêu). Có thể gõ câu trực tiếp hoặc chụp ảnh vở gửi thầy/cô.",
         "Mẫu câu tham khảo dùng 可爱: 这只小猫非常可爱。/ 我养了一只可爱的小猫。"),
    69: ("看图用词语“迟到”造句。", "Nhìn tranh người đàn ông vội vã xem đồng hồ trên tay, đặt câu hoàn chỉnh với từ “迟到” (đến muộn).",
         "Từ gợi ý: 迟到 (chídào - đến muộn). Có thể gõ câu trực tiếp hoặc chụp ảnh vở gửi thầy/cô.",
         "Mẫu câu tham khảo dùng 迟到: 他看了一下手表，发现自己要迟到了。/ 路上堵车，他上班迟到了。"),
    70: ("看图用词语“双”造句。", "Nhìn tranh một đôi đũa đen, đặt câu hoàn chỉnh với lượng từ “双” (đôi / cặp).",
         "Từ gợi ý: 双 (shuāng - đôi/cặp). Dùng 一双筷子 để đặt câu hoặc chụp ảnh vở gửi thầy/cô.",
         "Mẫu câu tham khảo dùng 双: 桌子上放着一双筷子。/ 请给我拿一双干净的筷子。"),
}


def main() -> int:
    os.makedirs(AUDIT_DIR, exist_ok=True)
    doc = fitz.open(PDF_PATH)
    official_ans = parse_mock_official_keys()

    ov_pages = []
    listen_qs = []
    read_qs = []
    write_qs = []

    # ---- Listening pages: 167, 168, 169, 170 ----
    listen_meta = [
        (167, 168, "Trang 168 · Nghe Phần 1 (Câu 1–5)", "Nghe từng hội thoại (2 lượt) rồi chạm vào ô vuông bên phải để chọn ảnh A–F khớp nội dung.",
         {"id": "hsk3-mock-p1a", "label": "Nghe Phần 1 (1–5)", "startSec": 66.2, "prefX": 62.0, "prefY": 16.5},
         [{"id": "hsk3-mock-ex1-l1", "rect": {"x": 25.0, "y": 66.5, "w": 22.0, "h": 1.35}, "speaker": "Ví dụ · Phần 1",
           "textZh": "例如：男：喂，请问张经理在吗？ / 女：他正在开会，您半个小时以后再打，好吗？",
           "textVi": "Ví dụ · Nam: A lô, xin hỏi Giám đốc Trương có ở đó không? · Nữ: Anh ấy đang họp, anh gọi lại sau nửa tiếng nhé!",
           "startSec": 79.3, "endSec": 98.8}]),
        (168, 169, "Trang 169 · Nghe Phần 1 (Câu 6–10)", "Nghe tiếp 5 hội thoại (Câu 6–10) và chạm vào ô vuông bên phải để chọn ảnh A–E.",
         {"id": "hsk3-mock-p1b", "label": "Nghe Câu 6–10", "startSec": 241.0, "prefX": 66.0, "prefY": 8.0},
         []),
        (169, 170, "Trang 170 · Nghe Phần 2 (Câu 11–20)", "Nghe hội thoại và câu hỏi rồi chạm trực tiếp vào đáp án A / B / C trên trang sách.",
         {"id": "hsk3-mock-p2", "label": "Nghe Phần 2 (11–20)", "startSec": 385.9, "prefX": 66.0, "prefY": 14.5},
         [{"id": "hsk3-mock-ex2-l1", "rect": {"x": 20.5, "y": 28.0, "w": 22.0, "h": 1.4}, "speaker": "Ví dụ · Phần 2",
           "textZh": "例如：女：我需要搬一些椅子到楼上办公室，你能来帮忙吗？ / 男：没问题，我再叫几个人来帮你。",
           "textVi": "Ví dụ · Nữ: Em cần chuyển mấy cái ghế lên văn phòng tầng trên, anh giúp được không? · Nam: Không vấn đề, để anh gọi thêm mấy người.",
           "startSec": 396.0, "endSec": 427.8}]),
        (170, 171, "Trang 171 · Nghe Phần 3 (Câu 21–30)", "Nghe đoạn văn ngắn và câu hỏi, chạm vào phương án A / B / C phù hợp nhất.",
         {"id": "hsk3-mock-p3", "label": "Nghe Phần 3 (21–30)", "startSec": 952.1, "prefX": 66.0, "prefY": 14.5},
         [{"id": "hsk3-mock-ex3-l1", "rect": {"x": 20.5, "y": 23.0, "w": 22.0, "h": 1.4}, "speaker": "Ví dụ · Phần 3",
           "textZh": "例如：那个年轻人刚来公司不久，很有工作热情，人也很聪明。问：关于那个年轻人，可以知道什么？",
           "textVi": "Ví dụ · Anh chàng trẻ tuổi kia mới vào công ty chưa lâu, rất nhiệt tình trong công việc và rất thông minh.",
           "startSec": 998.0, "endSec": 1025.6}]),
    ]

    items_by_page = {}
    for item in LISTEN_ITEMS:
        items_by_page.setdefault(item[1], []).append(item)

    for pdf_p, printed_p, badge, guide, sec_pin_spec, ex_cues in listen_meta:
        rgb, gray = render(doc, pdf_p)
        p_items = items_by_page[pdf_p]
        q_overlays = []
        line_cues = []
        for ex in ex_cues:
            line_cues.append({
                "id": ex["id"],
                "trackMatch": TRACK,
                "startSec": ex["startSec"],
                "endSec": ex["endSec"],
                "rect": ex["rect"],
                "speaker": ex["speaker"],
                "textZh": ex["textZh"],
                "pinyin": to_py(ex["textZh"]),
                "textVi": ex["textVi"],
                "style": "underline",
            })

        if pdf_p in (167, 168):
            boxes, num_xs = detect_squares(gray, skip_first=(pdf_p == 167), count=5)
            picks = ["A", "B", "C", "D", "E", "F"] if pdf_p == 167 else ["A", "B", "C", "D", "E"]
            for idx, (item, bx, nx) in enumerate(zip(p_items, boxes, num_xs)):
                num, _, st, en, zh, vi, exp = item
                qid = f"hsk3-mock-q{num}"
                py = to_py(zh)
                ans = official_ans[num]
                play_pt = clean_margin_pt(rgb, bx["yc"], pref_xs=(max(5.2, round(nx - 3.6, 2)), round(nx - 4.8, 2), 14.5))
                info_pt = clean_margin_pt(rgb, bx["yc"], pref_xs=(87.5, 90.5, 84.5))
                if pdf_p == 167 and idx == 4:
                    play_pt = {"x": 15.2, "y": round(bx["y"] + 0.3, 2)}
                    cue_rect = {"x": 19.1, "y": 87.35, "w": 3.3, "h": 1.25}
                else:
                    cue_y = round(bx["y"] + bx["h"] + 0.05, 2)
                    cue_rect = {"x": round(max(4.0, nx - 0.3), 2), "y": cue_y, "w": 3.4, "h": 1.35}
                line_cues.append({
                    "id": f"{qid}-line",
                    "trackMatch": TRACK,
                    "startSec": st,
                    "endSec": en,
                    "rect": cue_rect,
                    "speaker": f"Câu {num}",
                    "textZh": zh.replace("\n", " "),
                    "pinyin": py.replace("\n", " "),
                    "textVi": vi.replace("\n", " · "),
                    "style": "underline",
                })
                q_overlays.append({
                    "questionId": qid,
                    "kind": "square_box",
                    "playPos": play_pt,
                    "infoPos": info_pt,
                    "boxRect": {k: bx[k] for k in ("x", "y", "w", "h")},
                    "pickChoices": picks,
                })
                listen_qs.append({
                    "id": qid,
                    "num": num,
                    "pageNum": printed_p,
                    "type": "listen_image_match",
                    "promptVi": f"Câu {num} · Chọn tranh khớp với đoạn hội thoại.",
                    "transcriptZh": zh,
                    "transcriptPinyin": py,
                    "transcriptVi": vi,
                    "audioSlice": {"trackMatch": TRACK, "startSec": st, "endSec": en},
                    "acceptedAnswers": [ans],
                    "hintVi": "Nghe từ khóa chính của đồ vật, hành động hoặc địa điểm rồi đối chiếu các bức ảnh.",
                    "explanationVi": f"Đáp án chuẩn là {ans}: {exp}",
                })
        else:
            rows = detect_listen_abc_rows(gray, expected=10)
            for item, row in zip(p_items, rows):
                num, _, st, en, zh, vi, exp = item
                qid = f"hsk3-mock-q{num}"
                py = to_py(zh)
                ans = official_ans[num]
                play_pt = clean_margin_pt(rgb, row["yc"], pref_xs=(round(max(6.0, row["numX"] - 4.2), 2), 11.5, 9.5))
                info_pt = clean_margin_pt(rgb, row["yc"], pref_xs=(90.5, 92.5, 87.5))
                max_zone_bot = max(z["rect"]["y"] + z["rect"]["h"] for z in row["zones"])
                zone_a_x = row["zones"][0]["rect"]["x"]
                cue_x = round(row["numX"] - 0.25, 2)
                cue_w = round(min(3.1, max(2.2, zone_a_x - cue_x - 0.2)), 2)
                cue_y = round(max(row["y1"] + 0.2, max_zone_bot + 0.15), 2)
                line_cues.append({
                    "id": f"{qid}-line",
                    "trackMatch": TRACK,
                    "startSec": st,
                    "endSec": en,
                    "rect": {"x": cue_x, "y": cue_y, "w": cue_w, "h": 1.35},
                    "speaker": f"Câu {num}",
                    "textZh": zh.replace("\n", " "),
                    "pinyin": py.replace("\n", " "),
                    "textVi": vi.replace("\n", " · "),
                    "style": "underline",
                })
                q_overlays.append({
                    "questionId": qid,
                    "kind": "text_zones",
                    "playPos": play_pt,
                    "infoPos": info_pt,
                    "zones": row["zones"],
                })
                listen_qs.append({
                    "id": qid,
                    "num": num,
                    "pageNum": printed_p,
                    "type": "listen_mcq",
                    "promptVi": f"Câu {num} · Chọn đáp án đúng nhất với đoạn nghe.",
                    "transcriptZh": zh,
                    "transcriptPinyin": py,
                    "transcriptVi": vi,
                    "audioSlice": {"trackMatch": TRACK, "startSec": st, "endSec": en},
                    "acceptedAnswers": [ans],
                    "hintVi": "Lắng nghe câu hỏi ở cuối đoạn nghe để chọn đúng đáp án A / B / C.",
                    "explanationVi": f"Đáp án chuẩn là {ans}: {exp}",
                })

        sec_pin_pos = clean_pill_pos(rgb, sec_pin_spec["prefX"], sec_pin_spec["prefY"])
        page_cfg = {
            "pdfPage": pdf_p,
            "printedPage": printed_p,
            "skill": "listening",
            "sectionBadge": badge,
            "sectionGuideVi": guide,
            "cropY": {"top": 4.5, "bottom": 92.2},
            "sectionAudioPins": [{
                "id": sec_pin_spec["id"],
                "label": sec_pin_spec["label"],
                "align": "left",
                "pos": sec_pin_pos,
                "trackMatch": TRACK,
                "startSec": sec_pin_spec["startSec"],
            }],
            "lineCues": line_cues,
            "questionOverlays": q_overlays,
        }
        ov_pages.append(page_cfg)
        draw_audit(rgb, page_cfg, os.path.join(AUDIT_DIR, f"p{pdf_p}_listen.png"))

    # ---- Reading pages: 172 (31-35), 173 (36-40), 174 (41-45), 175 (46-50), 176 (51-55), 177 (56-60) ----
    read_match_specs = [
        (172, 174, "Trang 174 · Đọc Phần 1 (Câu 31–35)", "Đọc câu A–F ở phía trên rồi chạm vào ô ngoặc ( ) cuối mỗi câu 31–35 để ghép cặp đúng.",
         list(range(31, 36)), ["A", "B", "C", "D", "E", "F"], "read_sentence_match"),
        (173, 175, "Trang 175 · Đọc Phần 1 (Câu 36–40)", "Đọc câu A–E ở phía trên rồi chạm vào ô ngoặc ( ) cuối mỗi câu 36–40 để ghép cặp đúng.",
         list(range(36, 41)), ["A", "B", "C", "D", "E"], "read_sentence_match"),
        (174, 176, "Trang 176 · Đọc Phần 2 (Câu 41–45)", "Chọn từ vựng phù hợp trong A–F để điền vào ngoặc ( ) trong câu 41–45.",
         list(range(41, 46)), ["A", "B", "C", "D", "E", "F"], "read_fill_blank"),
        (175, 177, "Trang 177 · Đọc Phần 2 (Câu 46–50)", "Chọn từ vựng phù hợp trong A–F để điền vào hội thoại 46–50.",
         list(range(46, 51)), ["A", "B", "C", "D", "E", "F"], "read_fill_blank"),
    ]
    for pdf_p, printed_p, badge, guide, qnums, picks, qtype in read_match_specs:
        rgb, gray = render(doc, pdf_p)
        blanks = detect_wide_parens_blanks(gray, (5, 95), (6, 94), (26, 230))
        assert len(blanks) == 5, f"p.{pdf_p} expected 5 blanks, got {len(blanks)}: {blanks}"
        # Clamp p.174 Q42 cleanly inside (   ) so it never covers '42.' or '我'
        if pdf_p == 174:
            blanks[1] = {"x": 24.45, "y": blanks[1]["y"], "w": 4.55, "h": blanks[1]["h"], "yc": blanks[1]["yc"]}
        q_overlays = []
        for qn, bl in zip(qnums, blanks):
            qid = f"hsk3-mock-q{qn}"
            ans = official_ans[qn]
            zh, vi, hint, exp = RW_ITEMS[qn]
            info_pt = clean_margin_pt(rgb, bl["yc"], pref_xs=(90.5, 92.5, 87.5))
            q_overlays.append({
                "questionId": qid,
                "kind": "blank_pick",
                "infoPos": info_pt,
                "boxRect": {k: bl[k] for k in ("x", "y", "w", "h")},
                "pickChoices": picks,
            })
            read_qs.append({
                "id": qid,
                "num": qn,
                "pageNum": printed_p,
                "type": qtype,
                "promptZh": zh,
                "promptPinyin": to_py(zh),
                "promptVi": vi,
                "acceptedAnswers": [ans],
                "hintVi": hint,
                "explanationVi": f"Đáp án chuẩn là {ans}: {exp}",
            })
        page_cfg = {
            "pdfPage": pdf_p,
            "printedPage": printed_p,
            "skill": "reading",
            "sectionBadge": badge,
            "sectionGuideVi": guide,
            "cropY": {"top": 4.5, "bottom": 92.2},
            "questionOverlays": q_overlays,
        }
        ov_pages.append(page_cfg)
        draw_audit(rgb, page_cfg, os.path.join(AUDIT_DIR, f"p{pdf_p}_read.png"))

    for pdf_p, printed_p, qnums, skip_first in [
        (176, 178, list(range(51, 56)), True),
        (177, 179, list(range(56, 61)), False),
    ]:
        rgb, gray = render(doc, pdf_p)
        rows = detect_r3_option_rows(gray, expected=5, skip_first=skip_first)
        q_overlays = []
        for qn, row in zip(qnums, rows):
            qid = f"hsk3-mock-q{qn}"
            ans = official_ans[qn]
            zh, vi, hint, exp = RW_ITEMS[qn]
            info_pt = clean_margin_pt(rgb, row["yc"], pref_xs=(90.5, 92.5, 87.5))
            q_overlays.append({
                "questionId": qid,
                "kind": "text_zones",
                "infoPos": info_pt,
                "zones": row["zones"],
            })
            read_qs.append({
                "id": qid,
                "num": qn,
                "pageNum": printed_p,
                "type": "read_passage_mcq",
                "promptZh": zh,
                "promptPinyin": to_py(zh),
                "promptVi": vi,
                "acceptedAnswers": [ans],
                "hintVi": hint,
                "explanationVi": f"Đáp án chuẩn là {ans}: {exp}",
            })
        page_cfg = {
            "pdfPage": pdf_p,
            "printedPage": printed_p,
            "skill": "reading",
            "sectionBadge": f"Trang {printed_p} · Đọc Phần 3 (Câu {qnums[0]}–{qnums[-1]})",
            "sectionGuideVi": "Đọc đoạn văn ngắn và câu hỏi đánh dấu ★, rồi chạm trực tiếp vào phương án A / B / C.",
            "cropY": {"top": 4.5, "bottom": 92.2},
            "questionOverlays": q_overlays,
        }
        ov_pages.append(page_cfg)
        draw_audit(rgb, page_cfg, os.path.join(AUDIT_DIR, f"p{pdf_p}_read3.png"))

    # ---- Writing Part 1: 179 (Q61-65) ----
    rgb179, gray179 = render(doc, 179)
    blanks179 = detect_wide_parens_blanks(gray179, (5, 95), (6, 94), (26, 230))[1:]  # skip Ví dụ row at y~23.2%
    assert len(blanks179) == 5, f"p.179 expected 5 blanks after skipping example, got {len(blanks179)}"
    # Measure exact Q61 parenthesis blank on Hanzi line y=[34.10..35.50] so it excludes pinyin & flanking chars
    blanks179[0] = detect_paren_inner(gray179, 34.10, 35.50, 23.0, 40.0)
    blanks179[0]["yc"] = round(blanks179[0]["y"] + blanks179[0]["h"] * 0.5, 2)
    q_ov_179 = []
    for qn, bl in zip(range(61, 66), blanks179):
        qid = f"hsk3-mock-q{qn}"
        ans = official_ans[qn]
        zh, vi, hint, exp = RW_ITEMS[qn]
        info_pt = clean_margin_pt(rgb179, bl["yc"], pref_xs=(90.5, 92.5, 87.5))
        q_ov_179.append({
            "questionId": qid,
            "kind": "blank_input",
            "infoPos": info_pt,
            "boxRect": {k: bl[k] for k in ("x", "y", "w", "h")},
        })
        write_qs.append({
            "id": qid,
            "num": qn,
            "pageNum": 182,
            "type": "write_pinyin_hanzi",
            "promptZh": zh,
            "promptPinyin": to_py(zh),
            "promptVi": vi,
            "acceptedAnswers": [ans],
            "hintVi": hint,
            "explanationVi": exp,
        })
    pg179 = {
        "pdfPage": 179,
        "printedPage": 182,
        "skill": "writing",
        "sectionBadge": "Trang 182 · Viết Phần 1 (Câu 61–65 · Gõ chữ Hán theo Pinyin)",
        "sectionGuideVi": "Nhìn Pinyin phía trên dấu ngoặc và ngữ cảnh câu để gõ đúng 1 chữ Hán vào ô trống.",
        "cropY": {"top": 4.5, "bottom": 92.2},
        "questionOverlays": q_ov_179,
    }
    ov_pages.append(pg179)
    draw_audit(rgb179, pg179, os.path.join(AUDIT_DIR, "p179_write1.png"))

    # ---- Writing Part 2: 180 (Q66-68) & 181 (Q69-70) with inlineAction: photo_writing ----
    for pdf_p, printed_p, qnums, skip_first, crop_bot in [
        (180, 183, [66, 67, 68], True, 92.2),
        (181, 184, [69, 70], False, 55.0),
    ]:
        rgb, gray = render(doc, pdf_p)
        lines = detect_write_lines(gray, expected=len(qnums), skip_first=skip_first)
        q_ov = []
        for qn, ln in zip(qnums, lines):
            qid = f"hsk3-mock-q{qn}"
            zh, vi, hint, exp = RW_ITEMS[qn]
            info_pt = clean_margin_pt(rgb, ln["yc"], pref_xs=(90.5, 92.5, 87.5))
            q_ov.append({
                "questionId": qid,
                "kind": "blank_input",
                "infoPos": info_pt,
                "boxRect": {k: ln[k] for k in ("x", "y", "w", "h")},
            })
            write_qs.append({
                "id": qid,
                "num": qn,
                "pageNum": printed_p,
                "type": "write_pinyin_hanzi",
                "promptZh": zh,
                "promptPinyin": to_py(zh),
                "promptVi": vi,
                "acceptedAnswers": ["*"],
                "hintVi": hint,
                "explanationVi": exp,
            })
        pg_cfg = {
            "pdfPage": pdf_p,
            "printedPage": printed_p,
            "skill": "writing",
            "sectionBadge": f"Trang {printed_p} · Viết Phần 2 (Câu {qnums[0]}–{qnums[-1]} · Nhìn tranh đặt câu)",
            "sectionGuideVi": "Nhìn tranh và từ gợi ý để gõ câu hoàn chỉnh lên dòng kẻ, hoặc chụp ảnh vở viết tay gửi thầy/cô.",
            "cropY": {"top": 4.5, "bottom": crop_bot},
            "inlineAction": "photo_writing",
            "questionOverlays": q_ov,
        }
        ov_pages.append(pg_cfg)
        draw_audit(rgb, pg_cfg, os.path.join(AUDIT_DIR, f"p{pdf_p}_write2.png"))

    bundle = {
        "key": f"mock:{HSK3_CID}:18",
        "courseId": HSK3_CID,
        "lessonNum": 18,
        "overlay": {
            "key": f"mock:{HSK3_CID}:18",
            "courseId": HSK3_CID,
            "lessonNum": 18,
            "documentMode": "mock",
            "titleVi": "Đề thi thử cuối khóa HSK 3 (3.0) — 70 câu",
            "pages": ov_pages,
        },
        "worksheet": {
            "key": f"mock:{HSK3_CID}:18",
            "courseId": HSK3_CID,
            "lessonNum": 18,
            "titleZh": "HSK（三级）模拟试卷",
            "titleVi": "Đề thi thử cuối khóa HSK 3 (3.0) — 70 câu",
            "subtitleVi": "Trọn bộ 3 phần Nghe hiểu (Câu 1–30), Đọc hiểu (Câu 31–60) và Viết chữ Hán & Đặt câu (Câu 61–70).",
            "sections": [
                {
                    "id": "hsk3-mock-listen-1",
                    "skill": "listening",
                    "titleVi": "Phần Nghe 1 · Nghe chọn tranh (Câu 1–10)",
                    "questions": listen_qs[:10],
                },
                {
                    "id": "hsk3-mock-listen-2",
                    "skill": "listening",
                    "titleVi": "Phần Nghe 2 · Nghe hội thoại chọn đáp án (Câu 11–20)",
                    "questions": listen_qs[10:20],
                },
                {
                    "id": "hsk3-mock-listen-3",
                    "skill": "listening",
                    "titleVi": "Phần Nghe 3 · Nghe đoạn ngắn trả lời câu hỏi (Câu 21–30)",
                    "questions": listen_qs[20:30],
                },
                {
                    "id": "hsk3-mock-read-1",
                    "skill": "reading",
                    "titleVi": "Phần Đọc 1 · Ghép câu hỏi và lời đáp (Câu 31–40)",
                    "questions": read_qs[:10],
                },
                {
                    "id": "hsk3-mock-read-2",
                    "skill": "reading",
                    "titleVi": "Phần Đọc 2 · Chọn từ điền vào chỗ trống (Câu 41–50)",
                    "questions": read_qs[10:20],
                },
                {
                    "id": "hsk3-mock-read-3",
                    "skill": "reading",
                    "titleVi": "Phần Đọc 3 · Đọc hiểu đoạn văn ngắn (Câu 51–60)",
                    "questions": read_qs[20:30],
                },
                {
                    "id": "hsk3-mock-write-1",
                    "skill": "writing",
                    "titleVi": "Phần Viết 1 · Nhìn Pinyin gõ chữ Hán (Câu 61–65)",
                    "questions": write_qs[:5],
                },
                {
                    "id": "hsk3-mock-write-2",
                    "skill": "writing",
                    "titleVi": "Phần Viết 2 · Nhìn tranh và từ gợi ý đặt câu (Câu 66–70)",
                    "questions": write_qs[5:10],
                },
            ],
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=2)
    print(f"[HSK3 MOCK] Wrote {OUT_JSON}: {len(ov_pages)} pages, {len(listen_qs)+len(read_qs)+len(write_qs)} questions")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
