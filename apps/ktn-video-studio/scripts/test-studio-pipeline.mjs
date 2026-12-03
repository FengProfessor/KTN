import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const DOCS_VIDEOS_DIR = path.resolve(STUDIO_ROOT, '../../docs/videos');

const scriptsData = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/video-scripts.json'), 'utf8')
);
const capturesData = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/captures.json'), 'utf8')
);
const audioManifest = JSON.parse(
  fs.readFileSync(path.join(STUDIO_ROOT, 'src/data/audio-manifest.json'), 'utf8')
);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  [FAIL] ${name}\n         ${err instanceof Error ? err.message : String(err)}`);
    failed += 1;
  }
}

console.log('=== KTN Video Studio — Automated Pipeline & Quality Test Suite ===\n');

console.log('1. Typography & Anti-AI-Font Integrity');
test('Be Vietnam Pro Vietnamese WOFF2 font files are bundled locally', () => {
  const fontDir = path.join(STUDIO_ROOT, 'node_modules/@fontsource/be-vietnam-pro/files');
  assert.ok(fs.existsSync(fontDir), 'Missing @fontsource/be-vietnam-pro/files directory');
  const vnFiles = fs.readdirSync(fontDir).filter((f) => f.includes('vietnamese') && f.endsWith('.woff2'));
  assert.ok(vnFiles.length >= 5, `Expected >=5 Vietnamese WOFF2 weights, found ${vnFiles.length}`);
});

test('theme.ts imports bundled Be Vietnam Pro & JetBrains Mono fonts', () => {
  const themeSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'src/styles/theme.ts'), 'utf8');
  assert.ok(themeSrc.includes("@fontsource/be-vietnam-pro/400.css"));
  assert.ok(themeSrc.includes("@fontsource/be-vietnam-pro/700.css"));
  assert.ok(themeSrc.includes("@fontsource/be-vietnam-pro/800.css"));
  assert.ok(themeSrc.includes('"Be Vietnam Pro"'));
});

console.log('\n2. Script, Captures & Official Pricing Alignment (23/11/2026)');
test('All 8 required videos are defined (01–08 KTN full suite)', () => {
  const ids = scriptsData.videos.map((v) => v.id);
  assert.deepEqual(ids, [
    'advisor',
    'manager',
    'scenarios',
    'web_ktn',
    'web_giasu',
    'student',
    'teacher',
    'admin_ops',
  ]);
});

test('Every browser_demo / push_devices screenKey and target box is NON-NULL and within bounds', () => {
  assert.ok(!/-test\b/i.test(scriptsData.brand.loginUrl || ''), 'brand.loginUrl must not contain -test');
  assert.ok(!/-test\b/i.test(scriptsData.brand.publicConsultUrl || ''), 'brand.publicConsultUrl must not contain -test');
  for (const video of scriptsData.videos) {
    for (const scene of video.scenes) {
      if (scene.urlBar) {
        assert.ok(
          !/^https?:\/\//i.test(scene.urlBar),
          `urlBar must omit protocol because BrowserStage adds https:// (${scene.id}: ${scene.urlBar})`
        );
        assert.ok(
          !/-test\b/i.test(scene.urlBar),
          `urlBar must not contain -test (${scene.id}: ${scene.urlBar})`
        );
      }
      if (scene.urlFooterValue) {
        assert.ok(
          !/-test\b/i.test(scene.urlFooterValue),
          `urlFooterValue must not contain -test (${scene.id}: ${scene.urlFooterValue})`
        );
      }
      if (scene.screenKey) {
        const cap = capturesData.screens[scene.screenKey];
        assert.ok(cap, `Missing capture for screenKey="${scene.screenKey}" in scene "${scene.id}"`);
        const absImg = path.join(STUDIO_ROOT, 'public', cap.file);
        assert.ok(fs.existsSync(absImg), `Captured PNG missing on disk: ${absImg}`);
        assert.ok(fs.statSync(absImg).size > 20_000, `Captured PNG unexpectedly small: ${absImg}`);

        if (scene.kind === 'push_devices') {
          const pushBox = cap.targets?.pushBtn;
          assert.ok(pushBox, `Missing/null pushBtn target in ${scene.screenKey}`);
        }

        if (Array.isArray(scene.steps)) {
          for (const step of scene.steps) {
            const box = cap.targets?.[step.target];
            assert.ok(
              box && typeof box === 'object',
              `Missing/null target "${step.target}" in screen "${scene.screenKey}" for scene "${scene.id}"`
            );
            assert.ok(box.cx >= 0 && box.cx <= 1, `Out-of-bounds cx for ${scene.screenKey}.${step.target}`);
            assert.ok(box.cy >= 0 && box.cy <= 1, `Out-of-bounds cy for ${scene.screenKey}.${step.target}`);
            assert.ok(box.w > 0 && box.h > 0, `Zero-size box for ${scene.screenKey}.${step.target}`);

            // Verify computeEffectiveZoom keeps the box within viewport bounds
            const desired = step.zoom ?? 1.24;
            const maxForW = 0.82 / box.w;
            const maxForH = 0.76 / box.h;
            const effectiveZoom = Math.max(1.0, Math.min(1.55, Math.min(desired, maxForW, maxForH)));
            assert.ok(
              box.w * effectiveZoom <= 0.98 && box.h * effectiveZoom <= 0.98,
              `Box clips viewport at effectiveZoom=${effectiveZoom.toFixed(2)} for ${scene.screenKey}.${step.target}`
            );
          }
        }
      }
    }
  }
});

