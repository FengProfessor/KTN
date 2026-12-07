"""Extract crisp WebP illustrations from scanned HSK 1 & HSK 2 SBT PDFs."""
import os
import fitz
from PIL import Image, ImageChops, ImageDraw

REPO_ROOT = r"d:\Vibe\khongtunhi_sofl_style"
HSK1_PDF = os.path.join(REPO_ROOT, "assets", "hsk1", "docs", "HSK1_SBT.pdf")
HSK2_PDF = os.path.join(REPO_ROOT, "assets", "hsk2", "docs", "HSK2_SBT.pdf")
CROP_ROOT = os.path.join(
    REPO_ROOT,
    "apps",
    "ktn-web-v2",
    "src",
    "features",
    "learning",
    "assets",
    "sbt-crops",
)
VERIFY_SHEET = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\sbt_crops_verify.png"

# Normalized boxes: (pdf_path, pdf_page_1idx, out_rel, (x0, y0, x1, y1))
SPECS = [
    # HSK 1 Lesson 4 (PDF 26: Q1-Q3)
    (HSK1_PDF, 26, "hsk1-l4/q1_a.webp", (0.200, 0.542, 0.415, 0.638)),
    (HSK1_PDF, 26, "hsk1-l4/q1_b.webp", (0.432, 0.542, 0.648, 0.638)),
    (HSK1_PDF, 26, "hsk1-l4/q1_c.webp", (0.665, 0.542, 0.880, 0.638)),
    (HSK1_PDF, 26, "hsk1-l4/q2_a.webp", (0.200, 0.671, 0.415, 0.766)),
    (HSK1_PDF, 26, "hsk1-l4/q2_b.webp", (0.432, 0.671, 0.648, 0.766)),
    (HSK1_PDF, 26, "hsk1-l4/q2_c.webp", (0.665, 0.671, 0.880, 0.766)),
    (HSK1_PDF, 26, "hsk1-l4/q3_a.webp", (0.200, 0.798, 0.415, 0.892)),
    (HSK1_PDF, 26, "hsk1-l4/q3_b.webp", (0.432, 0.798, 0.648, 0.892)),
    (HSK1_PDF, 26, "hsk1-l4/q3_c.webp", (0.665, 0.798, 0.880, 0.892)),
    # HSK 1 Lesson 4 (PDF 27: Q6-Q8 photo bank A-D)
    (HSK1_PDF, 27, "hsk1-l4/part3_a.webp", (0.275, 0.578, 0.455, 0.668)),
    (HSK1_PDF, 27, "hsk1-l4/part3_b.webp", (0.635, 0.578, 0.865, 0.668)),
    (HSK1_PDF, 27, "hsk1-l4/part3_c.webp", (0.250, 0.692, 0.455, 0.790)),
    (HSK1_PDF, 27, "hsk1-l4/part3_d.webp", (0.635, 0.692, 0.865, 0.790)),
    # HSK 1 Lesson 4 (PDF 29: Q11-Q13 photo bank A-D)
    (HSK1_PDF, 29, "hsk1-l4/read1_a.webp", (0.315, 0.246, 0.450, 0.328)),
    (HSK1_PDF, 29, "hsk1-l4/read1_b.webp", (0.700, 0.246, 0.825, 0.328)),
    (HSK1_PDF, 29, "hsk1-l4/read1_c.webp", (0.285, 0.340, 0.460, 0.415)),
    (HSK1_PDF, 29, "hsk1-l4/read1_d.webp", (0.650, 0.340, 0.875, 0.415)),

    # HSK 2 Lesson 1 (PDF 13: Q1-Q2, PDF 14: Q3 + Q4-6, PDF 16: Q11-13)
    (HSK2_PDF, 13, "hsk2-l1/q1_a.webp", (0.242, 0.658, 0.428, 0.728)),
    (HSK2_PDF, 13, "hsk2-l1/q1_b.webp", (0.455, 0.658, 0.645, 0.728)),
    (HSK2_PDF, 13, "hsk2-l1/q1_c.webp", (0.672, 0.658, 0.858, 0.728)),
    (HSK2_PDF, 13, "hsk2-l1/q2_a.webp", (0.242, 0.806, 0.428, 0.878)),
    (HSK2_PDF, 13, "hsk2-l1/q2_b.webp", (0.455, 0.806, 0.645, 0.878)),
    (HSK2_PDF, 13, "hsk2-l1/q2_c.webp", (0.672, 0.806, 0.858, 0.878)),
    (HSK2_PDF, 14, "hsk2-l1/q3_a.webp", (0.165, 0.088, 0.372, 0.178)),
    (HSK2_PDF, 14, "hsk2-l1/q3_b.webp", (0.405, 0.088, 0.615, 0.178)),
    (HSK2_PDF, 14, "hsk2-l1/q3_c.webp", (0.638, 0.088, 0.845, 0.178)),
    # HSK 2 Lesson 1 Part 2 (Q4-6)
    (HSK2_PDF, 14, "hsk2-l1/part2_a.webp", (0.195, 0.422, 0.410, 0.502)),
    (HSK2_PDF, 14, "hsk2-l1/part2_b.webp", (0.585, 0.422, 0.800, 0.502)),
    (HSK2_PDF, 14, "hsk2-l1/part2_c.webp", (0.195, 0.514, 0.410, 0.596)),
    (HSK2_PDF, 14, "hsk2-l1/part2_d.webp", (0.635, 0.508, 0.775, 0.618)),
    # HSK 2 Lesson 1 Reading Part 1 (Q11-13)
    (HSK2_PDF, 16, "hsk2-l1/read1_a.webp", (0.205, 0.258, 0.412, 0.340)),
    (HSK2_PDF, 16, "hsk2-l1/read1_b.webp", (0.595, 0.258, 0.815, 0.340)),
    (HSK2_PDF, 16, "hsk2-l1/read1_c.webp", (0.205, 0.350, 0.412, 0.432)),
    (HSK2_PDF, 16, "hsk2-l1/read1_d.webp", (0.650, 0.346, 0.770, 0.448)),
]


