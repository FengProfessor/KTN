const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_512 = path.resolve(ROOT, '../ktn-web-v2/public/icons/icon-512.png');
const SOURCE_192 = path.resolve(ROOT, '../ktn-web-v2/public/icons/icon-192.png');
const ASSETS_DIR = path.join(ROOT, 'assets');
const OUT_PNG = path.join(ASSETS_DIR, 'icon.png');
const OUT_256 = path.join(ASSETS_DIR, 'icon-256.png');
const OUT_ICO = path.join(ASSETS_DIR, 'icon.ico');

function buildPngIcoBuffer(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4); // count

  let offset = headerSize;
  const chunks = [header];

  for (let i = 0; i < count; i++) {
    const buf = pngBuffers[i];
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const entryOffset = 6 + i * 16;

    header.writeUInt8(width >= 256 ? 0 : width, entryOffset);
    header.writeUInt8(height >= 256 ? 0 : height, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2); // color count
    header.writeUInt8(0, entryOffset + 3); // reserved
    header.writeUInt16LE(1, entryOffset + 4); // planes
    header.writeUInt16LE(32, entryOffset + 6); // bpp
    header.writeUInt32LE(buf.length, entryOffset + 8); // bytes in res
    header.writeUInt32LE(offset, entryOffset + 12); // image offset

    chunks.push(buf);
    offset += buf.length;
  }

  return Buffer.concat(chunks);
}

function resizePngOnWindows(srcPath, dstPath, size) {
  const psScript = [
    'Add-Type -AssemblyName System.Drawing;',
    `$src = [System.Drawing.Image]::FromFile('${srcPath.replace(/'/g, "''")}');`,
    `$bmp = New-Object System.Drawing.Bitmap(${size}, ${size});`,
    '$g = [System.Drawing.Graphics]::FromImage($bmp);',
    '$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;',
    '$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality;',
    '$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality;',
    `$g.DrawImage($src, 0, 0, ${size}, ${size});`,
    `$bmp.Save('${dstPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png);`,
    '$g.Dispose(); $bmp.Dispose(); $src.Dispose();'
  ].join(' ');

  execFileSync('powershell', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
}

function main() {
  if (!fs.existsSync(SOURCE_512)) {
    throw new Error(`Missing source icon: ${SOURCE_512}`);
  }
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.copyFileSync(SOURCE_512, OUT_PNG);

  const icoFrames = [];
  if (process.platform === 'win32') {
    resizePngOnWindows(SOURCE_512, OUT_256, 256);
    icoFrames.push(fs.readFileSync(OUT_256));
  }
  if (fs.existsSync(SOURCE_192)) {
    icoFrames.push(fs.readFileSync(SOURCE_192));
  }
  if (icoFrames.length === 0) {
    throw new Error('No PNG icon frames available to build icon.ico');
  }

  const icoBuffer = buildPngIcoBuffer(icoFrames);
  fs.writeFileSync(OUT_ICO, icoBuffer);
  console.log(`[KTN-Desktop] Built icons: ${OUT_PNG} & ${OUT_ICO} (${icoFrames.length} frames, ${icoBuffer.length} bytes)`);
}

main();
