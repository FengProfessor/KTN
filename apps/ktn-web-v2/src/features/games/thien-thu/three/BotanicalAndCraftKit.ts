import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assertZeroDragonCompliance } from '../data/thienThuStageData';
import { getCeramicRoofTileTexture } from './ProceduralMeshKit';

export type BotanicalLeafSpeciesId =
  | 'lien-diep-co'
  | 'tieu-ha-diep'
  | 'thuy-lien-tam'
  | 'lo-vi-bong-lau'
  | 'ngan-hanh-phong-truc'
  | 'van-tung-dao-chi';

export type BotanicalFlowerSpeciesId =
  | 'sen-nu-hong'
  | 'sen-ban-khai'
  | 'sen-man-khai'
  | 'tu-thuy-lien'
  | 'dao-hoa-ngu-canh'
  | 'hoang-cuc-thu';

export interface BotanicalSpeciesMeta<TId extends string> {
  id: TId;
  nameVi: string;
  realmLabelVi: string;
  descriptionVi: string;
  accentHex: string;
}

export const BOTANICAL_LEAF_CATALOG: BotanicalSpeciesMeta<BotanicalLeafSpeciesId>[] = [
  {
    id: 'lien-diep-co',
    nameVi: 'Liên Diệp Cổ (Lá Sen Xòe)',
    realmLabelVi: 'Thủy Giới · Đầm Sen',
    descriptionVi:
      'Lá sen trưởng thành rộng bản, mép uốn 14 múi sóng, gân rẽ quạt đọng giọt sương pha lê lấp lánh.',
    accentHex: '#22C55E',
  },
  {
    id: 'tieu-ha-diep',
    nameVi: 'Tiểu Hà Diệp (Lá Sen Non Cuốn Phễu)',
    realmLabelVi: 'Thủy Giới · Bãi Cạn',
    descriptionVi:
      'Lá sen non vươn cao trên cuống cong khỏi mặt nước, lòng lá khum hình phễu hứng sương mai.',
    accentHex: '#4ADE80',
  },
  {
    id: 'thuy-lien-tam',
    nameVi: 'Thủy Liên Tâm Diệp (Lá Súng Tim)',
    realmLabelVi: 'Thủy Giới · Lạch Sâu',
    descriptionVi:
      'Phiến lá súng hình trái tim khuyết chữ V sâu, mép pha sắc đồng tím chuyển sang xanh lục bảo.',
    accentHex: '#0D9488',
  },
  {
    id: 'lo-vi-bong-lau',
    nameVi: 'Lô Vi & Bông Lau Bờ Sông',
    realmLabelVi: 'Thủy Giới · Bờ Đá',
    descriptionVi:
      'Khóm lá sậy mảnh dẻ uốn cong theo gió sông, nâng những ngọn bông lau trắng bạc mềm mại.',
    accentHex: '#84CC16',
  },
  {
    id: 'ngan-hanh-phong-truc',
    nameVi: 'Ngân Hạnh · Hồng Phong · Trúc Thanh',
    realmLabelVi: 'Lục Giới · Ruộng Bậc Thang',
    descriptionVi:
      'Lá quạt Ngân Hạnh vàng óng, lá Phong thu đỏ cam và nhành Trúc xanh mượt rủ bóng bên suối thu.',
    accentHex: '#F59E0B',
  },
  {
    id: 'van-tung-dao-chi',
    nameVi: 'Vân Tùng & Lộc Đào Tiên',
    realmLabelVi: 'Thiên Giới · Đảo Mây Ngọc',
    descriptionVi:
      'Tán Tùng bồng bềnh xếp tầng trên thân gỗ uốn khúc cổ điển, điểm chồi lộc đào non đón gió trời.',
    accentHex: '#10B981',
  },
];

export const BOTANICAL_FLOWER_CATALOG: BotanicalSpeciesMeta<BotanicalFlowerSpeciesId>[] = [
  {
    id: 'sen-nu-hong',
    nameVi: 'Nụ Sen Hồng Chúm Chím',
    realmLabelVi: 'Thủy Giới · Sáng Sớm',
    descriptionVi:
      'Nụ sen thuôn nhọn e ấp trên cuống vươn cao, lớp cánh ngoài phớt hồng đào dịu nhẹ.',
    accentHex: '#F472B6',
  },
  {
    id: 'sen-ban-khai',
    nameVi: 'Sen Bán Khai (Hé Nở 8 Cánh)',
    realmLabelVi: 'Thủy Giới · Nắng Lên',
    descriptionVi:
      'Tám cánh sen khum 2 tầng vừa hé mở ôm lấy phần đài vàng ấm phía trong.',
    accentHex: '#FB7185',
  },
  {
    id: 'sen-man-khai',
    nameVi: 'Đại Liên Hoa Mãn Khai & Đài Sen',
    realmLabelVi: 'Thủy Giới · Chính Ngọ',
    descriptionVi:
      'Mười tám cánh sen uốn lòng thìa xòe 3 tầng quanh Đài Sen xanh đính hạt sen vàng óng.',
    accentHex: '#E11D48',
  },
  {
    id: 'tu-thuy-lien',
    nameVi: 'Tử Thủy Liên (Súng Đêm Sao Tím)',
    realmLabelVi: 'Thủy Giới Đêm & Thiên Giới',
    descriptionVi:
      'Mười hai cánh hoa nhọn hình ngôi sao tím biếc tỏa ánh nhụy vàng giữa mặt nước tĩnh lặng.',
    accentHex: '#A855F7',
  },
  {
    id: 'dao-hoa-ngu-canh',
    nameVi: 'Đào Hoa Năm Cánh Khuê Văn',
    realmLabelVi: 'Thiên Giới · Đảo Đào Nguyên',
    descriptionVi:
      'Chùm hoa đào năm cánh tròn khuyết đầu nhẹ trên cành gỗ sẫm, nhụy tơ đỏ thắm.',
    accentHex: '#FDA4AF',
  },
  {
    id: 'hoang-cuc-thu',
    nameVi: 'Hoàng Cúc Mùa Thu',
    realmLabelVi: 'Lục Giới · Triền Đồi',
    descriptionVi:
      'Khóm hoa cúc vàng mật ong hai mươi cánh mảnh cong rũ ấm áp bên thềm đá ruộng bậc thang.',
    accentHex: '#FBBF24',
  },
];

assertZeroDragonCompliance(BOTANICAL_LEAF_CATALOG, 'BOTANICAL_LEAF_CATALOG');
assertZeroDragonCompliance(BOTANICAL_FLOWER_CATALOG, 'BOTANICAL_FLOWER_CATALOG');

const sharedMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
const leafCanvasCache = new Map<string, THREE.CanvasTexture>();

export function getSharedStandardMaterial(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): THREE.MeshStandardMaterial {
  const existing = sharedMaterialCache.get(key);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial(params);
  sharedMaterialCache.set(key, mat);
  return mat;
}

/**
 * Gộp nhiều hình học cùng vật liệu thành 1 BufferGeometry duy nhất để giữ draw calls rất thấp.
 */
export function mergeGeometryParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const prepared = parts.map((g) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    if (!clean.attributes.normal) clean.computeVertexNormals();
    if (clean.attributes.uv) clean.deleteAttribute('uv');
    if (clean.attributes.color) clean.deleteAttribute('color');
    return clean;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) return parts[0].clone();
  return merged;
}

/**
 * Gộp hình học có GIỮ LẠI (hoặc tự tạo từ XZ) thuộc tính `uv` cho các vật thể dùng kết cấu vẽ tay.
 */
export function mergeGeometryPartsWithUv(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const prepared = parts.map((g) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    if (!clean.attributes.normal) clean.computeVertexNormals();
    if (clean.attributes.color) clean.deleteAttribute('color');
    if (!clean.attributes.uv) {
      const pos = clean.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i += 1) {
        uvs[i * 2] = pos.getX(i) * 0.5 + 0.5;
        uvs[i * 2 + 1] = pos.getZ(i) * 0.5 + 0.5;
      }
      clean.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    }
    return clean;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) return parts[0].clone();
  return merged;
}

