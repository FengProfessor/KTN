import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(STUDIO_ROOT, 'out');
const DOCS_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../../docs/videos');

const scriptsData = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/video-scripts.json'), 'utf8')
);

const targetArg = (process.argv[2] || 'all').toLowerCase();
const requestedIds = targetArg.split(',').map((s) => s.trim()).filter(Boolean);
const videosToRender = scriptsData.videos.filter(
  (v) => targetArg === 'all' || requestedIds.includes(v.id) || requestedIds.includes(v.compositionId.toLowerCase())
);

if (videosToRender.length === 0) {
  const validList = scriptsData.videos.map((v) => v.id).join(' | ');
  console.error(`[Render] Không tìm thấy video khớp tham số "${targetArg}". Dùng: all | ${validList}`);
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(DOCS_VIDEOS_DIR, { recursive: true });

// Use local installed Chrome if available to avoid extra browser downloads
function resolveBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function main() {
  const t0 = Date.now();
  console.log('[Render] Đang đóng gói dự án Remotion (Webpack bundle)...');
  const serveUrl = await bundle({
    entryPoint: path.join(STUDIO_ROOT, 'src/index.ts'),
    publicDir: path.join(STUDIO_ROOT, 'public'),
  });
  console.log(`[Render] Bundle hoàn tất sau ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const browserExecutable = resolveBrowserExecutable();
  const cpuCount = os.cpus().length || 4;
  const concurrency = Math.max(2, Math.min(8, Math.floor(cpuCount * 0.6)));
  console.log(`[Render] Browser: ${browserExecutable || 'Remotion default'} · Concurrency: ${concurrency}`);

  for (const video of videosToRender) {
    const startVid = Date.now();
    const outPath = path.join(OUT_DIR, video.outputFile);
    const docsPath = path.join(DOCS_VIDEOS_DIR, video.outputFile);

    const composition = await selectComposition({
      serveUrl,
      id: video.compositionId,
      inputProps: { videoId: video.id },
      browserExecutable,
    });

    console.log(
      `\n[Render] Bắt đầu render "${video.outputFile}" (${composition.width}x${composition.height} @ ${composition.fps}fps · ${composition.durationInFrames} frames = ${(composition.durationInFrames / composition.fps).toFixed(1)}s)...`
    );

    let lastPct = -1;
    // Normalize to strict yuv420p + bt709 + faststart so MP4 plays reliably on Zalo/iOS/Android/Windows
    const rawOutPath = path.join(OUT_DIR, `raw_${video.outputFile}`);
    try {
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        pixelFormat: 'yuv420p',
        audioCodec: 'aac',
        audioBitrate: '192k',
        crf: 16,
        x264Preset: 'veryfast',
        outputLocation: rawOutPath,
        inputProps: { videoId: video.id },
        browserExecutable,
        concurrency,
        imageFormat: 'jpeg',
        jpegQuality: 92,
        onProgress: ({ progress }) => {
          const pct = Math.floor(progress * 100);
          if (pct >= lastPct + 10 || pct === 100) {
            lastPct = pct;
            console.log(`  [${video.id}] ${pct}%`);
          }
        },
      });

      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-i',
          rawOutPath,
          '-vf',
          'scale=in_range=full:out_range=tv,format=yuv420p',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level',
          '4.1',
          '-pix_fmt',
          'yuv420p',
          '-color_range',
          'tv',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-crf',
          '20',
          '-preset',
          'medium',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          outPath,
        ],
        { stdio: 'inherit' }
      );
    } finally {
      fs.rmSync(rawOutPath, { force: true });
    }

    fs.copyFileSync(outPath, docsPath);
    const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
    console.log(
      `[Render] HOÀN TẤT ${video.outputFile} (${sizeMb} MB) trong ${((Date.now() - startVid) / 1000).toFixed(1)}s -> ${docsPath}`
    );
  }

  console.log(`\n[Render] Toàn bộ render hoàn tất sau ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
}

main().catch((err) => {
  console.error('[Render] FAILED:', err);
  process.exit(1);
});