def trim_white(img: Image.Image) -> Image.Image:
    bg = Image.new("RGB", img.size, (255, 255, 255))
    diff = ImageChops.difference(img.convert("RGB"), bg)
    # boost threshold to ignore near-white scanner noise
    diff = diff.point(lambda x: 0 if x < 18 else 255)
    bbox = diff.getbbox()
    if not bbox:
        return img
    pad = 6
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(img.width, bbox[2] + pad)
    y1 = min(img.height, bbox[3] + pad)
    return img.crop((x0, y0, x1, y1))


def main():
    docs = {}
    saved_items = []
    for pdf_path, page_num, out_rel, (nx0, ny0, nx1, ny1) in SPECS:
        if pdf_path not in docs:
            docs[pdf_path] = fitz.open(pdf_path)
        doc = docs[pdf_path]
        page = doc[page_num - 1]
        r = page.rect
        clip = fitz.Rect(r.width * nx0, r.height * ny0, r.width * nx1, r.height * ny1)
        pix = page.get_pixmap(dpi=180, clip=clip)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img = trim_white(img)
        if img.width > 420:
            ratio = 420 / img.width
            img = img.resize((420, max(1, int(img.height * ratio))), Image.Resampling.LANCZOS)
        out_path = os.path.join(CROP_ROOT, out_rel)
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        img.save(out_path, "WEBP", quality=84)
        saved_items.append((out_rel, out_path, os.path.getsize(out_path)))

    for doc in docs.values():
        doc.close()

    # Build verification contact sheet
    cols = 6
    cell_w, cell_h = 220, 175
    rows = (len(saved_items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (245, 245, 244))
    draw = ImageDraw.Draw(sheet)
    for idx, (rel, fpath, sz) in enumerate(saved_items):
        r, c = idx // cols, idx % cols
        x0, y0 = c * cell_w, r * cell_h
        im = Image.open(fpath)
        im.thumbnail((cell_w - 16, cell_h - 34))
        px = x0 + (cell_w - im.width) // 2
        py = y0 + 24 + (cell_h - 32 - im.height) // 2
        sheet.paste(im, (px, py))
        draw.rectangle([x0 + 2, y0 + 2, x0 + cell_w - 2, y0 + cell_h - 2], outline=(214, 211, 209))
        draw.text((x0 + 6, y0 + 5), f"{rel} ({sz//1024}K)", fill=(153, 27, 27))

    os.makedirs(os.path.dirname(VERIFY_SHEET), exist_ok=True)
    sheet.save(VERIFY_SHEET)
    total_kb = sum(x[2] for x in saved_items) / 1024
    print(f"Saved {len(saved_items)} WebP crops (total {total_kb:.1f} KB) -> {VERIFY_SHEET}")


if __name__ == "__main__":
    main()