export function seededValue(seed: number, salt: number): number {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function getLeafBotanicalTexture(variantKey: 'lotus' | 'water-lily' | 'moonlit'): THREE.CanvasTexture {
  const existing = leafCanvasCache.get(variantKey);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = 256;
    const cy = 256;
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 250);
    if (variantKey === 'water-lily') {
      grad.addColorStop(0, '#5FA836');
      grad.addColorStop(0.68, '#2C7A4B');
      grad.addColorStop(1, '#713F3A');
    } else if (variantKey === 'moonlit') {
      grad.addColorStop(0, '#3D9C76');
      grad.addColorStop(0.74, '#1B665A');
      grad.addColorStop(1, '#123F42');
    } else {
      grad.addColorStop(0, '#7AD943');
      grad.addColorStop(0.7, '#43A42B');
      grad.addColorStop(1, '#236E24');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Gân lá tỏa hình rẽ quạt có nhánh phụ
    const veins = variantKey === 'water-lily' ? 14 : 20;
    for (let i = 0; i < veins; i += 1) {
      const a = (i / veins) * Math.PI * 2;
      ctx.strokeStyle =
        variantKey === 'moonlit'
          ? 'rgba(186, 255, 224, 0.42)'
          : 'rgba(222, 255, 174, 0.36)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(
        cx + Math.cos(a + 0.06) * 135,
        cy + Math.sin(a + 0.06) * 135,
        cx + Math.cos(a) * 238,
        cy + Math.sin(a) * 238
      );
      ctx.stroke();

      // Chẽ nhánh đôi ở rìa gân
      ctx.lineWidth = 1.6;
      const forkX = cx + Math.cos(a) * 165;
      const forkY = cy + Math.sin(a) * 165;
      ctx.beginPath();
      ctx.moveTo(forkX, forkY);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 228, cy + Math.sin(a + 0.14) * 228);
      ctx.moveTo(forkX, forkY);
      ctx.lineTo(cx + Math.cos(a - 0.14) * 228, cy + Math.sin(a - 0.14) * 228);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  leafCanvasCache.set(variantKey, tex);
  return tex;
}

function buildCurledLotusDiscGeometry(
  radius: number,
  notchHalfAngle: number,
  cupHeight: number,
  scallopCount: number,
  seed: number
): THREE.BufferGeometry {
  const radialSegs = 32;
  const ringRadii = [0.0, 0.32, 0.68, 0.92, 1.02];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let rIdx = 0; rIdx < ringRadii.length; rIdx += 1) {
    const rn = ringRadii[rIdx];
    for (let s = 0; s <= radialSegs; s += 1) {
      const t = s / radialSegs;
      const angle = notchHalfAngle + t * (Math.PI * 2 - notchHalfAngle * 2);
      const wave =
        rn > 0.6
          ? Math.sin(angle * scallopCount + seed * 1.9) * (0.025 + cupHeight * 0.08) * radius
          : 0;
      const rr = rn * radius + wave;
      const y =
        0.008 +
        Math.pow(rn, 2.2) * cupHeight +
        (rn > 0.78 ? Math.cos(angle * (scallopCount * 0.5) + seed) * 0.024 : 0);
      const x = Math.cos(angle) * rr;
      const z = Math.sin(angle) * rr;
      positions.push(x, y, z);
      uvs.push(x / (radius * 2.15) + 0.5, z / (radius * 2.15) + 0.5);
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

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 6 Loài Lá Đa Biến Thể theo hạt giống `seed`.
 */
export function createBotanicalLeafGroup(
  species: BotanicalLeafSpeciesId,
  seed = 1,
  options: { scale?: number; moonlit?: boolean } = {}
): THREE.Group {
  const root = new THREE.Group();
  const baseScale = options.scale ?? 1;
  const r1 = seededValue(seed, 1);
  const r2 = seededValue(seed, 2);
  const r3 = seededValue(seed, 3);

  const dewMat = getSharedStandardMaterial('dew-pearl', {
    color: '#ECFEFF',
    roughness: 0.05,
    metalness: 0.15,
    emissive: '#BAE6FD',
    emissiveIntensity: 0.22,
  });

  if (species === 'lien-diep-co') {
    const rad = (0.64 + r1 * 0.24) * baseScale;
    const cup = 0.03 + r2 * 0.04;
    const geo = buildCurledLotusDiscGeometry(rad, 0.22 + r3 * 0.14, cup, 14, seed);
    const matKey = options.moonlit ? 'leaf-lotus-moonlit' : 'leaf-lotus-day';
    const mat = getSharedStandardMaterial(matKey, {
      map: getLeafBotanicalTexture(options.moonlit ? 'moonlit' : 'lotus'),
      roughness: 0.44,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    // 3 hạt sương pha lê gộp chung
    const dews: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i += 1) {
      const da = seededValue(seed, 10 + i) * 4.5 + 0.6;
      const dr = rad * (0.28 + seededValue(seed, 20 + i) * 0.36);
      const dGeo = new THREE.SphereGeometry(0.032 + (i % 2) * 0.014, 8, 6);
      dGeo.scale(1.1, 0.7, 1.1);
      dGeo.translate(Math.cos(da) * dr, 0.03 + cup * 0.4, Math.sin(da) * dr);
      dews.push(dGeo);
    }
    root.add(new THREE.Mesh(mergeGeometryParts(dews), dewMat));
    return root;
  }

  if (species === 'tieu-ha-diep') {
    const stemH = (0.48 + r1 * 0.34) * baseScale;
    const tiltX = (r2 - 0.5) * 0.25;
    const tiltZ = (r3 - 0.5) * 0.25;
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.15, 0),
      new THREE.Vector3(tiltX * 0.4, stemH * 0.5, tiltZ * 0.4),
      new THREE.Vector3(tiltX, stemH, tiltZ),
    ]);
    const stemGeo = new THREE.TubeGeometry(stemCurve, 8, 0.028 * baseScale, 6, false);
    const stemMat = getSharedStandardMaterial('botanical-stem-green', {
      color: '#15803D',
      roughness: 0.65,
    });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.castShadow = true;
    root.add(stem);

    const cupRad = (0.34 + r2 * 0.14) * baseScale;
    const cupGeo = buildCurledLotusDiscGeometry(cupRad, 0.18, 0.16 + r3 * 0.09, 8, seed);
    const leafMat = getSharedStandardMaterial('leaf-lotus-young', {
      map: getLeafBotanicalTexture('lotus'),
      color: '#D9F99D',
      roughness: 0.42,
      side: THREE.DoubleSide,
    });
    const leaf = new THREE.Mesh(cupGeo, leafMat);
    leaf.position.set(tiltX, stemH, tiltZ);
    leaf.rotation.set(tiltZ * 0.4, seed, -tiltX * 0.4);
    leaf.castShadow = true;
    root.add(leaf);
    return root;
  }

  if (species === 'thuy-lien-tam') {
    const rad = (0.52 + r1 * 0.18) * baseScale;
    const geo = buildCurledLotusDiscGeometry(rad, 0.42 + r2 * 0.16, 0.022, 6, seed);
    const mat = getSharedStandardMaterial('leaf-water-lily', {
      map: getLeafBotanicalTexture('water-lily'),
      roughness: 0.42,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return root;
  }

  if (species === 'lo-vi-bong-lau') {
    const bladeParts: THREE.BufferGeometry[] = [];
    const plumeParts: THREE.BufferGeometry[] = [];
    const count = 5 + Math.floor(r1 * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + r2 * 2;
      const h = (0.65 + seededValue(seed, 30 + i) * 0.55) * baseScale;
      const lean = 0.22 + seededValue(seed, 40 + i) * 0.26;
      const blade = new THREE.ConeGeometry(0.036 * baseScale, h, 4);
      blade.scale(0.32, 1, 1);
      blade.translate(0, h * 0.45, 0);
      blade.rotateZ(lean);
      blade.rotateY(a);
      bladeParts.push(blade);

      if (i < 2) {
        const tipX = -Math.sin(lean) * h * Math.cos(a) * 0.9;
        const tipZ = Math.sin(lean) * h * Math.sin(a) * 0.9;
        const tipY = Math.cos(lean) * h * 0.92;
        const plume = new THREE.SphereGeometry(0.075 * baseScale, 7, 6);
        plume.scale(0.6, 2.2, 0.6);
        plume.rotateZ(lean * 0.8);
        plume.rotateY(a);
        plume.translate(tipX, tipY, tipZ);
        plumeParts.push(plume);
      }
    }
    const reedMat = getSharedStandardMaterial('botanical-reed-green', {
      color: '#4D7C0F',
      roughness: 0.64,
    });
    const plumeMat = getSharedStandardMaterial('botanical-reed-plume', {
      color: '#F5F5DC',
      roughness: 0.82,
    });
    const blades = new THREE.Mesh(mergeGeometryParts(bladeParts), reedMat);
    blades.castShadow = true;
    root.add(blades);
    if (plumeParts.length > 0) {
      root.add(new THREE.Mesh(mergeGeometryParts(plumeParts), plumeMat));
    }
    return root;
  }

  if (species === 'ngan-hanh-phong-truc') {
    const trunkMat = getSharedStandardMaterial('botanical-autumn-bark', {
      color: '#78350F',
      roughness: 0.78,
    });
    const goldLeafMat = getSharedStandardMaterial('botanical-ginkgo-gold', {
      color: r1 > 0.45 ? '#F59E0B' : '#EA580C',
      roughness: 0.56,
    });
    const bambooMat = getSharedStandardMaterial('botanical-bamboo-jade', {
      color: '#16A34A',
      roughness: 0.54,
    });

    const woodParts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.06 * baseScale, 0.1 * baseScale, 0.75 * baseScale, 7);
    trunk.translate(0, 0.36 * baseScale, 0);
    woodParts.push(trunk);

    const canopyParts: THREE.BufferGeometry[] = [];
    const puffOffsets = [
      [0, 0.86, 0, 0.34],
      [-0.24, 0.72, 0.14, 0.26],
      [0.25, 0.74, -0.1, 0.25],
    ];
    for (const [px, py, pz, pr] of puffOffsets) {
      const fan = new THREE.SphereGeometry(pr * baseScale, 9, 7);
      fan.scale(1.15, 0.65, 1.15);
      fan.translate(px * baseScale, py * baseScale, pz * baseScale);
      canopyParts.push(fan);
    }

    // Thảm lá rụng quanh gốc
    for (let i = 0; i < 4; i += 1) {
      const a = i * 1.57 + r2 * 2;
      const fallen = new THREE.CylinderGeometry(0.11 * baseScale, 0.11 * baseScale, 0.015, 5);
      fallen.translate(Math.cos(a) * 0.28 * baseScale, 0.015, Math.sin(a) * 0.28 * baseScale);
      canopyParts.push(fallen);
    }

    const trunkMesh = new THREE.Mesh(mergeGeometryParts(woodParts), trunkMat);
    trunkMesh.castShadow = true;
    const canopyMesh = new THREE.Mesh(mergeGeometryParts(canopyParts), r2 > 0.65 ? bambooMat : goldLeafMat);
    canopyMesh.castShadow = true;
    root.add(trunkMesh, canopyMesh);
    return root;
  }

  // 'van-tung-dao-chi' (Vân Tùng & Lộc Đào Thiên Giới)
  const pineTrunkMat = getSharedStandardMaterial('botanical-pine-bark', {
    color: '#5C3A21',
    roughness: 0.82,
  });
  const pineNeedlesMat = getSharedStandardMaterial('botanical-cloud-pine', {
    color: '#059669',
    roughness: 0.58,
  });
  const peachBudMat = getSharedStandardMaterial('botanical-peach-bud', {
    color: '#FDA4AF',
    emissive: '#F43F5E',
    emissiveIntensity: 0.28,
    roughness: 0.45,
  });

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((r1 - 0.5) * 0.26 * baseScale, 0.38 * baseScale, 0.1 * baseScale),
    new THREE.Vector3((r2 - 0.5) * 0.22 * baseScale, 0.78 * baseScale, -0.06 * baseScale),
  ]);
  const pineTrunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, 0.072 * baseScale, 7, false), pineTrunkMat);
  pineTrunk.castShadow = true;

  const cloudPads: THREE.BufferGeometry[] = [];
  for (const [px, py, pz, rx] of [
    [0, 0.86, -0.04, 0.36],
    [-0.28, 0.64, 0.14, 0.25],
    [0.26, 0.72, 0.1, 0.23],
  ]) {
    const pad = new THREE.SphereGeometry(rx * baseScale, 10, 7);
    pad.scale(1.25, 0.42, 1.15);
    pad.translate(px * baseScale, py * baseScale, pz * baseScale);
    cloudPads.push(pad);
  }
  const pineCanopy = new THREE.Mesh(mergeGeometryParts(cloudPads), pineNeedlesMat);
  pineCanopy.castShadow = true;

  const budParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = i * 1.5 + seed;
    const b = new THREE.SphereGeometry(0.045 * baseScale, 6, 5);
    b.translate(Math.cos(a) * 0.25 * baseScale, (0.68 + i * 0.05) * baseScale, Math.sin(a) * 0.2 * baseScale);
    budParts.push(b);
  }
  root.add(pineTrunk, pineCanopy, new THREE.Mesh(mergeGeometryParts(budParts), peachBudMat));
  return root;
}