test('Voice gender alignment, natural Vietnamese TTS hygiene & real UI labels', () => {
  for (const video of scriptsData.videos) {
    for (const scene of video.scenes) {
      for (const seg of scene.segments) {
        // Male voices must never refer to themselves as "chị" / "anh xã chị"
        if (seg.voice === 'customer') {
          assert.ok(
            !/\b(chị|anh xã)\b/i.test(seg.spoken),
            `Male customer voice speaks female pronoun in ${scene.id}: ${seg.spoken}`
          );
        }
        // Female customer voice must not refer to herself as "anh" in first-person
        if (seg.voice === 'customer_female') {
          assert.ok(
            !/\b(nhà anh|con anh|anh muốn|anh chốt)\b/i.test(seg.spoken),
            `Female customer voice speaks male pronoun in ${scene.id}: ${seg.spoken}`
          );
        }
        // Avoid awkward Edge-TTS pronunciations
        assert.ok(
          !/\b0\d{2}\b/.test(seg.spoken),
          `Leading-zero number (e.g. 080) misread by TTS in ${scene.id}: ${seg.spoken}`
        );
        assert.ok(
          !/\bQ and A\b/i.test(seg.spoken),
          `English "Q and A" in Vietnamese TTS in ${scene.id}: ${seg.spoken}`
        );
        assert.ok(
          !/\bđoạn chat\b|\bkhung chat\b|\btab\b|\blink\b|\bfile\b|\bmicro\b|\bFlashcard\b/i.test(seg.spoken),
          `Avoid technical/English term (chat/tab/link/file/micro/Flashcard) in spoken TTS (${scene.id}): ${seg.spoken}`
        );
        // Avoid outdated UI filter label or developer snake_case in subtitles
        assert.ok(
          !seg.subtitle.includes('follow_up'),
          `Developer identifier follow_up leaked into subtitle (${scene.id})`
        );
        assert.ok(
          !seg.spoken.includes('Đang mở') && !seg.subtitle.includes('Đang mở'),
          `Outdated filter label "Đang mở" (real UI is "Bot") in ${scene.id}`
        );
      }
    }
  }

  // Ensure A2 technical jargon & dev routes are absent from scripts and TSX components
  const scriptsText = JSON.stringify(scriptsData);
  const compDir = path.join(STUDIO_ROOT, 'src/components');
  const compSrc = fs
    .readdirSync(compDir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => fs.readFileSync(path.join(compDir, f), 'utf8'))
    .join('\n');
  for (const banned of [
    'SKU',
    'LMS',
    'khung chat',
    'CHECK CHỖ TRỐNG',
    'tại /book-list',
    '/admin/more',
    'C S V',
    'không tử nhí',
    'chiết tự tượng hình',
    'ngữ pháp học thuật',
    'thẩm định học liệu',
    'Đánh giá lỗ hổng',
  ]) {
    assert.ok(!scriptsText.includes(banned), `Banned technical/typo phrase "${banned}" found in video-scripts.json`);
    assert.ok(!compSrc.includes(banned), `Banned technical/typo phrase "${banned}" found in src/components/*.tsx`);
  }
  assert.ok(!/\b(1m|2m|3m|60p|75p|90p)\b/.test(compSrc), 'Shorthand 1m/2m/3m/60p/75p/90p must not appear in TSX components');
});

