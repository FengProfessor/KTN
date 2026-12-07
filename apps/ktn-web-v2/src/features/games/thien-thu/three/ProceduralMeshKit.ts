import * as THREE from 'three';

let cachedMottledStoneTex: THREE.CanvasTexture | null = null;
let cachedStrawTex: THREE.CanvasTexture | null = null;
const cachedPadTextures = new Map<string, THREE.CanvasTexture>();
let cachedKoiTex: THREE.CanvasTexture | null = null;
let cachedDeckTex: THREE.CanvasTexture | null = null;
const cachedRoofTileTextures = new Map<string, THREE.CanvasTexture>();
const cachedLatticeTextures = new Map<string, THREE.CanvasTexture>();
let cachedCobbleTex: THREE.CanvasTexture | null = null;

/**
 * Kết cấu đá lấm tấm rêu vi mô dùng chung cho toàn bộ đá cuội 3D.
 */
export function getMottledStoneTexture(): THREE.CanvasTexture {
  if (cachedMottledStoneTex) return cachedMottledStoneTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F2EFE9';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i += 1) {
      const x = ((i * 73) % 256);
      const y = ((i * 139 + (i % 7) * 19) % 256);
      const r = 1.5 + (i % 5) * 1.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(60, 80, 70, 0.08)' : 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedMottledStoneTex = tex;
  return tex;
}

/**
 * Kết cấu nan tre/cói đan vòng đồng tâm cho nón rộng vành Tiểu Thư Đồng.
 */
export function getWovenStrawTexture(): THREE.CanvasTexture {
  if (cachedStrawTex) return cachedStrawTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(180, 83, 9, 0.14)' : 'rgba(254, 240, 138, 0.22)';
      ctx.fillRect(0, y, 256, 4);
    }
    for (let x = 0; x < 256; x += 12) {
      ctx.fillStyle = 'rgba(161, 98, 7, 0.09)';
      ctx.fillRect(x, 0, 3, 256);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedStrawTex = tex;
  return tex;
}