/**
 * Tạo phiến cánh hoa uốn lòng thìa mỏng thanh thoát (với trục dọc +Z, gốc tại z=0, chóp nhọn ở z=len).
 */
export function buildCuppedPetalGeometry(len: number, wid: number, cupCurve = 0.055): THREE.BufferGeometry {
  const segU = 5;
  const segV = 4;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv += 1) {
    const v = iv / segV; // 0 (gốc) -> 1 (đầu cánh nhọn)
    const widthProfile = Math.sin(Math.pow(v, 0.65) * Math.PI) * wid;
    const baseY = Math.pow(v, 1.8) * cupCurve * 0.65;
    for (let iu = 0; iu <= segU; iu += 1) {
      const u = (iu / segU) * 2 - 1; // -1..+1
      const x = u * widthProfile * 0.5;
      const z = v * len;
      const cupY = baseY + (u * u) * cupCurve * (0.4 + 0.6 * Math.sin(v * Math.PI));
      positions.push(x, cupY, z);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const a = iv * stride + iu;
      const b = (iv + 1) * stride + iu;
      const c = (iv + 1) * stride + iu + 1;
      const d = iv * stride + iu + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 6 Loài & Độ Nở Hoa Đa Biến Thể (0% Rồng).
 */
export function createBotanicalFlowerGroup(
  species: BotanicalFlowerSpeciesId,
  seed = 1,
  options: { scale?: number } = {}
): THREE.Group {
  const root = new THREE.Group();
  const s = options.scale ?? 1;
  const r1 = seededValue(seed, 5);
  const r2 = seededValue(seed, 6);

  const greenStemMat = getSharedStandardMaterial('botanical-stem-green', {
    color: '#15803D',
    roughness: 0.65,
  });
  const stamenGoldMat = getSharedStandardMaterial('botanical-stamen-gold', {
    color: '#FACC15',
    emissive: '#F59E0B',
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });

  if (species === 'sen-nu-hong') {
    const petalParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + r1;
      const p = buildCuppedPetalGeometry(0.24 * s, 0.13 * s, 0.05 * s);
      p.rotateX(-1.18);
      p.rotateY(a);
      p.translate(Math.cos(a) * 0.028 * s, 0.14 * s, Math.sin(a) * 0.028 * s);
      petalParts.push(p);
    }
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02 * s, 0.026 * s, 0.16 * s, 6),
      greenStemMat
    );
    stem.position.y = 0.07 * s;
    const budMat = getSharedStandardMaterial('flower-lotus-bud', {
      color: '#F9A8D4',
      emissive: '#F43F5E',
      emissiveIntensity: 0.16,
      roughness: 0.36,
      side: THREE.DoubleSide,
    });
    const bud = new THREE.Mesh(mergeGeometryParts(petalParts), budMat);
    bud.castShadow = true;
    root.add(stem, bud);
    return root;
  }

  if (species === 'sen-ban-khai') {
    const petalParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + r1;
      const ring = i % 2;
      const p = buildCuppedPetalGeometry(0.26 * s, 0.14 * s, 0.048 * s);
      p.rotateX(-0.62 - ring * 0.36);
      p.rotateY(a);
      p.translate(Math.cos(a) * 0.04 * s, (0.04 + ring * 0.02) * s, Math.sin(a) * 0.04 * s);
      petalParts.push(p);
    }
    const petalMat = getSharedStandardMaterial('flower-lotus-half', {
      color: '#FBCFE8',
      emissive: '#EC4899',
      emissiveIntensity: 0.2,
      roughness: 0.34,
      side: THREE.DoubleSide,
    });
    const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.068 * s, 8, 6), stamenGoldMat);
    stamen.position.y = 0.1 * s;
    root.add(new THREE.Mesh(mergeGeometryParts(petalParts), petalMat), stamen);
    return root;
  }

  if (species === 'sen-man-khai') {
    const outerParts: THREE.BufferGeometry[] = [];
    const midParts: THREE.BufferGeometry[] = [];
    const innerParts: THREE.BufferGeometry[] = [];
    // 3 tầng cánh sen uốn lòng thìa vươn lên duyên dáng (22°, 44°, 64°)
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + r1;
      const p = buildCuppedPetalGeometry(0.28 * s, 0.145 * s, 0.042 * s);
      p.rotateX(-0.38);
      p.rotateY(a);
      p.translate(Math.cos(a) * 0.045 * s, 0.04 * s, Math.sin(a) * 0.045 * s);
      outerParts.push(p);
    }
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.22 + r2;
      const p = buildCuppedPetalGeometry(0.25 * s, 0.13 * s, 0.045 * s);
      p.rotateX(-0.77);
      p.rotateY(a);
      p.translate(Math.cos(a) * 0.036 * s, 0.06 * s, Math.sin(a) * 0.036 * s);
      midParts.push(p);
    }
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + 0.45 + r1;
      const p = buildCuppedPetalGeometry(0.2 * s, 0.11 * s, 0.04 * s);
      p.rotateX(-1.12);
      p.rotateY(a);
      p.translate(Math.cos(a) * 0.03 * s, 0.08 * s, Math.sin(a) * 0.03 * s);
      innerParts.push(p);
    }

    const outerMat = getSharedStandardMaterial('flower-lotus-full-outer', {
      color: '#FFF1F2',
      emissive: '#FB7185',
      emissiveIntensity: 0.16,
      roughness: 0.34,
      side: THREE.DoubleSide,
    });
    const innerMat = getSharedStandardMaterial('flower-lotus-full-inner', {
      color: '#F9A8D4',
      emissive: '#F43F5E',
      emissiveIntensity: 0.22,
      roughness: 0.32,
      side: THREE.DoubleSide,
    });

    // Đài Sen xanh đính hạt vàng trên lá sen nhỏ làm bệ
    const cradleLeaf = createBotanicalLeafGroup('lien-diep-co', seed, { scale: 0.48 * s });
    cradleLeaf.position.y = -0.01;

    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082 * s, 0.042 * s, 0.095 * s, 8),
      getSharedStandardMaterial('flower-lotus-pod', { color: '#4ADE80', roughness: 0.55 })
    );
    pod.position.y = 0.11 * s;

    const seedParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const sd = new THREE.SphereGeometry(0.017 * s, 5, 4);
      sd.translate(Math.cos(a) * 0.045 * s, 0.16 * s, Math.sin(a) * 0.045 * s);
      seedParts.push(sd);
    }
    const ringStamen = new THREE.Mesh(
      new THREE.TorusGeometry(0.092 * s, 0.015 * s, 5, 14),
      stamenGoldMat
    );
    ringStamen.rotation.x = Math.PI / 2;
    ringStamen.position.y = 0.125 * s;

    root.add(
      cradleLeaf,
      new THREE.Mesh(mergeGeometryParts(outerParts), outerMat),
      new THREE.Mesh(mergeGeometryParts([...midParts, ...innerParts]), innerMat),
      pod,
      new THREE.Mesh(mergeGeometryParts(seedParts), stamenGoldMat),
      ringStamen
    );
    return root;
  }

  if (species === 'tu-thuy-lien') {
    const starParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + r1;
      const tier = i % 2;
      const p = new THREE.ConeGeometry(0.048 * s, (0.24 - tier * 0.04) * s, 4);
      p.scale(0.75, 1, 0.45);
      p.rotateX(Math.PI / 2 - (0.28 + tier * 0.28));
      p.rotateY(-a + Math.PI / 2);
      p.translate(Math.cos(a) * 0.14 * s, (0.06 + tier * 0.04) * s, Math.sin(a) * 0.14 * s);
      starParts.push(p);
    }
    const violetMat = getSharedStandardMaterial('flower-night-lily', {
      color: '#C084FC',
      emissive: '#7E22CE',
      emissiveIntensity: 0.45,
      roughness: 0.34,
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.055 * s, 8, 6), stamenGoldMat);
    core.position.y = 0.09 * s;
    root.add(new THREE.Mesh(mergeGeometryParts(starParts), violetMat), core);
    return root;
  }

  if (species === 'dao-hoa-ngu-canh') {
    const blossomParts: THREE.BufferGeometry[] = [];
    const stamenParts: THREE.BufferGeometry[] = [];
    const clusters = [
      [0, 0.14, 0],
      [-0.16, 0.22, 0.08],
      [0.18, 0.19, -0.06],
    ];
    for (const [cx, cy, cz] of clusters) {
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + r1;
        const p = new THREE.SphereGeometry(0.052 * s, 6, 5);
        p.scale(1.0, 0.35, 1.2);
        p.rotateY(a);
        p.translate((cx + Math.cos(a) * 0.068) * s, cy * s, (cz + Math.sin(a) * 0.068) * s);
        blossomParts.push(p);
      }
      const st = new THREE.SphereGeometry(0.028 * s, 6, 5);
      st.translate(cx * s, (cy + 0.015) * s, cz * s);
      stamenParts.push(st);
    }
    const twig = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02 * s, 0.03 * s, 0.42 * s, 6),
      getSharedStandardMaterial('botanical-pine-bark', { color: '#5C3A21', roughness: 0.82 })
    );
    twig.rotation.z = -0.78;
    twig.position.y = 0.14 * s;
    const peachMat = getSharedStandardMaterial('flower-peach-blossom', {
      color: '#FFE4E6',
      emissive: '#FB7185',
      emissiveIntensity: 0.28,
      roughness: 0.36,
    });
    root.add(
      twig,
      new THREE.Mesh(mergeGeometryParts(blossomParts), peachMat),
      new THREE.Mesh(mergeGeometryParts(stamenParts), stamenGoldMat)
    );
    return root;
  }

  // 'hoang-cuc-thu' (Hoàng Cúc Mùa Thu)
  const mumParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2 + r2;
    const ring = i % 2;
    const p = new THREE.SphereGeometry(0.042 * s, 6, 5);
    p.scale(0.55, 0.35, 1.8);
    p.rotateX(0.18 + ring * 0.25);
    p.rotateY(-a + Math.PI / 2);
    p.translate(Math.cos(a) * (0.14 - ring * 0.04) * s, (0.09 + ring * 0.03) * s, Math.sin(a) * (0.14 - ring * 0.04) * s);
    mumParts.push(p);
  }
  const mumMat = getSharedStandardMaterial('flower-autumn-chrysanthemum', {
    color: '#FDE047',
    emissive: '#D97706',
    emissiveIntensity: 0.18,
    roughness: 0.42,
  });
  const baseLeaf = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14 * s, 0.05 * s, 0.06 * s, 6),
    greenStemMat
  );
  baseLeaf.position.y = 0.03 * s;
  const centerDisc = new THREE.Mesh(new THREE.SphereGeometry(0.06 * s, 8, 6), stamenGoldMat);
  centerDisc.position.y = 0.11 * s;
  root.add(baseLeaf, new THREE.Mesh(mergeGeometryParts(mumParts), mumMat), centerDisc);
  return root;
}

