#!/usr/bin/env python3
"""
[LOCAL ONLY] Optimize HSK 1-3 PDFs (linearize + downsample scanned images while
preserving exact PDF MediaBox/CropBox pt coordinates) and sample SBT MP3s into
a separate output directory (assets_source/optimized/) for side-by-side review.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import time
from typing import Any

import fitz  # PyMuPDF
from PIL import Image, ImageDraw
import pikepdf

REPO_ROOT = Path(r"D:\Vibe\khongtunhi_sofl_style")
ARTIFACT_DIR = Path(
    r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2"
)
LESSONS_DIR = REPO_ROOT / "apps" / "ktn-web-v2" / "src" / "features" / "learning" / "data" / "hsk-lessons"

PDF_SPECS = [
    ("HSK1_SBT.pdf", REPO_ROOT / "assets" / "hsk1" / "docs" / "HSK1_SBT.pdf"),
    ("HSK1_SGK.pdf", REPO_ROOT / "assets" / "hsk1" / "docs" / "HSK1_SGK.pdf"),
    ("HSK2_SBT.pdf", REPO_ROOT / "assets" / "hsk2" / "docs" / "HSK2_SBT.pdf"),
    ("HSK2_SGK.pdf", REPO_ROOT / "assets" / "hsk2" / "docs" / "HSK2_SGK.pdf"),
    ("HSK3_SBT.pdf", REPO_ROOT / "assets" / "hsk3" / "docs" / "HSK3_SBT.pdf"),
    ("HSK3_SGK.pdf", REPO_ROOT / "assets" / "hsk3" / "docs" / "HSK3_SGK.pdf"),
]

MP3_SAMPLE_SPECS = [
    (
        "HSK 1 · Đề thi thử",
        REPO_ROOT / "assets" / "hsk1" / "audio" / "sbt" / "模拟测试——HSK(一级）模拟试卷 听力.mp3",
        Path("hsk1") / "模拟测试——HSK(一级）模拟试卷 听力.mp3",
    ),
    (
        "HSK 2 · Đề thi thử",
        REPO_ROOT / "assets" / "hsk2" / "audio" / "sbt" / "模拟测试 HSK(二级)模拟试卷.mp3",
        Path("hsk2") / "模拟测试 HSK(二级)模拟试卷.mp3",
    ),
    (
        "HSK 1 · Bài 8 (Luyện đề)",
        REPO_ROOT / "assets" / "hsk1" / "audio" / "sbt" / "第08课" / "模拟测练.mp3",
        Path("hsk1") / "第08课" / "模拟测练.mp3",
    ),
]


def is_pdf_linearized(pdf_path: Path) -> bool:
    with open(pdf_path, "rb") as f:
        head = f.read(2048)
    return b"/Linearized" in head


def _recompress_single_image(
    task: tuple[int, bytes, float, int, int, int]
) -> tuple[int, bytes, int, int, int, int] | None:
    xref, raw_bytes, bbox_w_pt, spread_width, single_dpi, jpeg_quality = task
    orig_len = len(raw_bytes)
    with Image.open(io.BytesIO(raw_bytes)) as im:
        w, h = im.size
        if w < 800 and h < 800:
            return None
        if w >= 3000:
            scale = min(1.0, spread_width / float(w))
        else:
            cur_dpi = w / (bbox_w_pt / 72.0) if bbox_w_pt > 0 else 300.0
            scale = min(1.0, single_dpi / cur_dpi)

        nw = max(1, round(w * scale))
        nh = max(1, round(h * scale))

        rgb = im.convert("RGB") if im.mode != "RGB" else im
        resized = rgb.resize((nw, nh), Image.Resampling.LANCZOS) if (nw != w or nh != h) else rgb
        buf = io.BytesIO()
        resized.save(
            buf,
            format="JPEG",
            quality=jpeg_quality,
            optimize=True,
            progressive=False,
            subsampling="4:2:0",
        )
    out_bytes = buf.getvalue()
    if len(out_bytes) >= orig_len:
        return None
    return (xref, out_bytes, w, h, nw, nh)


def verify_pdf_integrity(src: Path, dst: Path) -> dict[str, Any]:
    lin_before = is_pdf_linearized(src)
    lin_after = is_pdf_linearized(dst)
    d_src = fitz.open(src)
    d_dst = fitz.open(dst)
    try:
        if len(d_src) != len(d_dst):
            raise RuntimeError(f"Page count mismatch for {src.name}: {len(d_src)} vs {len(d_dst)}")

        max_box_diff = 0.0
        max_rect_diff = 0.0
        for idx in range(len(d_src)):
            p0 = d_src[idx]
            p1 = d_dst[idx]
            if p0.rotation != p1.rotation:
                raise RuntimeError(f"Rotation mismatch page {idx+1} in {src.name}")
            for a, b in [
                (p0.mediabox, p1.mediabox),
                (p0.cropbox, p1.cropbox),
            ]:
                for c0, c1 in zip(a, b):
                    max_box_diff = max(max_box_diff, abs(c0 - c1))
            for c0, c1 in zip(p0.rect, p1.rect):
                max_rect_diff = max(max_rect_diff, abs(c0 - c1))

        sample_idx = min(25, len(d_src) - 1)
        pix0 = d_src[sample_idx].get_pixmap(matrix=fitz.Matrix(1.5, 1.5))
        pix1 = d_dst[sample_idx].get_pixmap(matrix=fitz.Matrix(1.5, 1.5))
        render_dim_match = (pix0.width, pix0.height) == (pix1.width, pix1.height)
        if not render_dim_match:
            raise RuntimeError(
                f"Rendered size mismatch {src.name} p{sample_idx+1}: {(pix0.width, pix0.height)} vs {(pix1.width, pix1.height)}"
            )
        if not lin_after:
            raise RuntimeError(f"Output PDF is not linearized: {dst}")
        if max_box_diff > 1e-3 or max_rect_diff > 1e-3:
            raise RuntimeError(f"Box diff too large for {src.name}: box={max_box_diff}, rect={max_rect_diff}")
        return {
            "pages": len(d_src),
            "linear_before": lin_before,
            "linear_after": lin_after,
            "max_box_diff_pt": round(max_box_diff, 6),
            "max_rect_diff_pt": round(max_rect_diff, 6),
            "sample_render_px": [pix1.width, pix1.height],
            "render_dim_match": render_dim_match,
        }
    finally:
        d_src.close()
        d_dst.close()


def optimize_pdf(
    name: str,
    src: Path,
    dst: Path,
    spread_width: int,
    single_dpi: int,
    jpeg_quality: int,
    workers: int,
) -> dict[str, Any]:
    t0 = time.time()
    dst.parent.mkdir(parents=True, exist_ok=True)
    orig_bytes = src.stat().st_size

    # Step A: Collect unique candidate image xrefs + placed bbox widths using PyMuPDF
    candidates: dict[int, float] = {}
    smask_xrefs: set[int] = set()
    fdoc = fitz.open(src)
    try:
        for pg in fdoc:
            for im in pg.get_images(full=True):
                xref, smask, w, h = im[0], im[1], im[2], im[3]
                if smask:
                    smask_xrefs.add(xref)
                if w < 800 and h < 800:
                    continue
                candidates.setdefault(xref, 0.0)
            for info in pg.get_image_info(xrefs=True):
                xref = info.get("xref")
                if xref in candidates:
                    bw = abs(float(info["bbox"][2]) - float(info["bbox"][0]))
                    if bw > candidates[xref]:
                        candidates[xref] = bw

        extract_tasks: list[tuple[int, bytes, float, int, int, int]] = []
        for xref, bw in candidates.items():
            if xref in smask_xrefs:
                continue
            extracted = fdoc.extract_image(xref)
            if not extracted or not extracted.get("image"):
                continue
            extract_tasks.append((xref, extracted["image"], bw, spread_width, single_dpi, jpeg_quality))
    finally:
        fdoc.close()

    # Step B: Downsample & re-encode images in parallel
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = [r for r in pool.map(_recompress_single_image, extract_tasks) if r is not None]

    # Step C: In-place XObject replacement + Fast Web View linearization via pikepdf
    replaced_count = 0
    sample_dim_change = ""
    with pikepdf.open(src) as pdf:
        for xref, jpg_bytes, ow, oh, nw, nh in results:
            obj = pdf.get_object((xref, 0))
            if not isinstance(obj, pikepdf.Stream):
                continue
            if pikepdf.Name.SMask in obj or pikepdf.Name.Mask in obj or pikepdf.Name.Decode in obj:
                continue
            obj.write(jpg_bytes, filter=pikepdf.Name.DCTDecode)
            obj[pikepdf.Name.Width] = nw
            obj[pikepdf.Name.Height] = nh
            obj[pikepdf.Name.ColorSpace] = pikepdf.Name.DeviceRGB
            obj[pikepdf.Name.BitsPerComponent] = 8
            if pikepdf.Name.DecodeParms in obj:
                del obj[pikepdf.Name.DecodeParms]
            replaced_count += 1
            if not sample_dim_change:
                sample_dim_change = f"{ow}x{oh} -> {nw}x{nh}"

        pdf.remove_unreferenced_resources()
        tmp_dst = dst.with_suffix(".tmp.pdf")
        pdf.save(
            tmp_dst,
            linearize=True,
            object_stream_mode=pikepdf.ObjectStreamMode.generate,
            compress_streams=True,
        )
    if dst.exists():
        dst.unlink()
    tmp_dst.replace(dst)

    integrity = verify_pdf_integrity(src, dst)
    opt_bytes = dst.stat().st_size
    reduction_pct = (1.0 - (opt_bytes / orig_bytes)) * 100.0 if orig_bytes > 0 else 0.0
    return {
        "name": name,
        "src": str(src),
        "dst": str(dst),
        "orig_bytes": orig_bytes,
        "opt_bytes": opt_bytes,
        "orig_mb": round(orig_bytes / (1024 * 1024), 2),
        "opt_mb": round(opt_bytes / (1024 * 1024), 2),
        "reduction_pct": round(reduction_pct, 1),
        "images_replaced": replaced_count,
        "sample_image_resize": sample_dim_change,
        "elapsed_s": round(time.time() - t0, 1),
        **integrity,
    }


def probe_mp3_info(path: Path) -> dict[str, Any]:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "format=duration,size,bit_rate:stream=codec_name,sample_rate,channels,bit_rate",
            "-of",
            "json",
            str(path),
        ],
        text=True,
        encoding="utf-8",
    )
    data = json.loads(out)
    fmt = data.get("format", {})
    st = (data.get("streams") or [{}])[0]
    pcm_raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", "44100", "-f", "f32le", "-"]
    )
    pcm_duration_s = (len(pcm_raw) / 4.0) / 44100.0
    return {
        "hdr_duration_s": float(fmt.get("duration") or 0.0),
        "pcm_duration_s": pcm_duration_s,
        "size_bytes": int(fmt.get("size") or path.stat().st_size),
        "bitrate_kbps": round(int(st.get("bit_rate") or fmt.get("bit_rate") or 0) / 1000),
        "sample_rate": int(st.get("sample_rate") or 0),
        "channels": int(st.get("channels") or 0),
    }


def measure_seek_alignment(src: Path, dst: Path, duration_s: float) -> tuple[float, float]:
    def decode_pcm(p: Path, ss: float) -> list[int]:
        raw = subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-ss",
                f"{ss:.3f}",
                "-t",
                "4.0",
                "-i",
                str(p),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "8000",
                "-f",
                "s16le",
                "-",
            ]
        )
        n = len(raw) // 2
        return list(struct.unpack(f"<{n}h", raw[: n * 2]))

    best_overall_corr = -1.0
    best_overall_lag = 0.0
    for frac in (0.15, 0.35, 0.50, 0.70):
        t = max(2.0, min(duration_s - 6.0, duration_s * frac))
        a = decode_pcm(src, t)
        b = decode_pcm(dst, t)
        n = min(len(a), len(b))
        max_shift = 400  # +/-50ms @ 8000 Hz
        if n <= max_shift * 4:
            continue
        start = max_shift
        end = n - max_shift
        energy = sum(abs(a[i]) for i in range(start, end, 16))
        if energy < 10000:
            continue
        best_lag = 0
        best_corr = -1.0
        for lag in range(-max_shift, max_shift + 1, 8):
            s_ab = s_aa = s_bb = 0.0
            for i in range(start, end, 4):
                va = float(a[i])
                vb = float(b[i + lag])
                s_ab += va * vb
                s_aa += va * va
                s_bb += vb * vb
            corr = s_ab / (math.sqrt(s_aa * s_bb) + 1e-9)
            if corr > best_corr:
                best_corr = corr
                best_lag = lag
        if best_corr > best_overall_corr:
            best_overall_corr = best_corr
            best_overall_lag = (best_lag / 8000.0) * 1000.0
    return round(best_overall_lag, 2), round(best_overall_corr, 4)


def optimize_mp3_sample(
    label: str, src: Path, rel_dst: Path, out_root: Path, bitrate: str
) -> dict[str, Any]:
    dst = out_root / "audio" / rel_dst
    dst.parent.mkdir(parents=True, exist_ok=True)
    before = probe_mp3_info(src)
    subprocess.check_call(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(src),
            "-map",
            "0:a:0",
            "-vn",
            "-c:a",
            "libmp3lame",
            "-ac",
            "1",
            "-ar",
            "44100",
            "-b:a",
            bitrate,
            "-write_xing",
            "1",
            str(dst),
        ]
    )
    after = probe_mp3_info(dst)
    pcm_delta = after["pcm_duration_s"] - before["pcm_duration_s"]
    hdr_delta = after["hdr_duration_s"] - before["hdr_duration_s"]
    lag_ms, corr = measure_seek_alignment(src, dst, before["pcm_duration_s"])
    red_pct = (1.0 - (after["size_bytes"] / before["size_bytes"])) * 100.0
    return {
        "label": label,
        "src": str(src),
        "dst": str(dst),
        "orig_bytes": before["size_bytes"],
        "opt_bytes": after["size_bytes"],
        "orig_mb": round(before["size_bytes"] / (1024 * 1024), 2),
        "opt_mb": round(after["size_bytes"] / (1024 * 1024), 2),
        "reduction_pct": round(red_pct, 1),
        "orig_spec": f"{before['bitrate_kbps']}kbps {'stereo' if before['channels'] == 2 else 'mono'} {before['sample_rate']}Hz",
        "opt_spec": f"{after['bitrate_kbps']}kbps {'stereo' if after['channels'] == 2 else 'mono'} {after['sample_rate']}Hz",
        "orig_pcm_duration_s": round(before["pcm_duration_s"], 4),
        "opt_pcm_duration_s": round(after["pcm_duration_s"], 4),
        "pcm_duration_delta_s": round(pcm_delta, 4),
        "orig_hdr_duration_s": round(before["hdr_duration_s"], 4),
        "opt_hdr_duration_s": round(after["hdr_duration_s"], 4),
        "hdr_duration_delta_s": round(hdr_delta, 4),
        "seek_lag_ms": lag_ms,
        "waveform_corr": corr,
    }


def _render_cropped_page_rgb(pdf_path: Path, pdf_page_1based: int, crop_y: dict[str, float] | None, target_w: int = 1200) -> Image.Image:
    doc = fitz.open(pdf_path)
    try:
        pg = doc[pdf_page_1based - 1]
        scale = target_w / float(pg.rect.width)
        pix = pg.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    finally:
        doc.close()
    if crop_y:
        top_px = max(0, round(img.height * (float(crop_y["top"]) / 100.0)))
        bot_px = min(img.height, round(img.height * (float(crop_y["bottom"]) / 100.0)))
        if bot_px > top_px + 20:
            img = img.crop((0, top_px, img.width, bot_px))
    return img


def _draw_overlay_boxes(img: Image.Image, page_cfg: dict[str, Any]) -> Image.Image:
    out = img.copy().convert("RGBA")
    draw = ImageDraw.Draw(out, "RGBA")
    crop_top = float((page_cfg.get("cropY") or {}).get("top", 0.0))
    crop_bot = float((page_cfg.get("cropY") or {}).get("bottom", 100.0))
    crop_span = max(5.0, crop_bot - crop_top)

    def to_xy(rect: dict[str, float]) -> tuple[int, int, int, int]:
        x0 = round(out.width * (rect["x"] / 100.0))
        y0 = round(out.height * ((rect["y"] - crop_top) / crop_span))
        x1 = round(out.width * ((rect["x"] + rect["w"]) / 100.0))
        y1 = round(out.height * ((rect["y"] + rect["h"] - crop_top) / crop_span))
        return (x0, y0, x1, y1)

    for qov in page_cfg.get("questionOverlays", []):
        for z in qov.get("zones") or []:
            box = to_xy(z["rect"])
            draw.rectangle(box, outline=(22, 163, 74, 220), fill=(22, 163, 74, 28), width=2)
        if qov.get("boxRect"):
            box = to_xy(qov["boxRect"])
            draw.rectangle(box, outline=(22, 163, 74, 230), fill=(22, 163, 74, 28), width=2)
        if qov.get("playPos"):
            px = round(out.width * (qov["playPos"]["x"] / 100.0))
            py = round(out.height * ((qov["playPos"]["y"] - crop_top) / crop_span))
            draw.ellipse((px - 7, py - 7, px + 7, py + 7), fill=(153, 27, 27, 220), outline=(255, 255, 255, 240), width=1)

    for cue in page_cfg.get("lineCues") or []:
        x0, y0, x1, y1 = to_xy(cue["rect"])
        draw.line([(x0, y1), (x1, y1)], fill=(220, 38, 38, 240), width=3)
    return out.convert("RGB")


def _extract_native_crop(
    pdf_path: Path, pdf_page_1based: int, rel_crop_box: tuple[float, float, float, float]
) -> Image.Image:
    """
    Render page at ~1150px width (1:1 web reading zoom) and crop rel_crop_box
    so side-by-side comparison shows sharp 100% pixels of Hanzi and Pinyin.
    """
    img = _render_cropped_page_rgb(pdf_path, pdf_page_1based, None, target_w=1150)
    rx0, ry0, rx1, ry1 = rel_crop_box
    x0 = max(0, round(img.width * rx0))
    y0 = max(0, round(img.height * ry0))
    x1 = min(img.width, round(img.width * rx1))
    y1 = min(img.height, round(img.height * ry1))
    return img.crop((x0, y0, x1, y1))


def make_side_by_side_comparison(
    out_path: Path,
    title: str,
    left_img: Image.Image,
    right_img: Image.Image,
    left_label: str,
    right_label: str,
    target_panel_w: int = 800,
) -> None:
    def norm_panel(im: Image.Image) -> Image.Image:
        if im.width != target_panel_w:
            nh = max(1, round(im.height * (target_panel_w / im.width)))
            return im.resize((target_panel_w, nh), Image.Resampling.NEAREST)
        return im

    lp = norm_panel(left_img)
    rp = norm_panel(right_img)
    h = max(lp.height, rp.height)
    header_h = 62
    gap = 16
    pad = 16
    canvas = Image.new("RGB", (pad * 2 + target_panel_w * 2 + gap, header_h + h + pad), (248, 246, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((pad, 10), title, fill=(28, 25, 23))
    draw.rectangle((pad, 34, pad + target_panel_w, 56), fill=(120, 113, 108))
    draw.text((pad + 10, 39), left_label, fill=(255, 255, 255))
    rx = pad + target_panel_w + gap
    draw.rectangle((rx, 34, rx + target_panel_w, 56), fill=(153, 27, 27))
    draw.text((rx + 10, 39), right_label, fill=(255, 255, 255))
    canvas.paste(lp, (pad, header_h))
    canvas.paste(rp, (rx, header_h))
    canvas.save(out_path, format="PNG", optimize=True)


def generate_comparison_images(out_root: Path, pdf_results: list[dict[str, Any]]) -> list[str]:
    by_name = {r["name"]: r for r in pdf_results}
    artifacts: list[str] = []

    def load_page_cfg(json_name: str, printed_page: int) -> dict[str, Any]:
        data = json.loads((LESSONS_DIR / json_name).read_text(encoding="utf-8"))
        for pg in data["overlay"]["pages"]:
            if pg["printedPage"] == printed_page:
                return pg
        return data["overlay"]["pages"][0]

    # 1) HSK1_SBT p48 Yuyin zoom 100% (Hanzi & Pinyin sharpness)
    if "HSK1_SBT.pdf" in by_name:
        r = by_name["HSK1_SBT.pdf"]
        src_p, dst_p = Path(r["src"]), Path(r["dst"])
        crop_rel = (0.14, 0.25, 0.86, 0.62)
        c_left = _extract_native_crop(src_p, 58, crop_rel)
        c_right = _extract_native_crop(dst_p, 58, crop_rel)
        p1 = ARTIFACT_DIR / "opt_zoom_hsk1_sbt_p48_yuyin.png"
        make_side_by_side_comparison(
            p1,
            "HSK1_SBT Trang 48 (Ngu am): Zoom 100% chu Han & dau thanh Pinyin",
            c_left,
            c_right,
            f"BAN GOC ({r['orig_mb']} MB · 3508px)",
            f"BAN TOI UU ({r['opt_mb']} MB · -{r['reduction_pct']}% · Linearized)",
        )
        artifacts.append(str(p1))

    # 2) HSK2_SBT Mock p152 overlay alignment + p160 Hanzi zoom
    if "HSK2_SBT.pdf" in by_name:
        r = by_name["HSK2_SBT.pdf"]
        src_p, dst_p = Path(r["src"]), Path(r["dst"])
        pg152 = load_page_cfg("hsk2-mock.json", 152)
        o_left = _draw_overlay_boxes(_render_cropped_page_rgb(src_p, pg152["pdfPage"], pg152.get("cropY"), 900), pg152)
        o_right = _draw_overlay_boxes(_render_cropped_page_rgb(dst_p, pg152["pdfPage"], pg152.get("cropY"), 900), pg152)
        p2 = ARTIFACT_DIR / "opt_zoom_hsk2_mock_p152_overlay.png"
        make_side_by_side_comparison(
            p2,
            "HSK2_SBT (De thi thu Trang 152): Doi chieu khung chon & thanh chay lineCues (0px lech)",
            o_left,
            o_right,
            f"BAN GOC ({r['orig_mb']} MB)",
            f"BAN TOI UU ({r['opt_mb']} MB · -{r['reduction_pct']}%)",
        )
        artifacts.append(str(p2))

        pg160 = load_page_cfg("hsk2-mock.json", 160)
        z_left = _extract_native_crop(src_p, pg160["pdfPage"], (0.12, 0.22, 0.88, 0.65))
        z_right = _extract_native_crop(dst_p, pg160["pdfPage"], (0.12, 0.22, 0.88, 0.65))
        p2b = ARTIFACT_DIR / "opt_zoom_hsk2_mock_p160_hanzi.png"
        make_side_by_side_comparison(
            p2b,
            "HSK2_SBT (De thi thu Trang 160 Doc hieu): Zoom 100% chu Han & Pinyin",
            z_left,
            z_right,
            f"BAN GOC ({r['orig_mb']} MB)",
            f"BAN TOI UU ({r['opt_mb']} MB · -{r['reduction_pct']}%)",
        )
        artifacts.append(str(p2b))

    # 3) HSK3_SBT p5 overlay + zoom (linear=False -> linear=True + A4 downsampled)
    if "HSK3_SBT.pdf" in by_name:
        r = by_name["HSK3_SBT.pdf"]
        src_p, dst_p = Path(r["src"]), Path(r["dst"])
        pg5 = load_page_cfg("hsk3-l01.json", 5)
        o_left = _draw_overlay_boxes(_render_cropped_page_rgb(src_p, pg5["pdfPage"], pg5.get("cropY"), 900), pg5)
        o_right = _draw_overlay_boxes(_render_cropped_page_rgb(dst_p, pg5["pdfPage"], pg5.get("cropY"), 900), pg5)
        p3 = ARTIFACT_DIR / "opt_zoom_hsk3_sbt_p05_overlay.png"
        make_side_by_side_comparison(
            p3,
            "HSK3_SBT Trang 5: Da Linearize Fast Web View + khung & thanh chay khop 100%",
            o_left,
            o_right,
            f"BAN GOC ({r['orig_mb']} MB · Chua Linearize)",
            f"BAN TOI UU ({r['opt_mb']} MB · -{r['reduction_pct']}% · Linearized)",
        )
        artifacts.append(str(p3))

    # 4) HSK3_SGK p2 color textbook zoom 100% + lineCues
    if "HSK3_SGK.pdf" in by_name:
        r = by_name["HSK3_SGK.pdf"]
        src_p, dst_p = Path(r["src"]), Path(r["dst"])
        pg2 = load_page_cfg("hsk3-sgk-l01.json", 2)
        o_left = _draw_overlay_boxes(_render_cropped_page_rgb(src_p, pg2["pdfPage"], pg2.get("cropY"), 900), pg2)
        o_right = _draw_overlay_boxes(_render_cropped_page_rgb(dst_p, pg2["pdfPage"], pg2.get("cropY"), 900), pg2)
        p4 = ARTIFACT_DIR / "opt_zoom_hsk3_sgk_p02_overlay.png"
        make_side_by_side_comparison(
            p4,
            "HSK3_SGK Trang 2: Trang mau Giao trinh + gach chan lineCues khop 100%",
            o_left,
            o_right,
            f"BAN GOC ({r['orig_mb']} MB · 3508px)",
            f"BAN TOI UU ({r['opt_mb']} MB · -{r['reduction_pct']}%)",
        )
        artifacts.append(str(p4))

    return artifacts


def main() -> int:
    parser = argparse.ArgumentParser(description="Optimize HSK 1-3 PDFs & sample MP3s locally.")
    parser.add_argument("--out-dir", default=str(REPO_ROOT / "assets_source" / "optimized"))
    parser.add_argument("--spread-width", type=int, default=1650)
    parser.add_argument("--single-dpi", type=int, default=150)
    parser.add_argument("--jpeg-quality", type=int, default=76)
    parser.add_argument("--audio-bitrate", default="64k")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--skip-pdf", action="store_true")
    parser.add_argument("--reuse-existing-pdf", action="store_true")
    parser.add_argument("--skip-audio", action="store_true")
    parser.add_argument("--all-audio", action="store_true", help="Optimize all 306 MP3s across HSK 1-3 audio folders.")
    parser.add_argument("--reuse-existing-audio", action="store_true")
    parser.add_argument(
        "--apply-local",
        action="store_true",
        help="Verify all optimized PDFs & MP3s, back up originals, and apply locally into assets/.",
    )
    parser.add_argument(
        "--backup-dir",
        default=str(REPO_ROOT / "backups" / "media-originals-hsk123"),
        help="Directory to preserve untouched originals before replacing assets/.",
    )
    args = parser.parse_args()

    out_root = Path(args.out_dir)
    out_root.mkdir(parents=True, exist_ok=True)
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

    report: dict[str, Any] = {
        "params": {
            "spread_width": args.spread_width,
            "single_dpi": args.single_dpi,
            "jpeg_quality": args.jpeg_quality,
            "audio_bitrate": args.audio_bitrate,
            "audio_channels": 1,
        },
        "pdfs": [],
        "mp3s": [],
        "comparison_images": [],
    }

    if not args.skip_pdf:
        for name, src in PDF_SPECS:
            if not src.exists():
                raise FileNotFoundError(f"Missing PDF: {src}")
            dst = out_root / "pdf" / name
            if args.reuse_existing_pdf and dst.exists():
                print(f"[PDF] Verifying existing {name} ...", flush=True)
                integrity = verify_pdf_integrity(src, dst)
                orig_bytes = src.stat().st_size
                opt_bytes = dst.stat().st_size
                red_pct = (1.0 - (opt_bytes / orig_bytes)) * 100.0 if orig_bytes > 0 else 0.0
                res = {
                    "name": name,
                    "src": str(src),
                    "dst": str(dst),
                    "orig_bytes": orig_bytes,
                    "opt_bytes": opt_bytes,
                    "orig_mb": round(orig_bytes / (1024 * 1024), 2),
                    "opt_mb": round(opt_bytes / (1024 * 1024), 2),
                    "reduction_pct": round(red_pct, 1),
                    "images_replaced": "reused",
                    "sample_image_resize": "reused",
                    "elapsed_s": 0.0,
                    **integrity,
                }
            else:
                print(f"[PDF] Optimizing {name} ...", flush=True)
                res = optimize_pdf(
                    name,
                    src,
                    dst,
                    spread_width=args.spread_width,
                    single_dpi=args.single_dpi,
                    jpeg_quality=args.jpeg_quality,
                    workers=args.workers,
                )
            report["pdfs"].append(res)
            print(
                f"  -> {res['orig_mb']} MiB -> {res['opt_mb']} MiB (-{res['reduction_pct']}%), "
                f"linear={res['linear_after']}, box_diff={res['max_box_diff_pt']}pt, {res['elapsed_s']}s",
                flush=True,
            )

        tot_o = sum(r["orig_bytes"] for r in report["pdfs"])
        tot_n = sum(r["opt_bytes"] for r in report["pdfs"])
        report["pdf_totals"] = {
            "orig_mb": round(tot_o / (1024 * 1024), 2),
            "opt_mb": round(tot_n / (1024 * 1024), 2),
            "reduction_pct": round((1.0 - tot_n / tot_o) * 100.0, 1) if tot_o else 0.0,
        }
        print(
            f"[PDF TOTAL] {report['pdf_totals']['orig_mb']} MiB -> "
            f"{report['pdf_totals']['opt_mb']} MiB (-{report['pdf_totals']['reduction_pct']}%)",
            flush=True,
        )

    if not args.skip_audio and not args.all_audio:
        for label, src, rel_dst in MP3_SAMPLE_SPECS:
            if not src.exists():
                raise FileNotFoundError(f"Missing MP3: {src}")
            print(f"[MP3] Compressing {label} ...", flush=True)
            res = optimize_mp3_sample(label, src, rel_dst, out_root, args.audio_bitrate)
            if abs(res["pcm_duration_delta_s"]) >= 0.05:
                raise RuntimeError(
                    f"PCM duration delta >= 0.05s for {label}: {res['pcm_duration_delta_s']}s"
                )
            report["mp3s"].append(res)
            print(
                f"  -> {res['orig_mb']} MiB -> {res['opt_mb']} MiB (-{res['reduction_pct']}%), "
                f"pcm_delta={res['pcm_duration_delta_s']:+.4f}s, seek_lag={res['seek_lag_ms']:+.2f}ms (corr={res['waveform_corr']})",
                flush=True,
            )

    if args.all_audio:
        all_mp3_tasks: list[tuple[str, str, Path, Path]] = []
        for level in ("hsk1", "hsk2", "hsk3"):
            audio_root = REPO_ROOT / "assets" / level / "audio"
            for src in sorted(audio_root.rglob("*.mp3")):
                rel_from_assets = src.relative_to(REPO_ROOT / "assets")
                cat = "sbt" if "sbt" in rel_from_assets.parts else "sgk"
                all_mp3_tasks.append((level, cat, src, rel_from_assets))

        print(f"[MP3 ALL] Compressing & verifying {len(all_mp3_tasks)} MP3 files (workers={args.workers}) ...", flush=True)
        audio_out_root = out_root / "audio_all"
        backup_root = Path(args.backup_dir)

        def _process_one_mp3(item: tuple[str, str, Path, Path]) -> dict[str, Any]:
            level, cat, src, rel_from_assets = item
            # Read original from backup if assets/ was already replaced in a prior run
            backup_src = backup_root / rel_from_assets
            orig_ref = backup_src if backup_src.exists() else src
            dst = audio_out_root / rel_from_assets
            dst.parent.mkdir(parents=True, exist_ok=True)
            before = probe_mp3_info(orig_ref)
            if not (args.reuse_existing_audio and dst.exists() and dst.stat().st_size > 0):
                tmp_dst = dst.with_suffix(".tmp.mp3")
                subprocess.check_call(
                    [
                        "ffmpeg",
                        "-y",
                        "-v",
                        "error",
                        "-i",
                        str(orig_ref),
                        "-map",
                        "0:a:0",
                        "-vn",
                        "-c:a",
                        "libmp3lame",
                        "-ac",
                        "1",
                        "-ar",
                        "44100",
                        "-b:a",
                        args.audio_bitrate,
                        "-write_xing",
                        "1",
                        str(tmp_dst),
                    ]
                )
                os.replace(tmp_dst, dst)
            after = probe_mp3_info(dst)
            pcm_delta = round(after["pcm_duration_s"] - before["pcm_duration_s"], 4)
            if abs(pcm_delta) >= 0.05:
                raise RuntimeError(f"PCM duration delta >= 0.05s for {rel_from_assets}: {pcm_delta}s")
            seek_names = {
                "模拟测试——HSK(一级）模拟试卷 听力.mp3",
                "模拟测试 HSK(二级)模拟试卷.mp3",
                "hsk3-sbt-mock.mp3",
                "模拟测练.mp3",
                "01-1.mp3",
                "hsk3-sbt-01.mp3",
            }
            lag_ms = None
            corr = None
            if src.name in seek_names and before["pcm_duration_s"] >= 8.0:
                lag_ms, corr = measure_seek_alignment(orig_ref, dst, before["pcm_duration_s"])
            red_pct = (1.0 - (after["size_bytes"] / before["size_bytes"])) * 100.0 if before["size_bytes"] else 0.0
            return {
                "level": level,
                "category": cat,
                "rel_path": str(rel_from_assets).replace("\\", "/"),
                "src": str(src),
                "orig_ref": str(orig_ref),
                "dst": str(dst),
                "orig_bytes": before["size_bytes"],
                "opt_bytes": after["size_bytes"],
                "reduction_pct": round(red_pct, 1),
                "pcm_duration_delta_s": pcm_delta,
                "seek_lag_ms": lag_ms,
                "waveform_corr": corr,
            }

        t_audio0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
            all_mp3_results = list(ex.map(_process_one_mp3, all_mp3_tasks))
        elapsed_audio = round(time.perf_counter() - t_audio0, 1)

        max_abs_delta = max(abs(r["pcm_duration_delta_s"]) for r in all_mp3_results)
        by_group: dict[str, dict[str, Any]] = {}
        for r in all_mp3_results:
            gk = f"{r['level']}_{r['category']}"
            g = by_group.setdefault(gk, {"count": 0, "orig_bytes": 0, "opt_bytes": 0})
            g["count"] += 1
            g["orig_bytes"] += r["orig_bytes"]
            g["opt_bytes"] += r["opt_bytes"]
        for g in by_group.values():
            g["orig_mb"] = round(g["orig_bytes"] / (1024 * 1024), 2)
            g["opt_mb"] = round(g["opt_bytes"] / (1024 * 1024), 2)
            g["reduction_pct"] = round((1.0 - g["opt_bytes"] / g["orig_bytes"]) * 100.0, 1) if g["orig_bytes"] else 0.0

        tot_mp3_o = sum(r["orig_bytes"] for r in all_mp3_results)
        tot_mp3_n = sum(r["opt_bytes"] for r in all_mp3_results)
        report["audio_all_summary"] = {
            "total_files": len(all_mp3_results),
            "orig_mb": round(tot_mp3_o / (1024 * 1024), 2),
            "opt_mb": round(tot_mp3_n / (1024 * 1024), 2),
            "reduction_pct": round((1.0 - tot_mp3_n / tot_mp3_o) * 100.0, 1) if tot_mp3_o else 0.0,
            "max_abs_pcm_duration_delta_s": round(max_abs_delta, 4),
            "elapsed_s": elapsed_audio,
            "by_group": by_group,
            "seek_samples": [r for r in all_mp3_results if r["seek_lag_ms"] is not None],
        }
        report["audio_all_files"] = all_mp3_results
        print(
            f"[MP3 ALL DONE] {len(all_mp3_results)} files: "
            f"{report['audio_all_summary']['orig_mb']} MiB -> {report['audio_all_summary']['opt_mb']} MiB "
            f"(-{report['audio_all_summary']['reduction_pct']}%), max |pcm_delta|={max_abs_delta:.4f}s in {elapsed_audio}s",
            flush=True,
        )

    if args.apply_local:
        backup_root = Path(args.backup_dir)
        backup_root.mkdir(parents=True, exist_ok=True)
        # Verify 6/6 PDFs exist and pass box/linear check against original/backup
        if len(report["pdfs"]) != len(PDF_SPECS):
            raise RuntimeError(f"Expected {len(PDF_SPECS)} verified PDFs before --apply-local, got {len(report['pdfs'])}")
        if args.all_audio and len(report.get("audio_all_files", [])) < 300:
            raise RuntimeError("Incomplete all-audio results before --apply-local")

        applied_pdfs = 0
        for r in report["pdfs"]:
            live_path = Path(r["src"])
            rel_path = live_path.relative_to(REPO_ROOT / "assets")
            bak_path = backup_root / rel_path
            bak_path.parent.mkdir(parents=True, exist_ok=True)
            if not bak_path.exists():
                shutil.copy2(live_path, bak_path)
            opt_path = Path(r["dst"])
            # Re-verify against backup before overwrite
            integrity = verify_pdf_integrity(bak_path, opt_path)
            if not integrity["linear_after"] or integrity["max_box_diff_pt"] != 0.0:
                raise RuntimeError(f"PDF integrity failed before replace for {rel_path}: {integrity}")
            tmp_live = live_path.with_suffix(".tmp.pdf")
            shutil.copy2(opt_path, tmp_live)
            os.replace(tmp_live, live_path)
            applied_pdfs += 1

        applied_mp3s = 0
        for r in report.get("audio_all_files", []):
            live_path = Path(r["src"])
            rel_path = live_path.relative_to(REPO_ROOT / "assets")
            bak_path = backup_root / rel_path
            bak_path.parent.mkdir(parents=True, exist_ok=True)
            if not bak_path.exists():
                shutil.copy2(live_path, bak_path)
            opt_path = Path(r["dst"])
            tmp_live = live_path.with_suffix(".tmp.mp3")
            shutil.copy2(opt_path, tmp_live)
            os.replace(tmp_live, live_path)
            applied_mp3s += 1

        # Recompute grand totals against true backup sizes
        pdf_orig = sum((backup_root / Path(r["src"]).relative_to(REPO_ROOT / "assets")).stat().st_size for r in report["pdfs"])
        pdf_opt = sum(Path(r["src"]).stat().st_size for r in report["pdfs"])
        aud_orig = sum((backup_root / Path(r["src"]).relative_to(REPO_ROOT / "assets")).stat().st_size for r in report.get("audio_all_files", []))
        aud_opt = sum(Path(r["src"]).stat().st_size for r in report.get("audio_all_files", []))
        grand_orig = pdf_orig + aud_orig
        grand_opt = pdf_opt + aud_opt
        full_summary = {
            "backup_dir": str(backup_root),
            "applied_pdfs": applied_pdfs,
            "applied_mp3s": applied_mp3s,
            "pdfs_orig_mb": round(pdf_orig / (1024 * 1024), 2),
            "pdfs_opt_mb": round(pdf_opt / (1024 * 1024), 2),
            "mp3s_orig_mb": round(aud_orig / (1024 * 1024), 2),
            "mp3s_opt_mb": round(aud_opt / (1024 * 1024), 2),
            "grand_orig_mb": round(grand_orig / (1024 * 1024), 2),
            "grand_opt_mb": round(grand_opt / (1024 * 1024), 2),
            "grand_reduction_pct": round((1.0 - grand_opt / grand_orig) * 100.0, 1) if grand_orig else 0.0,
            "pdfs": report["pdfs"],
            "audio_summary": report.get("audio_all_summary", {}),
        }
        full_report_path = out_root / "full_hsk123_media_report.json"
        full_report_path.write_text(json.dumps(full_summary, ensure_ascii=False, indent=2), encoding="utf-8")
        print(
            f"[APPLIED LOCAL] {applied_pdfs} PDFs + {applied_mp3s} MP3s -> "
            f"{full_summary['grand_orig_mb']} MiB -> {full_summary['grand_opt_mb']} MiB "
            f"(-{full_summary['grand_reduction_pct']}%). Backup at {backup_root}",
            flush=True,
        )

    if report["pdfs"]:
        print("[VISUAL] Generating 100% zoom & overlay alignment images ...", flush=True)
        report["comparison_images"] = generate_comparison_images(out_root, report["pdfs"])

    report_path = out_root / "optimization_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[DONE] Report saved to {report_path}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