export function createWoodDeckTexture(): THREE.CanvasTexture {
  if (cachedDeckTex) return cachedDeckTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#B47436';
    ctx.fillRect(0, 0, 512, 512);
    const plankCount = 7;
    const plankW = 512 / plankCount;
    for (let i = 0; i < plankCount; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#C48342' : '#A96B2E';
      ctx.fillRect(i * plankW + 3, 0, plankW - 6, 512);
      ctx.fillStyle = '#57290D';
      ctx.fillRect(i * plankW, 0, 4, 512);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedDeckTex = tex;
  return tex;
}

/**
 * Kết cấu ngói ống âm dương men gốm 512×512 (xanh lưu ly Thủy/Thiên Giới hoặc đất nung cam Lục Giới).
 */
export function getCeramicRoofTileTexture(
  baseHex: string,
  grooveHex: string,
  highlightHex: string
): THREE.CanvasTexture {
  const key = `${baseHex}:${grooveHex}:${highlightHex}`;
  const existing = cachedRoofTileTextures.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    const cols = 14;
    const colW = 512 / cols;
    for (let c = 0; c < cols; c += 1) {
      const x = c * colW;
      const g = ctx.createLinearGradient(x, 0, x + colW, 0);
      g.addColorStop(0.0, grooveHex);
      g.addColorStop(0.24, baseHex);
      g.addColorStop(0.55, highlightHex);
      g.addColorStop(0.84, baseHex);
      g.addColorStop(1.0, grooveHex);
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, colW, 512);
    }

    // Các hàng ngói xếp lớp ngang có bóng hắt nhẹ
    const rows = 10;
    const rowH = 512 / rows;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(0, y, 512, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(0, y + 5, 512, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedRoofTileTextures.set(key, tex);
  return tex;
}

/**
 * Kết cấu khung cửa gỗ chấn song Á Đông hắt ánh đèn lụa vàng ấm từ bên trong 512×512.
 */
export function getLatticeWindowTexture(
  woodHex = '#6E3B1E',
  glowHex = '#FFE082'
): THREE.CanvasTexture {
  const key = `${woodHex}:${glowHex}`;
  const existing = cachedLatticeTextures.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 280);
    grad.addColorStop(0, '#FFF8D6');
    grad.addColorStop(0.55, glowHex);
    grad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = woodHex;
    ctx.lineWidth = 34;
    ctx.strokeRect(17, 17, 478, 478);

    // Chấn song dọc & ngang + ô hoa thị tinh tế
    ctx.lineWidth = 18;
    for (const pos of [136, 256, 376]) {
      ctx.beginPath();
      ctx.moveTo(pos, 24);
      ctx.lineTo(pos, 488);
      ctx.moveTo(24, pos);
      ctx.lineTo(488, pos);
      ctx.stroke();
    }

    ctx.lineWidth = 12;
    ctx.strokeRect(86, 86, 340, 340);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedLatticeTextures.set(key, tex);
  return tex;
}

/**
 * Kết cấu sân đá cuội lát tròn ấm áp 512×512 cho sân Xóm Bếp Lục Giới & bậc thềm Thiên Giới.
 */
export function getCobblestoneCourtyardTexture(): THREE.CanvasTexture {
  if (cachedCobbleTex) return cachedCobbleTex;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#9E9585';
    ctx.fillRect(0, 0, 512, 512);

    const stoneTones = ['#DFD4C0', '#CFC2AA', '#E8DFCE', '#D6CAB5'];
    const cols = 7;
    const rows = 7;
    const cellW = 512 / cols;
    const cellH = 512 / rows;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const jx = (((idx * 37) % 11) - 5) * 1.8;
        const jy = (((idx * 53) % 11) - 5) * 1.8;
        const cx = (c + 0.5) * cellW + jx;
        const cy = (r + 0.5) * cellH + jy;
        const rx = cellW * (0.37 + (idx % 3) * 0.03);
        const ry = cellH * (0.36 + ((idx + 1) % 3) * 0.03);

        ctx.fillStyle = 'rgba(65, 52, 36, 0.25)';
        ctx.beginPath();
        ctx.ellipse(cx + 2, cy + 3, rx, ry, (idx % 5) * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = stoneTones[idx % stoneTones.length];
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, (idx % 5) * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 252, 244, 0.35)';
        ctx.beginPath();
        ctx.ellipse(cx - rx * 0.2, cy - ry * 0.2, rx * 0.45, ry * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedCobbleTex = tex;
  return tex;
}

/**
 * Đá cuội điêu khắc siêu mịn từ SphereGeometry(1, 36, 24) + Pháp tuyến giải tích (Analytical Finite-Difference Normals)
 * và đổ màu hấp thụ ánh sáng Beer-Lambert dưới mực nước — KHÔNG còn bất kỳ mặt đa giác gãy nào!
 */
export function createSmoothBoulderGeometry(
  radius = 1.0,
  squashY = 0.64,
  seed = 1.0,
  mossy = true
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 24);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  const evalRockPoint = (dx: number, dy: number, dz: number, out: THREE.Vector3): THREE.Vector3 => {
    const bump =
      1 +
      0.115 * Math.sin(dx * 2.6 + seed) * Math.cos(dz * 2.3 - seed * 0.7) +
      0.075 * Math.cos(dy * 3.4 + dx * 1.9 + seed * 1.4) +
      0.045 * Math.sin((dx + dz) * 4.2 - seed * 0.5);

    // Làm phẳng dịu đỉnh đá phủ rêu giống hệt Frog Ferry
    let sy = dy;
    if (mossy && dy > 0.34) {
      sy = 0.34 + (dy - 0.34) * 0.56;
    }

    const r = radius * bump;
    const yScale = dy < 0 ? squashY * 0.88 : squashY * 1.04;
    return out.set(dx * r, sy * radius * yScale, dz * r);
  };

  const dir = new THREE.Vector3();
  const up = new THREE.Vector3();
  const T = new THREE.Vector3();
  const B = new THREE.Vector3();
  const dPlusT = new THREE.Vector3();
  const dMinusT = new THREE.Vector3();
  const dPlusB = new THREE.Vector3();
  const dMinusB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const pTp = new THREE.Vector3();
  const pTm = new THREE.Vector3();
  const pBp = new THREE.Vector3();
  const pBm = new THREE.Vector3();
  const nCalc = new THREE.Vector3();

  const deepUnderwater = new THREE.Color('#073632');
  const wetRim = new THREE.Color('#4A615B');
  const warmStone = new THREE.Color('#C4BFA8');
  const mossCap = new THREE.Color('#356B1E');
  const mossPeak = new THREE.Color('#4E8729');
  const tmpCol = new THREE.Color();

  const eps = 0.015;
  for (let i = 0; i < pos.count; i += 1) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    evalRockPoint(dir.x, dir.y, dir.z, pC);

    up.set(0, Math.abs(dir.y) < 0.92 ? 1 : 0, Math.abs(dir.y) < 0.92 ? 0 : 1);
    T.crossVectors(up, dir).normalize();
    B.crossVectors(dir, T).normalize();

    dPlusT.copy(dir).addScaledVector(T, eps).normalize();
    dMinusT.copy(dir).addScaledVector(T, -eps).normalize();
    dPlusB.copy(dir).addScaledVector(B, eps).normalize();
    dMinusB.copy(dir).addScaledVector(B, -eps).normalize();

    evalRockPoint(dPlusT.x, dPlusT.y, dPlusT.z, pTp);
    evalRockPoint(dMinusT.x, dMinusT.y, dMinusT.z, pTm);
    evalRockPoint(dPlusB.x, dPlusB.y, dPlusB.z, pBp);
    evalRockPoint(dMinusB.x, dMinusB.y, dMinusB.z, pBm);

    pTp.sub(pTm);
    pBp.sub(pBm);
    nCalc.crossVectors(pBp, pTp).normalize();
    if (nCalc.dot(dir) < 0) nCalc.negate();

    pos.setXYZ(i, pC.x, pC.y, pC.z);
    norm.setXYZ(i, nCalc.x, nCalc.y, nCalc.z);

    // Tô màu đá 4 tầng + suy giảm ánh sáng Beer-Lambert dưới mặt nước
    const wy = pC.y;
    if (wy < -0.05) {
      const subT = THREE.MathUtils.clamp((-wy - 0.05) / (radius * 0.7), 0, 1);
      tmpCol.copy(warmStone).lerp(deepUnderwater, subT * 0.88);
    } else if (wy < 0.12) {
      const wetT = THREE.MathUtils.clamp((wy + 0.05) / 0.17, 0, 1);
      tmpCol.copy(wetRim).lerp(warmStone, wetT);
    } else if (!mossy || dir.y < 0.22) {
      tmpCol.copy(warmStone);
    } else {
      const mT = THREE.MathUtils.clamp((dir.y - 0.22) / 0.55, 0, 1);
      tmpCol.copy(warmStone).lerp(mossCap, Math.pow(mT, 1.15));
      if (dir.y > 0.55) {
        tmpCol.lerp(mossPeak, (dir.y - 0.55) / 0.45);
      }
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Lá sen cong mép 32 phân đoạn × 5 vòng đồng tâm (`bj`) + Kết cấu gân lá vẽ tay 512x512.
 */
function getBotanicalPadTexture(style: 'lagoon' | 'moonlit' | 'autumn'): THREE.CanvasTexture {
  const existing = cachedPadTextures.get(style);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 250);
    if (style === 'moonlit') {
      grad.addColorStop(0, '#3D8C5A');
      grad.addColorStop(0.75, '#256947');
      grad.addColorStop(1, '#1A4B34');
    } else if (style === 'autumn') {
      grad.addColorStop(0, '#6EB838');
      grad.addColorStop(0.78, '#4F9624');
      grad.addColorStop(1, '#7A5424');
    } else {
      grad.addColorStop(0, '#72CF3A');
      grad.addColorStop(0.76, '#48A825');
      grad.addColorStop(1, '#2E7D18');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Gân lá tỏa hình rẽ quạt dịu tự nhiên
    const veins = 18;
    for (let i = 0; i < veins; i += 1) {
      const a = (i / veins) * Math.PI * 2;
      ctx.strokeStyle =
        style === 'moonlit' ? 'rgba(216, 255, 122, 0.45)' : 'rgba(210, 255, 165, 0.34)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const midR = 135;
      const endR = 232;
      ctx.quadraticCurveTo(
        cx + Math.cos(a + 0.08) * midR,
        cy + Math.sin(a + 0.08) * midR,
        cx + Math.cos(a) * endR,
        cy + Math.sin(a) * endR
      );
      ctx.stroke();
    }

    // Chấm sương đọng trên lá
    for (let d = 0; d < 14; d += 1) {
      const a = d * 1.7 + 0.4;
      const rr = 65 + (d % 4) * 42;
      const dx = cx + Math.cos(a) * rr;
      const dy = cy + Math.sin(a) * rr;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(dx, dy, 4 + (d % 3) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedPadTextures.set(style, tex);
  return tex;
}

export function createNotchedLilyPadGroup(
  radius = 0.72,
  withLotusFlower = false,
  style: 'lagoon' | 'moonlit' | 'autumn' = 'lagoon'
): THREE.Group {
  const group = new THREE.Group();

  const radialSegs = 30;
  const ringRadii = [0.0, 0.36, 0.76, 0.95, 1.02];
  const ringHeights = [0.008, 0.004, 0.012, 0.056, 0.036]; // Mép lá vểnh cong tự nhiên
  const ringShade = [0.95, 1.0, 0.98, 0.9, 0.62]; // AO viền mép lá
  const notchHalf = 0.24;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let rIdx = 0; rIdx < ringRadii.length; rIdx += 1) {
    const rNorm = ringRadii[rIdx];
    const yBase = ringHeights[rIdx];
    const shade = ringShade[rIdx];
    for (let s = 0; s <= radialSegs; s += 1) {
      const t = s / radialSegs;
      const angle = notchHalf + t * (Math.PI * 2 - notchHalf * 2);
      const scallop = rNorm > 0.8 ? Math.sin(angle * 12) * 0.018 * radius : 0;
      const rr = rNorm * radius + scallop;
      const x = Math.cos(angle) * rr;
      const z = Math.sin(angle) * rr;
      positions.push(x, yBase, z);
      uvs.push(x / (radius * 2.1) + 0.5, z / (radius * 2.1) + 0.5);
      colors.push(shade, shade, shade);
    }
  }

  const stride = radialSegs + 1;
  for (let rIdx = 0; rIdx < ringRadii.length - 1; rIdx += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = rIdx * stride + s;
      const b = (rIdx + 1) * stride + s;
      const c = (rIdx + 1) * stride + s + 1;
      const d = rIdx * stride + s + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const padGeo = new THREE.BufferGeometry();
  padGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  padGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  padGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  padGeo.setIndex(indices);
  padGeo.computeVertexNormals();

  const padTex = getBotanicalPadTexture(style);
  const padMat = new THREE.MeshStandardMaterial({
    map: padTex,
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  if (withLotusFlower) {
    const flower = new THREE.Group();
    flower.position.set(-radius * 0.16, 0.05, radius * 0.08);
    const petalMat = new THREE.MeshStandardMaterial({
      color: style === 'moonlit' ? '#F9A8D4' : '#FFF1F2',
      emissive: style === 'moonlit' ? '#EC4899' : '#FDA4AF',
      emissiveIntensity: style === 'moonlit' ? 0.55 : 0.15,
      roughness: 0.42,
    });
    const petalGeo = new THREE.SphereGeometry(0.115, 8, 6);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, petalMat);
      p.scale.set(0.72, 0.45, 1.45);
      p.position.set(Math.cos(a) * 0.13, 0.04, Math.sin(a) * 0.13);
      p.rotation.y = -a + Math.PI / 2;
      p.rotation.x = 0.34;
      flower.add(p);
    }
    const stamen = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 10),
      new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        emissive: '#F59E0B',
        emissiveIntensity: 0.45,
      })
    );
    stamen.position.y = 0.07;
    flower.add(stamen);
    group.add(flower);
  }

  return group;
}

/**
 * Thẻ Ấn Ngọc bo góc mềm chuẩn UV [0..1] trên mặt chữ Hán.
 */
export function createRoundedSealGeometry(
  size = 0.78,
  thickness = 0.18,
  cornerRadius = 0.18
): THREE.ExtrudeGeometry {
  const half = size / 2;
  const r = Math.min(cornerRadius, half * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 3,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const span = size + 0.07;
  for (let i = 0; i < pos.count; i += 1) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    uv.setXY(i, px / span + 0.5, 1 - (pz / span + 0.5));
  }
  uv.needsUpdate = true;

  return geo;
}

/**
 * Dáng Thuyền Lá Liễu Ô Bồng Đông Á thon thanh thoát cả mũi và lái (khớp 100% evalBoatHalfBeamGLSL).
 */
export function evalBoatHalfBeam(zNorm: number): number {
  const s = THREE.MathUtils.clamp(Math.abs(zNorm), 0, 1);
  return 0.72 * Math.pow(Math.max(0.001, 1 - Math.pow(s, 1.85)), 0.65);
}

/**
 * Thân thuyền tham số 26 trạm dọc × 21 điểm cắt ngang dáng lá liễu Ô Bồng vểnh mũi & lái (lòng sâu rỗng).
 */
export function createParametricBoatParts(): {
  outerHullGeo: THREE.BufferGeometry;
  rimGeo: THREE.TubeGeometry;
  ribsGeo: THREE.BufferGeometry[];
} {
  const stations = 26;
  const ringSamples = 21;
  const halfLen = 1.66;

  const positions: number[] = [];
  const indices: number[] = [];
  const rimPoints: THREE.Vector3[] = [];

  for (let s = 0; s <= stations; s += 1) {
    const u = s / stations;
    const zNorm = u * 2 - 1;
    const z = zNorm * halfLen;
    const beam = evalBoatHalfBeam(zNorm);
    const sheerY = 0.32 + Math.pow(Math.abs(zNorm), 2.0) * 0.28; // Mũi và lái cong vểnh cao thanh thoát
    const keelY = -0.14 + Math.pow(Math.abs(zNorm), 2.3) * 0.24;

    for (let k = 0; k <= ringSamples; k += 1) {
      const v = (k / ringSamples) * 2 - 1;
      const absV = Math.abs(v);
      const x = Math.sign(v) * beam * Math.pow(absV, 0.85);
      const y = THREE.MathUtils.lerp(keelY, sheerY, Math.pow(absV, 1.75));
      positions.push(x, y, z);
    }

    if (s % 2 === 0 || s === stations) {
      rimPoints.push(new THREE.Vector3(beam, sheerY, z));
    }
  }

  for (let s = stations; s >= 0; s -= 2) {
    const u = s / stations;
    const zNorm = u * 2 - 1;
    const z = zNorm * halfLen;
    const beam = evalBoatHalfBeam(zNorm);
    const sheerY = 0.32 + Math.pow(Math.abs(zNorm), 2.0) * 0.28;
    rimPoints.push(new THREE.Vector3(-beam, sheerY, z));
  }

  const stride = ringSamples + 1;
  for (let s = 0; s < stations; s += 1) {
    for (let k = 0; k < ringSamples; k += 1) {
      const a = s * stride + k;
      const b = (s + 1) * stride + k;
      const c = (s + 1) * stride + k + 1;
      const d = s * stride + k + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const outerHullGeo = new THREE.BufferGeometry();
  outerHullGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  outerHullGeo.setIndex(indices);
  outerHullGeo.computeVertexNormals();

  const rimCurve = new THREE.CatmullRomCurve3(rimPoints, true);
  const rimGeo = new THREE.TubeGeometry(rimCurve, 72, 0.052, 10, true);

  const ribsGeo: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 6; r += 1) {
    const zNorm = -0.6 + r * 0.24;
    const z = zNorm * halfLen;
    const beam = evalBoatHalfBeam(zNorm) * 0.88;
    const sheerY = 0.29 + Math.pow(Math.abs(zNorm), 2.0) * 0.22;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-beam, sheerY, z),
      new THREE.Vector3(-beam * 0.55, 0.03, z),
      new THREE.Vector3(0, 0.01, z),
      new THREE.Vector3(beam * 0.55, 0.03, z),
      new THREE.Vector3(beam, sheerY, z),
    ]);
    ribsGeo.push(new THREE.TubeGeometry(curve, 12, 0.02, 6, false));
  }

  return { outerHullGeo, rimGeo, ribsGeo };
}