/**
 * Mái ngói ống đao cong 4 góc vểnh thanh thoát (0% Rồng) với rãnh ngói gốm, 4 sống góc uốn cong & Búp Sen 8 cánh.
 */
export function createSweptPagodaRoofGroup(
  width = 2.0,
  depth = 1.8,
  mainColor = '#4CA89A',
  accentGold = '#EDE6D6',
  tiers = 1
): THREE.Group {
  const group = new THREE.Group();
  const cBase = new THREE.Color(mainColor);
  const cGroove = cBase.clone().multiplyScalar(0.68).getStyle();
  const cHigh = cBase.clone().lerp(new THREE.Color('#FFFFFF'), 0.28).getStyle();

  const roofMat = getSharedStandardMaterial(`pagoda-roof-tile:${mainColor}`, {
    map: getCeramicRoofTileTexture(mainColor, cGroove, cHigh),
    roughness: 0.34,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const trimMat = getSharedStandardMaterial(`pagoda-trim:${accentGold}`, {
    color: accentGold,
    roughness: 0.36,
    metalness: 0.16,
  });
  const lotusMat = getSharedStandardMaterial('pagoda-lotus-finial-gold', {
    color: '#FCD34D',
    emissive: '#F59E0B',
    emissiveIntensity: 0.16,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });

  const ratio = Math.max(0.14, Math.min(width, depth) / 2.0);
  const evalRoofY = (px: number, pz: number, hw: number, hd: number, peakH: number): number => {
    const nx = Math.min(1, Math.abs(px) / hw);
    const nz = Math.min(1, Math.abs(pz) / hd);
    const rEdge = Math.max(nx, nz);
    const sag = Math.pow(Math.max(0, 1 - rEdge), 1.6) * peakH;
    const eaveUp = Math.pow(nx * nz, 1.75) * peakH * 0.42;
    const tileRib = Math.cos(px * 22) * 0.028 * ratio * Math.min(1, rEdge * 1.45);
    return sag + eaveUp + tileRib;
  };

  const buildTierMesh = (w: number, d: number, peakH: number, yOffset: number) => {
    const segs = 20;
    const geo = new THREE.PlaneGeometry(w, d, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const hw = w * 0.5;
    const hd = d * 0.5;

    for (let i = 0; i < pos.count; i += 1) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      pos.setY(i, yOffset + evalRoofY(px, pz, hw, hd, peakH));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roofMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const trimParts: THREE.BufferGeometry[] = [];
  const addTierRidges = (w: number, d: number, peakH: number, yOffset: number) => {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const ridgeSpan = w * 0.34;
    const ridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-ridgeSpan * 0.5, yOffset + peakH + 0.06 * ratio, 0),
      new THREE.Vector3(0, yOffset + peakH + 0.025 * ratio, 0),
      new THREE.Vector3(ridgeSpan * 0.5, yOffset + peakH + 0.06 * ratio, 0),
    ]);
    trimParts.push(new THREE.TubeGeometry(ridgeCurve, 10, 0.044 * ratio, 8, false));

    if (ratio >= 0.35) {
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const hipCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx * ridgeSpan * 0.35, yOffset + peakH + 0.03 * ratio, 0),
            new THREE.Vector3(
              sx * hw * 0.58,
              yOffset + evalRoofY(sx * hw * 0.58, sz * hd * 0.58, hw, hd, peakH) + 0.02 * ratio,
              sz * hd * 0.58
            ),
            new THREE.Vector3(
              sx * hw * 0.98,
              yOffset + evalRoofY(sx * hw * 0.98, sz * hd * 0.98, hw, hd, peakH) + 0.045 * ratio,
              sz * hd * 0.98
            ),
          ]);
          trimParts.push(new THREE.TubeGeometry(hipCurve, 10, 0.03 * ratio, 7, false));
        }
      }
    }
  };

  const buildLotusFinial = (yTop: number) => {
    const parts: THREE.BufferGeometry[] = [];
    const base = new THREE.CylinderGeometry(0.065 * ratio, 0.08 * ratio, 0.045 * ratio, 12);
    base.translate(0, yTop + 0.022 * ratio, 0);
    parts.push(base);
    if (ratio >= 0.35) {
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const pet = buildCuppedPetalGeometry(0.14 * ratio, 0.075 * ratio, 0.028 * ratio);
        pet.rotateX(-1.05);
        pet.rotateY(a);
        pet.translate(Math.cos(a) * 0.025 * ratio, yTop + 0.04 * ratio, Math.sin(a) * 0.025 * ratio);
        parts.push(pet);
      }
    }
    const bud = new THREE.SphereGeometry(0.075 * ratio, 12, 10);
    bud.scale(0.85, 1.35, 0.85);
    bud.translate(0, yTop + 0.1 * ratio, 0);
    parts.push(bud);
    return new THREE.Mesh(mergeGeometryParts(parts), lotusMat);
  };

  if (tiers <= 1) {
    const peakH = 0.56 * ratio;
    group.add(buildTierMesh(width, depth, peakH, 0));
    addTierRidges(width, depth, peakH, 0);
    group.add(new THREE.Mesh(mergeGeometryParts(trimParts), trimMat), buildLotusFinial(peakH));
  } else {
    const h1 = 0.52 * ratio;
    const h2 = 0.46 * ratio;
    const y2 = 0.42 * ratio;
    group.add(buildTierMesh(width, depth, h1, 0));
    group.add(buildTierMesh(width * 0.72, depth * 0.72, h2, y2));
    addTierRidges(width, depth, h1, 0);
    addTierRidges(width * 0.72, depth * 0.72, h2, y2);
    group.add(new THREE.Mesh(mergeGeometryParts(trimParts), trimMat), buildLotusFinial(y2 + h2));
  }

  return group;
}

