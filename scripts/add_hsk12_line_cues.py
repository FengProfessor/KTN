import glob
import json
import os
import cv2
import fitz
import numpy as np

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
BUNDLES_DIR = os.path.join(
    ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons"
)
HSK1_PDF_PATH = os.path.join(ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf")


def pct(v: float, total: int) -> float:
    return round(float(v) / float(total) * 100.0, 2)


def detect_drill_rows(gray: np.ndarray, y_min_p: float, y_max_p: float, min_content_y_p: float):
    H, W = gray.shape
    x0, x1 = int(W * 0.15), int(W * 0.88)
    y0 = max(0, int(H * y_min_p / 100.0))
    y1 = min(H, int(H * y_max_p / 100.0))
    if y1 <= y0 + 10:
        return []
    roi = gray[y0:y1, x0:x1] < 180
    prof = roi.sum(axis=1)
    rows = []
    ins, st = False, 0
    for idx, c in enumerate(prof):
        if c >= 5 and not ins:
            ins, st = True, idx
        elif c < 5 and ins:
            if idx - st >= 8:
                ry0 = round(float(y0 + st) / H * 100.0, 2)
                ry1 = round(float(y0 + idx) / H * 100.0, 2)
                if ry0 > min_content_y_p and (ry1 - ry0) >= 0.7:
                    sub = roi[st:idx, :]
                    cols = np.where(sub.sum(axis=0) >= 2)[0]
                    if len(cols) > 0:
                        rx0 = max(14.5, round(float(x0 + int(cols[0])) / W * 100.0 - 0.5, 2))
                        rx1 = min(89.0, round(float(x0 + int(cols[-1])) / W * 100.0 + 0.6, 2))
                        if rx1 - rx0 >= 8.0:
                            rows.append({
                                "x": rx0,
                                "y": round(max(1.5, ry0 - 0.25), 2),
                                "w": round(rx1 - rx0, 2),
                                "h": round(min(4.8, (ry1 - ry0) + 0.5), 2),
                            })
            ins = False
    if ins and len(prof) - st >= 8:
        ry0 = round(float(y0 + st) / H * 100.0, 2)
        ry1 = round(float(y0 + len(prof)) / H * 100.0, 2)
        if ry0 > min_content_y_p and (ry1 - ry0) >= 0.7:
            sub = roi[st:, :]
            cols = np.where(sub.sum(axis=0) >= 2)[0]
            if len(cols) > 0:
                rx0 = max(14.5, round(float(x0 + int(cols[0])) / W * 100.0 - 0.5, 2))
                rx1 = min(89.0, round(float(x0 + int(cols[-1])) / W * 100.0 + 0.6, 2))
                if rx1 - rx0 >= 8.0:
                    rows.append({
                        "x": rx0,
                        "y": round(max(1.5, ry0 - 0.25), 2),
                        "w": round(rx1 - rx0, 2),
                        "h": round(min(4.8, (ry1 - ry0) + 0.5), 2),
                    })
    # Merge vertical fragments within 0.6% (e.g., pinyin above syllable)
    merged = []
    for rc in rows:
        if merged and (rc["y"] - (merged[-1]["y"] + merged[-1]["h"])) < 0.65:
            prev = merged[-1]
            nx0 = min(prev["x"], rc["x"])
            nx1 = max(prev["x"] + prev["w"], rc["x"] + rc["w"])
            ny0 = min(prev["y"], rc["y"])
            ny1 = max(prev["y"] + prev["h"], rc["y"] + rc["h"])
            prev["x"] = nx0
            prev["y"] = ny0
            prev["w"] = round(nx1 - nx0, 2)
            prev["h"] = round(min(6.0, ny1 - ny0), 2)
        else:
            merged.append(rc)
    return merged


def clamp_rect(rc: dict) -> dict:
    x = max(0.5, min(98.0, round(float(rc["x"]), 2)))
    y = max(0.5, min(98.0, round(float(rc["y"]), 2)))
    w = max(1.0, min(99.5 - x, round(float(rc["w"]), 2)))
    h = max(1.0, min(99.5 - y, round(float(rc["h"]), 2)))
    return {"x": x, "y": y, "w": w, "h": h}


def main():
    hsk1_doc = fitz.open(HSK1_PDF_PATH)
    gray_cache = {}

    def get_hsk1_gray(pdf_page: int) -> np.ndarray:
        if pdf_page not in gray_cache:
            pix = hsk1_doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
            rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
            gray_cache[pdf_page] = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        return gray_cache[pdf_page]

    files = sorted(
        glob.glob(os.path.join(BUNDLES_DIR, "hsk1-l*.json"))
        + glob.glob(os.path.join(BUNDLES_DIR, "hsk2-l*.json"))
    )
    assert len(files) == 30, f"Expected 30 HSK 1-2 files, found {len(files)}"

    total_cues = 0
    for fp in files:
        fname = os.path.basename(fp)
        data = json.load(open(fp, encoding="utf-8"))
        qmap = {
            q["id"]: q
            for sec in data.get("worksheet", {}).get("sections", [])
            for q in sec.get("questions", [])
        }
        is_hsk1_l04 = fname == "hsk1-l04.json"

        file_cues = 0
        for pg in data.get("overlay", {}).get("pages", []):
            # Keep hand-verified HSK 1 Bài 4 tr.15 7 lineCues intact
            if is_hsk1_l04 and pg.get("printedPage") == 15 and pg.get("lineCues"):
                file_cues += len(pg["lineCues"])
                continue

            cues = []

            # 1. Per-question listening row underlines
            for ov in pg.get("questionOverlays", []):
                q = qmap.get(ov.get("questionId"))
                if not q:
                    continue
                sl = q.get("audioSlice")
                if not sl or not sl.get("trackMatch"):
                    continue
                t0 = float(sl.get("startSec", 0.0))
                t1 = float(sl.get("endSec", 0.0))
                if t1 <= t0:
                    continue

                rect = None
                if ov.get("zones"):
                    zs = ov["zones"]
                    x0 = max(12.0, min(z["rect"]["x"] for z in zs) - 0.5)
                    x1 = min(89.5, max(z["rect"]["x"] + z["rect"]["w"] for z in zs) + 0.5)
                    y0 = max(2.0, min(z["rect"]["y"] for z in zs) - 0.25)
                    y1 = min(98.0, max(z["rect"]["y"] + z["rect"]["h"] for z in zs) + 0.35)
                    rect = clamp_rect({"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0})
                elif ov.get("boxRect"):
                    bx = ov["boxRect"]
                    x0 = max(13.0, (ov["playPos"]["x"] + 3.5) if ov.get("playPos") else 14.0)
                    x1 = min(bx["x"] - 1.2, (ov["infoPos"]["x"] - 3.5) if ov.get("infoPos") else 84.0)
                    if x1 <= x0 + 8.0:
                        x1 = min(84.0, bx["x"] + bx["w"])
                        x0 = max(13.0, x1 - 48.0)
                    y0 = max(2.0, bx["y"] - 0.35)
                    h_val = max(2.2, bx["h"] + 0.7)
                    rect = clamp_rect({"x": x0, "y": y0, "w": x1 - x0, "h": h_val})

                if not rect:
                    continue

                text_zh = (q.get("transcriptZh") or q.get("promptZh") or f"第{q['num']}题").strip()
                pinyin = (q.get("transcriptPinyin") or q.get("promptPinyin") or "").strip()
                text_vi = (
                    q.get("transcriptVi") or q.get("promptVi") or q.get("explanationVi") or ""
                ).strip()
                cues.append({
                    "id": f"{q['id']}-line",
                    "trackMatch": sl["trackMatch"],
                    "startSec": round(t0, 2),
                    "endSec": round(t1, 2),
                    "rect": rect,
                    "speaker": f"Câu {q['num']}",
                    "textZh": text_zh,
                    **({"pinyin": pinyin} if pinyin else {}),
                    "textVi": text_vi,
                    "style": "underline",
                })

            # 2. 听读练 practice drill rows (HSK 1 L01-07)
            ppins = sorted(
                [p for p in pg.get("practicePins", []) if p.get("playPos")],
                key=lambda p: p["playPos"]["y"],
            )
            if ppins and fname.startswith("hsk1-"):
                gray = get_hsk1_gray(int(pg["pdfPage"]))
                crop_bot = float((pg.get("cropY") or {}).get("bottom") or 91.5)
                for p_idx, pin in enumerate(ppins):
                    t0 = pin.get("startSec")
                    t1 = pin.get("endSec")
                    if t0 is None:
                        continue
                    t0 = float(t0)
                    if t1 is None:
                        next_t = ppins[p_idx + 1].get("startSec") if p_idx + 1 < len(ppins) else None
                        t1 = float(next_t) - 1.0 if next_t and float(next_t) > t0 + 2.0 else t0 + 25.0
                    else:
                        t1 = float(t1)
                    if t1 <= t0 + 0.2:
                        continue

                    band_y0 = max(1.0, float(pin["playPos"]["y"]) - 1.0)
                    band_y1 = (
                        float(ppins[p_idx + 1]["playPos"]["y"]) - 1.5
                        if p_idx + 1 < len(ppins)
                        else min(96.0, crop_bot - 1.0)
                    )
                    drill_rows = detect_drill_rows(
                        gray, band_y0, band_y1, float(pin["playPos"]["y"]) + 4.8
                    )
                    if not drill_rows:
                        h_band = max(2.2, band_y1 - (band_y0 + 1.5))
                        drill_rows = [
                            clamp_rect({"x": 16.0, "y": band_y0 + 1.2, "w": 71.0, "h": h_band})
                        ]
                    n_rows = len(drill_rows)
                    span = t1 - t0
                    for r_idx, rc in enumerate(drill_rows):
                        rs = round(t0 + span * (r_idx / n_rows), 2)
                        re_t = round(t0 + span * ((r_idx + 1) / n_rows), 2)
                        if r_idx < n_rows - 1:
                            re_t = max(rs + 0.15, round(re_t - 0.05, 2))
                        else:
                            re_t = round(t1, 2)
                        num_lbl = (pin.get("numLabel") or f"Mục {p_idx+1}").strip()
                        zh_lbl = (pin.get("titleZh") or num_lbl).strip()
                        vi_lbl = (pin.get("guideVi") or pin.get("titleVi") or "").strip()
                        cues.append({
                            "id": f"{pin['id']}-r{r_idx+1}",
                            "trackMatch": pin["trackMatch"],
                            "startSec": rs,
                            "endSec": re_t,
                            "rect": clamp_rect(rc),
                            "speaker": f"{num_lbl} · Hàng {r_idx+1}/{n_rows}" if n_rows > 1 else num_lbl,
                            "textZh": zh_lbl,
                            "textVi": vi_lbl,
                            "style": "underline",
                        })

            if cues:
                cues.sort(key=lambda c: (c["trackMatch"], c["startSec"]))
                pg["lineCues"] = cues
                file_cues += len(cues)

        with open(fp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        total_cues += file_cues
        print(f"Updated {fname}: {file_cues} lineCues")

    print(f"DONE all 30 HSK 1-2 lessons: total {total_cues} lineCues")


if __name__ == "__main__":
    main()
