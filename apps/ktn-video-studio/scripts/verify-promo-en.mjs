import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const DOCS_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../../docs/videos');
const WEB_V2_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../ktn-web-v2/public/videos');
const QA_DIR = path.join(STUDIO_ROOT, 'out/qa-promo-en');

const promoScripts = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/promo-scripts-en.json'), 'utf8')
);
const promoAudio = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/promo-audio-en-manifest.json'), 'utf8')
);

fs.mkdirSync(QA_DIR, { recursive: true });

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`  [FAIL] ${msg}`);
    failures += 1;
  } else {
    console.log(`  [PASS] ${msg}`);
  }
}

const checks = [
  { id: 'desktop', file: promoScripts.meta.desktopOutput, webFile: 'student-intro-desktop-en.mp4', w: 1920, h: 1080 },
  { id: 'mobile', file: promoScripts.meta.mobileOutput, webFile: 'student-intro-mobile-en.mp4', w: 1080, h: 1920 },
];

for (const c of checks) {
  const mp4Path = path.join(DOCS_VIDEOS_DIR, c.file);
  const webPath = path.join(WEB_V2_VIDEOS_DIR, c.webFile);
  console.log(`\n[VerifyPromoEN] Checking ${c.file} (${c.w}x${c.h}) ...`);
  if (!fs.existsSync(mp4Path) || !fs.existsSync(webPath)) {
    assert(false, `Missing file ${mp4Path} or ${webPath}`);
    continue;
  }

  const probeJson = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4Path],
    { encoding: 'utf8' }
  );
  const meta = JSON.parse(probeJson);
  const vStream = meta.streams.find((s) => s.codec_type === 'video');
  const aStream = meta.streams.find((s) => s.codec_type === 'audio');
  const duration = Number(meta.format.duration || 0);
  const sizeBytes = Number(meta.format.size || 0);
  const sizeMb = sizeBytes / (1024 * 1024);

  assert(Boolean(vStream), 'Has video stream');
  assert(Boolean(aStream), 'Has EN audio + BGM stream');
  if (vStream) {
    assert(vStream.width === c.w && vStream.height === c.h, `Resolution ${c.w}x${c.h} (actual: ${vStream.width}x${vStream.height})`);
    assert(vStream.codec_name === 'h264', `Codec H.264 (${vStream.codec_name})`);
    assert(vStream.pix_fmt === 'yuv420p', `Pixel format yuv420p (${vStream.pix_fmt})`);
    assert(vStream.color_range === 'tv', `Color range tv (${vStream.color_range})`);
    assert(vStream.color_space === 'bt709', `Color space bt709 (${vStream.color_space})`);
  }

  const fd = fs.openSync(mp4Path, 'r');
  const headBuf = Buffer.alloc(Math.min(256 * 1024, sizeBytes));
  fs.readSync(fd, headBuf, 0, headBuf.length, 0);
  fs.closeSync(fd);
  const moovIdx = headBuf.indexOf(Buffer.from('moov'));
  const mdatIdx = headBuf.indexOf(Buffer.from('mdat'));
  assert(
    moovIdx !== -1 && (mdatIdx === -1 || moovIdx < mdatIdx),
    `MP4 +faststart (moov@${moovIdx} before mdat@${mdatIdx})`
  );

  if (aStream) {
    assert(aStream.codec_name === 'aac', `Audio codec AAC (${aStream.codec_name})`);
    assert(Number(aStream.sample_rate) >= 44100, `Sample rate ${aStream.sample_rate}Hz`);
  }

  const variantAudio = promoAudio.variants?.[c.id] || promoAudio;
  const expectedSeconds = Number(variantAudio.totalSeconds || promoAudio.totalSeconds);
  const variantScenes = variantAudio.scenes || promoAudio.scenes || [];

  assert(
    Math.abs(duration - expectedSeconds) <= 1.2,
    `Duration matches manifest (${duration.toFixed(2)}s vs ${expectedSeconds}s)`
  );
  assert(
    sizeBytes > 500_000 && sizeMb < 35,
    `Fast loading size (${sizeMb.toFixed(2)} MB < 35 MB)`
  );

  const volProc = spawnSync(
    'ffmpeg',
    ['-i', mp4Path, '-af', 'volumedetect', '-f', 'null', '-'],
    { encoding: 'utf8' }
  );
  const volStderr = String(volProc.stderr || '');
  const meanDb = Number((volStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/) || [])[1] ?? -99);
  const maxDb = Number((volStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/) || [])[1] ?? -99);
  assert(
    meanDb > -38 && maxDb > -12,
    `Clear audio loudness (mean=${meanDb} dB, peak=${maxDb} dB)`
  );

  const fps = promoAudio.fps || 30;
  variantScenes.forEach((sc, idx) => {
    const midFrame = sc.fromFrame + Math.floor(sc.durationFrames * 0.58);
    const ts = (midFrame / fps).toFixed(2);
    const frameOut = path.join(QA_DIR, `${c.id}_s${idx + 1}_${sc.id}.png`);
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', ts, '-i', mp4Path, '-frames:v', '1', frameOut],
      { stdio: 'ignore' }
    );
  });
  console.log(`  [QA] Exported ${variantScenes.length} inspection frames to out/qa-promo-en/${c.id}_s*.png`);
}

console.log(`\n[VerifyPromoEN] Result: ${failures === 0 ? 'ALL PASSED (0 errors)' : `${failures} errors`}`);
process.exit(failures === 0 ? 0 : 1);