/**
 * Guồng Nước Tre Lục Giới quay tự động bên bờ suối thu.
 */
export function createBambooWaterwheelRig(): {
  root: THREE.Group;
  wheelPivot: THREE.Group;
  animate: (t: number) => void;
} {
  const root = new THREE.Group();
  const bambooMat = getSharedStandardMaterial('waterwheel-bamboo', {
    color: '#D99B4E',
    roughness: 0.64,
  });
  const darkWoodMat = getSharedStandardMaterial('waterwheel-frame', {
    color: '#6B3410',
    roughness: 0.78,
  });

  // Giá chữ A 2 bên
  const frameParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.45, 0.45]) {
    const legA = new THREE.CylinderGeometry(0.055, 0.075, 1.7, 7);
    legA.rotateX(0.32);
    legA.translate(sx, 0.72, -0.26);
    const legB = new THREE.CylinderGeometry(0.055, 0.075, 1.7, 7);
    legB.rotateX(-0.32);
    legB.translate(sx, 0.72, 0.26);
    frameParts.push(legA, legB);
  }
  const axle = new THREE.CylinderGeometry(0.06, 0.06, 1.15, 8);
  axle.rotateZ(Math.PI / 2);
  axle.translate(0, 1.15, 0);
  frameParts.push(axle);

  const frameMesh = new THREE.Mesh(mergeGeometryParts(frameParts), darkWoodMat);
  frameMesh.castShadow = true;
  root.add(frameMesh);

  // Bánh xe quay gồm 2 vành tre + 10 nan + 10 ống bương múc nước
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 1.15, 0);

  const rimParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.26, 0.26]) {
    const rim = new THREE.TorusGeometry(0.95, 0.042, 6, 20);
    rim.rotateY(Math.PI / 2);
    rim.translate(sx, 0, 0);
    rimParts.push(rim);
  }
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.CylinderGeometry(0.024, 0.024, 1.88, 5);
    spoke.rotateX(a);
    rimParts.push(spoke);
  }
  for (let b = 0; b < 10; b += 1) {
    const a = (b / 10) * Math.PI * 2;
    const bucket = new THREE.CylinderGeometry(0.075, 0.065, 0.36, 7);
    bucket.rotateZ(Math.PI / 2);
    bucket.rotateX(a + 0.3);
    bucket.translate(0, Math.cos(a) * 0.96, Math.sin(a) * 0.96);
    rimParts.push(bucket);
  }
  const wheelMesh = new THREE.Mesh(mergeGeometryParts(rimParts), bambooMat);
  wheelMesh.castShadow = true;
  wheelPivot.add(wheelMesh);
  root.add(wheelPivot);

  return {
    root,
    wheelPivot,
    animate: (t) => {
      wheelPivot.rotation.x = t * 0.65;
    },
  };
}

/**
 * Hoa đăng cánh sen uốn lòng thìa hồng cam thả sông ấm áp.
 */
export function createFloatingRiverLantern(): THREE.Group {
  const group = new THREE.Group();
  const baseMat = getSharedStandardMaterial('river-lantern-base', {
    color: '#8C522B',
    roughness: 0.68,
  });
  const petalMat = getSharedStandardMaterial('river-lantern-petal-blush', {
    color: '#FBCFE8',
    emissive: '#F59E0B',
    emissiveIntensity: 0.85,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });

  const woodBase = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.036, 14), baseMat);
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const p = buildCuppedPetalGeometry(0.16, 0.085, 0.035);
    p.rotateX(-0.72);
    p.rotateY(a);
    p.translate(Math.cos(a) * 0.035, 0.025, Math.sin(a) * 0.035);
    petals.push(p);
  }
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 10, 8),
    getSharedStandardMaterial('river-lantern-core', {
      color: '#FEF08A',
      emissive: '#F97316',
      emissiveIntensity: 1.5,
    })
  );
  flame.position.y = 0.08;
  group.add(woodBase, new THREE.Mesh(mergeGeometryParts(petals), petalMat), flame);
  return group;
}

