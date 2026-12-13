import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const ASSETS_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../../assets/videos');
const QA_DIR = path.join(STUDIO_ROOT, 'out/qa-homepage-demo');

const scripts = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/homepage-demo-scripts.json'), 'utf8')
);
const audioManifest = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/homepage-demo-audio-manifest.json'), 'utf8')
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
  { id: 'web_desktop', track: 'web', variant: 'desktop', file: scripts.tracks.web.meta.desktopOutput, w: 1920, h: 1080 },
  { id: 'web_mobile', track: 'web', variant: 'mobile', file: scripts.tracks.web.meta.mobileOutput, w: 1080, h: 1920 },
  { id: 'zoom_desktop', track: 'zoom', variant: 'desktop', file: scripts.tracks.zoom.meta.desktopOutput, w: 1920, h: 1080 },
  { id: 'zoom_mobile', track: 'zoom', variant: 'mobile', file: scripts.tracks.zoom.meta.mobileOutput, w: 1080, h: 1920 },
];

for (const c of checks) {
  const mp4Path = path.join(ASSETS_VIDEOS_DIR, c.file);
  console.log(`\n[VerifyHomeDemo] Kiểm định ${c.file} (${c.w}x${c.h}) ...`);
  if (!fs.existsSync(mp4Path)) {
    assert(false, `Thiếu file ${mp4Path}`);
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

  assert(Boolean(vStream), 'Có luồng video');
  assert(Boolean(aStream), 'Có luồng âm thanh tiếng Việt + nhạc nền');
  if (vStream) {
    assert(vStream.width === c.w && vStream.height === c.h, `Độ phân giải chuẩn ${c.w}x${c.h} (thực tế: ${vStream.width}x${vStream.height})`);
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
    `MP4 +faststart (moov@${moovIdx} trước mdat@${mdatIdx})`
  );

  if (aStream) {
    assert(aStream.codec_name === 'aac', `Audio codec AAC (${aStream.codec_name})`);
    assert(Number(aStream.sample_rate) >= 44100, `Sample rate ${aStream.sample_rate}Hz`);
  }

  const trackManifest = audioManifest.tracks[c.track];
  const expectedSeconds = Number(trackManifest.totalSeconds || 0);
  assert(
    Math.abs(duration - expectedSeconds) <= 1.5,
    `Thời lượng khớp kịch bản (${duration.toFixed(2)}s vs ${expectedSeconds}s)`
  );
  assert(
    sizeBytes > 1_000_000 && sizeMb <= 45,
    `Dung lượng hợp lệ (${sizeMb.toFixed(2)} MB <= 45 MB)`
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
    `Âm lượng rõ nét (mean=${meanDb} dB, peak=${maxDb} dB)`
  );

  const fps = audioManifest.fps || 30;
  const scenes = trackManifest.scenes || [];
  scenes.forEach((sc, idx) => {
    const midFrame = sc.fromFrame + Math.floor(sc.durationFrames * 0.58);
    const ts = (midFrame / fps).toFixed(2);
    const frameOut = path.join(QA_DIR, `${c.track}_${c.variant}_s${String(idx + 1).padStart(2, '0')}_${sc.id}.png`);
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', ts, '-i', mp4Path, '-frames:v', '1', frameOut],
      { stdio: 'ignore' }
    );
  });
  console.log(`  [QA] Đã xuất ${scenes.length} khung hình kiểm tra tại out/qa-homepage-demo/${c.track}_${c.variant}_s*.png`);
}

console.log(`\n[VerifyHomeDemo] Kết quả: ${failures === 0 ? 'ALL PASSED (0 lỗi)' : `${failures} lỗi`}`);
process.exit(failures === 0 ? 0 : 1);