test('getActiveSegment timeline holds cleanly with zero pre-pad or gap strobe', () => {
  // Mirror FrameChrome.tsx getActiveSegment contract against EVERY scene manifest
  const getActiveSegment = (segments, localFrame) => {
    if (segments.length === 0) return null;
    if (localFrame < segments[0].startFrame) return segments[0];
    let active = segments[0];
    for (let i = 0; i < segments.length; i += 1) {
      if (localFrame >= segments[i].startFrame) active = segments[i];
      else break;
    }
    return active;
  };
  const chromeSrc = fs.readFileSync(path.join(STUDIO_ROOT, 'src/components/FrameChrome.tsx'), 'utf8');
  assert.ok(
    chromeSrc.includes('if (localFrame < segments[0].startFrame)'),
    'FrameChrome.tsx getActiveSegment must guard pre-pad frames'
  );
  assert.ok(
    !chromeSrc.includes('seg.durationFrames + 6'),
    'FrameChrome.tsx must not use stale +6 gap window that drops frames between segments'
  );

  for (const m of Object.values(audioManifest.videos)) {
    for (const sc of m.scenes) {
      let prevIdx = 0;
      for (let f = 0; f < sc.durationFrames; f += 1) {
        const active = getActiveSegment(sc.segments, f);
        assert.ok(active, `Null active segment at frame ${f} of ${sc.id}`);
        assert.ok(
          active.index >= prevIdx,
          `Non-monotonic segment jump (${prevIdx} -> ${active.index}) at frame ${f} of ${sc.id}`
        );
        if (f < sc.segments[0].startFrame) {
          assert.equal(active.index, 0, `Pre-pad frame ${f} in ${sc.id} must show segment 0`);
        }
        prevIdx = active.index;
      }
    }
  }
});

test('Official 23/11/2026 pricing and safety rules appear accurately in scripts', () => {
  const fullText = JSON.stringify(scriptsData);
  for (const requiredToken of [
    '360.000đ',
    '1.080.000đ',
    '2.990.000đ',
    '200.000đ',
    '5.000.000đ',
    '4.500.000đ',
    '963.000đ',
    '1.500.000đ',
    'HSK-MINI',
    'MINI-01',
    'KIDS-01',
    'COMBO-6',
    'Bật TB máy',
    'Nhận ca',
    'VietQR',
    'SePay',
  ]) {
    assert.ok(fullText.includes(requiredToken), `Missing official term/price in video-scripts.json: ${requiredToken}`);
  }
});