/**
 * Khóm thủy thảo nước ngọt uốn mềm dưới đáy hồ (thay cho san hô biển).
 */
export function createSubmergedWatergrassCluster(seed = 1): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const ribbons = 5;
  for (let i = 0; i < ribbons; i += 1) {
    const a = (i / ribbons) * Math.PI * 2 + seededValue(seed, i);
    const h = 0.36 + seededValue(seed, 10 + i) * 0.28;
    const lean = 0.18 + seededValue(seed, 20 + i) * 0.24;
    const ribbon = new THREE.ConeGeometry(0.032, h, 4);
    ribbon.scale(0.35, 1, 1);
    ribbon.translate(0, h * 0.45, 0);
    ribbon.rotateZ(lean);
    ribbon.rotateY(a);
    parts.push(ribbon);
  }
  const mat = getSharedStandardMaterial('submerged-watergrass', {
    color: '#0D9488',
    roughness: 0.62,
  });
  return new THREE.Mesh(mergeGeometryParts(parts), mat);
}

/**
 * Tô màu chuyển sắc đỉnh (Vertex Colors) mượt mà từ đỉnh tán sáng nắng xuống đáy tán ấm dịu
 * để mỗi cụm tán cây trông căng mọng, có chiều sâu 3D như đồ chơi gốm/đất sét mịn.
 */
function applyCanopyGradientColors(
  geo: THREE.BufferGeometry,
  topHex: string,
  midHex: string,
  bottomHex: string
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    const py = pos.getY(i);
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const spanY = Math.max(0.001, maxY - minY);

  const cTop = new THREE.Color(topHex);
  const cMid = new THREE.Color(midHex);
  const cBot = new THREE.Color(bottomHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const ny = norm ? norm.getY(i) : 0;
    const hT = THREE.MathUtils.clamp((pos.getY(i) - minY) / spanY, 0, 1);
    const blendT = THREE.MathUtils.clamp((ny * 0.5 + 0.5) * 0.65 + hT * 0.35, 0, 1);
    if (blendT < 0.5) {
      tmp.copy(cBot).lerp(cMid, blendT * 2);
    } else {
      tmp.copy(cMid).lerp(cTop, (blendT - 0.5) * 2);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/**
 * Cây Thu Lục Giới đa tầng tán (Ngân Hạnh vàng / Hồng Phong đỏ cam / Tùng xanh thẫm) + chuyển sắc 3D mịn màng.
 */
export function createLushAutumnTreeGroup(
  variant: 'ginkgo' | 'maple' | 'pine',
  seed = 1,
  scale = 1
): THREE.Group {
  const root = new THREE.Group();
  const r1 = seededValue(seed, 3);
  const r2 = seededValue(seed, 7);

  const barkMat = getSharedStandardMaterial('lush-tree-bark', {
    color: '#6E3F1E',
    roughness: 0.76,
  });

  const isVariantA = r1 > 0.45;
  const palette =
    variant === 'ginkgo'
      ? isVariantA
        ? { key: 'ginkgo-a', top: '#FEF08A', mid: '#F59E0B', bot: '#B45309' }
        : { key: 'ginkgo-b', top: '#FDE047', mid: '#EA8C16', bot: '#9A3412' }
      : variant === 'maple'
      ? isVariantA
        ? { key: 'maple-a', top: '#FDBA74', mid: '#EA580C', bot: '#991B1B' }
        : { key: 'maple-b', top: '#FB7185', mid: '#DC2626', bot: '#7F1D1D' }
      : { key: 'pine', top: '#4ADE80', mid: '#15803D', bot: '#0F5132' };

  const foliageMat = getSharedStandardMaterial(`lush-tree-leaf-vc:${palette.key}`, {
    color: '#FFFFFF',
    vertexColors: true,
    roughness: 0.54,
  });

  // Thân cây uốn nhẹ + 3 rễ xoè + 2 cành nhánh
  const trunkParts: THREE.BufferGeometry[] = [];
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((r1 - 0.5) * 0.16 * scale, 0.48 * scale, (r2 - 0.5) * 0.12 * scale),
    new THREE.Vector3((r2 - 0.5) * 0.14 * scale, 1.02 * scale, 0),
  ]);
  trunkParts.push(new THREE.TubeGeometry(curve, 12, 0.085 * scale, 10, false));
  for (let rt = 0; rt < 3; rt += 1) {
    const a = (rt / 3) * Math.PI * 2 + r1 * 2;
    const rootLeg = new THREE.CylinderGeometry(0.03 * scale, 0.055 * scale, 0.34 * scale, 8);
    rootLeg.rotateZ(0.88);
    rootLeg.rotateY(a);
    rootLeg.translate(Math.cos(a) * 0.13 * scale, 0.06 * scale, Math.sin(a) * 0.13 * scale);
    trunkParts.push(rootLeg);
  }
  const branchL = new THREE.CylinderGeometry(0.032 * scale, 0.055 * scale, 0.48 * scale, 8);
  branchL.rotateZ(0.68);
  branchL.translate(-0.2 * scale, 0.78 * scale, 0.06 * scale);
  const branchR = new THREE.CylinderGeometry(0.03 * scale, 0.052 * scale, 0.44 * scale, 8);
  branchR.rotateZ(-0.62);
  branchR.translate(0.2 * scale, 0.84 * scale, -0.05 * scale);
  trunkParts.push(branchL, branchR);

  // 7 cụm tán lá dẹt mịn (18×14) + lá rụng dưới gốc
  const leafParts: THREE.BufferGeometry[] = [];
  const canopyClusters: Array<[number, number, number, number, number]> = [
    [0, 1.24, 0, 0.48, 0.55],
    [-0.36, 1.04, 0.14, 0.34, 0.52],
    [0.34, 1.08, -0.1, 0.33, 0.52],
    [-0.14, 1.12, -0.3, 0.31, 0.55],
    [0.16, 1.02, 0.28, 0.3, 0.5],
    [0.05, 1.44, 0.04, 0.3, 0.58],
    [-0.22, 0.88, -0.18, 0.24, 0.48],
  ];
  for (const [cx, cy, cz, cr, sy] of canopyClusters) {
    const puff = new THREE.SphereGeometry(cr * scale, 18, 14);
    puff.scale(1.18, sy, 1.12);
    puff.translate(cx * scale, cy * scale, cz * scale);
    leafParts.push(puff);
  }
  if (variant !== 'pine') {
    for (let fl = 0; fl < 5; fl += 1) {
      const a = (fl / 5) * Math.PI * 2 + seed;
      const dist = (0.34 + seededValue(seed, 20 + fl) * 0.28) * scale;
      const fallen = new THREE.CylinderGeometry(0.09 * scale, 0.09 * scale, 0.015, 8);
      fallen.translate(Math.cos(a) * dist, 0.02, Math.sin(a) * dist);
      leafParts.push(fallen);
    }
  }

  const trunkMesh = new THREE.Mesh(mergeGeometryParts(trunkParts), barkMat);
  trunkMesh.castShadow = true;
  const leafGeo = applyCanopyGradientColors(
    mergeGeometryParts(leafParts),
    palette.top,
    palette.mid,
    palette.bot
  );
  const leafMesh = new THREE.Mesh(leafGeo, foliageMat);
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;
  root.add(trunkMesh, leafMesh);
  return root;
}

/**
 * Cầu Gỗ Vòm Cổ Bắc Ngang Suối Thu (15 thanh ván khít êm + 2 dầm cong + lan can mịn 3 meshes).
 */
export function createArchedTimberBridgeGroup(
  spanWidth = 4.4,
  deckDepth = 1.65
): THREE.Group {
  const root = new THREE.Group();
  const plankMat = getSharedStandardMaterial('bridge-warm-timber', {
    color: '#B57436',
    roughness: 0.62,
  });
  const frameMat = getSharedStandardMaterial('bridge-dark-beam', {
    color: '#6E3614',
    roughness: 0.72,
  });
  const brassMat = getSharedStandardMaterial('art-brass', {
    color: '#D97706',
    roughness: 0.3,
    metalness: 0.52,
  });

  const halfSpan = spanWidth * 0.5;
  const archY = (x: number): number => {
    const t = THREE.MathUtils.clamp(x / halfSpan, -1, 1);
    return 0.38 * (1 - t * t);
  };

  const plankParts: THREE.BufferGeometry[] = [];
  const plankCount = 15;
  const plankWidth = (spanWidth * 0.965) / plankCount;
  for (let i = 0; i < plankCount; i += 1) {
    const u = (i + 0.5) / plankCount - 0.5;
    const x = u * spanWidth;
    const y = archY(x);
    const slope = Math.atan((-0.76 * (x / halfSpan)) / halfSpan);
    const plank = new THREE.BoxGeometry(plankWidth, 0.09, deckDepth);
    plank.rotateZ(slope);
    plank.translate(x, y, 0);
    plankParts.push(plank);
  }

  const frameParts: THREE.BufferGeometry[] = [];
  const brassParts: THREE.BufferGeometry[] = [];
  for (const sideZ of [-deckDepth * 0.46, deckDepth * 0.46]) {
    const beamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-halfSpan, archY(-halfSpan) - 0.05, sideZ),
      new THREE.Vector3(-halfSpan * 0.45, archY(-halfSpan * 0.45) - 0.05, sideZ),
      new THREE.Vector3(0, archY(0) - 0.05, sideZ),
      new THREE.Vector3(halfSpan * 0.45, archY(halfSpan * 0.45) - 0.05, sideZ),
      new THREE.Vector3(halfSpan, archY(halfSpan) - 0.05, sideZ),
    ]);
    frameParts.push(new THREE.TubeGeometry(beamCurve, 24, 0.072, 10, false));

    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-halfSpan * 0.92, archY(-halfSpan * 0.92) + 0.42, sideZ),
      new THREE.Vector3(0, archY(0) + 0.46, sideZ),
      new THREE.Vector3(halfSpan * 0.92, archY(halfSpan * 0.92) + 0.42, sideZ),
    ]);
    frameParts.push(new THREE.TubeGeometry(railCurve, 24, 0.044, 10, false));

    for (const px of [-halfSpan * 0.92, 0, halfSpan * 0.92]) {
      const basePy = archY(px);
      const post = new THREE.CylinderGeometry(0.045, 0.055, 0.48, 10);
      post.translate(px, basePy + 0.22, sideZ);
      frameParts.push(post);
      const finial = new THREE.SphereGeometry(0.062, 12, 10);
      finial.translate(px, basePy + 0.48, sideZ);
      brassParts.push(finial);
    }
  }

  const planksMesh = new THREE.Mesh(mergeGeometryParts(plankParts), plankMat);
  planksMesh.castShadow = true;
  planksMesh.receiveShadow = true;
  const frameMesh = new THREE.Mesh(mergeGeometryParts(frameParts), frameMat);
  frameMesh.castShadow = true;
  const brassMesh = new THREE.Mesh(mergeGeometryParts(brassParts), brassMat);

  root.add(planksMesh, frameMesh, brassMesh);
  return root;
}

