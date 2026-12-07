import json
import os
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
PDF_PATH = os.path.join(ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf")
OUT_PATH = os.path.join(ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons", "hsk1-mock.json")
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk1_mock_audit"
os.makedirs(AUDIT_DIR, exist_ok=True)

HSK1_CID = "6adadba969897b0002482ca5"


def render_page(doc, pdf_page: int, scale: float = 1.6):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    return rgb, gray


def ink_bands(gray, x0p, x1p, y0p, y1p, thr=175, min_h=0.55, merge_v=0.4):
    H, W = gray.shape
    ix0, ix1 = max(0, int(x0p / 100 * W)), min(W, int(x1p / 100 * W))
    iy0, iy1 = max(0, int(y0p / 100 * H)), min(H, int(y1p / 100 * H))
    sub = gray[iy0:iy1, ix0:ix1] < thr
    row_has = sub.sum(axis=1) >= 2
    bands, in_b, st = [], False, 0
    for r, f in enumerate(row_has):
        if f and not in_b:
            in_b, st = True, r
        elif not f and in_b:
            in_b = False
            if (r - st) / H * 100 >= 0.35:
                bands.append((iy0 + st, iy0 + r))
    if in_b and (len(row_has) - st) / H * 100 >= 0.35:
        bands.append((iy0 + st, iy0 + len(row_has)))
    merged = []
    for a, b in bands:
        if merged and (a - merged[-1][1]) / H * 100 < merge_v:
            merged[-1] = (merged[-1][0], b)
        else:
            merged.append((a, b))
    out = []
    for ya, yb in merged:
        if (yb - ya) / H * 100 < min_h:
            continue
        cols = np.where((gray[ya:yb, ix0:ix1] < thr).sum(axis=0) > 0)[0]
        if cols.size:
            out.append((
                round((ix0 + cols.min()) / W * 100, 2),
                round(ya / H * 100, 2),
                round((cols.max() - cols.min() + 1) / W * 100, 2),
                round((yb - ya) / H * 100, 2),
            ))
    return out


def split_row_clusters(gray, rx0p, rx1p, ry0p, ry1p, thr=175, gap_pct=1.6):
    H, W = gray.shape
    ix0, ix1 = max(0, int(rx0p / 100 * W)), min(W, int(rx1p / 100 * W))
    iy0, iy1 = max(0, int(ry0p / 100 * H)), min(H, int(ry1p / 100 * H))
    has = (gray[iy0:iy1, ix0:ix1] < thr).sum(axis=0) > 0
    gpx = max(2, int(gap_pct / 100 * W))
    dil = cv2.dilate(has.astype(np.uint8).reshape(1, -1), np.ones((1, gpx), np.uint8)).reshape(-1) > 0
    spans, in_s, st = [], False, 0
    for c, f in enumerate(dil):
        if f and not in_s:
            in_s, st = True, c
        elif not f and in_s:
            in_s = False
            cols = np.where(has[st:c])[0]
            if cols.size:
                spans.append((round((ix0 + st + cols.min()) / W * 100, 2), round((cols.max() - cols.min() + 1) / W * 100, 2)))
    if in_s:
        cols = np.where(has[st:])[0]
        if cols.size:
            spans.append((round((ix0 + st + cols.min()) / W * 100, 2), round((cols.max() - cols.min() + 1) / W * 100, 2)))
    return spans


def find_squares(rgb, y0p=10, y1p=96):
    H, W = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = (gray < 192).astype(np.uint8) * 255
    contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        xp, yp, wp, hp = x / W * 100, y / H * 100, w / W * 100, h / H * 100
        if 2.2 <= wp <= 5.0 and 1.4 <= hp <= 3.6 and 0.9 <= (w / max(1, h)) <= 1.55 and y0p <= yp <= y1p:
            inner = gray[y + 3:y + h - 3, x + 3:x + w - 3]
            if inner.size > 0 and (inner > 215).mean() > 0.60:
                boxes.append((round(xp, 2), round(yp, 2), round(wp, 2), round(hp, 2)))
    boxes.sort(key=lambda b: (b[1], b[0]))
    out = []
    for b in boxes:
        if not any(abs(b[0] - o[0]) < 1.5 and abs(b[1] - o[1]) < 1.5 for o in out):
            out.append(b)
    return out


def make_audit_png(rgb, page_cfg, out_name):
    im = Image.fromarray(rgb)
    H, W = im.size[1], im.size[0]
    if page_cfg.get("cropY"):
        ct, cb = page_cfg["cropY"]["top"], page_cfg["cropY"]["bottom"]
        im = im.crop((0, int(ct / 100 * H), W, int(cb / 100 * H)))
        map_y = lambda y: (y - ct) / max(1, cb - ct) * im.size[1]
        map_h = lambda h: h / max(1, cb - ct) * im.size[1]
    else:
        map_y = lambda y: y / 100 * im.size[1]
        map_h = lambda h: h / 100 * im.size[1]
    draw = ImageDraw.Draw(im)
    iw = im.size[0]
    for sp in page_cfg.get("sectionAudioPins", []):
        cx, cy = sp["pos"]["x"] / 100 * iw, map_y(sp["pos"]["y"])
        draw.rectangle([cx - 28, cy - 9, cx + 28, cy + 9], outline=(185, 28, 28), width=2)
    for cue in page_cfg.get("lineCues", []):
        r = cue["rect"]
        draw.line([(r["x"] / 100 * iw, map_y(r["y"] + r["h"])), ((r["x"] + r["w"]) / 100 * iw, map_y(r["y"] + r["h"]))], fill=(220, 38, 38), width=2)
    for ov in page_cfg.get("questionOverlays", []):
        if ov.get("playPos"):
            px, py = ov["playPos"]["x"] / 100 * iw, map_y(ov["playPos"]["y"])
            draw.ellipse([px - 7, py - 7, px + 7, py + 7], outline=(185, 28, 28), width=2)
        if ov.get("infoPos"):
            px, py = ov["infoPos"]["x"] / 100 * iw, map_y(ov["infoPos"]["y"])
            draw.ellipse([px - 7, py - 7, px + 7, py + 7], outline=(217, 119, 6), width=2)
        for z in ov.get("zones", []):
            r = z["rect"]
            draw.rectangle([r["x"] / 100 * iw, map_y(r["y"]), (r["x"] + r["w"]) / 100 * iw, map_y(r["y"]) + map_h(r["h"])], outline=(37, 99, 235), width=2)
        if ov.get("boxRect"):
            r = ov["boxRect"]
            draw.rectangle([r["x"] / 100 * iw, map_y(r["y"]), (r["x"] + r["w"]) / 100 * iw, map_y(r["y"]) + map_h(r["h"])], outline=(16, 185, 129), width=2)
    im.save(os.path.join(AUDIT_DIR, out_name))


LISTEN_META = {
    1: ("C", "一些饺子", "yīxiē jiǎozi", "Một ít sủi cảo", 117.4, 131.5),
    2: ("A", "看电视", "kàn diànshì", "Xem ti vi", 141.9, 149.2),
    3: ("C", "在书店", "zài shūdiàn", "Ở hiệu sách", 159.4, 167.0),
    4: ("B", "八点零五分", "bā diǎn líng wǔ fēn", "Tám giờ năm phút", 177.0, 185.3),
    5: ("C", "哥哥和妹妹", "gēge hé mèimei", "Anh trai và em gái", 195.2, 204.4),
    6: ("B", "爸爸在做什么呢？ — 打电话。", "Bàba zài zuò shénme ne? — Dǎ diànhuà.", "Bố đang làm gì thế? — Đang gọi điện thoại.", 253.7, 268.8),
    7: ("C", "你下午要去哪儿？ — 水果店。", "Nǐ xiàwǔ yào qù nǎr? — Shuǐguǒdiàn.", "Chiều nay bạn đi đâu? — Cửa hàng hoa quả.", 283.8, 293.2),
    8: ("B", "那件衣服是你的吗？ — 不是。", "Nà jiàn yīfu shì nǐ de ma? — Bú shì.", "Chiếc áo đó là của bạn phải không? — Không phải.", 308.9, 318.6),
    9: ("C", "谁会说汉语？ — 我弟弟。", "Shéi huì shuō Hànyǔ? — Wǒ dìdi.", "Ai biết nói tiếng Trung? — Em trai tôi.", 333.6, 342.6),
    10: ("A", "有人叫你，你听见了吗？ — 没有。", "Yǒu rén jiào nǐ, nǐ tīngjiàn le ma? — Méiyǒu.", "Có người gọi bạn, bạn nghe thấy không? — Không có.", 357.7, 369.8),
    11: ("B", "椅子一百元一个。 — 我要这两个。", "Yǐzi yìbǎi yuán yí gè. — Wǒ yào zhè liǎng gè.", "Ghế 100 tệ một cái. — Tôi lấy hai cái này.", 430.1, 452.4),
    12: ("D", "你下午去哪儿了？ — 我去电影院看电影了。", "Nǐ xiàwǔ qù nǎr le? — Wǒ qù diànyǐngyuàn kàn diànyǐng le.", "Chiều nay bạn đi đâu? — Tôi đi rạp xem phim.", 467.9, 486.6),
    13: ("E", "这几天太热了。 — 我也觉得是。", "Zhè jǐ tiān tài rè le. — Wǒ yě juéde shì.", "Mấy hôm nay nóng quá. — Tôi cũng thấy vậy.", 501.8, 517.5),
    14: ("A", "喂，你晚上几点回家？ — 不知道，今天病人多。", "Wèi, nǐ wǎnshang jǐ diǎn huí jiā? — Bù zhīdào, jīntiān bìngrén duō.", "Alô, tối mấy giờ anh về? — Chưa biết, hôm nay đông bệnh nhân.", 532.2, 554.8),
    15: ("F", "孩子睡了，我们也休息吧。", "Háizi shuì le, wǒmen yě xiūxi ba.", "Con ngủ rồi, chúng mình cũng nghỉ thôi.", 569.8, 583.0),
    16: ("A", "他是我的大学老师，今年六十岁了。问：说话人的老师今年多大了？", "Tā shì wǒ de dàxué lǎoshī, jīnnián liùshí suì le. Wèn: Shuōhuàrén de lǎoshī jīnnián duō dà le?", "Thầy là giáo viên đại học của tôi, năm nay 60 tuổi. Hỏi: Thầy giáo năm nay bao nhiêu tuổi? → A. 60岁", 657.4, 693.8),
    17: ("C", "我非常喜欢昨天买的新手机。问：说话人买了什么？", "Wǒ fēicháng xǐhuan zuótiān mǎi de xīn shǒujī. Wèn: Shuōhuàrén mǎile shénme?", "Tôi rất thích chiếc điện thoại mới mua hôm qua. Hỏi: Người nói đã mua gì? → C. 手机", 709.2, 723.3),
    18: ("A", "女儿明天没有课，她很高兴。问：谁明天不上课？", "Nǚ'ér míngtiān méiyǒu kè, tā hěn gāoxìng. Wèn: Shéi míngtiān bú shàngkè?", "Con gái ngày mai không có tiết, nó rất vui. Hỏi: Ai ngày mai không lên lớp? → A. 女儿", 723.5, 760.0),
    19: ("B", "我想学做面包。问：说话人想学做什么？", "Wǒ xiǎng xué zuò miànbāo. Wèn: Shuōhuàrén xiǎng xué zuò shénme?", "Tôi muốn học làm bánh mì. Hỏi: Người nói muốn học làm gì? → B. 面包", 772.0, 808.0),
    20: ("B", "我现在太忙了，你中午再来找我吧。问：什么时间可以找说话人？", "Wǒ xiànzài tài máng le, nǐ zhōngwǔ zài lái zhǎo wǒ ba. Wèn: Shénme shíjiān kěyǐ zhǎo shuōhuàrén?", "Bây giờ tôi bận quá, trưa bạn quay lại tìm tôi nhé. Hỏi: Khi nào có thể tìm người nói? → B. 中午", 822.6, 848.8),
}

READ_META = {
    21: ("B", "王先生是医生。", "Wáng xiānsheng shì yīshēng.", "Ông Vương là bác sĩ. (Ảnh B: bác sĩ · 医生)"),
    22: ("D", "姐姐上午去超市买了菜。", "Jiějie shàngwǔ qù chāoshì mǎile cài.", "Chị gái buổi sáng đi siêu thị mua rau. (Ảnh D: 超市买菜)"),
    23: ("A", "今天的早饭是牛奶和鸡蛋。", "Jīntiān de zǎofàn shì niúnǎi hé jīdàn.", "Bữa sáng hôm nay là sữa tươi và trứng gà. (Ảnh A: 牛奶和鸡蛋)"),
    24: ("C", "我家有四口人，爸爸、妈妈、弟弟和我。", "Wǒ jiā yǒu sì kǒu rén, bàba, māma, dìdi hé wǒ.", "Nhà tôi có 4 người: bố, mẹ, em trai và tôi. (Ảnh C: 四口人)"),
    25: ("F", "她和好朋友都爱唱歌。", "Tā hé hǎo péngyou dōu ài chàng gē.", "Cô ấy và bạn thân đều thích hát. (Ảnh F: 唱歌)"),
    26: ("C", "这是我的书，你的呢？ — C. 在桌子上。", "Zhè shì wǒ de shū, nǐ de ne? — C. Zài zhuōzi shang.", "Đây là sách của tôi, sách của bạn đâu? — C. 在桌子上 (Trên bàn)."),
    27: ("A", "你去哪儿买苹果？ — A. 商店。", "Nǐ qù nǎr mǎi píngguǒ? — A. Shāngdiàn.", "Bạn đi đâu mua táo? — A. 商店 (Cửa hàng)."),
    28: ("E", "昨天天气怎么样？ — E. 下雪了。", "Zuótiān tiānqì zěnmeyàng? — E. Xià xuě le.", "Thời tiết hôm qua thế nào? — E. 下雪了 (Tuyết rơi rồi)."),
    29: ("B", "你和谁打电话呢？ — B. 我学生。", "Nǐ hé shéi dǎ diànhuà ne? — B. Wǒ xuésheng.", "Bạn đang gọi điện cho ai thế? — B. 我学生 (Học sinh của tôi)."),
    30: ("D", "你下班了吗？ — D. 还没有。", "Nǐ xiàbān le ma? — D. Hái méiyǒu.", "Bạn tan làm chưa? — D. 还没有 (Vẫn chưa)."),
    31: ("C", "大家都没吃（晚饭）呢。", "Dàjiā dōu méi chī (wǎnfàn) ne.", "Mọi người đều chưa ăn cơm tối → C. 晚饭 (bữa tối)."),
    32: ("E", "在今天的中文课上，我学了很多（汉字）。", "Zài jīntiān de Zhōngwén kè shang, wǒ xuéle hěn duō (Hànzì).", "Trong giờ tiếng Trung hôm nay tôi học nhiều chữ Hán → E. 汉字."),
    33: ("A", "对不起，我不（认识）这个人。", "Duìbuqǐ, wǒ bú (rènshi) zhège rén.", "Xin lỗi, tôi không quen người này → A. 认识 (quen biết)."),
    34: ("B", "我和家人（住）在北京。", "Wǒ hé jiārén (zhù) zài Běijīng.", "Tôi và gia đình sống ở Bắc Kinh → B. 住 (sống, ở)."),
    35: ("F", "男：这些东西可以卖多少钱？女：80（块）。", "Zhèxiē dōngxi kěyǐ mài duōshao qián? — 80 (kuài).", "Mấy thứ này bán bao nhiêu tiền? — 80 tệ → F. 块 (đồng/tệ)."),
    36: ("C", "下雨了，我们坐出租车回家吧。★说话人想怎么回家？ → C. 坐出租车", "Xià yǔ le, wǒmen zuò chūzūchē huí jiā ba. ★ Shuōhuàrén xiǎng zěnme huí jiā? → C. zuò chūzūchē", "Trời mưa rồi, mình đi taxi về nhà nhé → C. 坐出租车 (đi xe taxi)."),
    37: ("B", "我儿子今年16岁了，正在上中学。★说话人的儿子是： → B. 中学生", "Wǒ érzi jīnnián 16 suì le, zhèngzài shàng zhōngxué. ★ Shuōhuàrén de érzi shì: → B. zhōngxuéshēng", "Con trai 16 tuổi đang học cấp 2 → B. 中学生 (học sinh trung học)."),
    38: ("C", "小猫和小狗都在房间外睡觉呢。★小狗在： → C. 房间外", "Xiǎo māo hé xiǎo gǒu dōu zài fángjiān wài shuìjiào ne. ★ Xiǎo gǒu zài: → C. fángjiān wài", "Mèo con và chó con đang ngủ ngoài phòng → C. 房间外 (ngoài phòng)."),
    39: ("C", "我同学在这个学校工作很多年了，你有问题可以问他。★说话人的同学在哪儿上班？ → C. 学校", "Wǒ tóngxué zài zhège xuéxiào gōngzuò hěn duō nián le. ★ Shuōhuàrén de tóngxué zài nǎr shàngbān? → C. xuéxiào", "Bạn học làm việc ở trường học → C. 学校 (trường học)."),
    40: ("B", "这个小朋友写字真好看。★那个小朋友： → B. 写字好看", "Zhège xiǎopéngyou xiě zì zhēn hǎokàn. ★ Nàge xiǎopéngyou: → B. xiě zì hǎokàn", "Em nhỏ này viết chữ thật đẹp → B. 写字好看 (viết chữ đẹp)."),
}


def q_listen(qnum, pdf_p, kind, ov_fields, choices):
    ans, zh, py, vi, t0, t1 = LISTEN_META[qnum]
    qid = f"hsk1-mock-q{qnum}"
    ws = {
        "id": qid, "num": str(qnum), "type": "listen_mcq", "pageNum": str(pdf_p - 12),
        "transcriptZh": zh, "transcriptPinyin": py, "transcriptVi": vi,
        "audioSlice": {"trackMatch": "模拟测试", "startSec": t0, "endSec": t1},
        "options": [{"key": k, "labelZh": k} for k in choices],
        "acceptedAnswers": [ans],
        "hintVi": "Nghe kỹ cả 2 lượt phát rồi chọn đáp án chuẩn trên sách.",
        "explanationVi": f"Đáp án chuẩn câu {qnum}: {ans} — {zh} ({py}) · {vi}",
    }
    ov = {"questionId": qid, "kind": kind, **ov_fields}
    return ov, ws


def q_read(qnum, pdf_p, kind, ov_fields, choices):
    ans, zh, py, vi = READ_META[qnum]
    qid = f"hsk1-mock-q{qnum}"
    ws = {
        "id": qid, "num": str(qnum), "type": "read_mcq", "pageNum": str(pdf_p - 12),
        "promptZh": zh, "promptPinyin": py, "promptVi": vi,
        "options": [{"key": k, "labelZh": k} for k in choices],
        "acceptedAnswers": [ans],
        "hintVi": "Đọc kỹ câu chữ Hán (kèm Pinyin) rồi chọn đáp án phù hợp nhất.",
        "explanationVi": f"Đáp án chuẩn câu {qnum}: {ans} — {zh} ({py}) · {vi}",
    }
    ov = {"questionId": qid, "kind": kind, **ov_fields}
    return ov, ws


def main():
    doc = fitz.open(PDF_PATH)
    pages = []
    sec1_qs, sec2_qs, sec3_qs, sec4_qs = [], [], [], []
    sec5_qs, sec6_qs, sec7_qs, sec8_qs = [], [], [], []

    # ---- P134 (tr.122): Listening Part 1 Q1-3 (crop top header lightly) ----
    rgb134, _ = render_page(doc, 134)
    p134_rows = [(1, 39.8, 58.11), (2, 58.11, 76.42), (3, 76.42, 94.73)]
    p134_cols = [("A", 22.62, 44.19), ("B", 44.19, 65.71), ("C", 65.71, 87.37)]
    ov134, cues134 = [], []
    for qn, y0, y1 in p134_rows:
        _, zh, py, vi, t0, t1 = LISTEN_META[qn]
        zones = [{"key": k, "rect": {"x": round(x0 + 0.45, 2), "y": round(y0 + 0.45, 2), "w": round(x1 - x0 - 0.9, 2), "h": round(y1 - y0 - 0.9, 2)}} for k, x0, x1 in p134_cols]
        ov, ws = q_listen(qn, 134, "image_zones", {"playPos": {"x": 6.2, "y": round((y0 + y1) / 2, 2)}, "infoPos": {"x": 91.5, "y": round((y0 + y1) / 2, 2)}, "zones": zones}, ["A", "B", "C"])
        ov134.append(ov)
        sec1_qs.append(ws)
        cues134.append({
            "id": f"hsk1-mock-c{qn}", "trackMatch": "模拟测试", "startSec": t0, "endSec": t1,
            "rect": {"x": 28.0, "y": round(y0 + 0.6, 2), "w": 59.6, "h": round(y1 - y0 - 1.2, 2)},
            "speaker": f"Câu {qn}", "textZh": zh, "pinyin": py, "textVi": vi, "style": "underline",
        })
    pg134 = {
        "pdfPage": 134, "printedPage": 122, "skill": "listening",
        "sectionBadge": "Trang 122 · Đề thi thử Nghe Phần 1 (Câu 1–3)",
        "sectionGuideVi": "Nghe băng mẫu Phần 1 rồi chạm thẳng vào ảnh A, B hoặc C cho Câu 1–3.",
        "cropY": {"top": 6.5, "bottom": 96.0},
        "sectionAudioPins": [{"id": "hsk1-mock-p1", "label": "Nghe Phần 1", "align": "left", "pos": {"x": 62.0, "y": 9.8}, "trackMatch": "模拟测试", "startSec": 82.0}],
        "lineCues": cues134, "questionOverlays": ov134,
    }
    pages.append(pg134)
    make_audit_png(rgb134, pg134, "mock_p122.png")

    # ---- P135 (tr.123): Listening Part 1 Q4-5 ----
    rgb135, _ = render_page(doc, 135)
    p135_rows = [(4, 8.11, 26.39), (5, 26.39, 44.7)]
    p135_cols = [("A", 25.48, 47.05), ("B", 47.05, 68.57), ("C", 68.57, 90.18)]
    ov135, cues135 = [], []
    for qn, y0, y1 in p135_rows:
        _, zh, py, vi, t0, t1 = LISTEN_META[qn]
        zones = [{"key": k, "rect": {"x": round(x0 + 0.45, 2), "y": round(y0 + 0.45, 2), "w": round(x1 - x0 - 0.9, 2), "h": round(y1 - y0 - 0.9, 2)}} for k, x0, x1 in p135_cols]
        ov, ws = q_listen(qn, 135, "image_zones", {"playPos": {"x": 8.2, "y": round((y0 + y1) / 2, 2)}, "infoPos": {"x": 93.2, "y": round((y0 + y1) / 2, 2)}, "zones": zones}, ["A", "B", "C"])
        ov135.append(ov)
        sec1_qs.append(ws)
        cues135.append({
            "id": f"hsk1-mock-c{qn}", "trackMatch": "模拟测试", "startSec": t0, "endSec": t1,
            "rect": {"x": 25.5, "y": round(y0 + 0.6, 2), "w": 64.7, "h": round(y1 - y0 - 1.2, 2)},
            "speaker": f"Câu {qn}", "textZh": zh, "pinyin": py, "textVi": vi, "style": "underline",
        })
    pg135 = {
        "pdfPage": 135, "printedPage": 123, "skill": "listening",
        "sectionBadge": "Trang 123 · Đề thi thử Nghe Phần 1 (Câu 4–5)",
        "sectionGuideVi": "Tiếp tục chạm thẳng ảnh A, B hoặc C cho Câu 4–5 (đã cắt phần trắng thừa bên dưới).",
        "cropY": {"top": 5.5, "bottom": 48.0},
        "lineCues": cues135, "questionOverlays": ov135,
    }
    pages.append(pg135)
    make_audit_png(rgb135, pg135, "mock_p123.png")

    # ---- P136 (tr.124): Listening Part 2 Q6-10 ----
    rgb136, gray136 = render_page(doc, 136)
    rows136 = ink_bands(gray136, 8.0, 92.0, 33.5, 72.0, thr=175, min_h=1.8, merge_v=0.7)[:5]
    assert len(rows136) == 5, f"p136 expected 5 rows, got {len(rows136)}"
    ov136, cues136 = [], []
    for idx, (rx, ry, rw, rh) in enumerate(rows136):
        qn = 6 + idx
        _, zh, py, vi, t0, t1 = LISTEN_META[qn]
        cols = split_row_clusters(gray136, 18.0, 88.0, ry, ry + rh, thr=175, gap_pct=3.5)[:3]
        zones = [{"key": k, "rect": {"x": round(cx - 0.6, 2), "y": round(ry - 0.35, 2), "w": round(cw + 1.2, 2), "h": round(rh + 0.7, 2)}} for k, (cx, cw) in zip(("A", "B", "C"), cols)]
        ov, ws = q_listen(qn, 136, "text_zones", {"playPos": {"x": 8.0, "y": round(ry + rh / 2, 2)}, "infoPos": {"x": 87.5, "y": round(ry + rh / 2, 2)}, "zones": zones}, ["A", "B", "C"])
        ov136.append(ov)
        sec2_qs.append(ws)
        cues136.append({
            "id": f"hsk1-mock-c{qn}", "trackMatch": "模拟测试", "startSec": t0, "endSec": t1,
            "rect": {"x": round(rx - 0.5, 2), "y": round(ry - 0.2, 2), "w": round(rw + 1.0, 2), "h": round(rh + 0.4, 2)},
            "speaker": f"Câu {qn}", "textZh": zh, "pinyin": py, "textVi": vi, "style": "underline",
        })
    pg136 = {
        "pdfPage": 136, "printedPage": 124, "skill": "listening",
        "sectionBadge": "Trang 124 · Đề thi thử Nghe Phần 2 (Câu 6–10)",
        "sectionGuideVi": "Nghe câu hỏi rồi chạm thẳng đáp án A, B hoặc C phù hợp cho Câu 6–10.",
        "cropY": {"top": 6.5, "bottom": 75.5},
        "sectionAudioPins": [{"id": "hsk1-mock-p2", "label": "Nghe Phần 2", "align": "left", "pos": {"x": 62.0, "y": 9.8}, "trackMatch": "模拟测试", "startSec": 214.0}],
        "lineCues": cues136, "questionOverlays": ov136,
    }
    pages.append(pg136)
    make_audit_png(rgb136, pg136, "mock_p124.png")

    # ---- P137 (tr.125): Listening Part 3 Q11-15 ----
    rgb137, _ = render_page(doc, 137)
    sq137 = find_squares(rgb137, y0p=68.0, y1p=94.0)[:5]
    ov137, cues137 = [], []
    for idx, (bx, by, bw, bh) in enumerate(sq137):
        qn = 11 + idx
        _, zh, py, vi, t0, t1 = LISTEN_META[qn]
        ov, ws = q_listen(qn, 137, "square_box", {"playPos": {"x": 11.2, "y": round(by + bh / 2, 2)}, "infoPos": {"x": 85.0, "y": round(by + bh / 2, 2)}, "boxRect": {"x": bx, "y": by, "w": bw, "h": bh}, "pickChoices": ["A", "B", "C", "D", "E", "F"]}, ["A", "B", "C", "D", "E", "F"])
        ov137.append(ov)
        sec3_qs.append(ws)
        cues137.append({
            "id": f"hsk1-mock-c{qn}", "trackMatch": "模拟测试", "startSec": t0, "endSec": t1,
            "rect": {"x": 14.5, "y": round(by - 0.1, 2), "w": round(bx - 15.0, 2), "h": round(bh + 0.3, 2)},
            "speaker": f"Câu {qn}", "textZh": zh, "pinyin": py, "textVi": vi, "style": "underline",
        })
    pg137 = {
        "pdfPage": 137, "printedPage": 125, "skill": "listening",
        "sectionBadge": "Trang 125 · Đề thi thử Nghe Phần 3 (Câu 11–15)",
        "sectionGuideVi": "Nghe hội thoại rồi chạm vào ô vuông cạnh Câu 11–15 để chọn tranh A–F.",
        "cropY": {"top": 6.5, "bottom": 94.0},
        "sectionAudioPins": [{"id": "hsk1-mock-p3", "label": "Nghe Phần 3", "align": "left", "pos": {"x": 62.0, "y": 8.8}, "trackMatch": "模拟测试", "startSec": 384.0}],
        "lineCues": cues137, "questionOverlays": ov137,
    }
    pages.append(pg137)
    make_audit_png(rgb137, pg137, "mock_p125.png")

    # ---- P138 (tr.126): Listening Part 4 Q16-20 ----
    rgb138, gray138 = render_page(doc, 138)
    rows138 = ink_bands(gray138, 8.0, 92.0, 36.5, 76.0, thr=175, min_h=1.8, merge_v=0.7)[:5]
    assert len(rows138) == 5, f"p138 expected 5 rows, got {len(rows138)}"
    ov138, cues138 = [], []
    for idx, (rx, ry, rw, rh) in enumerate(rows138):
        qn = 16 + idx
        _, zh, py, vi, t0, t1 = LISTEN_META[qn]
        cols = split_row_clusters(gray138, 18.0, 88.0, ry, ry + rh, thr=175, gap_pct=3.5)[:3]
        zones = [{"key": k, "rect": {"x": round(cx - 0.6, 2), "y": round(ry - 0.35, 2), "w": round(cw + 1.2, 2), "h": round(rh + 0.7, 2)}} for k, (cx, cw) in zip(("A", "B", "C"), cols)]
        ov, ws = q_listen(qn, 138, "text_zones", {"playPos": {"x": 8.0, "y": round(ry + rh / 2, 2)}, "infoPos": {"x": 87.5, "y": round(ry + rh / 2, 2)}, "zones": zones}, ["A", "B", "C"])
        ov138.append(ov)
        sec4_qs.append(ws)
        cues138.append({
            "id": f"hsk1-mock-c{qn}", "trackMatch": "模拟测试", "startSec": t0, "endSec": t1,
            "rect": {"x": round(rx - 0.5, 2), "y": round(ry - 0.2, 2), "w": round(rw + 1.0, 2), "h": round(rh + 0.4, 2)},
            "speaker": f"Câu {qn}", "textZh": zh, "pinyin": py, "textVi": vi, "style": "underline",
        })
    pg138 = {
        "pdfPage": 138, "printedPage": 126, "skill": "listening",
        "sectionBadge": "Trang 126 · Đề thi thử Nghe Phần 4 (Câu 16–20)",
        "sectionGuideVi": "Nghe câu ngắn và câu hỏi rồi chạm thẳng đáp án A, B hoặc C cho Câu 16–20.",
        "cropY": {"top": 6.5, "bottom": 78.0},
        "sectionAudioPins": [{"id": "hsk1-mock-p4", "label": "Nghe Phần 4", "align": "left", "pos": {"x": 62.0, "y": 9.8}, "trackMatch": "模拟测试", "startSec": 598.0}],
        "lineCues": cues138, "questionOverlays": ov138,
    }
    pages.append(pg138)
    make_audit_png(rgb138, pg138, "mock_p126.png")

    # ---- P140 (tr.128): Reading Part 1 Q21-25 ----
    rgb140, _ = render_page(doc, 140)
    sq140 = [b for b in find_squares(rgb140, y0p=71.0, y1p=96.0) if b[0] >= 70.0][:5]
    if len(sq140) == 4:
        # Uniform printed grid spacing (+4.45% Y step from Q21..24) if faint bottom scan trimmed Q25
        step_y = (sq140[-1][1] - sq140[0][1]) / 3.0
        sq140.append((sq140[0][0], round(sq140[-1][1] + step_y, 2), sq140[0][2], sq140[0][3]))
    assert len(sq140) == 5, f"p140 expected 5 squares, got {sq140}"
    ov140 = []
    for idx, (bx, by, bw, bh) in enumerate(sq140):
        qn = 21 + idx
        ov, ws = q_read(qn, 140, "square_box", {"infoPos": {"x": 82.0, "y": round(by + bh / 2, 2)}, "boxRect": {"x": bx, "y": by, "w": bw, "h": bh}, "pickChoices": ["A", "B", "C", "D", "E", "F"]}, ["A", "B", "C", "D", "E", "F"])
        ov140.append(ov)
        sec5_qs.append(ws)
    pg140 = {
        "pdfPage": 140, "printedPage": 128, "skill": "reading",
        "sectionBadge": "Trang 128 · Đề thi thử Đọc Phần 1 (Câu 21–25)",
        "sectionGuideVi": "Đọc câu và chạm vào ô vuông cạnh Câu 21–25 để chọn ảnh A–F tương ứng.",
        "cropY": {"top": 6.5, "bottom": 96.0},
        "questionOverlays": ov140,
    }
    pages.append(pg140)
    make_audit_png(rgb140, pg140, "mock_p128.png")

    # ---- P141 (tr.129): Reading Part 2 Q26-30 ----
    rgb141, _ = render_page(doc, 141)
    sq141 = [b for b in find_squares(rgb141, y0p=24.0, y1p=64.0) if 54.0 <= b[0] <= 62.0][:5]
    # Ensure exact consistent vertical box height (~2.25%) without scan shadow skewing Q28 upward
    if len(sq141) == 5:
        step_y = (sq141[4][1] - sq141[0][1]) / 4.0
        sq141 = [(round(sq141[0][0], 2), round(sq141[0][1] + k * step_y, 2), round(sq141[0][2], 2), round(sq141[0][3], 2)) for k in range(5)]
    assert len(sq141) == 5, f"p141 expected 5 squares, got {sq141}"
    ov141 = []
    for idx, (bx, by, bw, bh) in enumerate(sq141):
        qn = 26 + idx
        ov, ws = q_read(qn, 141, "square_box", {"infoPos": {"x": 11.0, "y": round(by + bh / 2, 2)}, "boxRect": {"x": bx, "y": by, "w": bw, "h": bh}, "pickChoices": ["A", "B", "C", "D", "E", "F"]}, ["A", "B", "C", "D", "E", "F"])
        ov141.append(ov)
        sec6_qs.append(ws)
    pg141 = {
        "pdfPage": 141, "printedPage": 129, "skill": "reading",
        "sectionBadge": "Trang 129 · Đề thi thử Đọc Phần 2 (Câu 26–30)",
        "sectionGuideVi": "Đọc câu bên trái và chạm vào ô vuông ở giữa để ghép với câu trả lời A–F bên phải.",
        "cropY": {"top": 6.5, "bottom": 66.0},
        "questionOverlays": ov141,
    }
    pages.append(pg141)
    make_audit_png(rgb141, pg141, "mock_p129.png")

    # ---- P142 (tr.130): Reading Part 3 Q31-35 (inline parentheses blanks) ----
    rgb142, gray142 = render_page(doc, 142)
    q_y_ranges_142 = [(31, 36.8, 41.2), (32, 44.5, 48.8), (33, 52.3, 56.6), (34, 60.1, 64.5), (35, 73.8, 76.2)]
    ov142 = []
    for qn, y0, y1 in q_y_ranges_142:
        spans = split_row_clusters(gray142, 16.0, 80.0, y0, y1, thr=175, gap_pct=0.5)
        gaps = []
        for k in range(len(spans) - 1):
            gx0 = spans[k][0] + spans[k][1]
            gx1 = spans[k + 1][0]
            if 2.2 <= (gx1 - gx0) <= 6.5:
                gaps.append((gx1 - gx0, gx0, gx1))
        _, bx0, bx1 = gaps[-1] if gaps else (4.0, 38.0, 42.5)
        box_y = round(y0 + 0.1, 2) if qn == 35 else round(y0 + 0.5, 2)
        cy = round(box_y + 1.2, 2)
        ov, ws = q_read(qn, 142, "blank_pick", {
            "infoPos": {"x": 80.0, "y": cy},
            "boxRect": {"x": round(bx0 + 0.1, 2), "y": box_y, "w": round(max(3.6, bx1 - bx0 - 0.2), 2), "h": 2.4},
            "pickChoices": ["A", "B", "C", "D", "E", "F"],
        }, ["A", "B", "C", "D", "E", "F"])
        ov142.append(ov)
        sec7_qs.append(ws)
    pg142 = {
        "pdfPage": 142, "printedPage": 130, "skill": "reading",
        "sectionBadge": "Trang 130 · Đề thi thử Đọc Phần 3 (Câu 31–35)",
        "sectionGuideVi": "Chạm vào dấu ngoặc trống (   ) trong từng câu để chọn từ A–F điền vào chỗ trống.",
        "cropY": {"top": 6.5, "bottom": 79.0},
        "questionOverlays": ov142,
    }
    pages.append(pg142)
    make_audit_png(rgb142, pg142, "mock_p130.png")

    # ---- P143 (tr.131): Reading Part 4 Q36-40 (text_zones A/B/C per option row) ----
    rgb143, gray143 = render_page(doc, 143)
    opt_y_bands = ink_bands(gray143, 22.0, 92.0, 35.0, 92.5, thr=175, min_h=1.8, merge_v=0.65)
    abc_rows = []
    for rx, ry, rw, rh in opt_y_bands:
        if ry < 35.0 or rw < 42.0:
            continue
        cols = split_row_clusters(gray143, 23.5, 92.0, ry, ry + rh, thr=175, gap_pct=2.2)
        if len(cols) >= 3:
            abc_rows.append((ry, rh, cols[-3:]))
    assert len(abc_rows) == 5, f"Expected 5 ABC rows on p143, got {len(abc_rows)}: {abc_rows}"
    ov143 = []
    for idx, (ry, rh, cols3) in enumerate(abc_rows):
        qn = 36 + idx
        zones = [{"key": k, "rect": {"x": round(cx - 0.6, 2), "y": round(ry - 0.35, 2), "w": round(cw + 1.2, 2), "h": round(rh + 0.7, 2)}} for k, (cx, cw) in zip(("A", "B", "C"), cols3)]
        ov, ws = q_read(qn, 143, "text_zones", {"infoPos": {"x": 91.5, "y": round(ry + rh / 2, 2)}, "zones": zones}, ["A", "B", "C"])
        ov143.append(ov)
        sec8_qs.append(ws)
    pg143 = {
        "pdfPage": 143, "printedPage": 131, "skill": "reading",
        "sectionBadge": "Trang 131 · Đề thi thử Đọc Phần 4 (Câu 36–40)",
        "sectionGuideVi": "Đọc đoạn văn ngắn và câu hỏi ★ rồi chạm thẳng vào phương án A, B hoặc C bên dưới.",
        "cropY": {"top": 6.5, "bottom": 94.0},
        "questionOverlays": ov143,
    }
    pages.append(pg143)
    make_audit_png(rgb143, pg143, "mock_p131.png")

    sections = [
        {"id": "hsk1-mock-l1", "partLabel": "Nghe Phần 1 (Câu 1–5)", "skill": "listening", "titleVi": "Nghe từ/cụm từ chọn ảnh đúng", "audioTrackMatch": "模拟测试", "questions": sec1_qs},
        {"id": "hsk1-mock-l2", "partLabel": "Nghe Phần 2 (Câu 6–10)", "skill": "listening", "titleVi": "Nghe câu hỏi chọn lời đáp đúng", "audioTrackMatch": "模拟测试", "questions": sec2_qs},
        {"id": "hsk1-mock-l3", "partLabel": "Nghe Phần 3 (Câu 11–15)", "skill": "listening", "titleVi": "Nghe hội thoại ghép tranh A–F", "audioTrackMatch": "模拟测试", "questions": sec3_qs},
        {"id": "hsk1-mock-l4", "partLabel": "Nghe Phần 4 (Câu 16–20)", "skill": "listening", "titleVi": "Nghe đoạn ngắn chọn đáp án", "audioTrackMatch": "模拟测试", "questions": sec4_qs},
        {"id": "hsk1-mock-r1", "partLabel": "Đọc Phần 1 (Câu 21–25)", "skill": "reading", "titleVi": "Đọc câu ghép ảnh A–F", "questions": sec5_qs},
        {"id": "hsk1-mock-r2", "partLabel": "Đọc Phần 2 (Câu 26–30)", "skill": "reading", "titleVi": "Đọc hỏi đáp ghép đôi A–F", "questions": sec6_qs},
        {"id": "hsk1-mock-r3", "partLabel": "Đọc Phần 3 (Câu 31–35)", "skill": "reading", "titleVi": "Chọn từ A–F điền vào ngoặc trống", "questions": sec7_qs},
        {"id": "hsk1-mock-r4", "partLabel": "Đọc Phần 4 (Câu 36–40)", "skill": "reading", "titleVi": "Đọc hiểu chọn A/B/C", "questions": sec8_qs},
    ]

    bundle = {
        "key": f"mock:{HSK1_CID}:15",
        "courseId": HSK1_CID,
        "lessonNum": 15,
        "overlay": {
            "key": f"mock:{HSK1_CID}:15",
            "courseId": HSK1_CID,
            "lessonNum": 15,
            "documentMode": "sbt",
            "titleVi": "Đề thi thử cuối khóa HSK 1 (3.0) — 40 câu",
            "pages": pages,
        },
        "worksheet": {
            "key": f"mock:{HSK1_CID}:15",
            "courseId": HSK1_CID,
            "lessonNum": 15,
            "titleZh": "HSK（一级）模拟试卷",
            "titleVi": "Đề thi thử cuối khóa HSK 1 (3.0) — 40 câu",
            "subtitleVi": "20 câu Nghe + 20 câu Đọc · Chấm điểm ngay & đối chiếu đáp án chuẩn",
            "sections": sections,
        },
    }

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, indent=2)
    print(f"[HSK1 MOCK] Saved {OUT_PATH} -> {len(pages)} pages, {sum(len(s['questions']) for s in sections)} Q, {sum(len(p.get('lineCues',[])) for p in pages)} lineCues")


if __name__ == "__main__":
    main()