function getKoiTexture(): THREE.CanvasTexture {
  if (cachedKoiTex) return cachedKoiTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFF7ED';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.ellipse(52, 48, 28, 18, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(78, 86, 22, 14, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(36, 92, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedKoiTex = tex;
  return tex;
}

/**
 * Cá chép Koi thân thuôn mượt 14×12 kết cấu khoang màu Kohaku + vây ngực & đuôi quạt.
 */
export function createKoiFishMesh(spotColor = '#F97316'): {
  root: THREE.Group;
  tail: THREE.Mesh;
} {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: getKoiTexture(),
    roughness: 0.32,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: spotColor,
    roughness: 0.4,
    transparent: true,
    opacity: 0.88,
  });

  // Thân thuôn mượt (sin(pow(t, 0.55) * PI))
  const lathePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12;
    const r = Math.sin(Math.pow(t, 0.56) * Math.PI) * 0.11;
    const z = (0.5 - t) * 0.52;
    lathePts.push(new THREE.Vector2(Math.max(0.002, r), z));
  }
  const bodyGeo = new THREE.LatheGeometry(lathePts, 12);
  bodyGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.scale.set(0.85, 0.72, 1);

  const finL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 4), finMat);
  finL.rotation.z = Math.PI * 0.45;
  finL.rotation.x = -0.3;
  finL.scale.set(0.35, 1, 0.9);
  finL.position.set(-0.085, -0.01, 0.04);
  const finR = finL.clone();
  finR.rotation.z = -Math.PI * 0.45;
  finR.position.x = 0.085;

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.22, 4), finMat);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(0.3, 1, 1.15);
  tail.position.z = -0.29;

  root.add(body, finL, finR, tail);
  return { root, tail };
}