/**
 * Đảo Núi Đá Treo Thiên Giới phong cách Thanh Lục Sơn Thủy (gemini_kit_03):
 * Vách đá vát khối ngọc bích-đá vôi kem + bậc đá cẩm thạch + hàng rào gỗ thấp + mây bông quấn chân + đỉnh núi ngọc tùy chọn.
 */
export function createFloatingCliffIslandGroup(
  radius = 2.4,
  depth = 1.9,
  seed = 1,
  options: { withJadePeak?: boolean; peakOnly?: boolean } = {}
): THREE.Group {
  const root = new THREE.Group();

  if (options.peakOnly) {
    // Khối núi đá ngọc vát khối đứng sừng sững góc sau Thiên Giới (gemini_env_03)
    const peakGeo = new THREE.ConeGeometry(radius, depth, 7, 4);
    const pPos = peakGeo.attributes.position;
    const pCol = new Float32Array(pPos.count * 3);
    const cTop = new THREE.Color('#D5EDE1');
    const cMid = new THREE.Color('#68B096');
    const cBot = new THREE.Color('#3E7E6C');
    const tmp = new THREE.Color();
    for (let i = 0; i < pPos.count; i += 1) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const fac = 1 + 0.16 * Math.sin(ang * 3 + seed) + 0.08 * Math.cos(vy * 2.2 + seed);
      pPos.setXYZ(i, vx * fac, vy + depth * 0.42, vz * fac);
      const hT = THREE.MathUtils.clamp((vy + depth * 0.5) / depth, 0, 1);
      tmp.copy(hT < 0.5 ? cBot : cMid).lerp(hT < 0.5 ? cMid : cTop, hT < 0.5 ? hT * 2 : (hT - 0.5) * 2);
      pCol[i * 3] = tmp.r;
      pCol[i * 3 + 1] = tmp.g;
      pCol[i * 3 + 2] = tmp.b;
    }
    peakGeo.computeVertexNormals();
    peakGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
    const peakMesh = new THREE.Mesh(
      peakGeo,
      getSharedStandardMaterial('sky-jade-peak-vc', {
        color: '#FFFFFF',
        vertexColors: true,
        flatShading: true,
        roughness: 0.56,
      })
    );
    peakMesh.castShadow = true;
    root.add(peakMesh);
    return root;
  }

  const geo = new THREE.SphereGeometry(1, 36, 24);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  const evalIslandPoint = (dx: number, dy: number, dz: number, out: THREE.Vector3): THREE.Vector3 => {
    const ang = Math.atan2(dz, dx);
    const ripple =
      1 +
      0.09 * Math.sin(ang * 3 + seed) +
      0.06 * Math.cos(ang * 5 + seed * 1.3);

    if (dy >= 0) {
      const topScale = radius * ripple * (1 - Math.pow(dy, 2.4) * 0.08);
      const yTop = Math.pow(dy, 0.52) * 0.2;
      return out.set(dx * topScale, yTop, dz * topScale);
    }

    const taper = Math.pow(Math.max(0.02, 1 + dy), 0.72);
    // Vát khối góc nhẹ tạo nét chạm đá Thanh Lục thay cho trụ tròn đơn điệu
    const facet = 1 + 0.06 * Math.cos(ang * 6 + dy * 3.5 + seed);
    const botScale = radius * ripple * taper * facet;
    const yBot = dy * depth;
    return out.set(dx * botScale, yBot, dz * botScale);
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

  const cTurfCenter = new THREE.Color('#76B862');
  const cTurfEdge = new THREE.Color('#589A52');
  const cLimestoneRim = new THREE.Color('#EDE3CE');
  const cJadeCliff = new THREE.Color('#68B096');
  const cJadeDeep = new THREE.Color('#3E7E6C');
  const tmpCol = new THREE.Color();

  const eps = 0.015;
  for (let i = 0; i < pos.count; i += 1) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    evalIslandPoint(dir.x, dir.y, dir.z, pC);

    up.set(0, Math.abs(dir.y) < 0.92 ? 1 : 0, Math.abs(dir.y) < 0.92 ? 0 : 1);
    T.crossVectors(up, dir).normalize();
    B.crossVectors(dir, T).normalize();

    dPlusT.copy(dir).addScaledVector(T, eps).normalize();
    dMinusT.copy(dir).addScaledVector(T, -eps).normalize();
    dPlusB.copy(dir).addScaledVector(B, eps).normalize();
    dMinusB.copy(dir).addScaledVector(B, -eps).normalize();

    evalIslandPoint(dPlusT.x, dPlusT.y, dPlusT.z, pTp);
    evalIslandPoint(dMinusT.x, dMinusT.y, dMinusT.z, pTm);
    evalIslandPoint(dPlusB.x, dPlusB.y, dPlusB.z, pBp);
    evalIslandPoint(dMinusB.x, dMinusB.y, dMinusB.z, pBm);

    pTp.sub(pTm);
    pBp.sub(pBm);
    nCalc.crossVectors(pBp, pTp).normalize();
    if (nCalc.dot(dir) < 0) nCalc.negate();

    pos.setXYZ(i, pC.x, pC.y, pC.z);
    norm.setXYZ(i, nCalc.x, nCalc.y, nCalc.z);

    // Chuyển màu Thanh Lục Sơn Thủy: rêu xanh ấm -> đá vôi kem -> vách ngọc bích -> chân đảo ngọc sâu
    if (dir.y > 0.38) {
      const cT = THREE.MathUtils.clamp((dir.y - 0.38) / 0.62, 0, 1);
      tmpCol.copy(cTurfEdge).lerp(cTurfCenter, cT);
    } else if (dir.y > 0.06) {
      const mT = THREE.MathUtils.clamp((dir.y - 0.06) / 0.32, 0, 1);
      tmpCol.copy(cLimestoneRim).lerp(cTurfEdge, Math.pow(mT, 1.35));
    } else if (dir.y > -0.46) {
      const sT = THREE.MathUtils.clamp((dir.y + 0.46) / 0.52, 0, 1);
      tmpCol.copy(cJadeCliff).lerp(cLimestoneRim, Math.pow(sT, 1.55));
    } else {
      const rT = THREE.MathUtils.clamp((dir.y + 1.0) / 0.54, 0, 1);
      tmpCol.copy(cJadeDeep).lerp(cJadeCliff, rT);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

  const islandMesh = new THREE.Mesh(
    geo,
    getSharedStandardMaterial('sky-island-sculpted-vc', {
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.6,
    })
  );
  islandMesh.castShadow = true;
  islandMesh.receiveShadow = true;

  // Thềm đá cuội cẩm thạch bo tròn bước chân + đèn đá nhỏ (0% tấm chữ nhật sắc cạnh)
  const stoneParts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 3; p += 1) {
    const stepStone = new THREE.CylinderGeometry(0.18, 0.21, 0.055, 14);
    stepStone.scale(1.25, 1, 0.88);
    stepStone.rotateY(seed + p * 0.42);
    stepStone.translate((p - 1) * 0.42, 0.19, radius * 0.44);
    stoneParts.push(stepStone);
  }
  const miniPost = new THREE.CylinderGeometry(0.065, 0.085, 0.32, 6);
  miniPost.translate(-radius * 0.56, 0.28, radius * 0.28);
  const miniCap = new THREE.ConeGeometry(0.14, 0.12, 6);
  miniCap.translate(-radius * 0.56, 0.48, radius * 0.28);
  stoneParts.push(miniPost, miniCap);

  const stoneAccentMesh = new THREE.Mesh(
    mergeGeometryParts(stoneParts),
    getSharedStandardMaterial('sky-island-marble-accent', { color: '#F1EDE4', roughness: 0.52 })
  );

  // Vòng mây bông ấm ôm ngang lưng vách đá
  const collarParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 4; c += 1) {
    const ca = (c / 4) * Math.PI * 2 + seed * 0.7;
    const dist = radius * 0.6;
    const puff = new THREE.SphereGeometry(radius * 0.35, 14, 10);
    puff.scale(1.25, 0.48, 1.15);
    puff.translate(Math.cos(ca) * dist, -0.34 - (c % 2) * 0.08, Math.sin(ca) * dist);
    collarParts.push(puff);
  }
  const cloudCollar = new THREE.Mesh(
    mergeGeometryParts(collarParts),
    getSharedStandardMaterial('sky-island-cloud-collar', {
      color: '#FFF9F5',
      emissive: '#F4D5CC',
      emissiveIntensity: 0.14,
      roughness: 0.74,
    })
  );

  root.add(islandMesh, stoneAccentMesh, cloudCollar);

  if (options.withJadePeak) {
    const crag = createFloatingCliffIslandGroup(radius * 0.48, depth * 0.92, seed + 4.1, {
      peakOnly: true,
    });
    crag.position.set(radius * 0.32, 0.15, -radius * 0.38);
    root.add(crag);
  }

  return root;
}

