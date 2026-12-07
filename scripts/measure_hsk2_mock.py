import json
import os
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw
from pypinyin import Style, pinyin

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
PDF_PATH = os.path.join(ROOT, "assets", "hsk2", "docs", "HSK2_SBT.pdf")
OUT_JSON = os.path.join(
    ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons", "hsk2-mock.json"
)
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk2_mock_audit"
HSK2_CID = "6af2d9719a8b000002ad4bc0"
TRACK = "模拟测试"


def to_py(zh: str) -> str:
    tokens = pinyin(zh, style=Style.TONE, heteronym=False)
    return " ".join(t[0] for t in tokens if t and t[0].strip())


def render_gray_rgb(doc: fitz.Document, pdf_page: int, dpi: int = 150):
    pix = doc[pdf_page - 1].get_pixmap(dpi=dpi, colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return gray, rgb


def clean_margin_pt(gray: np.ndarray, cy_pct: float, pref_xs=(93.5, 91.5, 89.5, 95.5, 11.5, 9.5)):
    H, W = gray.shape
    ink = gray < 220
    for cx in pref_xs:
        x1, x2 = max(0, int((cx - 2.3) * W / 100)), min(W, int((cx + 2.3) * W / 100))
        y1, y2 = max(0, int((cy_pct - 1.4) * H / 100)), min(H, int((cy_pct + 1.4) * H / 100))
        if float(np.mean(ink[y1:y2, x1:x2])) * 100.0 <= 1.2:
            return {"x": round(cx, 2), "y": round(cy_pct, 2)}
    return {"x": round(pref_xs[0], 2), "y": round(cy_pct, 2)}


def detect_table_grid_zones(gray: np.ndarray, row_slice=slice(None)):
    """Detect exact A/B/C image table cells using horizontal + vertical grid lines."""
    H, W = gray.shape
    dark = (gray < 225).astype(np.uint8)
    # Horizontal borders span the full table (~78% of page width)
    h_slice = cv2.dilate(dark[:, int(W * 0.04):int(W * 0.96)], np.ones((3, 5), np.uint8))
    h_proj = h_slice.sum(axis=1)
    h_rows = [y for y in range(int(H * 0.06), int(H * 0.96)) if h_proj[y] > W * 0.72]
    h_lines = []
    for y in h_rows:
        if not h_lines or y - h_lines[-1][-1] > 12:
            h_lines.append([y])
        else:
            h_lines[-1].append(y)
    hy = [int(np.mean(g)) for g in h_lines]
    assert len(hy) >= 3, f"Expected >=3 horizontal gridlines, got {hy}"

    # Vertical borders spanning across table height
    table_top, table_bot = hy[0], hy[-1]
    t_slice = cv2.dilate(dark[table_top:table_bot, :], np.ones((7, 3), np.uint8))
    v_proj = t_slice.sum(axis=0)
    t_h = table_bot - table_top
    v_cols = [x for x in range(int(W * 0.04), int(W * 0.96)) if v_proj[x] > t_h * 0.72]
    v_lines = []
    for x in v_cols:
        if not v_lines or x - v_lines[-1][-1] > 8:
            v_lines.append([x])
        else:
            v_lines[-1].append(x)
    vx = [int(np.mean(g)) for g in v_lines]
    # Table has outer-left, after-num-col, A|B divider, B|C divider, outer-right => last 4 x coords form A, B, C
    assert len(vx) >= 5, f"Expected >=5 vertical gridlines, got {vx}"
    col_bounds = [(vx[-4], vx[-3]), (vx[-3], vx[-2]), (vx[-2], vx[-1])]
    num_cx = ((vx[0] + vx[-4]) / 2.0) * 100.0 / W

    rows = []
    for r0, r1 in zip(hy[:-1], hy[1:]):
        if r1 - r0 < int(H * 0.08):
            continue
        inset_x = W * 0.0045
        inset_y = H * 0.0045
        zones = []
        for key, (cx0, cx1) in zip(["A", "B", "C"], col_bounds):
            zones.append({
                "key": key,
                "rect": {
                    "x": round((cx0 + inset_x) * 100.0 / W, 2),
                    "y": round((r0 + inset_y) * 100.0 / H, 2),
                    "w": round((cx1 - cx0 - 2 * inset_x) * 100.0 / W, 2),
                    "h": round((r1 - r0 - 2 * inset_y) * 100.0 / H, 2),
                },
            })
        cy = (r0 + r1) * 50.0 / H
        rows.append((zones, cy, num_cx))
    return rows[row_slice]


def detect_square_boxes(gray: np.ndarray, y_min_pct: float = 15.0, y_max_pct: float = 92.0):
    """Find printed right-hand answer squares in x >= 72%."""
    H, W = gray.shape
    bin_img = cv2.morphologyEx((gray < 215).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((2, 2), np.uint8))
    contours, _ = cv2.findContours(bin_img, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for cnt in contours:
        x, y, w, h = cv2.boundingRect(cnt)
        xp, yp, wp, hp = x * 100.0 / W, y * 100.0 / H, w * 100.0 / W, h * 100.0 / H
        if xp < 72.0 or yp < y_min_pct or yp > y_max_pct:
            continue
        if not (2.2 <= wp <= 4.0 and 1.6 <= hp <= 3.2):
            continue
        aspect = wp * W / max(1, hp * H)
        if not (0.75 <= aspect <= 1.35):
            continue
        # Deduplicate inner vs outer border
        if any(abs(b["x"] - xp) < 1.5 and abs(b["y"] - yp) < 1.5 for b in boxes):
            continue
        # Pad slightly (-0.3%) for comfortable click target centered over printed square
        boxes.append({
            "x": round(xp - 0.35, 2),
            "y": round(yp - 0.35, 2),
            "w": round(wp + 0.70, 2),
            "h": round(hp + 0.70, 2),
        })
    boxes.sort(key=lambda b: b["y"])
    return boxes


def detect_q16_25_text_zones(gray: np.ndarray):
    """Find 10 A/B/C text rows for Q16-25 on p.166 below y=35%."""
    H, W = gray.shape
    ink = gray < 200
    # Scan y 36%..90% in x 14%..90%
    y_start = int(H * 0.335)
    rs = ink[y_start:int(H * 0.90), int(W * 0.14):int(W * 0.90)].sum(axis=1)
    bands = []
    in_b = False
    bs = 0
    for i, s in enumerate(rs):
        if s > 5 and not in_b:
            in_b = True
            bs = i
        elif s <= 5 and in_b:
            in_b = False
            bands.append((y_start + bs, y_start + i))
    if in_b:
        bands.append((y_start + bs, int(H * 0.90)))
    # Merge Pinyin + Hanzi row separated by <= 16px
    merged = []
    for y0, y1 in bands:
        if merged and y0 - merged[-1][1] <= 16:
            merged[-1] = (merged[-1][0], y1)
        else:
            merged.append((y0, y1))
    # Keep question option bands tall enough (Pinyin+Hanzi ~ 35..65px at 150dpi)
    rows = [b for b in merged if b[1] - b[0] >= 28]
    assert len(rows) == 10, f"Expected 10 rows on p.166, got {len(rows)}: {rows}"
    out = []
    for y0, y1 in rows:
        # Find 3 column segments split by wide blank gaps inside x 15%..88%
        sub = ink[y0:y1, :]
        col_ink = sub.sum(axis=0) > 0
        xs = np.where(col_ink[int(W * 0.14):int(W * 0.90)])[0] + int(W * 0.14)
        # Find two widest white gaps
        gaps = []
        in_g = False
        gs = 0
        for x in range(int(xs[0]), int(xs[-1]) + 1):
            if not col_ink[x] and not in_g:
                in_g = True
                gs = x
            elif col_ink[x] and in_g:
                in_g = False
                # Real A|B gap is in x 28..45%, B|C gap is in x 50..68%
                mid_x = (gs + x) / 2.0
                if x - gs >= int(W * 0.022) and ((W * 0.28 <= mid_x <= W * 0.45) or (W * 0.48 <= mid_x <= W * 0.68)):
                    gaps.append((x - gs, gs, x))
        gaps.sort(key=lambda g: -g[0])
        top2 = sorted(gaps[:2], key=lambda g: g[1])
        assert len(top2) == 2, f"Expected 2 column gaps at y={y0}..{y1}, got {gaps}"
        c0 = (int(xs[0]) - 6, top2[0][1] + 6)
        c1 = (top2[0][2] - 6, top2[1][1] + 6)
        c2 = (top2[1][2] - 6, int(xs[-1]) + 8)
        zones = []
        for k, (x0, x1) in zip(["A", "B", "C"], [c0, c1, c2]):
            zones.append({
                "key": k,
                "rect": {
                    "x": round(x0 * 100.0 / W, 2),
                    "y": round((y0 - 4) * 100.0 / H, 2),
                    "w": round((x1 - x0) * 100.0 / W, 2),
                    "h": round((y1 - y0 + 8) * 100.0 / H, 2),
                },
            })
        cy = (y0 + y1) * 50.0 / H
        out.append((zones, cy))
    return out


def detect_parenthesis_blanks(gray: np.ndarray, y_min_pct: float, y_max_pct: float, expected_n: int):
    """Find Hanzi line blanks (   ) for Q31-35 and Q56-60."""
    H, W = gray.shape
    ink = gray < 200
    y0_lim = int(H * y_min_pct / 100.0)
    y1_lim = int(H * y_max_pct / 100.0)
    rs = ink[y0_lim:y1_lim, int(W * 0.08):int(W * 0.92)].sum(axis=1)
    qbands = []
    in_b = False
    bs = 0
    for i, s in enumerate(rs):
        if s > 5 and not in_b:
            in_b = True
            bs = i
        elif s <= 5 and in_b:
            in_b = False
            if i - bs >= 22:  # Hanzi row is ~24-26px at 150dpi; Pinyin row is <= 20px
                yb0, yb1 = y0_lim + bs, y0_lim + i
                band = ink[yb0:yb1, :]
                col_ink = band.sum(axis=0) > 0
                xs_ink = np.where(col_ink)[0]
                if len(xs_ink) > 0 and xs_ink[0] < int(W * 0.22):
                    left_lim = max(int(W * 0.14), int(xs_ink[0]))
                    right_lim = min(int(W * 0.90), int(xs_ink[-1]))
                    gaps = []
                    in_g = False
                    gs = 0
                    for x in range(left_lim, right_lim + 1):
                        if not col_ink[x] and not in_g:
                            in_g = True
                            gs = x
                        elif col_ink[x] and in_g:
                            in_g = False
                            if x - gs >= int(W * 0.050):
                                gaps.append((x - gs, gs, x))
                    if gaps:
                        qbands.append((yb0, yb1, max(gaps)))
    assert len(qbands) == expected_n, f"Expected {expected_n} blank rows in {y_min_pct}..{y_max_pct}%, got {len(qbands)}: {qbands}"
    res = []
    for yb0, yb1, (_, gx0, gx1) in qbands:
        bx = round((gx0 + 1) * 100.0 / W, 2)
        bw = round((gx1 - gx0 - 2) * 100.0 / W, 2)
        by = round((yb0 - 2) * 100.0 / H, 2)
        bh = round((yb1 - yb0 + 5) * 100.0 / H, 2)
        cy = round(by + bh / 2.0, 2)
        res.append({"boxRect": {"x": bx, "y": by, "w": bw, "h": bh}, "cy": cy})
    return res


def detect_mcq_option_rows(gray: np.ndarray, expected_n: int, y_min_pct: float = 24.0):
    """Find option rows starting with 'A ... B ... C ...' for Q46-48 (p.172) and Q49-50 (p.173)."""
    H, W = gray.shape
    ink = gray < 200
    y0_lim = int(H * y_min_pct / 100.0)
    rs = ink[y0_lim:int(H * 0.92), int(W * 0.12):int(W * 0.90)].sum(axis=1)
    bands = []
    in_b = False
    bs = 0
    for i, s in enumerate(rs):
        if s > 5 and not in_b:
            in_b = True
            bs = i
        elif s <= 5 and in_b:
            in_b = False
            bands.append((y0_lim + bs, y0_lim + i))
    merged = []
    for y0, y1 in bands:
        if merged and y0 - merged[-1][1] <= 12:
            merged[-1] = (merged[-1][0], y1)
        else:
            merged.append((y0, y1))

    # Option row has >= 2 large horizontal gaps (>= 5% W) AND leftmost ink is around x 17%..24% (indented below ★)
    opt_rows = []
    for y0, y1 in merged:
        if y1 - y0 < 24:
            continue
        sub = ink[y0:y1, :]
        col_ink = sub.sum(axis=0) > 0
        xs = np.where(col_ink[int(W * 0.10):int(W * 0.90)])[0] + int(W * 0.10)
        if len(xs) == 0:
            continue
        x_start_pct = xs[0] * 100.0 / W
        if not (11.0 <= x_start_pct <= 24.5):
            continue
        gaps = []
        in_g = False
        gs = 0
        for x in range(int(xs[0]), int(xs[-1]) + 1):
            if not col_ink[x] and not in_g:
                in_g = True
                gs = x
            elif col_ink[x] and in_g:
                in_g = False
                if x - gs >= int(W * 0.05):
                    gaps.append((x - gs, gs, x))
        if len(gaps) >= 2:
            # Split by top 2 widest horizontal gaps
            top2 = sorted(sorted(gaps, key=lambda g: -g[0])[:2], key=lambda g: g[1])
            c0 = (int(xs[0]) - 6, top2[0][1] + 6)
            c1 = (top2[0][2] - 6, top2[1][1] + 6)
            c2 = (top2[1][2] - 6, int(xs[-1]) + 8)
            zones = []
            for k, (cx0, cx1) in zip(["A", "B", "C"], [c0, c1, c2]):
                zones.append({
                    "key": k,
                    "rect": {
                        "x": round(cx0 * 100.0 / W, 2),
                        "y": round((y0 - 4) * 100.0 / H, 2),
                        "w": round((cx1 - cx0) * 100.0 / W, 2),
                        "h": round((y1 - y0 + 8) * 100.0 / H, 2),
                    },
                })
            cy = (y0 + y1) * 50.0 / H
            opt_rows.append((zones, cy))
    assert len(opt_rows) == expected_n, f"Expected {expected_n} option rows, got {len(opt_rows)}"
    return opt_rows


def draw_audit(rgb: np.ndarray, page_ov: dict, out_name: str):
    H, W, _ = rgb.shape
    im = Image.fromarray(rgb)
    draw = ImageDraw.Draw(im)
    for sp in page_ov.get("sectionAudioPins", []):
        px, py = int(sp["pos"]["x"] * W / 100), int(sp["pos"]["y"] * H / 100)
        draw.rectangle([px - 45, py - 14, px + 45, py + 14], outline=(234, 88, 12), width=3)
    for qo in page_ov.get("questionOverlays", []):
        for z in qo.get("zones", []):
            r = z["rect"]
            draw.rectangle(
                [int(r["x"] * W / 100), int(r["y"] * H / 100), int((r["x"] + r["w"]) * W / 100), int((r["y"] + r["h"]) * H / 100)],
                outline=(220, 38, 38), width=3,
            )
        if qo.get("boxRect"):
            r = qo["boxRect"]
            draw.rectangle(
                [int(r["x"] * W / 100), int(r["y"] * H / 100), int((r["x"] + r["w"]) * W / 100), int((r["y"] + r["h"]) * H / 100)],
                outline=(22, 163, 74), width=3,
            )
        if qo.get("playPos"):
            px, py = int(qo["playPos"]["x"] * W / 100), int(qo["playPos"]["y"] * H / 100)
            draw.ellipse([px - 12, py - 12, px + 12, py + 12], outline=(180, 83, 9), width=3)
        if qo.get("infoPos"):
            ix, iy = int(qo["infoPos"]["x"] * W / 100), int(qo["infoPos"]["y"] * H / 100)
            draw.ellipse([ix - 12, iy - 12, ix + 12, iy + 12], outline=(37, 99, 235), width=3)
    im.save(os.path.join(AUDIT_DIR, out_name))


def main():
    os.makedirs(AUDIT_DIR, exist_ok=True)
    doc = fitz.open(PDF_PATH)

    # All 25 Listening scripts (official 听力材料.pdf p.32-35) + non-overlapping timestamps
    LISTEN_DATA = [
        # Part 1 (Q1-5)
        (1, 162, 106.35, 115.65, "这是谁的红笔？你的吗？", "Zhè shì shéi de hóng bǐ? Nǐ de ma?", "Đây là bút đỏ của ai? Của bạn à?", "A",
         "A · Bút đỏ / B · Cốc uống nước / C · Sổ tay bìa đỏ", "Nghe danh từ 红笔 (bút đỏ).", "Câu đọc rõ 红笔 (bút màu đỏ) khớp ảnh A → chọn A."),
        (2, 162, 123.30, 131.90, "这个女孩儿很喜欢跳舞。", "Zhège nǚháir hěn xǐhuan tiàowǔ.", "Cô gái nhỏ này rất thích nhảy múa.", "C",
         "A · Tập thể dục / B · Vẽ tranh / C · Múa ba-lê", "Nghe động từ 跳舞 (múa/nhảy).", "跳舞 nghĩa là nhảy múa, khớp ảnh C → chọn C."),
        (3, 162, 139.60, 147.15, "我们要去国外旅游。", "Wǒmen yào qù guówài lǚyóu.", "Chúng tôi sắp đi du lịch nước ngoài.", "B",
         "A · Họp văn phòng / B · Gia đình kéo vali đi du lịch / C · Ngồi học trong lớp", "Nghe cụm 旅游 (du lịch).", "去国外旅游 (đi du lịch nước ngoài) khớp ảnh gia đình kéo vali B → chọn B."),
        (4, 163, 154.70, 165.00, "哥哥跑步跑得比妹妹快一点儿。", "Gēge pǎobù pǎo de bǐ mèimei kuài yìdiǎnr.", "Anh trai chạy bộ nhanh hơn em gái một chút.", "B",
         "A · Hai bạn nhỏ đọc sách / B · Hai bạn chạy bộ / C · Hai em nhỏ bơi", "Nghe động từ 跑步 (chạy bộ).", "跑步 nghĩa là chạy bộ, khớp ảnh B → chọn B."),
        (5, 163, 172.60, 183.30, "吃了药，她觉得头没那么疼了。", "Chīle yào, tā juéde tóu méi nàme téng le.", "Uống thuốc xong, cô ấy thấy đầu bớt đau hơn rồi.", "A",
         "A · Uống thuốc / B · Bánh kem / C · Bánh nướng", "Nghe cụm 吃了药 (uống thuốc).", "吃了药 là uống thuốc, khớp ảnh A → chọn A."),
        # Part 2A (Q6-10, A-F on p.164)
        (6, 164, 234.00, 247.80, "女：你和姐姐谁的个子高？\n男：姐姐没有我高。", "Nǚ: Nǐ hé jiějie shéi de gèzi gāo?\nNán: Jiějie méiyǒu wǒ gāo.", "Nữ: Bạn và chị gái ai cao hơn?\nNam: Chị gái không cao bằng mình.", "A",
         "Chú ý câu trả lời 姐姐没有我高 (chị không cao bằng tôi).", "Tranh A vẽ hai chị em so chiều cao → chọn A."),
        (7, 164, 260.30, 276.50, "男：我的本子呢？你看见了吗？\n女：你看，就在桌子上呢。", "Nán: Wǒ de běnzi ne? Nǐ kànjiàn le ma?\nNǚ: Nǐ kàn, jiù zài zhuōzi shang ne.", "Nam: Quyển vở của mình đâu rồi? Cậu thấy không?\nNữ: Nhìn kìa, ở ngay trên bàn đó.", "F",
         "Tìm 本子 (quyển vở) và 桌子上 (trên bàn)", "Tranh F chụp quyển vở mở ngay trên mặt bàn gỗ → chọn F."),
        (8, 164, 289.75, 303.65, "女：你喝咖啡还是茶？\n男：来杯绿茶吧，谢谢！", "Nǚ: Nǐ hē kāfēi háishi chá?\nNán: Lái bēi lǜchá ba, xièxie!", "Nữ: Anh uống cà phê hay trà?\nNam: Cho ly trà xanh nhé, cảm ơn!", "E",
         "Chọn đồ uống: 来杯绿茶吧 (lấy ly trà xanh)", "Tranh E là ly trà vàng xanh → chọn E."),
        (9, 164, 316.75, 333.80, "男：你家离公司远不远？\n女：不远，我每天都走路上下班。", "Nán: Nǐ jiā lí gōngsī yuǎn bu yuǎn?\nNǚ: Bù yuǎn, wǒ měitiān dōu zǒulù shàng-xiàbān.", "Nam: Nhà bạn cách công ty có xa không?\nNữ: Không xa, ngày nào mình cũng đi bộ đi làm.", "C",
         "Nghe từ 走路 (đi bộ)", "Tranh C chụp người đi bộ qua vạch đường → chọn C."),
        (10, 164, 346.50, 361.65, "女：我回来了！\n男：今天工作很累吧？快过来休息休息。", "Nǚ: Wǒ huílai le!\nNán: Jīntiān gōngzuò hěn lèi ba? Kuài guòlái xiūxi xiūxi.", "Nữ: Em về rồi đây!\nNam: Hôm nay đi làm mệt lắm đúng không? Mau lại đây nghỉ ngơi chút đi.", "B",
         "Nghe câu 我回来了 (về đến nhà)", "Tranh B là cảnh mở cửa bước về nhà → chọn B."),
        # Part 2B (Q11-15, A-E on p.165)
        (11, 165, 380.55, 395.45, "男：明天是儿子的生日。\n女：我们给他买条新裤子吧。", "Nán: Míngtiān shì érzi de shēngrì.\nNǚ: Wǒmen gěi tā mǎi tiáo xīn kùzi ba.", "Nam: Ngày mai là sinh nhật con trai.\nNữ: Mình mua cho con chiếc quần mới đi.", "E",
         "Nghe danh từ 新裤子 (quần mới)", "Tranh E là chiếc quần dài đen → chọn E."),
        (12, 165, 408.65, 425.30, "女：喂，你们到北京了吗？\n男：到了，现在已经出机场了。", "Nǚ: Wèi, nǐmen dào Běijīng le ma?\nNán: Dàole, xiànzài yǐjīng chū jīchǎng le.", "Nữ: A lô, mọi người tới Bắc Kinh chưa?\nNam: Tới rồi, giờ đã ra khỏi sân bay rồi.", "D",
         "Nghe từ 机场 (sân bay) và cảnh đường đi lại", "Tranh D là khung cảnh đường ra vào nhà ga/sân bay → chọn D."),
        (13, 165, 438.05, 455.95, "男：快要考试了，你准备得怎么样了？\n女：我觉得已经准备好了。", "Nán: Kuàiyào kǎoshì le, nǐ zhǔnbèi de zěnmeyàng le?\nNǚ: Wǒ juéde yǐjīng zhǔnbèi hǎo le.", "Nam: Sắp thi rồi, bạn chuẩn bị tới đâu rồi?\nNữ: Mình thấy đã chuẩn bị sẵn sàng rồi.", "B",
         "Nghe cụm 考试 và 准备好 (chuẩn bị thi)", "Tranh B là cô gái ngồi học/ôn thi cùng sách và máy tính → chọn B."),
        (14, 165, 468.50, 487.05, "女：外面有点儿阴，我们还出去吗？\n男：今天没有雨，还是出去走走吧。", "Nǚ: Wài-miàn yǒudiǎnr yīn, wǒmen hái chūqù ma?\nNǚ: Wàimiàn yǒudiǎnr yīn... / Nán: Jīntiān méiyǒu yǔ, háishi chūqù zǒuzou ba.", "Nữ: Bên ngoài hơi âm u, mình vẫn ra ngoài chứ?\nNam: Hôm nay không mưa đâu, cứ ra ngoài đi dạo nhé.", "C",
         "Nghe tính từ 阴 (trời nhiều mây/âm u)", "Tranh C chụp bầu trời nhiều mây âm u → chọn C."),
        (15, 165, 499.65, 515.75, "男：您的爱好是什么？\n女：画画，我每周都去学画画。", "Nán: Nín de àihào shì shénme?\nNǚ: Huàhuà, wǒ měizhōu dōu qù xué huàhuà.", "Nam: Sở thích của chị là gì?\nNữ: Vẽ tranh, tuần nào tôi cũng đi học vẽ.", "A",
         "Nghe từ 画画 (vẽ tranh)", "Tranh A là người đang cầm cọ vẽ trước giá vẽ → chọn A."),
        # Part 3 (Q16-25 on p.166)
        (16, 166, 583.60, 616.55, "女：你多吃点儿，这些都是你爱吃的。\n男：谢谢妈妈，您和爸爸做的菜比学校里的好吃多了。\n问：他们现在在哪儿？",
         "Nǚ: Nǐ duō chī diǎnr, zhèxiē dōu shì nǐ ài chī de.\nNán: Xièxie māma, nín hé bàba zuò de cài bǐ xuéxiào lǐ de hǎochī duō le.\nWèn: Tāmen xiànzài zài nǎr?",
         "Nữ: Con ăn nhiều một chút, toàn món con thích ăn đấy.\nNam: Cảm ơn mẹ, cơm bố mẹ nấu ngon hơn ở trường nhiều.\nHỏi: Họ đang ở đâu?", "A",
         [{"key": "A", "zh": "家里", "py": "jiā lǐ", "vi": "ở nhà"}, {"key": "B", "zh": "饭馆", "py": "fànguǎn", "vi": "nhà hàng"}, {"key": "C", "zh": "电影院", "py": "diànyǐngyuàn", "vi": "rạp chiếu phim"}],
         "Chú ý xưng hô 妈妈 và bữa cơm bố mẹ nấu tại nhà.", "Mẹ và con ăn cơm do bố mẹ nấu ngon hơn ở trường → đang ở nhà (家里) → chọn A."),
        (17, 166, 632.00, 660.30, "男：明天我们去踢球，你也来吧。\n女：下次吧，明天我有游泳课。\n问：男的明天要做什么？",
         "Nán: Míngtiān wǒmen qù tī qiú, nǐ yě lái ba.\nNǚ: Xià cì ba, míngtiān wǒ yǒu yóuyǒng kè.\nWèn: Nán de míngtiān yào zuò shénme?",
         "Nam: Ngày mai bọn mình đi đá bóng, bạn cũng đi nhé.\nNữ: Lần sau nhé, mai mình có lớp bơi.\nHỏi: Người nam ngày mai định làm gì?", "C",
         [{"key": "A", "zh": "上课", "py": "shàngkè", "vi": "đi học"}, {"key": "B", "zh": "游泳", "py": "yóuyǒng", "vi": "bơi lội"}, {"key": "C", "zh": "踢球", "py": "tī qiú", "vi": "đá bóng"}],
         "Nghe kỹ câu hỏi hỏi về người NAM (男的), không phải người nữ.", "Người nam rủ ngày mai đi đá bóng (去踢球) → chọn C."),
        (18, 166, 675.60, 709.35, "女：请问，您知道哪儿有药店吗？\n男：从这儿往前走，看到咖啡店再往右走，那里就有一家药店。\n问：女的要去哪儿？",
         "Nǚ: Qǐngwèn, nín zhīdao nǎr yǒu yàodiàn ma?\nNán: Cóng zhèr wǎng qián zǒu, kàndào kāfēidiàn zài wǎng yòu zǒu, nàli jiù yǒu yì jiā yàodiàn.\nWèn: Nǚ de yào qù nǎr?",
         "Nữ: Xin hỏi, bác có biết chỗ nào có hiệu thuốc không ạ?\nNam: Từ đây đi thẳng, thấy quán cà phê rồi rẽ phải, ở đó có một hiệu thuốc.\nHỏi: Người nữ muốn đi đâu?", "A",
         [{"key": "A", "zh": "药店", "py": "yàodiàn", "vi": "hiệu thuốc"}, {"key": "B", "zh": "学校", "py": "xuéxiào", "vi": "trường học"}, {"key": "C", "zh": "咖啡店", "py": "kāfēidiàn", "vi": "quán cà phê"}],
         "Người nữ mở đầu hỏi tìm địa điểm nào?", "Người nữ hỏi đường tới hiệu thuốc (药店) → chọn A."),
        (19, 166, 724.65, 755.70, "男：您别忙了！快过来坐坐，我一会儿就回家了。\n女：菜很快就做好了，你吃了饭再回去吧。\n问：女的在做什么？",
         "Nán: Nín bié máng le! Kuài guòlái zuòzuo, wǒ yíhuìr jiù huí jiā le.\nNǚ: Cài hěn kuài jiù zuòhǎo le, nǐ chīle fàn zài huíqù ba.\nWèn: Nǚ de zài zuò shénme?",
         "Nam: Bác đừng bận rộn nữa! Lại đây ngồi chơi chút đi, lát nữa cháu về nhà rồi.\nNữ: Món ăn sắp nấu xong rồi, cháu ăn cơm xong rồi hẵng về.\nHỏi: Người nữ đang làm gì?", "B",
         [{"key": "A", "zh": "走路", "py": "zǒulù", "vi": "đi bộ"}, {"key": "B", "zh": "做菜", "py": "zuò cài", "vi": "nấu ăn"}, {"key": "C", "zh": "吃饭", "py": "chī fàn", "vi": "ăn cơm"}],
         "Chú ý cụm 菜很快就做好了 (thức ăn sắp làm xong rồi).", "Người nữ đang chuẩn bị bữa ăn (做菜) → chọn B."),
        (20, 166, 771.25, 804.60, "女：大明商场离公司很近，你去过吗？\n男：去过一次。那儿的东西还不错，但是太贵了。\n问：大明商场怎么样？",
         "Nǚ: Dàmíng Shāngchǎng lí gōngsī hěn jìn, nǐ qùguo ma?\nNán: Qùguo yí cì. Nàr de dōngxi hái búcuò, dànshì tài guì le.\nWèn: Dàmíng Shāngchǎng zěnmeyàng?",
         "Nữ: Trung tâm thương mại Đại Minh gần công ty lắm, bạn đi bao giờ chưa?\nNam: Đi một lần rồi. Đồ ở đó cũng được, nhưng đắt quá.\nHỏi: Trung tâm thương mại Đại Minh thế nào?", "A",
         [{"key": "A", "zh": "东西贵", "py": "dōngxi guì", "vi": "đồ đắt"}, {"key": "B", "zh": "不太近", "py": "bú tài jìn", "vi": "không gần lắm"}, {"key": "C", "zh": "东西不好", "py": "dōngxi bù hǎo", "vi": "đồ không tốt"}],
         "Nghe vế sau chữ 但是 (nhưng): 太贵了.", "Nam nhận xét đồ ở đó đắt quá (东西贵) → chọn A."),
        (21, 166, 820.10, 870.15, "男：您好，您去哪里？\n女：天天烤鸭店。离这儿不远吧？\n男：不太远，但现在是下班时间，最快也要开四十分钟。\n女：那我还是去坐地铁吧，不好意思。\n问：女的怎么去那家饭店？",
         "Nán: Nín hǎo, nín qù nǎli?\nNǚ: Tiāntiān Kǎoyādiàn. Lí zhèr bù yuǎn ba?\nNán: Bú tài yuǎn, dàn xiànzài shì xiàbān shíjiān, zuì kuài yě yào kāi sìshí fēnzhōng.\nNǚ: Nà wǒ háishi qù zuò dìtiě ba, bù hǎoyìsi.\nWèn: Nǚ de zěnme qù nà jiā fàndiàn?",
         "Nam (tài xế): Chào chị, chị đi đâu ạ?\nNữ: Tiệm vịt quay Thiên Thiên. Cách đây không xa chứ?\nNam: Không xa lắm, nhưng giờ tan tầm chạy nhanh nhất cũng mất 40 phút.\nNữ: Vậy tôi đi tàu điện ngầm cho tiện, xin lỗi nhé.\nHỏi: Người nữ đi tới nhà hàng đó bằng cách nào?", "B",
         [{"key": "A", "zh": "打车", "py": "dǎchē", "vi": "đi taxi"}, {"key": "B", "zh": "坐地铁", "py": "zuò dìtiě", "vi": "đi tàu điện ngầm"}, {"key": "C", "zh": "坐公交车", "py": "zuò gōngjiāochē", "vi": "đi xe buýt"}],
         "Chú ý quyết định cuối của người nữ: 还是去坐地铁吧.", "Người nữ đổi ý không đi taxi nữa mà chọn đi tàu điện ngầm (坐地铁) → chọn B."),
        (22, 166, 885.70, 918.20, "女：你洗衣服了吗？\n男：我去跑步了，还没洗呢。\n女：快去洗吧，这里还有几件要洗的。\n男：好的。\n问：男的现在要做什么？",
         "Nǚ: Nǐ xǐ yīfu le ma?\nNán: Wǒ qù pǎobù le, hái méi xǐ ne.\nNǚ: Kuài qù xǐ ba, zhèlǐ hái yǒu jǐ jiàn yào xǐ de.\nNán: Hǎo de.\nWèn: Nán de xiànzài yào zuò shénme?",
         "Nữ: Anh giặt quần áo chưa?\nNam: Anh đi chạy bộ về, vẫn chưa giặt.\nNữ: Mau đi giặt đi, đây còn mấy chiếc cần giặt nữa đấy.\nNam: Ừ, được.\nHỏi: Người nam bây giờ phải làm gì?", "C",
         [{"key": "A", "zh": "休息", "py": "xiūxi", "vi": "nghỉ ngơi"}, {"key": "B", "zh": "去跑步", "py": "qù pǎobù", "vi": "đi chạy bộ"}, {"key": "C", "zh": "洗衣服", "py": "xǐ yīfu", "vi": "giặt quần áo"}],
         "Phân biệt việc đã làm lúc nãy (chạy bộ) và việc BÂY GIỜ phải làm (giặt đồ).", "Người nam đồng ý đi giặt quần áo ngay (洗衣服) → chọn C."),
        (23, 166, 933.35, 969.15, "男：你买到电影票了吗？\n女：买到了。\n男：是星期六的还是星期天的？\n女：都不是，就是今天的。\n问：他们什么时候去看电影？",
         "Nán: Nǐ mǎidào diànyǐngpiào le ma?\nNǚ: Mǎidào le.\nNán: Shì Xīngqīliù de háishi Xīngqītiān de?\nNǚ: Dōu bú shì, jiù shì jīntiān de.\nWèn: Tāmen shénme shíhou qù kàn diànyǐng?",
         "Nam: Bạn mua được vé xem phim chưa?\nNữ: Mua được rồi.\nNam: Vé thứ Bảy hay Chủ nhật thế?\nNữ: Đều không phải, là vé hôm nay đấy.\nHỏi: Khi nào họ đi xem phim?", "A",
         [{"key": "A", "zh": "今天", "py": "jīntiān", "vi": "hôm nay"}, {"key": "B", "zh": "星期六", "py": "Xīngqīliù", "vi": "thứ Bảy"}, {"key": "C", "zh": "星期天", "py": "Xīngqītiān", "vi": "Chủ nhật"}],
         "Nghe rõ câu chốt: 都不是，就是今天的.", "Vé chiếu ngay hôm nay (今天) → chọn A."),
        (24, 166, 984.55, 1036.80, "女：喂，小李，你到了吗？\n男：没呢，我还在出租车上，您已经到了吗？\n女：对，我下火车了。你多长时间能到火车站？\n男：不好意思，还有十分钟就到了，您再等等吧。\n问：女的现在在哪儿？",
         "Nǚ: Wèi, Xiǎo Lǐ, nǐ dàole ma?\nNán: Méi ne, wǒ hái zài chūzūchē shang, nín yǐjīng dàole ma?\nNǚ: Duì, wǒ xià huǒchē le. Nǐ duō cháng shíjiān néng dào huǒchēzhàn?\nNǚ: Duì... / Nán: Bù hǎoyìsi, hái yǒu shí fēnzhōng jiù dàole, nín zài děngdeng ba.\nWèn: Nǚ de xiànzài zài nǎr?",
         "Nữ: A lô, Tiểu Lý, cậu tới chưa?\nNam: Chưa ạ, em vẫn đang trên taxi, chị tới rồi ạ?\nNữ: Ừ, chị xuống tàu rồi. Bao lâu nữa cậu tới ga tàu hỏa?\nNam: Ngại quá, 10 phút nữa em tới, chị đợi thêm chút nhé.\nHỏi: Người nữ hiện đang ở đâu?", "A",
         [{"key": "A", "zh": "火车站", "py": "huǒchēzhàn", "vi": "ga tàu hỏa"}, {"key": "B", "zh": "火车上", "py": "huǒchē shang", "vi": "trên tàu hỏa"}, {"key": "C", "zh": "出租车上", "py": "chūzūchē shang", "vi": "trên xe taxi"}],
         "Chú ý: Tiểu Lý (nam) đang trên taxi, còn người nữ đã xuống tàu (下火车了) và đang đợi ở ga.", "Người nữ đã xuống tàu và đang đợi ở ga tàu hỏa (火车站) → chọn A."),
        (25, 166, 1051.75, 1097.30, "男：你昨天买的苹果很好吃。\n女：是吗？那我今天再买一些。\n男：你是在楼下的商店买的吗？\n女：不是，是在我们公司旁边的超市买的。\n问：女的是在哪儿买的苹果？",
         "Nán: Nǐ zuótiān mǎi de píngguǒ hěn hǎochī.\nNǚ: Shì ma? Nà wǒ jīntiān zài mǎi yìxiē.\nNán: Nǐ shì zài lóuxià de shāngdiàn mǎi de ma?\nNǚ: Bú shì, shì zài wǒmen gōngsī pángbiān de chāoshì mǎi de.\nWèn: Nǚ de shì zài nǎr mǎi de píngguǒ?",
         "Nam: Táo hôm qua bạn mua ngon lắm.\nNữ: Thế à? Vậy hôm nay mình mua thêm ít nữa.\nNam: Bạn mua ở cửa hàng dưới lầu à?\nNữ: Không phải, mua ở siêu thị cạnh công ty mình cơ.\nHỏi: Người nữ mua táo ở đâu?", "B",
         [{"key": "A", "zh": "商店", "py": "shāngdiàn", "vi": "cửa hàng"}, {"key": "B", "zh": "超市", "py": "chāoshì", "vi": "siêu thị"}, {"key": "C", "zh": "水果店", "py": "shuǐguǒdiàn", "vi": "tiệm hoa quả"}],
         "Nghe địa điểm đính chính sau 不是: 公司旁边的超市.", "Người nữ mua táo ở siêu thị cạnh công ty (超市) → chọn B."),
    ]
    # Clean L14 double prefix fix in transcriptPinyin
    LISTEN_DATA = [
        (q[0], q[1], q[2], q[3], q[4],
         q[5].replace("\nNǚ: Wàimiàn yǒudiǎnr yīn... / ", "\n").replace("\nNǚ: Duì... / ", "\n"),
         *q[6:])
        for q in LISTEN_DATA
    ]

    # Pre-detect geometries on the 13 pages
    g162, rgb162 = render_gray_rgb(doc, 162)
    zrows162 = detect_table_grid_zones(g162, slice(1, 4))  # skip 例如
    g163, rgb163 = render_gray_rgb(doc, 163)
    zrows163 = detect_table_grid_zones(g163, slice(0, 2))
    p1_rows = [(z, cy, ncx, 162) for z, cy, ncx in zrows162] + [(z, cy, ncx, 163) for z, cy, ncx in zrows163]

    g164, rgb164 = render_gray_rgb(doc, 164)
    sq164 = detect_square_boxes(g164, 65.0, 92.0)
    assert len(sq164) == 6, f"p.164 expected 6 squares (例如 + 6..10), got {len(sq164)}"
    sq_6_10 = sq164[1:]

    g165, rgb165 = render_gray_rgb(doc, 165)
    sq165 = detect_square_boxes(g165, 56.0, 92.0)
    assert len(sq165) == 5, f"p.165 expected 5 squares (11..15), got {len(sq165)}"

    g166, rgb166 = render_gray_rgb(doc, 166)
    z166 = detect_q16_25_text_zones(g166)

    # Reading pages 168-173
    g168, rgb168 = render_gray_rgb(doc, 168)
    sq168 = detect_square_boxes(g168, 52.0, 92.0)
    assert len(sq168) == 6, f"p.168 expected 6 squares, got {len(sq168)}"
    sq_26_30 = sq168[1:]

    g169, rgb169 = render_gray_rgb(doc, 169)
    bl_31_35 = detect_parenthesis_blanks(g169, 30.0, 88.0, 5)

    g170, rgb170 = render_gray_rgb(doc, 170)
    sq170 = detect_square_boxes(g170, 50.0, 92.0)
    assert len(sq170) == 6, f"p.170 expected 6 squares, got {len(sq170)}"
    sq_36_40 = sq170[1:]

    g171, rgb171 = render_gray_rgb(doc, 171)
    sq171 = detect_square_boxes(g171, 40.0, 92.0)
    assert len(sq171) == 5, f"p.171 expected 5 squares, got {len(sq171)}"

    g172, rgb172 = render_gray_rgb(doc, 172)
    z172 = detect_mcq_option_rows(g172, 3, y_min_pct=28.0)

    g173, rgb173 = render_gray_rgb(doc, 173)
    z173 = detect_mcq_option_rows(g173, 2, y_min_pct=15.0)

    # Writing pages 176-177
    g176, rgb176 = render_gray_rgb(doc, 176)
    sq176 = detect_square_boxes(g176, 24.0, 85.0)
    assert len(sq176) == 6, f"p.176 expected 6 squares, got {len(sq176)}"
    sq_51_55 = sq176[1:]

    g177, rgb177 = render_gray_rgb(doc, 177)
    bl_56_60 = detect_parenthesis_blanks(g177, 24.0, 70.0, 5)

    # Build Worksheet Sections + Questions + Overlays per PDF page
    page_overlays = {
        162: [], 163: [], 164: [], 165: [], 166: [],
        168: [], 169: [], 170: [], 171: [], 172: [], 173: [], 176: [], 177: [],
    }
    gray_by_page = {
        162: g162, 163: g163, 164: g164, 165: g165, 166: g166,
        168: g168, 169: g169, 170: g170, 171: g171, 172: g172, 173: g173, 176: g176, 177: g177,
    }
    rgb_by_page = {
        162: rgb162, 163: rgb163, 164: rgb164, 165: rgb165, 166: rgb166,
        168: rgb168, 169: rgb169, 170: rgb170, 171: rgb171, 172: rgb172, 173: rgb173, 176: rgb176, 177: rgb177,
    }

    sections = []

    # Listening Part 1 (Q1-5)
    sec_l1_qs = []
    for idx, q in enumerate(LISTEN_DATA[:5]):
        qn, pno, st, en, zh, py, vi, ans, opt_txt, hint, expl = q
        zones, cy, num_cx, det_pno = p1_rows[idx]
        assert det_pno == pno
        qid = f"hsk2-mock-q{qn}"
        play_pt = clean_margin_pt(gray_by_page[pno], round(cy - 3.8, 2), (round(num_cx, 2), round(num_cx - 1.0, 2), round(num_cx + 1.0, 2)))
        info_pt = clean_margin_pt(gray_by_page[pno], cy, (95.5, 93.5, 96.5))
        sec_l1_qs.append({
            "id": qid, "num": qn, "type": "listen_image_mcq", "pageNum": pno - 10,
            "transcriptZh": zh, "transcriptPinyin": py, "transcriptVi": vi,
            "audioSlice": {"trackMatch": TRACK, "startSec": st, "endSec": en},
            "options": [{"key": k, "vietsub": opt_txt} for k in ["A", "B", "C"]],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[pno].append({
            "questionId": qid, "kind": "image_zones",
            "playPos": play_pt, "infoPos": info_pt, "zones": zones,
        })
    sections.append({
        "id": "hsk2-mock-l1", "partLabel": "Nghe Phần 1 (Câu 1–5)", "skill": "listening",
        "titleVi": "Nghe câu ngắn, chọn hình ảnh đúng", "audioTrackMatch": TRACK, "questions": sec_l1_qs,
    })

    # Listening Part 2 (Q6-15)
    sec_l2_qs = []
    for idx, q in enumerate(LISTEN_DATA[5:15]):
        qn, pno, st, en, zh, py, vi, ans, hint, expl = q
        qid = f"hsk2-mock-q{qn}"
        box = sq_6_10[idx] if idx < 5 else sq165[idx - 5]
        choices = ["A", "B", "C", "D", "E", "F"] if pno == 164 else ["A", "B", "C", "D", "E"]
        cy = box["y"] + box["h"] / 2.0
        play_pt = clean_margin_pt(gray_by_page[pno], cy, (10.5, 8.5, 72.0))
        info_x = min(96.0, round(box["x"] + box["w"] + 3.4, 2))
        info_pt = clean_margin_pt(gray_by_page[pno], cy, (info_x, round(info_x + 1.2, 2), round(info_x - 1.0, 2)))
        sec_l2_qs.append({
            "id": qid, "num": qn, "type": "listen_image_match", "pageNum": pno - 10,
            "transcriptZh": zh, "transcriptPinyin": py, "transcriptVi": vi,
            "audioSlice": {"trackMatch": TRACK, "startSec": st, "endSec": en},
            "options": [{"key": k, "vietsub": f"Tranh {k}"} for k in choices],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[pno].append({
            "questionId": qid, "kind": "square_box", "pickChoices": choices,
            "playPos": play_pt, "infoPos": info_pt, "boxRect": box,
        })
    sections.append({
        "id": "hsk2-mock-l2", "partLabel": "Nghe Phần 2 (Câu 6–15)", "skill": "listening",
        "titleVi": "Nghe hội thoại, ghép tranh đúng (A–F / A–E)", "audioTrackMatch": TRACK, "questions": sec_l2_qs,
    })

    # Listening Part 3 (Q16-25)
    sec_l3_qs = []
    for idx, q in enumerate(LISTEN_DATA[15:25]):
        qn, pno, st, en, zh, py, vi, ans, opts_list, hint, expl = q
        zones, cy = z166[idx]
        qid = f"hsk2-mock-q{qn}"
        play_pt = clean_margin_pt(g166, cy, (14.2, 12.5, 92.0))
        info_pt = clean_margin_pt(g166, cy, (93.5, 95.0, 91.5))
        sec_l3_qs.append({
            "id": qid, "num": qn, "type": "listen_mcq", "pageNum": 156,
            "transcriptZh": zh, "transcriptPinyin": py, "transcriptVi": vi,
            "audioSlice": {"trackMatch": TRACK, "startSec": st, "endSec": en},
            "options": [{"key": o["key"], "vietsub": f"{o['zh']} · {o['py']} ({o['vi']})"} for o in opts_list],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[166].append({
            "questionId": qid, "kind": "text_zones",
            "playPos": play_pt, "infoPos": info_pt, "zones": zones,
        })
    sections.append({
        "id": "hsk2-mock-l3", "partLabel": "Nghe Phần 3 (Câu 16–25)", "skill": "listening",
        "titleVi": "Nghe hội thoại và câu hỏi, chọn đáp án A/B/C", "audioTrackMatch": TRACK, "questions": sec_l3_qs,
    })

    # Reading Part 1 (Q26-30, p.168, square_box A-F)
    READ_P1 = [
        (26, "这家饭馆的鱼做得真不错！", "Zhè jiā fànguǎn de yú zuò de zhēn búcuò!", "Cá của nhà hàng này làm ngon thật đấy!", "C",
         "Từ khóa 鱼 (cá) nằm trong đĩa thức ăn.", "鱼 là món cá; tranh C chụp đĩa cá kho hấp dẫn → chọn C."),
        (27, "这间教室里没有人，我们进去学习吧。", "Zhè jiān jiàoshì lǐ méiyǒu rén, wǒmen jìnqù xuéxí ba.", "Phòng học này không có ai, chúng mình vào học thôi.", "E",
         "Từ khóa 教室 (phòng học) có nhiều bàn ghế.", "教室 là phòng học; tranh E là dãy bàn ghế lớp học trống người → chọn E."),
        (28, "我坐地铁过去，这样能快一些。", "Wǒ zuò dìtiě guòqù, zhèyàng néng kuài yìxiē.", "Tôi đi tàu điện ngầm qua đó, như vậy sẽ nhanh hơn chút.", "F",
         "Từ khóa 坐地铁 (đi tàu điện ngầm).", "地铁 là tàu điện ngầm; tranh F là khoang tàu điện ngầm → chọn F."),
        (29, "这是我新买的手表，你觉得怎么样？", "Zhè shì wǒ xīn mǎi de shǒubiǎo, nǐ juéde zěnmeyàng?", "Đây là đồng hồ đeo tay mình mới mua, bạn thấy thế nào?", "A",
         "Từ khóa 手表 (đồng hồ đeo tay).", "手表 là đồng hồ đeo tay; tranh A là chiếc đồng hồ → chọn A."),
        (30, "我身体不舒服，今天没去学校。", "Wǒ shēntǐ bù shūfu, jīntiān méi qù xuéxiào.", "Tôi thấy người không khỏe, hôm nay không đi học.", "B",
         "Từ khóa 身体不舒服 (người không khỏe/bị ốm).", "Tranh B vẽ bạn nhỏ đang bị ốm nằm trên giường → chọn B."),
    ]
    sec_r1_qs = []
    for idx, (qn, zh, py, vi, ans, hint, expl) in enumerate(READ_P1):
        qid = f"hsk2-mock-q{qn}"
        box = sq_26_30[idx]
        cy = box["y"] + box["h"] / 2.0
        info_pt = clean_margin_pt(g168, cy, (90.5, 92.5, 88.5))
        sec_r1_qs.append({
            "id": qid, "num": qn, "type": "read_image_match", "pageNum": 158,
            "promptZh": zh, "promptPinyin": py, "promptVi": vi,
            "options": [{"key": k, "vietsub": f"Tranh {k}"} for k in ["A", "B", "C", "D", "E", "F"]],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[168].append({
            "questionId": qid, "kind": "square_box", "pickChoices": ["A", "B", "C", "D", "E", "F"],
            "infoPos": info_pt, "boxRect": box,
        })
    sections.append({
        "id": "hsk2-mock-r1", "partLabel": "Đọc Phần 1 (Câu 26–30)", "skill": "reading",
        "titleVi": "Đọc câu, ghép hình ảnh tương ứng", "questions": sec_r1_qs,
    })

    # Reading Part 2 (Q31-35, p.169, blank_pick A-F)
    READ_P2_BANK = [
        {"key": "A", "vietsub": "A · 长 (cháng) — dài"},
        {"key": "B", "vietsub": "B · 拿 (ná) — cầm, lấy"},
        {"key": "C", "vietsub": "C · 丈夫 (zhàngfu) — chồng"},
        {"key": "D", "vietsub": "D · 高中 (gāozhōng) — cấp 3"},
        {"key": "E", "vietsub": "E · 完 (wán) — xong (ví dụ)"},
        {"key": "F", "vietsub": "F · 告诉 (gàosu) — nói cho biết"},
    ]
    READ_P2 = [
        (31, "你手里（", "）的是什么？", "Nǐ shǒu lǐ (...) de shì shénme?", "Bạn đang (...) cái gì trong tay thế?", "B",
         "Sau danh từ vị trí 手里 cần động từ chỉ hành động bằng tay + 的.", "拿 (ná) nghĩa là cầm/nắm trong tay (手里拿的) → chọn B."),
        (32, "我弟弟今年16岁，正在上（", "）。", "Wǒ dìdi jīnnián shíliù suì, zhèngzài shàng (...).", "Em trai tôi năm nay 16 tuổi, đang học (...).", "D",
         "16 tuổi đi với động từ 上 cần cấp học phù hợp.", "高中 (gāozhōng) là trường trung học phổ thông / cấp 3 → chọn D."),
        (33, "请（", "）我这个字是什么意思。", "Qǐng (...) wǒ zhège zì shì shénme yìsi.", "Xin hãy (...) tôi chữ này có nghĩa là gì.", "F",
         "Cấu trúc '请 + động từ + 我 + điều chưa biết'.", "告诉 (gàosu) nghĩa là cho biết/nói cho ai biết → chọn F."),
        (34, "女：这些题你做了多（", "）时间？\n男：我做了半个多小时。", "Nǚ: Zhèxiē tí nǐ zuòle duō (...) shíjiān?\nNán: Wǒ zuòle bàn gè duō xiǎoshí.", "Nữ: Mấy bài này bạn làm hết bao (...) thời gian?\nNam: Mình làm hơn nửa tiếng rồi.", "A",
         "Cụm hỏi khoảng thời gian cố định là '多 + ... + 时间'.", "多长时间 (duō cháng shíjiān) hỏi bao lâu → chọn A."),
        (35, "男：昨天来找你的那个人是你（", "）吗？\n女：不是，那是我弟弟。", "Nán: Zuótiān lái zhǎo nǐ de nàge rén shì nǐ (...) ma?\nNǚ: Bú shì, nà shì wǒ dìdi.", "Nam: Người hôm qua tới tìm bạn là (...) bạn à?\nNữ: Không phải, đó là em trai mình.", "C",
         "Chỗ trống cần danh từ chỉ người thân đối xứng với 'em trai'.", "丈夫 (zhàngfu) là người chồng → chọn C."),
    ]
    sec_r2_qs = []
    for idx, (qn, bz, az, bp, vi, ans, hint, expl) in enumerate(READ_P2):
        qid = f"hsk2-mock-q{qn}"
        b = bl_31_35[idx]
        p_zh = f"{bz[:-1]}（ ___ ）{az[1:]}" if bz.endswith("（") and az.startswith("）") else f"{bz} ___ {az}"
        info_pt = clean_margin_pt(g169, b["cy"], (93.5, 91.5, 95.5))
        sec_r2_qs.append({
            "id": qid, "num": qn, "type": "read_fill_blank", "pageNum": 159,
            "blankBeforeZh": bz, "blankAfterZh": az, "blankPinyin": bp,
            "promptZh": p_zh, "promptPinyin": bp, "promptVi": vi,
            "options": READ_P2_BANK, "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[169].append({
            "questionId": qid, "kind": "blank_pick", "pickChoices": ["A", "B", "C", "D", "E", "F"],
            "boxRect": b["boxRect"], "infoPos": info_pt,
        })
    sections.append({
        "id": "hsk2-mock-r2", "partLabel": "Đọc Phần 2 (Câu 31–35)", "skill": "reading",
        "titleVi": "Chọn từ thích hợp điền vào chỗ trống", "sharedBank": READ_P2_BANK, "questions": sec_r2_qs,
    })

    # Reading Part 3 (Q36-45, p.170 & p.171, square_box)
    READ_P3 = [
        # p.170 (A-F)
        (36, 170, "请问，洗手间在哪儿？", "Qǐngwèn, xǐshǒujiān zài nǎr?", "Xin hỏi, nhà vệ sinh ở đâu ạ?", "B",
         "Câu hỏi vị trí cần lời chỉ đường.", "Đáp án B: 您出门往左走，很快就能看到 (Ra cửa rẽ trái là thấy ngay) → chọn B."),
        (37, 170, "我们晚上去看电影吧。", "Wǒmen wǎnshang qù kàn diànyǐng ba.", "Tối nay chúng mình đi xem phim nhé.", "D",
         "Rủ đi xem phim (看电影).", "Đáp án D: 这几天没有好看的电影，还是别去了吧 (Mấy hôm nay không có phim hay, đừng đi nữa) → chọn D."),
        (38, 170, "你帮我看看这个题怎么做。", "Nǐ bāng wǒ kànkan zhège tí zěnme zuò.", "Bạn xem giúp mình bài này làm thế nào.", "C",
         "Nhờ xem giúp bài tập (这个题).", "Đáp án C: 我也做错了，我们一起去问老师吧 (Mình cũng làm sai, cùng đi hỏi thầy đi) → chọn C."),
        (39, 170, "这是你新买的包？真漂亮。", "Zhè shì nǐ xīn mǎi de bāo? Zhēn piàoliang.", "Đây là túi bạn mới mua à? Đẹp thật.", "F",
         "Khen chiếc túi mới — cần câu nói nguồn gốc chiếc túi.", "Đáp án F: 昨天是我的生日，这是朋友送给我的 (Hôm qua sinh nhật mình, bạn tặng đấy) → chọn F."),
        (40, 170, "小李说你要回国了，还回来吗？", "Xiǎo Lǐ shuō nǐ yào huí guó le, hái huílai ma?", "Tiểu Lý bảo bạn sắp về nước rồi, còn quay lại không?", "A",
         "Hỏi việc về nước và có quay lại hay không (还回来吗).", "Đáp án A: 回来，我就回去过个年 (Có về chứ, mình về đón Tết thôi) → chọn A."),
        # p.171 (A-E)
        (41, 171, "你爷爷、奶奶呢？", "Nǐ yéye, nǎinai ne?", "Ông nội, bà nội bạn đâu rồi?", "D",
         "Hỏi xem ông bà (爷爷、奶奶) đang làm gì ở đâu.", "Đáp án D: 爷爷去买菜了，奶奶在准备晚饭 (Ông đi mua rau, bà đang nấu bữa tối) → chọn D."),
        (42, 171, "你们什么时候开学？", "Nǐmen shénme shíhou kāixué?", "Khi nào các bạn khai giảng?", "A",
         "Hỏi về mốc thời gian (什么时候).", "Đáp án A: 还有一个多星期 (Còn hơn một tuần nữa) → chọn A."),
        (43, 171, "你怎么买了个绿色的？", "Nǐ zěnme mǎile gè lǜsè de?", "Sao bạn lại mua một cái màu xanh lá thế?", "C",
         "Hỏi lý do chọn màu sắc (怎么买...绿色的).", "Đáp án C: 因为这是我最喜欢的颜色 (Vì đây là màu mình thích nhất) → chọn C."),
        (44, 171, "你觉得这件衣服怎么样？", "Nǐ juéde zhè jiàn yīfu zěnmeyàng?", "Bạn thấy chiếc áo này thế nào?", "E",
         "Hỏi cảm nhận về quần áo (这件衣服).", "Đáp án E: 还不错，但我记得家里有一件这样的衣服 (Cũng đẹp, nhưng ở nhà hình như có cái giống vậy) → chọn E."),
        (45, 171, "你们班男孩儿多还是女孩儿多？", "Nǐmen bān nánháir duō háishi nǚháir duō?", "Lớp bạn con trai nhiều hay con gái nhiều?", "B",
         "So sánh số lượng con trai và con gái (多还是...).", "Đáp án B: 女孩儿比男孩儿多一些 (Con gái nhiều hơn con trai một chút) → chọn B."),
    ]
    sec_r3_qs = []
    for idx, (qn, pno, zh, py, vi, ans, hint, expl) in enumerate(READ_P3):
        qid = f"hsk2-mock-q{qn}"
        box = sq_36_40[idx] if idx < 5 else sq171[idx - 5]
        choices = ["A", "B", "C", "D", "E", "F"] if pno == 170 else ["A", "B", "C", "D", "E"]
        cy = box["y"] + box["h"] / 2.0
        info_x = min(96.0, round(box["x"] + box["w"] + 3.4, 2))
        info_pt = clean_margin_pt(gray_by_page[pno], cy, (info_x, round(info_x + 1.2, 2), round(info_x - 1.0, 2)))
        sec_r3_qs.append({
            "id": qid, "num": qn, "type": "read_sentence_match", "pageNum": pno - 10,
            "promptZh": zh, "promptPinyin": py, "promptVi": vi,
            "options": [{"key": k, "vietsub": f"Câu {k}"} for k in choices],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[pno].append({
            "questionId": qid, "kind": "square_box", "pickChoices": choices,
            "infoPos": info_pt, "boxRect": box,
        })
    sections.append({
        "id": "hsk2-mock-r3", "partLabel": "Đọc Phần 3 (Câu 36–45)", "skill": "reading",
        "titleVi": "Ghép câu hỏi — câu đáp phù hợp", "questions": sec_r3_qs,
    })

    # Reading Part 4 (Q46-50, p.172 & p.173, text_zones)
    READ_P4 = [
        (46, 172,
         "虽然左边的花比右边的贵一些，但是颜色很好看，还是买左边的吧。\n★ 为什么买左边的花？",
         "Suīrán zuǒbiān de huā bǐ yòubiān de guì yìxiē, dànshì yánsè hěn hǎokàn, háishi mǎi zuǒbiān de ba.\n★ Wèi shénme mǎi zuǒbiān de huā?",
         "Tuy hoa bên trái đắt hơn bên phải một chút nhưng màu rất đẹp, cứ mua bó bên trái đi.\n★ Tại sao lại mua hoa bên trái?", "C",
         [{"key": "A", "zh": "很便宜", "py": "hěn piányi", "vi": "rất rẻ"}, {"key": "B", "zh": "颜色多", "py": "yánsè duō", "vi": "nhiều màu"}, {"key": "C", "zh": "很好看", "py": "hěn hǎokàn", "vi": "rất đẹp"}],
         "Xem vế sau chữ 但是 (nhưng).", "Đoạn văn nói '颜色很好看' (màu sắc rất đẹp) → chọn C."),
        (47, 172,
         "我从小就喜欢踢足球，踢球时我不觉得累，每次踢完球都很高兴。\n★ 踢球让他觉得：",
         "Wǒ cóngxiǎo jiù xǐhuan tī zúqiú, tī qiú shí wǒ bù juéde lèi, měi cì tīwán qiú dōu hěn gāoxìng.\n★ Tī qiú ràng tā juéde:",
         "Tôi từ nhỏ đã thích đá bóng, lúc đá bóng không thấy mệt, lần nào đá xong cũng rất vui.\n★ Đá bóng khiến cậu ấy cảm thấy:", "B",
         [{"key": "A", "zh": "很累", "py": "hěn lèi", "vi": "rất mệt"}, {"key": "B", "zh": "很快乐", "py": "hěn kuàilè", "vi": "rất vui vẻ"}, {"key": "C", "zh": "没意思", "py": "méi yìsi", "vi": "chán"}],
         "Tìm từ đồng nghĩa với 很高兴 (rất vui).", "Đá bóng làm cậu ấy thấy vui vẻ (很高兴 = 很快乐) → chọn B."),
        (48, 172,
         "小李的桌子下面放着她的书包，桌子上放着一杯奶茶，那是她最喜欢喝的。\n★ 奶茶在哪儿？",
         "Xiǎo Lǐ de zhuōzi xiàmiàn fàngzhe tā de shūbāo, zhuōzi shang fàngzhe yì bēi nǎichá, nà shì tā zuì xǐhuan hē de.\n★ Nǎichá zài nǎr?",
         "Dưới bàn của Tiểu Lý để cặp sách, trên bàn để một ly trà sữa — món cô ấy thích uống nhất.\n★ Trà sữa ở đâu?", "A",
         [{"key": "A", "zh": "桌子上", "py": "zhuōzi shang", "vi": "trên bàn"}, {"key": "B", "zh": "桌子下", "py": "zhuōzi xià", "vi": "dưới bàn"}, {"key": "C", "zh": "书包里", "py": "shūbāo lǐ", "vi": "trong cặp sách"}],
         "Phân biệt cặp sách (书包 ở 桌子下面) và trà sữa (奶茶 ở 桌子上).", "Đoạn văn nêu rõ '桌子上放着一杯奶茶' → chọn A."),
        (49, 173,
         "我这几周工作很忙，经常头疼，眼睛也不舒服，就去医院看了看。医生说问题不大，让我多休息。\n★ 医生让他做什么？",
         "Wǒ zhè jǐ zhōu gōngzuò hěn máng, jīngcháng tóu téng, yǎnjing yě bù shūfu, jiù qù yīyuàn kànle kàn. Yīshēng shuō wèntí bú dà, ràng wǒ duō xiūxi.\n★ Yīshēng ràng tā zuò shénme?",
         "Mấy tuần nay tôi bận việc, hay đau đầu, mắt cũng khó chịu nên đi bệnh viện khám. Bác sĩ bảo không sao cả, dặn tôi nghỉ ngơi nhiều.\n★ Bác sĩ bảo anh ấy làm gì?", "B",
         [{"key": "A", "zh": "工作", "py": "gōngzuò", "vi": "làm việc"}, {"key": "B", "zh": "休息", "py": "xiūxi", "vi": "nghỉ ngơi"}, {"key": "C", "zh": "去医院", "py": "qù yīyuàn", "vi": "đi bệnh viện"}],
         "Đọc câu cuối: 医生说问题不大，让我多休息.", "Bác sĩ khuyên nghỉ ngơi nhiều (休息) → chọn B."),
        (50, 173,
         "就要过年了，我和丈夫去超市买了一些肉、菜和水果回来。但是，今天去的时候鱼卖完了，所以我们明天还要再去一次。\n★ 他们明天去买什么？",
         "Jiù yào guònián le, wǒ hé zhàngfu qù chāoshì mǎile yìxiē ròu, cài hé shuǐguǒ huílai. Dànshì, jīntiān qù de shíhou yú màiwán le, suǒyǐ wǒmen míngtiān hái yào zài qù yí cì.\n★ Tāmen míngtiān qù mǎi shénme?",
         "Sắp Tết rồi, tôi và chồng đi siêu thị mua thịt, rau và hoa quả về. Nhưng hôm nay lúc tới thì cá bán hết rồi nên mai chúng tôi phải đi thêm lần nữa.\n★ Ngày mai họ đi mua gì?", "A",
         [{"key": "A", "zh": "鱼", "py": "yú", "vi": "cá"}, {"key": "B", "zh": "菜", "py": "cài", "vi": "rau"}, {"key": "C", "zh": "水果", "py": "shuǐguǒ", "vi": "hoa quả"}],
         "Món nào hôm nay hết hàng (卖完了) nên mai phải quay lại mua?", "Thịt, rau, hoa quả đã mua đủ; riêng cá (鱼) bán hết nên mai đi mua → chọn A."),
    ]
    z_r4 = [(z, cy, 172) for z, cy in z172] + [(z, cy, 173) for z, cy in z173]
    sec_r4_qs = []
    for idx, (qn, pno, zh, py, vi, ans, opts_list, hint, expl) in enumerate(READ_P4):
        zones, cy, det_pno = z_r4[idx]
        assert det_pno == pno
        qid = f"hsk2-mock-q{qn}"
        info_pt = clean_margin_pt(gray_by_page[pno], cy, (93.0, 91.0, 95.0, 11.5))
        sec_r4_qs.append({
            "id": qid, "num": qn, "type": "read_passage_mcq", "pageNum": pno - 10,
            "promptZh": zh, "promptPinyin": py, "promptVi": vi,
            "options": [{"key": o["key"], "vietsub": f"{o['zh']} · {o['py']} ({o['vi']})"} for o in opts_list],
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[pno].append({
            "questionId": qid, "kind": "text_zones", "infoPos": info_pt, "zones": zones,
        })
    sections.append({
        "id": "hsk2-mock-r4", "partLabel": "Đọc Phần 4 (Câu 46–50)", "skill": "reading",
        "titleVi": "Đọc đoạn ngắn, trả lời câu hỏi chọn A/B/C", "questions": sec_r4_qs,
    })

    # Writing Part 1 (Q51-55, p.176, square_box A-F)
    WRITE_P1_BANK = [
        {"key": "A", "vietsub": "A · 灬 (hỏa bốn chấm)"},
        {"key": "B", "vietsub": "B · 纟 (mịch)"},
        {"key": "C", "vietsub": "C · 亻 (nhân đứng)"},
        {"key": "D", "vietsub": "D · 巾 (cân)"},
        {"key": "E", "vietsub": "E · 十 (thập — ví dụ)"},
        {"key": "F", "vietsub": "F · 忄 (tâm đứng)"},
    ]
    WRITE_P1 = [
        (51, "[ 邦 ] 忙", "bāng máng", "giúp đỡ (ghép bộ tạo chữ 帮)", "Cần bộ nằm phía dưới chữ 邦 để tạo thành chữ 帮 (giúp).", "D",
         "Ghép bộ 巾 (D) bên dưới 邦 để thành chữ 帮 trong 帮忙 (giúp đỡ) → chọn D."),
        (52, "[ 工 ] 色", "hóng sè", "màu đỏ (ghép bộ tạo chữ 红)", "Cần bộ đặt bên trái chữ 工 để tạo chữ 红 (màu đỏ).", "B",
         "Ghép bộ 纟 (B) bên trái chữ 工 để thành chữ 红 trong 红色 (màu đỏ) → chọn B."),
        (53, "[ 旦 ] 是", "dàn shì", "nhưng mà (ghép bộ tạo chữ 但)", "Cần bộ đặt bên trái chữ 旦 để tạo chữ 但 (nhưng).", "C",
         "Ghép bộ 亻 (C) bên trái chữ 旦 để thành chữ 但 trong 但是 (nhưng mà) → chọn C."),
        (54, "不 [ 董 ]", "bù dǒng", "không hiểu (ghép bộ tạo chữ 懂)", "Chữ 董 cần thêm bộ liên quan đến tâm trí ở bên trái để thành 懂 (hiểu).", "F",
         "Ghép bộ 忄 (F) bên trái chữ 董 để thành chữ 懂 trong 不懂 (không hiểu) → chọn F."),
        (55, "[ 占 ] 菜", "diǎn cài", "gọi món (ghép bộ tạo chữ 点)", "Cần bộ đặt phía dưới chữ 占 để tạo thành chữ 点 (gọi món/giờ).", "A",
         "Ghép bộ 灬 (A) dưới chữ 占 để thành chữ 点 trong 点菜 (gọi món ăn) → chọn A."),
    ]
    sec_w1_qs = []
    for idx, (qn, zh, py, vi, hint_r, ans, expl) in enumerate(WRITE_P1):
        qid = f"hsk2-mock-q{qn}"
        box = sq_51_55[idx]
        cy = box["y"] + box["h"] / 2.0
        info_pt = clean_margin_pt(g176, cy, (90.5, 92.5, 88.5))
        sec_w1_qs.append({
            "id": qid, "num": qn, "type": "write_radical_combine", "pageNum": 166,
            "promptZh": zh, "promptPinyin": py, "promptVi": vi,
            "radicalHint": hint_r, "options": WRITE_P1_BANK,
            "acceptedAnswers": [ans], "hintVi": hint_r, "explanationVi": expl,
        })
        page_overlays[176].append({
            "questionId": qid, "kind": "square_box", "pickChoices": ["A", "B", "C", "D", "E", "F"],
            "infoPos": info_pt, "boxRect": box,
        })
    sections.append({
        "id": "hsk2-mock-w1", "partLabel": "Viết Phần 1 (Câu 51–55)", "skill": "writing",
        "titleVi": "Chọn bộ thủ ghép thành chữ Hán đúng", "sharedBank": WRITE_P1_BANK, "questions": sec_w1_qs,
    })

    # Writing Part 2 (Q56-60, p.177, blank_input)
    WRITE_P2 = [
        (56, "我到（", "）校门口了，你呢？", "Wǒ dào (xué)xiào ménkǒu le, nǐ ne?", "Tôi tới cổng trường (học) rồi, còn bạn?", "学",
         "Gõ 'xue' chọn chữ 学 trong 学校 (trường học).", "学校 (xuéxiào) nghĩa là trường học → điền 学."),
        (57, "这次考试他考了第一（", "）。", "Zhè cì kǎoshì tā kǎole dì-yī (míng).", "Kỳ thi lần này cậu ấy đứng hạng nhất.", "名",
         "Gõ 'ming' chọn chữ 名 trong 第一名 (hạng nhất).", "第一名 (dì-yī míng) nghĩa là xếp thứ nhất → điền 名."),
        (58, "电影院（", "）面开了一家大超市。", "Diànyǐngyuàn (hòu)miàn kāile yì jiā dà chāoshì.", "Phía (sau) rạp chiếu phim mở một siêu thị lớn.", "后",
         "Gõ 'hou' chọn chữ 后 trong 后面 (phía sau).", "后面 (hòumiàn) nghĩa là phía sau → điền 后."),
        (59, "我是新来的，所以您（", "）能没见过我。", "Wǒ shì xīn lái de, suǒyǐ nín (kě)néng méi jiànguo wǒ.", "Tôi mới tới nên (có) lẽ bác chưa gặp tôi bao giờ.", "可",
         "Gõ 'ke' chọn chữ 可 trong 可能 (có thể / có lẽ).", "可能 (kěnéng) nghĩa là có khả năng, có lẽ → điền 可."),
        (60, "都十点了，你（", "）什么还不去机场？", "Dōu shí diǎn le, nǐ (wèi) shénme hái bú qù jīchǎng?", "Mười giờ rồi, (tại) sao bạn vẫn chưa ra sân bay?", "为",
         "Gõ 'wei' chọn chữ 为 trong 为什么 (tại sao).", "为什么 (wèi shénme) nghĩa là vì sao, tại sao → điền 为."),
    ]
    sec_w2_qs = []
    for idx, (qn, bz, az, bp, vi, ans, hint, expl) in enumerate(WRITE_P2):
        qid = f"hsk2-mock-q{qn}"
        b = bl_56_60[idx]
        p_zh = f"{bz[:-1]}（ ___ ）{az[1:]}"
        info_pt = clean_margin_pt(g177, b["cy"], (93.0, 91.5, 95.0))
        sec_w2_qs.append({
            "id": qid, "num": qn, "type": "write_pinyin_hanzi", "pageNum": 167,
            "blankBeforeZh": bz, "blankAfterZh": az, "blankPinyin": bp,
            "promptZh": p_zh, "promptPinyin": bp, "promptVi": vi,
            "acceptedAnswers": [ans], "hintVi": hint, "explanationVi": expl,
        })
        page_overlays[177].append({
            "questionId": qid, "kind": "blank_input", "boxRect": b["boxRect"], "infoPos": info_pt,
        })
    sections.append({
        "id": "hsk2-mock-w2", "partLabel": "Viết Phần 2 (Câu 56–60)", "skill": "writing",
        "titleVi": "Nhìn phiên âm điền chữ Hán vào ô trống", "questions": sec_w2_qs,
    })

    # Assemble Overlay Pages with clean Section Audio Pins on p.162, 164, 165, 166
    SECTION_META = {
        162: ("listening", "Nghe Phần 1 · Câu 1–3", "Nghe từng câu ngắn rồi chạm vào hình A / B / C đúng trong bảng.",
              [{"id": "hsk2-mock-p1", "label": "Nghe Phần 1 (1–5)", "trackMatch": TRACK, "startSec": 74.0, "endSec": 190.8, "pos": clean_margin_pt(g162, 13.8, (64.0, 68.0, 20.0))}]),
        163: ("listening", "Nghe Phần 1 · Câu 4–5", "Chạm vào ảnh A / B / C đúng cho câu 4 và câu 5.", []),
        164: ("listening", "Nghe Phần 2 · Câu 6–10", "Nghe đối thoại và chạm vào ô vuông cuối dòng để chọn tranh A–F.",
              [{"id": "hsk2-mock-p2a", "label": "Nghe Phần 2 (6–10)", "trackMatch": TRACK, "startSec": 190.8, "endSec": 374.1, "pos": clean_margin_pt(g164, 13.5, (64.0, 72.0, 28.0))}]),
        165: ("listening", "Nghe Phần 2 · Câu 11–15", "Nghe đối thoại và chạm vào ô vuông cuối dòng để chọn tranh A–E.",
              [{"id": "hsk2-mock-p2b", "label": "Nghe Phần 2 (11–15)", "trackMatch": TRACK, "startSec": 374.1, "endSec": 528.2, "pos": clean_margin_pt(g165, 13.0, (28.0, 64.0, 72.0))}]),
        166: ("listening", "Nghe Phần 3 · Câu 16–25", "Nghe đoạn hội thoại + câu hỏi và chạm vào đáp án A / B / C.",
              [{"id": "hsk2-mock-p3", "label": "Nghe Phần 3 (16–25)", "trackMatch": TRACK, "startSec": 528.2, "endSec": 1115.5, "pos": clean_margin_pt(g166, 13.5, (64.0, 72.0, 28.0))}]),
        168: ("reading", "Đọc Phần 1 · Câu 26–30", "Đọc câu và chạm vào ô vuông cuối dòng chọn tranh A–F.", []),
        169: ("reading", "Đọc Phần 2 · Câu 31–35", "Chạm vào ngoặc ( ) giữa câu để chọn từ A–F điền chỗ trống.", []),
        170: ("reading", "Đọc Phần 3 · Câu 36–40", "Đọc câu hỏi 36–40 rồi chọn câu đáp phù hợp A–F.", []),
        171: ("reading", "Đọc Phần 3 · Câu 41–45", "Đọc câu hỏi 41–45 rồi chọn câu đáp phù hợp A–E.", []),
        172: ("reading", "Đọc Phần 4 · Câu 46–48", "Đọc đoạn ngắn và chạm chọn đáp án A / B / C.", []),
        173: ("reading", "Đọc Phần 4 · Câu 49–50", "Đọc đoạn ngắn và chạm chọn đáp án A / B / C.", []),
        176: ("writing", "Viết Phần 1 · Câu 51–55", "Chọn bộ thủ A–F ghép với chữ bên phải để tạo chữ Hán đúng.", []),
        177: ("writing", "Viết Phần 2 · Câu 56–60", "Nhìn phiên âm Pinyin phía trên rồi gõ chữ Hán vào ô ( ).", []),
    }

    pages = []
    for pno in sorted(page_overlays.keys()):
        sk, badge, guide, pins = SECTION_META[pno]
        p_obj = {
            "pdfPage": pno,
            "printedPage": pno - 10,
            "skill": sk,
            "sectionBadge": badge,
            "sectionGuideVi": guide,
            "sectionAudioPins": pins,
            "lineCues": [],
            "questionOverlays": page_overlays[pno],
        }
        pages.append(p_obj)
        draw_audit(rgb_by_page[pno], p_obj, f"hsk2_mock_audit_p{pno}.png")

    bundle = {
        "key": f"mock:{HSK2_CID}:15",
        "courseId": HSK2_CID,
        "lessonNum": 15,
        "overlay": {
            "key": f"mock:{HSK2_CID}:15",
            "courseId": HSK2_CID,
            "lessonNum": 15,
            "documentMode": "mock",
            "titleVi": "Đề thi thử cuối khóa HSK 2 (3.0) — 60 câu",
            "pages": pages,
        },
        "worksheet": {
            "key": f"mock:{HSK2_CID}:15",
            "courseId": HSK2_CID,
            "lessonNum": 15,
            "titleZh": "模拟测试 · HSK（二级）模拟试卷",
            "titleVi": "Đề thi thử cuối khóa HSK 2 (3.0) — 60 câu",
            "subtitleVi": "Nghe (Câu 1–25) · Đọc (Câu 26–50) · Viết (Câu 51–60) — Chấm theo đáp án chuẩn.",
            "sections": sections,
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=2)
        f.write("\n")

    total_q = sum(len(s["questions"]) for s in sections)
    print(f"[HSK2 MOCK] Built {len(pages)} pages, {total_q} questions -> {OUT_JSON}")


if __name__ == "__main__":
    main()
