import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const DOCS_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../../docs/videos');
const QA_FRAMES_DIR = path.join(STUDIO_ROOT, 'out/qa-frames');

const manifest = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/audio-manifest.json'), 'utf8')
);

fs.mkdirSync(QA_FRAMES_DIR, { recursive: true });

let failures = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error(`  [FAIL] ${msg}`);
    failures += 1;
  } else {
    console.log(`  [PASS] ${msg}`);
  }
}

for (const [vidId, info] of Object.entries(manifest.videos)) {
  const mp4Path = path.join(DOCS_VIDEOS_DIR, info.outputFile);
  console.log(`\n[Verify] Kiểm định ${info.outputFile} ...`);
  if (!fs.existsSync(mp4Path)) {
    assert(false, `Không tìm thấy file ${mp4Path}`);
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

  assert(Boolean(vStream), 'Có luồng video');
  assert(Boolean(aStream), 'Có luồng âm thanh tiếng Việt');
  if (vStream) {
    assert(vStream.width === 1920 && vStream.height === 1080, `Độ phân giải Full HD 1920x1080 (thực tế: ${vStream.width}x${vStream.height})`);
    assert(vStream.codec_name === 'h264', `Codec H.264 tương thích Zalo/YouTube/iOS/Android (${vStream.codec_name})`);
    assert(vStream.pix_fmt === 'yuv420p', `Pixel format yuv420p chuẩn phát đa thiết bị (${vStream.pix_fmt})`);
    assert(vStream.color_range === 'tv', `Color range chuẩn broadcast/mobile tv (${vStream.color_range})`);
    assert(vStream.color_space === 'bt709', `Color space chuẩn HD bt709 (${vStream.color_space})`);
  }
  // Verify +faststart: moov atom must appear before mdat atom in MP4 header
  {
    const fd = fs.openSync(mp4Path, 'r');
    const headBuf = Buffer.alloc(Math.min(256 * 1024, sizeBytes));
    fs.readSync(fd, headBuf, 0, headBuf.length, 0);
    fs.closeSync(fd);
    const moovIdx = headBuf.indexOf(Buffer.from('moov'));
    const mdatIdx = headBuf.indexOf(Buffer.from('mdat'));
    assert(
      moovIdx !== -1 && (mdatIdx === -1 || moovIdx < mdatIdx),
      `MP4 +faststart (moov@${moovIdx} trước mdat@${mdatIdx}) phát tức thì trên Zalo/Mobile`
    );
  }
  if (aStream) {
    assert(aStream.codec_name === 'aac', `Audio codec AAC (${aStream.codec_name})`);
    assert(Number(aStream.sample_rate) >= 44100, `Tần số lấy mẫu >= 44.1kHz (${aStream.sample_rate}Hz)`);
  }
  assert(
    Math.abs(duration - info.totalSeconds) <= 1.2,
    `Thời lượng khớp kịch bản (${duration.toFixed(1)}s vs dự kiến ${info.totalSeconds}s)`
  );
  assert(sizeBytes > 500_000, `Dung lượng hợp lệ (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB)`);

  // Check audio is genuinely non-silent via FFmpeg volumedetect (writes to stderr)
  const volProc = spawnSync(
    'ffmpeg',
    ['-i', mp4Path, '-af', 'volumedetect', '-f', 'null', '-'],
    { encoding: 'utf8' }
  );
  const volStderr = String(volProc.stderr || '');
  const meanMatch = volStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const maxMatch = volStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const meanDb = meanMatch ? Number(meanMatch[1]) : -99;
  const maxDb = maxMatch ? Number(maxMatch[1]) : -99;
  assert(
    meanDb > -42 && maxDb > -12,
    `Âm thanh giọng đọc rõ nét, không bị câm (mean=${meanDb} dB, peak=${maxDb} dB)`
  );

  // Extract 4 QA key frames evenly distributed across the video (Title, Early, Mid, Late)
  const sampleFractions = [0.04, 0.32, 0.62, 0.88];
  for (let i = 0; i < sampleFractions.length; i += 1) {
    const ts = Math.max(1, duration * sampleFractions[i]).toFixed(2);
    const frameOut = path.join(QA_FRAMES_DIR, `${vidId}_frame${i + 1}.png`);
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', ts, '-i', mp4Path, '-frames:v', '1', frameOut],
      { stdio: 'ignore' }
    );
  }
  console.log(`  [QA] Đã xuất 4 khung hình kiểm tra thị giác tại out/qa-frames/${vidId}_frame*.png`);
}

console.log(`\n[Verify] Kết quả tổng: ${failures === 0 ? 'ALL PASSED (0 lỗi)' : `${failures} lỗi`}`);
process.exit(failures === 0 ? 0 : 1);