/**
 * Cây Đào Tiên cổ thụ nở hoa hồng phấn rực rỡ trên Đảo Mây Thiên Giới (chỉ 3 meshes, tán 18×14 mịn mượt).
 */
export function createLushPeachBlossomTreeGroup(seed = 1, scale = 1): THREE.Group {
  const root = new THREE.Group();
  const r1 = seededValue(seed, 4);
  const trunkMat = getSharedStandardMaterial('lush-peach-bark', { color: '#5C311B', roughness: 0.78 });
  const pinkMainMat = getSharedStandardMaterial('lush-peach-pink-vc', {
    color: '#FFFFFF',
    vertexColors: true,
    emissive: '#F43F5E',
    emissiveIntensity: 0.14,
    roughness: 0.44,
  });
  const pinkCreamMat = getSharedStandardMaterial('lush-peach-cream-vc', {
    color: '#FFFFFF',
    vertexColors: true,
    emissive: '#FB7185',
    emissiveIntensity: 0.12,
    roughness: 0.4,
  });

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3((r1 - 0.5) * 0.3 * scale, 0.42 * scale, 0.12 * scale),
    new THREE.Vector3((0.5 - r1) * 0.22 * scale, 0.88 * scale, -0.06 * scale),
  ]);
  const b1 = new THREE.CylinderGeometry(0.028 * scale, 0.05 * scale, 0.48 * scale, 8);
  b1.rotateZ(0.78);
  b1.translate(-0.24 * scale, 0.72 * scale, 0.06 * scale);
  const b2 = new THREE.CylinderGeometry(0.028 * scale, 0.048 * scale, 0.44 * scale, 8);
  b2.rotateZ(-0.72);
  b2.translate(0.22 * scale, 0.78 * scale, -0.04 * scale);

  const trunkMesh = new THREE.Mesh(
    mergeGeometryParts([new THREE.TubeGeometry(trunkCurve, 12, 0.072 * scale, 10, false), b1, b2]),
    trunkMat
  );
  trunkMesh.castShadow = true;

  const pinkParts: THREE.BufferGeometry[] = [];
  const creamParts: THREE.BufferGeometry[] = [];
  const puffs: Array<[number, number, number, number, boolean]> = [
    [0, 1.06, 0, 0.4, false],
    [-0.36, 0.88, 0.12, 0.3, true],
    [0.34, 0.92, -0.08, 0.29, false],
    [-0.12, 0.98, -0.26, 0.26, true],
    [0.14, 0.92, 0.24, 0.25, false],
    [0.02, 1.24, 0.03, 0.24, true],
  ];
  for (const [px, py, pz, pr, isCream] of puffs) {
    const s = new THREE.SphereGeometry(pr * scale, 18, 14);
    s.scale(1.22, 0.56, 1.15);
    s.translate(px * scale, py * scale, pz * scale);
    if (isCream) creamParts.push(s);
    else pinkParts.push(s);
  }
  const pinkGeo = applyCanopyGradientColors(
    mergeGeometryParts(pinkParts),
    '#FFE4E6',
    '#F9A8D4',
    '#DB2777'
  );
  const creamGeo = applyCanopyGradientColors(
    mergeGeometryParts(creamParts),
    '#FFFDF9',
    '#FECDD3',
    '#FB7185'
  );
  const pinkMesh = new THREE.Mesh(pinkGeo, pinkMainMat);
  pinkMesh.castShadow = true;
  const creamMesh = new THREE.Mesh(creamGeo, pinkCreamMat);
  creamMesh.castShadow = true;

  root.add(trunkMesh, pinkMesh, creamMesh);
  return root;
}

/**
 * Cổng Mây Nhỏ đánh dấu điểm đầu Dải Lụa Phong Đạo Thiên Giới (0% Rồng).
 */
export function createCloudGateArchGroup(): THREE.Group {
  const root = new THREE.Group();
  const redWoodMat = getSharedStandardMaterial('sky-gate-vermilion', {
    color: '#B91C1C',
    roughness: 0.45,
  });
  const posts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.62, 0.62]) {
    const p = new THREE.CylinderGeometry(0.055, 0.07, 1.18, 7);
    p.translate(sx, 0.58, 0);
    posts.push(p);
  }
  const beam = new THREE.BoxGeometry(1.58, 0.1, 0.12);
  beam.translate(0, 1.12, 0);
  posts.push(beam);
  const frameMesh = new THREE.Mesh(mergeGeometryParts(posts), redWoodMat);
  frameMesh.castShadow = true;
  const roof = createSweptPagodaRoofGroup(1.85, 0.66, '#0F766E', '#FBBF24', 1);
  roof.position.y = 1.16;
  root.add(frameMesh, roof);
  return root;
}
