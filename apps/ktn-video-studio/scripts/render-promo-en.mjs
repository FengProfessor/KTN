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
const WEB_V2_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../ktn-web-v2/public/videos');

const promoScripts = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/promo-scripts-en.json'), 'utf8')
);

const TARGETS = [
  {
    id: 'desktop',
    compositionId: 'KtnStudentIntroDesktopEn',
    variant: 'desktop',
    outputFile: promoScripts.meta.desktopOutput,
    webPublicName: 'student-intro-desktop-en.mp4',
  },
  {
    id: 'mobile',
    compositionId: 'KtnStudentIntroMobileEn',
    variant: 'mobile',
    outputFile: promoScripts.meta.mobileOutput,
    webPublicName: 'student-intro-mobile-en.mp4',
  },
];

const targetArg = (process.argv[2] || 'all').toLowerCase();
const selected = TARGETS.filter(
  (t) => targetArg === 'all' || targetArg.split(',').includes(t.id)
);

if (selected.length === 0) {
  console.error('[RenderPromoEN] Valid args: all | desktop | mobile');
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(DOCS_VIDEOS_DIR, { recursive: true });
fs.mkdirSync(WEB_V2_VIDEOS_DIR, { recursive: true });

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
  console.log('[RenderPromoEN] Bundling Remotion project...');
  const serveUrl = await bundle({
    entryPoint: path.join(STUDIO_ROOT, 'src/index.ts'),
    publicDir: path.join(STUDIO_ROOT, 'public'),
  });

  const browserExecutable = resolveBrowserExecutable();
  const cpuCount = os.cpus().length || 4;
  const concurrency = Math.max(2, Math.min(5, Math.floor(cpuCount * 0.5)));
  console.log(`[RenderPromoEN] Bundle ready (${((Date.now() - t0) / 1000).toFixed(1)}s). Concurrency: ${concurrency}`);

  for (const target of selected) {
    const startVid = Date.now();
    const outPath = path.join(OUT_DIR, target.outputFile);
    const docsPath = path.join(DOCS_VIDEOS_DIR, target.outputFile);
    const webPublicPath = path.join(WEB_V2_VIDEOS_DIR, target.webPublicName);
    const rawOutPath = path.join(OUT_DIR, `raw_${target.outputFile}`);

    const composition = await selectComposition({
      serveUrl,
      id: target.compositionId,
      inputProps: { variant: target.variant, lang: 'en' },
      browserExecutable,
    });

    console.log(
      `\n[RenderPromoEN] Rendering "${target.outputFile}" (${composition.width}x${composition.height} @ ${composition.fps}fps · ${composition.durationInFrames} frames)...`
    );

    let lastPct = -1;
    try {
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        pixelFormat: 'yuv420p',
        audioCodec: 'aac',
        audioBitrate: '192k',
        crf: 17,
        x264Preset: 'veryfast',
        outputLocation: rawOutPath,
        inputProps: { variant: target.variant, lang: 'en' },
        browserExecutable,
        concurrency,
        timeoutInMilliseconds: 60000,
        imageFormat: 'jpeg',
        jpegQuality: 92,
        onProgress: ({ progress }) => {
          const pct = Math.floor(progress * 100);
          if (pct >= lastPct + 15 || pct === 100) {
            lastPct = pct;
            console.log(`  [${target.id}] ${pct}%`);
          }
        },
      });

      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v', 'error',
          '-i', rawOutPath,
          '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
          '-c:v', 'libx264',
          '-profile:v', 'high',
          '-level', '4.1',
          '-pix_fmt', 'yuv420p',
          '-color_range', 'tv',
          '-colorspace', 'bt709',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-crf', '20',
          '-preset', 'medium',
          '-c:a', 'aac',
          '-b:a', '160k',
          '-ar', '48000',
          '-movflags', '+faststart',
          outPath,
        ],
        { stdio: 'inherit' }
      );
    } finally {
      fs.rmSync(rawOutPath, { force: true });
    }

    fs.copyFileSync(outPath, docsPath);
    fs.copyFileSync(outPath, webPublicPath);
    const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
    console.log(
      `[RenderPromoEN] DONE ${target.outputFile} (${sizeMb} MB) in ${((Date.now() - startVid) / 1000).toFixed(1)}s -> ${webPublicPath}`
    );
  }
}

main().catch((err) => {
  console.error('[RenderPromoEN] FAILED:', err);
  process.exit(1);
});
