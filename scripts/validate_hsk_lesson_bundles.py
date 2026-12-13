import argparse
import json
import os
import re
import sys

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
BUNDLES_DIR = os.path.join(
    ROOT,
    "apps",
    "ktn-web-v2",
    "src",
    "features",
    "learning",
    "data",
    "hsk-lessons",
)
SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"
MEASURED_OVERLAYS_PATH = os.path.join(SCRATCH_DIR, "measured_overlays_all.json")
AUDIO_REPORT_PATH = os.path.join(SCRATCH_DIR, "audio_audit_all_report.json")
HSK1_PDF_PATH = os.path.join(ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf")
HSK2_PDF_PATH = os.path.join(ROOT, "assets", "hsk2", "docs", "HSK2_SBT.pdf")
HSK3_SBT_PDF_PATH = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SBT.pdf")
HSK3_SGK_PDF_PATH = os.path.join(ROOT, "assets", "hsk3", "docs", "HSK3_SGK.pdf")

HSK1_CID = "6adadba969897b0002482ca5"
HSK2_CID = "6af2d9719a8b000002ad4bc0"
HSK3_CID = "6b1817bc5c4bbe2a8257d2ef"

VALID_QUESTION_TYPES = {
    "listen_image_mcq",
    "listen_mcq",
    "listen_image_match",
    "read_image_match",
    "read_sentence_match",
    "read_fill_blank",
    "read_passage_mcq",
    "write_radical_combine",
    "write_pinyin_hanzi",
}

VALID_OVERLAY_KINDS = {
    "image_zones",
    "text_zones",
    "square_box",
    "blank_pick",
    "blank_input",
}

BANNED_JARGON_RE = re.compile(r"\b(SLA|CSV|KPI|API|PDF\.js|CDN|Supabase|Range)\b")
PLACEHOLDER_RE = re.compile(r"\b(TODO|TBD|Lorem|lorem)\b|Đang cập nhật", re.IGNORECASE)
SPOILER_CUE_RE = re.compile(r"Đáp án đúng là|Băng đọc âm tiết:|Đáp án chuẩn:|→\s*[A-F]\.", re.IGNORECASE)
SPOILER_HINT_RE = re.compile(r"Đáp án cần gõ là", re.IGNORECASE)


def check_pct(val, label: str, errs: list[str]):
    if not isinstance(val, (int, float)) or not (0.0 <= float(val) <= 100.0):
        errs.append(f"{label} out of [0, 100]: {val!r}")


def check_point(pt, label: str, errs: list[str]):
    if not isinstance(pt, dict):
        errs.append(f"{label} is not an object")
        return
    check_pct(pt.get("x"), f"{label}.x", errs)
    check_pct(pt.get("y"), f"{label}.y", errs)


def check_rect(rc, label: str, errs: list[str]):
    if not isinstance(rc, dict):
        errs.append(f"{label} is not an object")
        return
    check_pct(rc.get("x"), f"{label}.x", errs)
    check_pct(rc.get("y"), f"{label}.y", errs)
    check_pct(rc.get("w"), f"{label}.w", errs)
    check_pct(rc.get("h"), f"{label}.h", errs)
    x = rc.get("x")
    y = rc.get("y")
    w = rc.get("w")
    h = rc.get("h")
    if all(isinstance(v, (int, float)) for v in (x, y, w, h)):
        if float(w) <= 0 or float(h) <= 0:
            errs.append(f"{label} has non-positive w/h: w={w}, h={h}")
        if float(x) + float(w) > 100.5 or float(y) + float(h) > 100.5:
            errs.append(f"{label} exceeds page bounds: {rc}")


def close_num(a, b, tol: float = 0.05) -> bool:
    return isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(float(a) - float(b)) <= tol


def collect_strings(obj, path: str = ""):
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            yield from collect_strings(item, f"{path}[{i}]")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            # Skip asset URLs or IDs when scanning prose jargon
            if k in {"imageUrl", "key", "id", "courseId", "questionId", "trackMatch"}:
                continue
            yield from collect_strings(v, f"{path}.{k}" if path else k)


def validate_page_crop_and_inline(op: dict, p_idx: int, errs: list[str]):
    ia = op.get("inlineAction")
    if ia is not None and ia not in ("photo_writing", "voice_reading"):
        errs.append(f"Page[{p_idx}] invalid inlineAction: {ia!r}")
    cy = op.get("cropY")
    if cy is None:
        return
    top = cy.get("top")
    bot = cy.get("bottom")
    if not isinstance(top, (int, float)) or not isinstance(bot, (int, float)):
        errs.append(f"Page[{p_idx}] cropY top/bottom invalid: {cy}")
        return
    if not (0.0 <= float(top) < float(bot) <= 100.0) or (float(bot) - float(top)) < 15.0:
        errs.append(f"Page[{p_idx}] cropY range invalid: {cy}")
        return

    def inside_y(y_val: float, label: str):
        if y_val < float(top) + 0.5 or y_val > float(bot) - 0.5:
            errs.append(f"Page[{p_idx}] {label} y={y_val} outside cropY=[{top}, {bot}]")

    sec_pins = op.get("sectionAudioPins", [])
    for sp in sec_pins:
        inside_y(sp["pos"]["y"], f"sp.{sp.get('id')}")
    for i in range(len(sec_pins)):
        for j in range(i + 1, len(sec_pins)):
            p1, p2 = sec_pins[i], sec_pins[j]
            dx = abs(float(p1["pos"]["x"]) - float(p2["pos"]["x"]))
            dy = abs(float(p1["pos"]["y"]) - float(p2["pos"]["y"]))
            if dx < 25.0 and dy < 4.5:
                errs.append(
                    f"Page[{p_idx}] sectionAudioPins {p1.get('id')} and {p2.get('id')} too close "
                    f"(dx={dx:.1f}%, dy={dy:.1f}%)"
                )
    for pp in op.get("practicePins", []):
        inside_y(pp["playPos"]["y"], f"pp.{pp.get('id')}.play")
        inside_y(pp["infoPos"]["y"], f"pp.{pp.get('id')}.info")
    for q in op.get("questionOverlays", []):
        okind = q.get("kind")
        if okind not in VALID_OVERLAY_KINDS:
            errs.append(f"Page[{p_idx}] q.{q.get('questionId')} invalid overlay kind: {okind!r}")
        if q.get("playPos"):
            inside_y(q["playPos"]["y"], f"q.{q.get('questionId')}.play")
        if q.get("infoPos"):
            inside_y(q["infoPos"]["y"], f"q.{q.get('questionId')}.info")
        if q.get("boxRect"):
            br = q["boxRect"]
            if br["y"] < float(top) or br["y"] + br["h"] > float(bot):
                errs.append(f"Page[{p_idx}] q.{q.get('questionId')}.boxRect outside cropY=[{top}, {bot}]")
        for z in q.get("zones", []):
            zr = z["rect"]
            if zr["y"] < float(top) or zr["y"] + zr["h"] > float(bot):
                errs.append(f"Page[{p_idx}] q.{q.get('questionId')}.zone[{z.get('key')}] outside cropY=[{top}, {bot}]")
    for ci, cue in enumerate(op.get("lineCues", [])):
        cr = cue.get("rect")
        check_rect(cr, f"p{p_idx}.lineCue[{ci}].rect", errs)
        st = cue.get("startSec")
        en = cue.get("endSec")
        if not isinstance(st, (int, float)) or float(st) < 0.0:
            errs.append(f"Page[{p_idx}] lineCue[{ci}] invalid startSec={st}")
        elif not isinstance(en, (int, float)) or float(st) >= float(en):
            errs.append(f"Page[{p_idx}] lineCue[{ci}] startSec >= endSec: {st}..{en}")
        if not isinstance(cue.get("trackMatch"), str) or not cue["trackMatch"].strip():
            errs.append(f"Page[{p_idx}] lineCue[{ci}] missing trackMatch")
        if not isinstance(cue.get("textZh"), str) or not cue["textZh"].strip():
            errs.append(f"Page[{p_idx}] lineCue[{ci}] missing textZh")
        for ckey in ("textVi", "textZh"):
            cval = str(cue.get(ckey) or "")
            if SPOILER_CUE_RE.search(cval):
                errs.append(f"Page[{p_idx}] lineCue[{ci}].{ckey} contains answer spoiler: {cval!r}")
        if isinstance(cr, dict) and isinstance(cr.get("y"), (int, float)) and isinstance(cr.get("h"), (int, float)):
            if cr["y"] < float(top) - 2.0 or cr["y"] + cr["h"] > float(bot) + 2.0:
                errs.append(f"Page[{p_idx}] lineCue[{ci}] y=[{cr['y']}, {cr['y']+cr['h']}] outside cropY=[{top}, {bot}]")


def check_page_ink_overlaps(doc, op: dict, lkey: str, errs: list[str]):
    import numpy as np
    pn = op["pdfPage"]
    pix = doc[pn - 1].get_pixmap(matrix=fitz_module.Matrix(1.5, 1.5), alpha=False)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    H, W = img.shape[:2]

    def ratio(x1p, y1p, x2p, y2p, thr=220):
        x1, x2 = max(0, int(W * x1p / 100.0)), min(W, int(W * x2p / 100.0))
        y1, y2 = max(0, int(H * y1p / 100.0)), min(H, int(H * y2p / 100.0))
        if x2 <= x1 or y2 <= y1:
            return 0.0
        return float(np.mean(np.min(img[y1:y2, x1:x2], axis=2) < thr)) * 100.0

    # SGK tan header strip is ~(248,225,194) so real ink/orange strokes use thr=185
    pin_thr = 185 if lkey.startswith("hsk3-sgk-") else 220
    for sp in op.get("sectionAudioPins", []):
        x, y = sp["pos"]["x"], sp["pos"]["y"]
        if sp.get("align") == "center":
            r = ratio(x - 7.0, y - 1.5, x + 7.0, y + 1.5, thr=pin_thr)
        else:
            r = ratio(x, y - 1.5, x + 14.0, y + 1.5, thr=pin_thr)
        if r > 3.0:
            errs.append(f"{lkey} tr.{op['printedPage']} sectionAudioPin {sp['id']} ink overlap {r:.1f}% > 3.0%")
    for pp in op.get("practicePins", []):
        px, py = pp["playPos"]["x"], pp["playPos"]["y"]
        ix, iy = pp["infoPos"]["x"], pp["infoPos"]["y"]
        rp = ratio(px - 1.8, py - 1.3, px + 1.8, py + 1.3)
        ri = ratio(ix - 1.8, iy - 1.2, ix + 1.8, iy + 1.2)
        if rp > 3.0 or ri > 3.0:
            errs.append(f"{lkey} tr.{op['printedPage']} practicePin {pp['id']} ink overlap play={rp:.1f}% info={ri:.1f}%")
    for q in op.get("questionOverlays", []):
        okind = q.get("kind")
        if okind not in VALID_OVERLAY_KINDS:
            errs.append(f"Page[{p_idx}] q.{q.get('questionId')} invalid overlay kind: {okind!r}")
        if q.get("playPos"):
            ap = q["playPos"]
            ra = ratio(ap["x"] - 2.3, ap["y"] - 1.4, ap["x"] + 2.3, ap["y"] + 1.4)
            if ra > 2.5:
                errs.append(f"{lkey} tr.{op['printedPage']} qPlayPos {q['questionId']} ink overlap {ra:.1f}% > 2.5%")
        if q.get("infoPos"):
            ip = q["infoPos"]
            ri = ratio(ip["x"] - 2.3, ip["y"] - 1.4, ip["x"] + 2.3, ip["y"] + 1.4)
            if ri > 2.5:
                errs.append(f"{lkey} tr.{op['printedPage']} qInfoPos {q['questionId']} ink overlap {ri:.1f}% > 2.5%")


def validate_bundle(path: str, measured_all: dict, audio_all: dict, pdf_docs=None) -> list[str]:
    errs: list[str] = []
    fname = os.path.basename(path)
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as exc:
        return [f"Invalid UTF-8 JSON ({fname}): {exc}"]

    if not isinstance(data, dict):
        return [f"Root is not an object ({fname})"]

    for req in ("key", "courseId", "lessonNum", "overlay", "worksheet"):
        if req not in data:
            errs.append(f"Missing root field '{req}'")
    if errs:
        return errs

    cid = data["courseId"]
    lnum = data["lessonNum"]
    is_sgk = fname.startswith("hsk3-sgk-")
    is_mock = fname.endswith("-mock.json")
    if cid not in (HSK1_CID, HSK2_CID, HSK3_CID):
        errs.append(f"Unknown courseId: {cid!r}")
    max_l = 18 if cid == HSK3_CID else 15
    if not isinstance(lnum, int) or not (1 <= lnum <= max_l):
        errs.append(f"Invalid lessonNum: {lnum!r}")
    expected_key = f"mock:{cid}:{lnum}" if is_mock else f"sgk:{cid}:{lnum}" if is_sgk else f"{cid}:{lnum}"
    if data["key"] != expected_key:
        errs.append(f"key {data['key']!r} != expected {expected_key!r}")

    if is_mock:
        prefix = "hsk1" if cid == HSK1_CID else "hsk2" if cid == HSK2_CID else "hsk3"
        lkey = f"{prefix}-mock"
    elif cid == HSK3_CID:
        lkey = f"hsk3-sgk-l{int(lnum):02d}" if is_sgk else f"hsk3-l{int(lnum):02d}"
    else:
        prefix = "hsk1" if cid == HSK1_CID else "hsk2"
        lkey = f"{prefix}-l{int(lnum):02d}"
    if fname != f"{lkey}.json":
        errs.append(f"Filename {fname!r} != expected '{lkey}.json'")

    ov = data["overlay"]
    ws = data["worksheet"]
    if not isinstance(ov, dict) or not isinstance(ws, dict):
        return errs + ["overlay/worksheet must be objects"]

    if ov.get("courseId") != cid or ov.get("lessonNum") != lnum:
        errs.append("overlay.courseId/lessonNum mismatch")
    if ws.get("courseId") != cid or ws.get("lessonNum") != lnum or ws.get("key") != expected_key:
        errs.append("worksheet.key/courseId/lessonNum mismatch")

    if is_mock:
        ov_pages = ov.get("pages", [])
        expected_pages = 13 if lkey in ("hsk2-mock", "hsk3-mock") else 9
        if len(ov_pages) != expected_pages:
            errs.append(f"{lkey} expected {expected_pages} pages, got {len(ov_pages)}")
        overlay_qids = []
        tot_cues = 0
        mock_pdf_idx = 2 if lkey == "hsk3-mock" else (1 if lkey == "hsk2-mock" else 0)
        for idx, op in enumerate(ov_pages):
            validate_page_crop_and_inline(op, idx, errs)
            if pdf_docs:
                check_page_ink_overlaps(pdf_docs[mock_pdf_idx], op, lkey, errs)
            tot_cues += len(op.get("lineCues", []))
            for sp in op.get("sectionAudioPins", []):
                check_point(sp.get("pos"), f"p{idx}.pin.{sp.get('id')}.pos", errs)
            for q in op.get("questionOverlays", []):
                overlay_qids.append(q.get("questionId"))
                if q.get("playPos"):
                    check_point(q["playPos"], f"p{idx}.q.{q.get('questionId')}.playPos", errs)
                if q.get("infoPos"):
                    check_point(q["infoPos"], f"p{idx}.q.{q.get('questionId')}.infoPos", errs)
                if q.get("boxRect"):
                    check_rect(q["boxRect"], f"p{idx}.q.{q.get('questionId')}.boxRect", errs)
                for zi, z in enumerate(q.get("zones", [])):
                    check_rect(z.get("rect"), f"p{idx}.q.{q.get('questionId')}.zone[{zi}]", errs)
        min_cues = 30 if lkey == "hsk3-mock" else (25 if lkey == "hsk2-mock" else 20)
        if tot_cues < min_cues:
            errs.append(f"{lkey} expected >={min_cues} listening lineCues, got {tot_cues}")
        ws_questions = {}
        seen_qnums = {}
        for sidx, sec in enumerate(ws.get("sections", [])):
            for qidx, q in enumerate(sec.get("questions", [])):
                qnum_key = str(q.get("num", "")).strip()
                if qnum_key:
                    if qnum_key in seen_qnums:
                        errs.append(f"Duplicate question num {qnum_key!r}: {seen_qnums[qnum_key]} vs {q.get('id')}")
                    else:
                        seen_qnums[qnum_key] = q.get("id")
                qid = q.get("id")
                if qid:
                    ws_questions[qid] = q
                acc = q.get("acceptedAnswers")
                if not isinstance(acc, list) or len(acc) == 0:
                    errs.append(f"{qid} empty acceptedAnswers")
                for rf in ("hintVi", "explanationVi"):
                    if not isinstance(q.get(rf), str) or not q[rf].strip():
                        errs.append(f"{qid} missing {rf}")
                if SPOILER_HINT_RE.search(str(q.get("hintVi") or "")):
                    errs.append(f"{qid} hintVi leaks answer: {q.get('hintVi')!r}")
                if q.get("type") == "write_pinyin_hanzi":
                    hv = str(q.get("hintVi") or "")
                    for ans in q.get("acceptedAnswers") or []:
                        a = str(ans).strip()
                        if len(a) == 1 and "\u4e00" <= a <= "\u9fff" and a in hv:
                            errs.append(f"{qid} hintVi contains answer Hanzi {a!r}: {hv!r}")
                if str(q.get("type")).startswith("listen_"):
                    asl = q.get("audioSlice")
                    if not isinstance(asl, dict) or asl.get("startSec", -1) >= asl.get("endSec", -1):
                        errs.append(f"{qid} invalid listening audioSlice: {asl}")
        expected_qs = 70 if lkey == "hsk3-mock" else (60 if lkey == "hsk2-mock" else 40)
        if len(ws_questions) != expected_qs or set(overlay_qids) != set(ws_questions.keys()):
            errs.append(f"{lkey} 1:1 {expected_qs} question mismatch: ws={len(ws_questions)}, ov={len(overlay_qids)}")
        for spath, sval in collect_strings(data):
            if sval.strip() in {"...", "…"}:
                errs.append(f"Placeholder ellipsis at {spath}: {sval!r}")
            m_j = BANNED_JARGON_RE.search(sval)
            if m_j:
                errs.append(f"Banned jargon {m_j.group(1)!r} at {spath}: {sval!r}")
            m_p = PLACEHOLDER_RE.search(sval)
            if m_p:
                errs.append(f"Placeholder text {m_p.group(0)!r} at {spath}: {sval!r}")
        return errs

    if cid == HSK3_CID:
        ov_pages = ov.get("pages", [])
        if is_sgk:
            if ov.get("documentMode") != "sgk":
                errs.append("HSK 3 SGK missing overlay.documentMode == 'sgk'")
            expected_tracks = {f"{int(lnum):02d}-{t}.mp3" for t in range(1, 9)}
            pin_tracks = set()
            cue_tracks = set()
            for idx, op in enumerate(ov_pages):
                validate_page_crop_and_inline(op, idx, errs)
                if pdf_docs and len(pdf_docs) > 3:
                    check_page_ink_overlaps(pdf_docs[3], op, lkey, errs)
                for sp in op.get("sectionAudioPins", []):
                    check_point(sp.get("pos"), f"p{idx}.pin.{sp.get('id')}.pos", errs)
                    if sp.get("trackMatch"):
                        pin_tracks.add(sp["trackMatch"])
                for cue in op.get("lineCues", []):
                    if cue.get("trackMatch"):
                        cue_tracks.add(cue["trackMatch"])
            miss_pin = sorted(expected_tracks - pin_tracks)
            miss_cue = sorted(expected_tracks - cue_tracks)
            if miss_pin:
                errs.append(f"{lkey} missing sectionAudioPins tracks: {miss_pin}")
            if miss_cue:
                errs.append(f"{lkey} missing lineCues tracks: {miss_cue}")
        else:
            if len(ov_pages) != 9:
                errs.append(f"{lkey} expected 9 SBT pages, got {len(ov_pages)}")
            overlay_qids = []
            tot_cues = 0
            for idx, op in enumerate(ov_pages):
                validate_page_crop_and_inline(op, idx, errs)
                if pdf_docs and len(pdf_docs) > 2:
                    check_page_ink_overlaps(pdf_docs[2], op, lkey, errs)
                tot_cues += len(op.get("lineCues", []))
                for sp in op.get("sectionAudioPins", []):
                    check_point(sp.get("pos"), f"p{idx}.pin.{sp.get('id')}.pos", errs)
                for q in op.get("questionOverlays", []):
                    overlay_qids.append(q.get("questionId"))
                    if q.get("playPos"):
                        check_point(q["playPos"], f"p{idx}.q.{q.get('questionId')}.playPos", errs)
                    if q.get("infoPos"):
                        check_point(q["infoPos"], f"p{idx}.q.{q.get('questionId')}.infoPos", errs)
                    if q.get("boxRect"):
                        check_rect(q["boxRect"], f"p{idx}.q.{q.get('questionId')}.boxRect", errs)
                    for zi, z in enumerate(q.get("zones", [])):
                        check_rect(z.get("rect"), f"p{idx}.q.{q.get('questionId')}.zone[{zi}]", errs)
            if tot_cues == 0:
                errs.append(f"{lkey} missing lineCues on listening pages")
            ws_questions = {}
            seen_qnums = {}
            listen_slices = 0
            for sidx, sec in enumerate(ws.get("sections", [])):
                for qidx, q in enumerate(sec.get("questions", [])):
                    qnum_key = str(q.get("num", "")).strip()
                    if qnum_key:
                        if qnum_key in seen_qnums:
                            errs.append(f"Duplicate question num {qnum_key!r}: {seen_qnums[qnum_key]} vs {q.get('id')}")
                        else:
                            seen_qnums[qnum_key] = q.get("id")
                    qid = q.get("id")
                    if not qid:
                        errs.append(f"ws.sec[{sidx}].q[{qidx}] missing id")
                        continue
                    ws_questions[qid] = q
                    if q.get("type") not in VALID_QUESTION_TYPES:
                        errs.append(f"{qid} invalid type: {q.get('type')!r}")
                    acc = q.get("acceptedAnswers")
                    if not isinstance(acc, list) or len(acc) == 0:
                        errs.append(f"{qid} empty acceptedAnswers")
                    for rf in ("hintVi", "explanationVi"):
                        if not isinstance(q.get(rf), str) or not q[rf].strip():
                            errs.append(f"{qid} missing {rf}")
                    if SPOILER_HINT_RE.search(str(q.get("hintVi") or "")):
                        errs.append(f"{qid} hintVi leaks answer: {q.get('hintVi')!r}")
                    if q.get("type") == "write_pinyin_hanzi":
                        hv = str(q.get("hintVi") or "")
                        for ans in q.get("acceptedAnswers") or []:
                            a = str(ans).strip()
                            if len(a) == 1 and "\u4e00" <= a <= "\u9fff" and a in hv:
                                errs.append(f"{qid} hintVi contains answer Hanzi {a!r}: {hv!r}")
                    if str(q.get("type")).startswith("listen_"):
                        asl = q.get("audioSlice")
                        if not isinstance(asl, dict) or asl.get("startSec", -1) >= asl.get("endSec", -1):
                            errs.append(f"{qid} invalid listening audioSlice: {asl}")
                        else:
                            listen_slices += 1
            if len(ws_questions) != 35 or set(overlay_qids) != set(ws_questions.keys()):
                errs.append(f"{lkey} 1:1 35 question mismatch: ws={len(ws_questions)}, ov={len(overlay_qids)}")
            if listen_slices != 10:
                errs.append(f"{lkey} expected 10 listening audioSlices, got {listen_slices}")

        for spath, sval in collect_strings(data):
            if sval.strip() in {"...", "…"}:
                errs.append(f"Placeholder ellipsis at {spath}: {sval!r}")
            m_j = BANNED_JARGON_RE.search(sval)
            if m_j:
                errs.append(f"Banned jargon {m_j.group(1)!r} at {spath}: {sval!r}")
            m_p = PLACEHOLDER_RE.search(sval)
            if m_p:
                errs.append(f"Placeholder text {m_p.group(0)!r} at {spath}: {sval!r}")
        return errs

    # Compare HSK 1-2 overlay against measured_overlays_all.json
    m_ov = measured_all.get(lkey)
    if not m_ov:
        errs.append(f"Missing measured overlay entry for {lkey}")
    else:
        ov_pages = ov.get("pages", [])
        m_pages = m_ov.get("pages", [])
        for idx, op in enumerate(ov_pages):
            validate_page_crop_and_inline(op, idx, errs)
            if pdf_docs:
                check_page_ink_overlaps(pdf_docs[0 if prefix == "hsk1" else 1], op, lkey, errs)
        m_by_pdf = {mp.get("pdfPage"): mp for mp in m_pages}
        base_pages = [op for op in ov_pages if op.get("pdfPage") in m_by_pdf]
        if len(base_pages) != len(m_pages):
            errs.append(f"overlay base pages length {len(base_pages)} != measured {len(m_pages)}")
        else:
            for idx, op in enumerate(base_pages):
                mp = m_by_pdf[op.get("pdfPage")]
                if op.get("printedPage") != mp.get("printedPage") or op.get("pdfPage") != mp.get("pdfPage"):
                    errs.append(f"Page[{idx}] printedPage/pdfPage mismatch")
                o_pins = [p for p in op.get("sectionAudioPins", []) if "-yy-" not in str(p.get("id", ""))]
                m_pins = mp.get("sectionAudioPins", [])
                if len(o_pins) != len(m_pins):
                    errs.append(f"Page[{idx}] sectionAudioPins len {len(o_pins)} != measured {len(m_pins)}")
                else:
                    for pi, (opin, mpin) in enumerate(zip(o_pins, m_pins)):
                        check_point(opin.get("pos"), f"p{idx}.pin[{pi}].pos", errs)
                        if not (
                            close_num(opin.get("pos", {}).get("x"), mpin.get("pos", {}).get("x"))
                            and close_num(opin.get("pos", {}).get("y"), mpin.get("pos", {}).get("y"))
                        ):
                            errs.append(f"Page[{idx}] pin[{pi}] pos drifted from measured")
                        if not close_num(opin.get("startSec"), mpin.get("startSec")) or (
                            (opin.get("endSec") is not None or mpin.get("endSec") is not None)
                            and not close_num(opin.get("endSec"), mpin.get("endSec"))
                        ):
                            errs.append(f"Page[{idx}] pin[{pi}] timestamps drifted from measured")

                o_pr = op.get("practicePins", [])
                m_pr = mp.get("practicePins", [])
                if len(o_pr) != len(m_pr):
                    errs.append(f"Page[{idx}] practicePins len {len(o_pr)} != measured {len(m_pr)}")
                else:
                    for ri, (opr, mpr) in enumerate(zip(o_pr, m_pr)):
                        check_point(opr.get("playPos"), f"p{idx}.practice[{ri}].playPos", errs)
                        check_point(opr.get("infoPos"), f"p{idx}.practice[{ri}].infoPos", errs)
                        if not (
                            close_num(opr.get("playPos", {}).get("x"), mpr.get("playPos", {}).get("x"))
                            and close_num(opr.get("playPos", {}).get("y"), mpr.get("playPos", {}).get("y"))
                            and close_num(opr.get("infoPos", {}).get("x"), mpr.get("infoPos", {}).get("x"))
                            and close_num(opr.get("infoPos", {}).get("y"), mpr.get("infoPos", {}).get("y"))
                        ):
                            errs.append(f"Page[{idx}] practice[{ri}] pos drifted from measured")
                        if not (
                            close_num(opr.get("startSec"), mpr.get("startSec"))
                            and close_num(opr.get("endSec"), mpr.get("endSec"))
                        ):
                            errs.append(f"Page[{idx}] practice[{ri}] timestamps drifted from measured")
                        if not isinstance(opr.get("vietsubNotes"), list) or len(opr["vietsubNotes"]) == 0:
                            errs.append(f"Page[{idx}] practice[{ri}] ({opr.get('id')}) missing vietsubNotes")

                o_qs = [q for q in op.get("questionOverlays", []) if "-yy-" not in str(q.get("questionId", ""))]
                m_qs = mp.get("questionOverlays", [])
                if len(o_qs) != len(m_qs):
                    errs.append(f"Page[{idx}] questionOverlays len {len(o_qs)} != measured {len(m_qs)}")
                else:
                    for qi, (oq, mq) in enumerate(zip(o_qs, m_qs)):
                        if oq.get("questionId") != mq.get("questionId"):
                            errs.append(f"Page[{idx}] q[{qi}] id {oq.get('questionId')} != {mq.get('questionId')}")
                        if oq.get("kind") != mq.get("kind"):
                            errs.append(f"Page[{idx}] q[{qi}] kind mismatch")
                        if oq.get("playPos"):
                            check_point(oq["playPos"], f"p{idx}.q[{qi}].playPos", errs)
                            if mq.get("playPos") and not (
                                close_num(oq["playPos"].get("x"), mq["playPos"].get("x"))
                                and close_num(oq["playPos"].get("y"), mq["playPos"].get("y"))
                            ):
                                errs.append(f"Page[{idx}] q[{qi}] playPos drifted")
                        if oq.get("infoPos"):
                            check_point(oq["infoPos"], f"p{idx}.q[{qi}].infoPos", errs)
                            if mq.get("infoPos") and not (
                                close_num(oq["infoPos"].get("x"), mq["infoPos"].get("x"))
                                and close_num(oq["infoPos"].get("y"), mq["infoPos"].get("y"))
                            ):
                                errs.append(f"Page[{idx}] q[{qi}] infoPos drifted")
                        if oq.get("boxRect"):
                            check_rect(oq["boxRect"], f"p{idx}.q[{qi}].boxRect", errs)
                            for k in ("x", "y", "w", "h"):
                                if not close_num(oq["boxRect"].get(k), mq.get("boxRect", {}).get(k)):
                                    errs.append(f"Page[{idx}] q[{qi}] boxRect.{k} drifted")
                        if oq.get("zones"):
                            mzs = mq.get("zones", [])
                            if len(oq["zones"]) != len(mzs):
                                errs.append(f"Page[{idx}] q[{qi}] zones len mismatch")
                            else:
                                for zi, (oz, mz) in enumerate(zip(oq["zones"], mzs)):
                                    check_rect(oz.get("rect"), f"p{idx}.q[{qi}].zone[{zi}]", errs)
                                    for k in ("x", "y", "w", "h"):
                                        if not close_num(oz.get("rect", {}).get(k), mz.get("rect", {}).get(k)):
                                            errs.append(f"Page[{idx}] q[{qi}] zone[{zi}].{k} drifted")

    # Audio report cross-check
    aud_slices = audio_all.get("lessons", {}).get(lkey, [])
    aud_by_sid = {(a.get("trackMatch"), round(a["startSec"], 2), round(a["endSec"], 2)): a for a in aud_slices}

    def check_audio_obj(aobj: dict, label: str):
        st = aobj.get("startSec")
        en = aobj.get("endSec")
        if not isinstance(st, (int, float)) or float(st) < 0.0:
            errs.append(f"{label} invalid audio startSec: {st}")
            return
        if en is not None and (not isinstance(en, (int, float)) or float(st) >= float(en)):
            errs.append(f"{label} invalid audio times: {st}..{en}")
            return
        if aud_slices:
            tm = aobj.get("trackMatch")
            if tm in ("语音", "模拟测试"):
                return
            matched = any(
                (not tm or a.get("trackMatch") == tm)
                and close_num(st, a.get("startSec"), 0.05)
                and (en is None or close_num(en, a.get("endSec"), 0.05))
                for a in aud_slices
            )
            if not matched:
                errs.append(f"{label} audio {tm} {st}-{en}s not found in audio_audit_all_report.json")

    overlay_qids = []
    for idx, op in enumerate(ov.get("pages", [])):
        for pi, pin in enumerate(op.get("sectionAudioPins", [])):
            check_audio_obj(pin, f"overlay.p{idx}.pin[{pi}]")
        for ri, pp in enumerate(op.get("practicePins", [])):
            check_audio_obj(pp, f"overlay.p{idx}.practice[{ri}]")
        for qi, oq in enumerate(op.get("questionOverlays", [])):
            overlay_qids.append(oq.get("questionId"))

    # Worksheet checks
    ws_questions = {}
    seen_qnums = {}
    for sidx, sec in enumerate(ws.get("sections", [])):
        for qidx, q in enumerate(sec.get("questions", [])):
            qnum_key = str(q.get("num", "")).strip()
            if qnum_key:
                if qnum_key in seen_qnums:
                    errs.append(f"Duplicate question num {qnum_key!r}: {seen_qnums[qnum_key]} vs {q.get('id')}")
                else:
                    seen_qnums[qnum_key] = q.get("id")
            qid = q.get("id")
            if not qid:
                errs.append(f"worksheet.sec[{sidx}].q[{qidx}] missing id")
                continue
            if qid in ws_questions:
                errs.append(f"Duplicate worksheet question id: {qid}")
            ws_questions[qid] = q
            qtype = q.get("type")
            if qtype not in VALID_QUESTION_TYPES:
                errs.append(f"{qid} invalid type: {qtype!r}")
            acc = q.get("acceptedAnswers")
            if not isinstance(acc, list) or len(acc) == 0 or not all(isinstance(x, str) and x.strip() for x in acc):
                errs.append(f"{qid} empty or invalid acceptedAnswers")
            for req_field in ("hintVi", "explanationVi"):
                val = q.get(req_field)
                if not isinstance(val, str) or not val.strip():
                    errs.append(f"{qid} missing or empty {req_field}")
            if SPOILER_HINT_RE.search(str(q.get("hintVi") or "")):
                errs.append(f"{qid} hintVi leaks answer: {q.get('hintVi')!r}")
            if q.get("type") == "write_pinyin_hanzi":
                hv = str(q.get("hintVi") or "")
                for ans in q.get("acceptedAnswers") or []:
                    a = str(ans).strip()
                    if len(a) == 1 and "\u4e00" <= a <= "\u9fff" and a in hv:
                        errs.append(f"{qid} hintVi contains answer Hanzi {a!r}: {hv!r}")
            if SPOILER_HINT_RE.search(str(q.get("hintVi") or "")):
                errs.append(f"{qid} hintVi leaks answer: {q.get('hintVi')!r}")
            if str(qtype).startswith("listen_"):
                if not isinstance(q.get("transcriptVi"), str) or not q["transcriptVi"].strip():
                    errs.append(f"{qid} listening question missing transcriptVi")
                if q.get("audioSlice"):
                    check_audio_obj(q["audioSlice"], f"ws.{qid}.audioSlice")
            else:
                has_vi = any(
                    isinstance(q.get(k), str) and q[k].strip()
                    for k in ("promptVi", "questionVi")
                )
                if not has_vi:
                    errs.append(f"{qid} reading/writing question missing promptVi/questionVi")

    ov_set = set(overlay_qids)
    ws_set = set(ws_questions.keys())
    if ov_set != ws_set:
        only_ov = sorted(ov_set - ws_set)
        only_ws = sorted(ws_set - ov_set)
        errs.append(f"1:1 questionId mismatch: only_in_overlay={only_ov}, only_in_worksheet={only_ws}")

    # Jargon & placeholder scan
    for spath, sval in collect_strings(data):
        if sval.strip() in {"...", "…"}:
            errs.append(f"Placeholder ellipsis at {spath}: {sval!r}")
        m_j = BANNED_JARGON_RE.search(sval)
        if m_j:
            errs.append(f"Banned jargon {m_j.group(1)!r} at {spath}: {sval!r}")
        m_p = PLACEHOLDER_RE.search(sval)
        if m_p:
            errs.append(f"Placeholder text {m_p.group(0)!r} at {spath}: {sval!r}")

    return errs


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Validate all 66 expected HSK1/2/3 lesson JSON files")
    parser.add_argument("--files", nargs="+", help="Specific JSON file paths to validate")
    parser.add_argument("--skip-ink", action="store_true", help="Skip PyMuPDF pin ink-overlap raster check")
    args = parser.parse_args()

    if not args.all and not args.files:
        parser.error("Specify --all or --files <path...>")

    pdf_docs = None
    if not args.skip_ink:
        global fitz_module
        import fitz as fitz_module
        pdf_docs = (
            fitz_module.open(HSK1_PDF_PATH),
            fitz_module.open(HSK2_PDF_PATH),
            fitz_module.open(HSK3_SBT_PDF_PATH),
            fitz_module.open(HSK3_SGK_PDF_PATH),
        )

    with open(MEASURED_OVERLAYS_PATH, "r", encoding="utf-8") as f:
        measured_all = json.load(f)
    with open(AUDIO_REPORT_PATH, "r", encoding="utf-8") as f:
        audio_all = json.load(f)

    if args.files:
        targets = [os.path.abspath(p) for p in args.files]
    else:
        targets = []
        for prefix in ("hsk1", "hsk2"):
            for lnum in range(1, 16):
                targets.append(os.path.join(BUNDLES_DIR, f"{prefix}-l{lnum:02d}.json"))
        for lnum in range(1, 19):
            targets.append(os.path.join(BUNDLES_DIR, f"hsk3-l{lnum:02d}.json"))
        for lnum in range(1, 19):
            targets.append(os.path.join(BUNDLES_DIR, f"hsk3-sgk-l{lnum:02d}.json"))
        targets.append(os.path.join(BUNDLES_DIR, "hsk1-mock.json"))
        targets.append(os.path.join(BUNDLES_DIR, "hsk2-mock.json"))
        targets.append(os.path.join(BUNDLES_DIR, "hsk3-mock.json"))

    passed = 0
    failed = 0
    for p in targets:
        if not os.path.exists(p):
            print(f"[FAIL] {os.path.basename(p)}: file does not exist")
            failed += 1
            continue
        errs = validate_bundle(p, measured_all, audio_all, pdf_docs=pdf_docs)
        if errs:
            print(f"[FAIL] {os.path.basename(p)} ({len(errs)} error(s)):")
            for e in errs[:12]:
                print(f"  - {e}")
            failed += 1
        else:
            print(f"[PASS] {os.path.basename(p)}")
            passed += 1

    print(f"[SUMMARY] {passed}/{len(targets)} PASS, {failed} FAIL")
    if failed > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