console.log('\n3. Audio Synthesis & Frame-Accurate Timeline Integrity');
test('Every script segment has a valid MP3 and non-overlapping monotonic frame schedule', () => {
  const voicesUsed = new Set();
  for (const video of scriptsData.videos) {
    const m = audioManifest.videos[video.id];
    assert.ok(m, `Missing audio manifest for video "${video.id}"`);
    assert.equal(m.scenes.length, video.scenes.length, `Scene count mismatch for "${video.id}"`);

    let expectedSceneStart = 0;
    for (let i = 0; i < video.scenes.length; i += 1) {
      const scScript = video.scenes[i];
      const scMan = m.scenes[i];
      assert.equal(scMan.id, scScript.id);
      assert.equal(scMan.startFrame, expectedSceneStart, `Non-contiguous scene start in ${scMan.id}`);
      assert.equal(scMan.segments.length, scScript.segments.length, `Segment count mismatch in ${scMan.id}`);

      let prevSegEnd = 0;
      for (const seg of scMan.segments) {
        voicesUsed.add(seg.voice);
        const absMp3 = path.join(STUDIO_ROOT, 'public', seg.file);
        assert.ok(fs.existsSync(absMp3), `Missing audio MP3: ${absMp3}`);
        assert.ok(fs.statSync(absMp3).size > 8000, `Audio MP3 too small: ${absMp3}`);
        assert.ok(seg.startFrame >= prevSegEnd, `Overlapping audio segments in ${scMan.id}`);
        assert.ok(seg.durationFrames >= 15, `Unexpectedly short segment in ${scMan.id}`);
        prevSegEnd = seg.startFrame + seg.durationFrames;
      }
      assert.ok(scMan.durationFrames >= prevSegEnd, `Scene shorter than its audio in ${scMan.id}`);
      expectedSceneStart += scMan.durationFrames;
    }
    assert.equal(m.totalFrames, expectedSceneStart, `totalFrames mismatch for "${video.id}"`);
    assert.ok(
      m.totalSeconds >= 120 && m.totalSeconds <= 180,
      `Video "${video.id}" duration ${m.totalSeconds}s outside 2–3 minute target [120s, 180s]`
    );
  }
  const stuIds = scriptsData.videos.find((v) => v.id === 'student')?.scenes.map((s) => s.id) || [];
  assert.ok(stuIds.includes('st_02_home') && stuIds.includes('st_02b_schedule_click'), 'Student video must keep real schedule + click demo');
  const tchIds = scriptsData.videos.find((v) => v.id === 'teacher')?.scenes.map((s) => s.id) || [];
  assert.ok(tchIds.includes('tc_02_home_calendar') && tchIds.includes('tc_02b_schedule_click'), 'Teacher video must keep real schedule + click demo');
  assert.ok(voicesUsed.has('narrator'), 'Missing narrator voice');
  assert.ok(voicesUsed.has('customer'), 'Missing customer voice (2-voice scenarios)');
  assert.ok(voicesUsed.has('advisor'), 'Missing advisor voice');
});

console.log('\n4. Rendered Full HD 1080p MP4 Output Verification');
for (const video of scriptsData.videos) {
  test(`Output MP4 valid 1920x1080 H.264 + non-silent AAC audio: ${video.outputFile}`, () => {
    const mp4 = path.join(DOCS_VIDEOS_DIR, video.outputFile);
    assert.ok(fs.existsSync(mp4), `MP4 not found: ${mp4}`);
    const probe = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4], {
        encoding: 'utf8',
      })
    );
    const vStream = probe.streams.find((s) => s.codec_type === 'video');
    const aStream = probe.streams.find((s) => s.codec_type === 'audio');
    assert.ok(vStream && aStream, 'Missing video or audio stream');
    assert.equal(vStream.width, 1920);
    assert.equal(vStream.height, 1080);
    assert.equal(vStream.codec_name, 'h264');
    assert.equal(vStream.pix_fmt, 'yuv420p');
    assert.equal(vStream.color_range, 'tv');
    assert.equal(vStream.color_space, 'bt709');
    assert.equal(aStream.codec_name, 'aac');

    const expectedSec = audioManifest.videos[video.id].totalSeconds;
    const actualSec = Number(probe.format.duration || 0);
    assert.ok(
      Math.abs(actualSec - expectedSec) <= 1.2,
      `Duration drift: actual=${actualSec.toFixed(2)}s vs expected=${expectedSec}s`
    );

    const vol = spawnSync('ffmpeg', ['-i', mp4, '-af', 'volumedetect', '-f', 'null', '-'], {
      encoding: 'utf8',
    });
    const meanMatch = String(vol.stderr || '').match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
    assert.ok(meanMatch && Number(meanMatch[1]) > -42, `Audio appears silent or too quiet (${vol.stderr})`);
  });
}

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
process.exit(failed === 0 ? 0 : 1);
