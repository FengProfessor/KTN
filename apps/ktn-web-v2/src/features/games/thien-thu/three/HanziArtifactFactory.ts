import * as THREE from 'three';
import { assertZeroDragonCompliance } from '../data/thienThuStageData';
import type { RealmId } from '../types/thienThu.types';
import {
  createBotanicalLeafGroup,
  createSweptPagodaRoofGroup,
  getSharedStandardMaterial,
  mergeGeometryParts,
} from './BotanicalAndCraftKit';
import { GlyphTextureCache } from './GlyphTextureCache';
import { createSmoothBoulderGeometry, getMottledStoneTexture } from './ProceduralMeshKit';

import {
  buildVividRadicalSculpture,
  RADICAL_VARIANT_ALIAS,
  VIVID_RADICAL_62_CATALOG,
  VIVID_RADICAL_BY_GLYPH,
  type RadicalWorldId,
} from './RadicalSculptureKit';
import {
  createPopUpStandeeGroup,
  getPopupRadicalEntry,
} from './PopUpStandeeKit';
import {
  getHeroRadicalMeshClone,
  HERO_RADICAL_NODE_MAP,
  preloadWaterV11Assets,
} from './WaterV11ShaderKit';

export interface HanziArtifactMeta {
  glyph: string;
  pinyin: string;
  hanViet: string;
  meaningVi: string;
  category: 'radical' | 'forged' | 'boss';
  components: string[];
  storyVi: string;
  sculptureTitleVi: string;
  accentHex: string;
  preferredRealm: RealmId;
  world?: RadicalWorldId;
  variants?: string[];
  confusableTipVi?: string;
  isVariantAlias?: boolean;
}

const RADICAL_62_ENTRIES: Record<string, HanziArtifactMeta> = Object.fromEntries(
  VIVID_RADICAL_62_CATALOG.map((item) => [
    item.glyph,
    {
      glyph: item.glyph,
      pinyin: item.pinyin,
      hanViet: item.hanViet,
      meaningVi: item.meaningVi,
      category: 'radical' as const,
      components: [item.glyph],
      storyVi: item.storyVi,
      sculptureTitleVi: item.sculptureTitleVi,
      accentHex: item.accentHex,
      preferredRealm: item.preferredRealm,
      world: item.world,
      variants: item.variants,
      confusableTipVi: item.confusableTipVi,
    },
  ])
);

const RADICAL_ALIAS_ENTRIES: Record<string, HanziArtifactMeta> = {
  '氵': { ...RADICAL_62_ENTRIES['水'], glyph: '氵', isVariantAlias: true },
  '亻': { ...RADICAL_62_ENTRIES['人'], glyph: '亻', isVariantAlias: true },
  '⺮': { ...RADICAL_62_ENTRIES['竹'], glyph: '⺮', isVariantAlias: true },
};

/**
 * 75 Pháp Bảo & Cổ Vật Điêu Khắc 3D trong Thiên Thư Hộ Tự (0% Rồng):
 * 62 Bộ Thủ KTN (+ 3 biến thể ghép 氵, 亻, ⺮) + 13 Chữ Ghép & Cốt Truyện.
 */
export const HANZI_ARTIFACT_CATALOG: Record<string, HanziArtifactMeta> = {
  ...RADICAL_62_ENTRIES,
  ...RADICAL_ALIAS_ENTRIES,

  // === 13 CHỮ GHÉP & PHÁP BẢO CỐT TRUYỆN ===
  明: {
    glyph: '明',
    pinyin: 'míng',
    hanViet: 'Minh',
    meaningVi: 'Sáng tỏ như nhật nguyệt',
    category: 'forged',
    components: ['日', '月'],
    sculptureTitleVi: 'Hỗn Thiên Đèn Nhật Nguyệt Giao Hòa',
    storyVi: 'Mặt trời 日 ban ngày và Mặt trăng 月 ban đêm cùng tỏa sáng đẩy lùi sương mực.',
    accentHex: '#F59E0B',
    preferredRealm: 'water',
  },
  泪: {
    glyph: '泪',
    pinyin: 'lèi',
    hanViet: 'Lệ',
    meaningVi: 'Giọt lệ mừng vui đoàn tụ',
    category: 'forged',
    components: ['氵', '目'],
    sculptureTitleVi: 'Ngọc Lệ Lưu Ly Trên Gợn Sóng',
    storyVi: 'Giọt nước 氵 lăn từ đôi mắt 目 mừng ngày Mẹ Tần đón bình minh trở lại.',
    accentHex: '#0EA5E9',
    preferredRealm: 'water',
  },
  林: {
    glyph: '林',
    pinyin: 'lín',
    hanViet: 'Lâm',
    meaningVi: 'Rừng tre vững chãi che làng',
    category: 'forged',
    components: ['木', '木'],
    sculptureTitleVi: 'Song Mộc Đồi Rêu Chắn Sóng',
    storyVi: 'Hai cây 木 đứng sát bên nhau nâng đỡ thành cánh rừng chắn gió sông.',
    accentHex: '#16A34A',
    preferredRealm: 'water',
  },
  安: {
    glyph: '安',
    pinyin: 'ān',
    hanViet: 'An',
    meaningVi: 'Bình yên dưới mái nhà',
    category: 'forged',
    components: ['宀', '女'],
    sculptureTitleVi: 'Mái Ấm Bình An Lưu Ly',
    storyVi: 'Có mái nhà 宀 che chở cho mẹ hiền 女 ở dưới thì lòng thấy bình yên (An).',
    accentHex: '#D97706',
    preferredRealm: 'land',
  },
  好: {
    glyph: '好',
    pinyin: 'hǎo',
    hanViet: 'Hảo',
    meaningVi: 'Tốt lành, yêu thương sum vầy',
    category: 'forged',
    components: ['女', '子'],
    sculptureTitleVi: 'Đài Hoa Sen Mẫu Tử Sum Vầy',
    storyVi: 'Người mẹ 女 ôm em bé 子 bên cạnh — hình ảnh đẹp đẽ tốt lành nhất thế gian.',
    accentHex: '#EC4899',
    preferredRealm: 'land',
  },
  休: {
    glyph: '休',
    pinyin: 'xiū',
    hanViet: 'Hưu',
    meaningVi: 'Nghỉ ngơi thanh thản',
    category: 'forged',
    components: ['亻', '木'],
    sculptureTitleVi: 'Thư Sinh Tựa Gốc Tùng Bên Ấm Trà',
    storyVi: 'Đi đường xa mỏi gối, người 亻 tựa lưng dưới bóng cây 木 nghỉ chân uống trà.',
    accentHex: '#0D9488',
    preferredRealm: 'land',
  },
  灯: {
    glyph: '灯',
    pinyin: 'dēng',
    hanViet: 'Đăng',
    meaningVi: 'Ngọn đèn ấm xóm bếp',
    category: 'forged',
    components: ['火', '丁'],
    sculptureTitleVi: 'Đèn Lồng Lục Giác Treo Giá Đồng',
    storyVi: 'Đặt ngọn lửa 火 lên chân giá 丁 tạo thành chiếc đèn 灯 thắp sáng bậc thang.',
    accentHex: '#EA580C',
    preferredRealm: 'land',
  },
  笔: {
    glyph: '笔',
    pinyin: 'bǐ',
    hanViet: 'Bút',
    meaningVi: 'Bút Thần vẽ ánh sáng',
    category: 'forged',
    components: ['⺮', '毛'],
    sculptureTitleVi: 'Thần Bút Cán Trúc Ngọc Lông Cừu',
    storyVi: 'Thân trúc ⺮ rỗng nhẹ ghép với đầu lông cừu mềm 毛 hóa thành cây Bút Thần.',
    accentHex: '#0D9488',
    preferredRealm: 'sky',
  },
  间: {
    glyph: '间',
    pinyin: 'jiān',
    hanViet: 'Gian',
    meaningVi: 'Nắng ấm rọi qua khe cửa',
    category: 'forged',
    components: ['门', '日'],
    sculptureTitleVi: 'Khuê Môn Nghinh Nhật Đón Bình Minh',
    storyVi: 'Đôi cánh cửa 门 hé mở đón vầng Mặt Trời 日 rọi nắng ấm vào trong lòng.',
    accentHex: '#F59E0B',
    preferredRealm: 'sky',
  },
  晶: {
    glyph: '晶',
    pinyin: 'jīng',
    hanViet: 'Tinh',
    meaningVi: 'Sao Khuê lấp lánh rực rỡ',
    category: 'forged',
    components: ['日', '日', '日'],
    sculptureTitleVi: 'Tam Tinh Kim Nhật Tháp Pha Lê',
    storyVi: 'Ba vầng mặt trời 日 cùng tụ hội (thế chữ 品) tỏa sáng rực rỡ bầu trời đêm.',
    accentHex: '#FACC15',
    preferredRealm: 'sky',
  },
  森: {
    glyph: '森',
    pinyin: 'sēn',
    hanViet: 'Sâm',
    meaningVi: 'Rừng tùng đại ngàn bạt ngàn',
    category: 'forged',
    components: ['木', '木', '木'],
    sculptureTitleVi: 'Tam Tùng Cổ Thụ Trên Đá Mây',
    storyVi: 'Ba cây 木 nối tầng vươn cao thành khu rừng rậm giữ xanh Đảo Đào Nguyên.',
    accentHex: '#15803D',
    preferredRealm: 'sky',
  },
  雷: {
    glyph: '雷',
    pinyin: 'léi',
    hanViet: 'Lôi',
    meaningVi: 'Mây giông sấm mực trên đồng',
    category: 'boss',
    components: ['雨', '田'],
    sculptureTitleVi: 'Đám Mây Giông Cuộn Sấm Chớp Vàng',
    storyVi: 'Mưa gió giông tố 雨 phủ xuống đồng ruộng 田 — dùng Bút Thần tách mây hóa mưa lành!',
    accentHex: '#6366F1',
    preferredRealm: 'sky',
  },
  闷: {
    glyph: '闷',
    pinyin: 'mèn',
    hanViet: 'Muộn',
    meaningVi: 'Nỗi buồn khép chặt cánh cửa',
    category: 'boss',
    components: ['门', '心'],
    sculptureTitleVi: 'Song Cửa Mực Đen Khóa Trái Tim',
    storyVi: 'Trái tim 心 tự nhốt mình sau cánh cửa đóng kín 门 nên thấy buồn bã cô đơn.',
    accentHex: '#7C3AED',
    preferredRealm: 'sky',
  },
};

assertZeroDragonCompliance(HANZI_ARTIFACT_CATALOG, 'HANZI_ARTIFACT_CATALOG');

export const HANZI_RADICAL_LIST: HanziArtifactMeta[] = Object.values(
  HANZI_ARTIFACT_CATALOG
).filter((m) => m.category === 'radical' && !m.isVariantAlias);

export const HANZI_COMPOUND_LIST: HanziArtifactMeta[] = Object.values(
  HANZI_ARTIFACT_CATALOG
).filter((m) => m.category !== 'radical');

function buildTreeSculptureParts(scale = 1, offsetX = 0, offsetZ = 0, trunkH = 0.42): {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const stem = new THREE.CylinderGeometry(0.036 * scale, 0.056 * scale, trunkH * scale, 14);
  stem.translate(offsetX, trunkH * 0.5 * scale, offsetZ);
  trunkParts.push(stem);

  const rootL = new THREE.CylinderGeometry(0.02 * scale, 0.028 * scale, 0.16 * scale, 10);
  rootL.rotateZ(0.65);
  rootL.translate(offsetX - 0.06 * scale, 0.05 * scale, offsetZ);
  const rootR = new THREE.CylinderGeometry(0.02 * scale, 0.028 * scale, 0.16 * scale, 10);
  rootR.rotateZ(-0.65);
  rootR.translate(offsetX + 0.06 * scale, 0.05 * scale, offsetZ);
  trunkParts.push(rootL, rootR);

  const foliageParts: THREE.BufferGeometry[] = [];
  for (const [fx, fy, fz, fr] of [
    [0, trunkH + 0.14, 0, 0.21],
    [-0.12, trunkH + 0.04, 0.06, 0.14],
    [0.12, trunkH + 0.05, -0.05, 0.14],
  ]) {
    const sph = new THREE.SphereGeometry(fr * scale, 16, 12);
    sph.scale(1.1, 0.85, 1.1);
    sph.translate(offsetX + fx * scale, fy * scale, offsetZ + fz * scale);
    foliageParts.push(sph);
  }
  return {
    trunk: mergeGeometryParts(trunkParts),
    foliage: mergeGeometryParts(foliageParts),
  };
}

function buildMiniSunMesh(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const sunMat = getSharedStandardMaterial('art-sun-gold', {
    color: '#FDE047',
    emissive: '#F59E0B',
    emissiveIntensity: 0.72,
    roughness: 0.24,
  });
  const rayMat = getSharedStandardMaterial('art-brass', {
    color: '#D97706',
    roughness: 0.3,
    metalness: 0.55,
  });

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 20, 16), sunMat);
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.24 * scale, 0.024 * scale, 10, 28)];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const cone = new THREE.ConeGeometry(0.036 * scale, 0.12 * scale, 10);
    cone.rotateZ(a - Math.PI / 2);
    cone.translate(Math.cos(a) * 0.31 * scale, Math.sin(a) * 0.31 * scale, 0);
    parts.push(cone);
  }
  const rays = new THREE.Mesh(mergeGeometryParts(parts), rayMat);
  rays.castShadow = true;
  g.add(core, rays);
  return g;
}

function buildMiniCrescentMesh(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 0.24 * scale, -Math.PI * 0.42, Math.PI * 0.42, false);
  shape.absarc(-0.09 * scale, 0, 0.19 * scale, Math.PI * 0.38, -Math.PI * 0.38, true);
  shape.closePath();

  const moonGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06 * scale,
    bevelEnabled: true,
    bevelThickness: 0.015 * scale,
    bevelSize: 0.015 * scale,
    bevelSegments: 2,
  });
  moonGeo.center();
  const moonMat = getSharedStandardMaterial('art-moon-jade', {
    color: '#E0F2FE',
    emissive: '#38BDF8',
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.rotation.z = 0.25;
  moonMesh.castShadow = true;

  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.055 * scale, 0),
    getSharedStandardMaterial('art-star-silver', {
      color: '#FEF9C3',
      emissive: '#FACC15',
      emissiveIntensity: 0.7,
    })
  );
  star.position.set(-0.14 * scale, 0.12 * scale, 0.02);
  g.add(moonMesh, star);
  return g;
}

function buildMiniHeartMesh(scale = 1): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(0, -0.14 * scale);
  s.bezierCurveTo(0.22 * scale, 0.02 * scale, 0.22 * scale, 0.22 * scale, 0, 0.11 * scale);
  s.bezierCurveTo(-0.22 * scale, 0.22 * scale, -0.22 * scale, 0.02 * scale, 0, -0.14 * scale);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.07 * scale,
    bevelEnabled: true,
    bevelThickness: 0.02 * scale,
    bevelSize: 0.018 * scale,
    bevelSegments: 2,
  });
  geo.center();
  const mat = getSharedStandardMaterial('art-ruby-heart', {
    color: '#FB7185',
    emissive: '#E11D48',
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function buildMiniFigurines(kind: 'mother' | 'child' | 'scholar', scale = 1): THREE.Group {
  const g = new THREE.Group();
  const skinMat = getSharedStandardMaterial('art-skin-porcelain', { color: '#FDE6C4', roughness: 0.55 });
  const robeHex = kind === 'mother' ? '#EC4899' : kind === 'child' ? '#FB7185' : '#2563EB';
  const robeMat = getSharedStandardMaterial(`art-robe:${robeHex}`, { color: robeHex, roughness: 0.42 });

  const bodyH = kind === 'child' ? 0.24 : 0.34;
  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.14 * scale, bodyH * scale, 18),
    robeMat
  );
  body.position.y = bodyH * 0.5 * scale;
  body.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095 * scale, 18, 14), skinMat);
  head.position.y = (bodyH + 0.09) * scale;
  head.castShadow = true;
  g.add(body, head);

  const hairMat = getSharedStandardMaterial('art-hair-ink', { color: '#1E293B', roughness: 0.5 });
  if (kind === 'mother') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 14, 10), hairMat);
    bun.position.set(0, (bodyH + 0.16) * scale, -0.05 * scale);
    g.add(bun);
  } else if (kind === 'child') {
    for (const sx of [-0.075, 0.075]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.04 * scale, 12, 10), hairMat);
      tuft.position.set(sx * scale, (bodyH + 0.16) * scale, 0);
      g.add(tuft);
    }
  } else {
    const staff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014 * scale, 0.014 * scale, 0.46 * scale, 10),
      getSharedStandardMaterial('art-bamboo-green', { color: '#16A34A', roughness: 0.5 })
    );
    staff.position.set(0.15 * scale, 0.23 * scale, 0.04 * scale);
    g.add(staff);
  }
  return g;
}

function buildMiniGateMesh(isOpen: boolean, isCorrupted: boolean, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const pillarMat = getSharedStandardMaterial(
    isCorrupted ? 'art-gate-dark' : 'art-gate-vermilion',
    {
      color: isCorrupted ? '#312E81' : '#B91C1C',
      emissive: isCorrupted ? '#4C1D95' : '#000000',
      emissiveIntensity: isCorrupted ? 0.35 : 0,
      roughness: 0.46,
    }
  );
  const brassMat = getSharedStandardMaterial('art-brass', {
    color: '#D97706',
    roughness: 0.3,
    metalness: 0.55,
  });

  const frameParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.24, 0.24]) {
    const post = new THREE.BoxGeometry(0.065 * scale, 0.52 * scale, 0.065 * scale);
    post.translate(sx * scale, 0.26 * scale, 0);
    frameParts.push(post);
  }
  const lintel = new THREE.BoxGeometry(0.6 * scale, 0.07 * scale, 0.09 * scale);
  lintel.translate(0, 0.52 * scale, 0);
  frameParts.push(lintel);
  const frameMesh = new THREE.Mesh(mergeGeometryParts(frameParts), pillarMat);
  frameMesh.castShadow = true;
  g.add(frameMesh);

  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.21 * scale, 0.24 * scale, 0);
    pivot.rotation.y = isOpen ? side * -0.78 : side * -0.14;
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(0.19 * scale, 0.42 * scale, 0.03 * scale),
      pillarMat
    );
    leaf.position.x = -side * 0.1 * scale;
    const knocker = new THREE.Mesh(new THREE.TorusGeometry(0.025 * scale, 0.008 * scale, 5, 10), brassMat);
    knocker.position.set(-side * 0.14 * scale, 0, 0.024 * scale);
    pivot.add(leaf, knocker);
    g.add(pivot);
  }
  return g;
}

/**
 * Dựng điêu khắc 3D / Sách Bật Nổi 2.5D nguyên bản cho MỌI bộ thủ & chữ ghép của Thiên Thư.
 */
export function buildHanziSculpture3D(
  glyph: string,
  opts?: { seamless?: boolean; forMuseum?: boolean }
): THREE.Group {
  const canonical = RADICAL_VARIANT_ALIAS[glyph] ?? glyph;
  const popupEntry = getPopupRadicalEntry(canonical);
  if (VIVID_RADICAL_BY_GLYPH[canonical] && popupEntry) {
    const seamless = opts?.seamless ?? true;
    const standee = createPopUpStandeeGroup(popupEntry, {
      height: 0.84,
      tiltX: seamless ? -0.45 : -0.22,
      withWoodBase: false,
      withShadow: true,
      shadowScale: 0.96,
      mode: 'standee',
      seamless,
    });
    const pivot = standee.userData.cardPivot as THREE.Object3D | undefined;
    standee.userData.animateRadical = (t: number) => {
      if (pivot) {
        pivot.position.y = Math.sin(t * 2.4) * 0.025;
        pivot.rotation.z = Math.sin(t * 1.9) * 0.045;
      }
    };
    return standee;
  }
  if (VIVID_RADICAL_BY_GLYPH[canonical]) {
    return buildVividRadicalSculpture(glyph);
  }

  const g = new THREE.Group();

  const jadeMat = getSharedStandardMaterial('art-jade-primary', {
    color: '#10B981',
    roughness: 0.28,
    metalness: 0.08,
  });
  const woodMat = getSharedStandardMaterial('art-wood-bark', { color: '#78350F', roughness: 0.72 });
  const leafMat = getSharedStandardMaterial('art-leaf-fresh', { color: '#22C55E', roughness: 0.54 });
  const brassMat = getSharedStandardMaterial('art-brass', {
    color: '#D97706',
    roughness: 0.3,
    metalness: 0.55,
  });
  const waterMat = getSharedStandardMaterial('art-water-crystal', {
    color: '#38BDF8',
    emissive: '#0284C7',
    emissiveIntensity: 0.48,
    roughness: 0.14,
  });
  const flameMat = getSharedStandardMaterial('art-flame-amber', {
    color: '#FEF08A',
    emissive: '#F97316',
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });

  switch (glyph) {

    // === 13 CHỮ GHÉP & PHÁP BẢO ===
    case '明': {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.18, 16), brassMat);
      stand.position.y = 0.09;
      const sun = buildMiniSunMesh(0.68);
      sun.position.set(-0.16, 0.36, 0);
      const moon = buildMiniCrescentMesh(0.75);
      moon.position.set(0.18, 0.36, 0);
      g.add(stand, sun, moon);
      return g;
    }
    case '泪': {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 10, 24), brassMat);
      rim.scale.set(0.75, 1.15, 1);
      rim.position.set(0.12, 0.34, 0);
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), waterMat);
      drop.scale.set(0.75, 1.35, 0.75);
      drop.position.set(-0.14, 0.24, 0.04);
      g.add(rim, drop);
      return g;
    }
    case '林': {
      const t1 = buildTreeSculptureParts(0.84, -0.15, 0, 0.38);
      const t2 = buildTreeSculptureParts(0.92, 0.15, 0.03, 0.44);
      g.add(
        new THREE.Mesh(mergeGeometryParts([t1.trunk, t2.trunk]), woodMat),
        new THREE.Mesh(mergeGeometryParts([t1.foliage, t2.foliage]), leafMat)
      );
      return g;
    }
    case '安': {
      const mom = buildMiniFigurines('mother', 0.85);
      const roof = createSweptPagodaRoofGroup(0.64, 0.56, '#B45309', '#FBBF24', 1);
      roof.position.y = 0.36;
      g.add(mom, roof);
      return g;
    }
    case '好': {
      const mom = buildMiniFigurines('mother', 0.88);
      mom.position.x = -0.11;
      const child = buildMiniFigurines('child', 0.82);
      child.position.x = 0.13;
      g.add(mom, child);
      return g;
    }
    case '休': {
      const tree = buildTreeSculptureParts(0.95, 0.12, 0, 0.45);
      const scholar = buildMiniFigurines('scholar', 0.82);
      scholar.position.set(-0.16, 0, 0.05);
      g.add(
        new THREE.Mesh(tree.trunk, woodMat),
        new THREE.Mesh(tree.foliage, leafMat),
        scholar
      );
      return g;
    }
    case '灯': {
      const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.42, 12), brassMat);
      hook.position.set(-0.14, 0.21, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.028), brassMat);
      arm.position.set(-0.04, 0.42, 0);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.22, 12), flameMat);
      body.position.set(0.06, 0.27, 0);
      const cap = createSweptPagodaRoofGroup(0.32, 0.32, '#991B1B', '#FBBF24', 1);
      cap.position.set(0.06, 0.36, 0);
      g.add(hook, arm, body, cap);
      return g;
    }
    case '笔': {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.5, 14), jadeMat);
      handle.position.y = 0.38;
      handle.rotation.z = -0.25;
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.035, 0.06, 14), brassMat);
      ferrule.position.set(-0.06, 0.14, 0);
      ferrule.rotation.z = -0.25;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 14), flameMat);
      tip.rotation.z = Math.PI - 0.25;
      tip.position.set(-0.09, 0.06, 0);
      g.add(handle, ferrule, tip);
      return g;
    }
    case '间': {
      const gate = buildMiniGateMesh(true, false, 0.96);
      const sun = buildMiniSunMesh(0.55);
      sun.position.set(0, 0.26, 0.02);
      g.add(gate, sun);
      return g;
    }
    case '晶': {
      for (const [sx, sy] of [
        [0, 0.48],
        [-0.16, 0.22],
        [0.16, 0.22],
      ]) {
        const star = buildMiniSunMesh(0.48);
        star.position.set(sx, sy, 0);
        g.add(star);
      }
      return g;
    }
    case '森': {
      const t1 = buildTreeSculptureParts(0.86, 0, -0.08, 0.48);
      const t2 = buildTreeSculptureParts(0.74, -0.17, 0.1, 0.36);
      const t3 = buildTreeSculptureParts(0.74, 0.17, 0.1, 0.36);
      g.add(
        new THREE.Mesh(mergeGeometryParts([t1.trunk, t2.trunk, t3.trunk]), woodMat),
        new THREE.Mesh(mergeGeometryParts([t1.foliage, t2.foliage, t3.foliage]), leafMat)
      );
      return g;
    }
    case '雷': {
      const stormMat = getSharedStandardMaterial('art-storm-indigo', {
        color: '#312E81',
        emissive: '#4338CA',
        emissiveIntensity: 0.45,
        roughness: 0.5,
      });
      const cParts: THREE.BufferGeometry[] = [];
      for (const [cx, cy, r] of [
        [0, 0.44, 0.16],
        [-0.16, 0.39, 0.12],
        [0.16, 0.39, 0.12],
      ]) {
        const s = new THREE.SphereGeometry(r, 16, 12);
        s.translate(cx, cy, 0);
        cParts.push(s);
      }
      const bolt = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), flameMat);
      bolt.rotation.z = Math.PI - 0.28;
      bolt.position.y = 0.2;
      g.add(new THREE.Mesh(mergeGeometryParts(cParts), stormMat), bolt);
      return g;
    }
    case '闷': {
      const gate = buildMiniGateMesh(false, true, 1.0);
      const heart = buildMiniHeartMesh(0.78);
      heart.position.set(0, 0.22, 0.03);
      g.add(gate, heart);
      return g;
    }
    default: {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), jadeMat);
      gem.position.y = 0.28;
      g.add(gem);
      return g;
    }
  }
}

export interface CreateHanziArtifactOptions {
  realm?: RealmId | 'museum';
  showPinyin?: boolean;
  withPedestal?: boolean;
  isCorrupted?: boolean;
  forMuseum?: boolean;
  textures: GlyphTextureCache;
}

const radicalHaloTextureCache = new Map<string, THREE.DataTexture>();
let sharedSparkleGeo: THREE.BufferGeometry | null = null;
let sharedSparkleMat: THREE.MeshBasicMaterial | null = null;

function getRadicalGlowHaloTexture(accentHex: string): THREE.DataTexture {
  const cached = radicalHaloTextureCache.get(accentHex);
  if (cached) return cached;

  const col = new THREE.Color(accentHex || '#0D9488');
  const ar = Math.round(THREE.MathUtils.lerp(255, col.r * 255, 0.42));
  const ag = Math.round(THREE.MathUtils.lerp(245, col.g * 255, 0.42));
  const ab = Math.round(THREE.MathUtils.lerp(185, col.b * 255, 0.42));

  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot((x - half) / half, (y - half) / half);
      const falloff = Math.pow(Math.max(0, 1 - r), 1.85);
      const coreMix = Math.max(0, 1 - r * 1.9);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.lerp(ar, 255, coreMix));
      data[idx + 1] = Math.round(THREE.MathUtils.lerp(ag, 250, coreMix));
      data[idx + 2] = Math.round(THREE.MathUtils.lerp(ab, 212, coreMix));
      data[idx + 3] = Math.round(falloff * 0.88 * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  radicalHaloTextureCache.set(accentHex, tex);
  return tex;
}

function getSharedSparkleMotesGeometry(): THREE.BufferGeometry {
  if (sharedSparkleGeo) return sharedSparkleGeo;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const g = new THREE.PlaneGeometry(0.18, 0.18);
    g.rotateX(-Math.PI / 4);
    g.translate(Math.cos(a) * 0.46, 0.68 + i * 0.14, Math.sin(a) * 0.46);
    parts.push(g);
  }
  sharedSparkleGeo = mergeGeometryParts(parts);
  return sharedSparkleGeo;
}

function getSharedSparkleMat(): THREE.MeshBasicMaterial {
  if (sharedSparkleMat) return sharedSparkleMat;
  sharedSparkleMat = new THREE.MeshBasicMaterial({
    map: getRadicalGlowHaloTexture('#FDE047'),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return sharedSparkleMat;
}

const extrudedGlyphGeoCache = new Map<string, THREE.BufferGeometry>();

/**
 * Tạo khối Chữ Hán 3D chạm nổi sắc nét bằng quét đường nét canvas `52×52` (gộp 1 BufferGeometry duy nhất).
 */
export function getExtrudedCalligraphyGeometry(glyph: string): THREE.BufferGeometry {
  const cached = extrudedGlyphGeoCache.get(glyph);
  if (cached) return cached;

  const size = 84;
  const worldSpan = 0.46;
  const cell = worldSpan / size;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const bars: THREE.BufferGeometry[] = [];

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 68px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillText(glyph, size / 2, size / 2 + 2);

    const img = ctx.getImageData(0, 0, size, size).data;
    for (let y = 0; y < size; y += 1) {
      let runStart = -1;
      for (let x = 0; x <= size; x += 1) {
        const filled = x < size && img[(y * size + x) * 4 + 3] > 110;
        if (filled && runStart < 0) {
          runStart = x;
        } else if (!filled && runStart >= 0) {
          const runLen = x - runStart;
          const bar = new THREE.BoxGeometry(runLen * cell, cell * 1.12, 0.085);
          const cx = (runStart + runLen * 0.5 - size * 0.5) * cell;
          const cy = (size * 0.5 - y - 0.5) * cell;
          bar.translate(cx, cy, 0);
          bars.push(bar);
          runStart = -1;
        }
      }
    }
  }

  const merged =
    bars.length > 0 ? mergeGeometryParts(bars) : new THREE.BoxGeometry(0.18, 0.28, 0.08);
  for (const b of bars) b.dispose();
  extrudedGlyphGeoCache.set(glyph, merged);
  return merged;
}

/**
 * Tạo Cổ Vật 3D hoàn chỉnh cho bất kỳ Chữ Hán / Bộ Thủ nào:
 * - Trên bản đồ (!forMuseum): Bệ đỡ hữu cơ mềm mịn (0% vòng dây đa giác, 0% chữ khối gạch) + Điêu khắc 3D + Ngọc Ấn bo tròn nghiêng 52°.
 * - Trong Bảo Tàng (forMuseum): Bổ sung khối chữ chạm nổi 84×84 để xoay 360° chi tiết.
 */
export function createHanziArtifactRig(
  glyph: string,
  opts: CreateHanziArtifactOptions
): THREE.Group {
  const meta = HANZI_ARTIFACT_CATALOG[glyph];
  const accentHex = meta?.accentHex ?? '#0D9488';
  const pinyin = meta?.pinyin ?? '';
  const realm = opts.realm ?? 'water';
  const showPinyin = opts.showPinyin ?? true;
  const withPedestal = opts.withPedestal ?? true;

  const root = new THREE.Group();
  let rippleInner: THREE.Mesh | null = null;
  let rippleOuter: THREE.Mesh | null = null;
  let sparkleRingGroup: THREE.Group | null = null;

  // 1. Đài bệ hữu cơ tự nhiên theo từng cõi (trên Thủy Giới gọn 1 vòng sóng ngọc để nhường sân khấu cho Điêu Khắc 3D & Bóng Đổ)
  const canonicalGlyph = RADICAL_VARIANT_ALIAS[glyph] ?? glyph;
  const hasBlenderHeroSculpt = Boolean(HERO_RADICAL_NODE_MAP[canonicalGlyph]);

  if (withPedestal) {
    if (realm === 'water') {
      rippleOuter = new THREE.Mesh(
        new THREE.RingGeometry(0.56, 0.70, 28),
        new THREE.MeshBasicMaterial({
          color: opts.isCorrupted ? '#C084FC' : '#6EE7B7',
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      rippleOuter.rotation.x = -Math.PI / 2;
      rippleOuter.position.y = 0.022;
      rippleOuter.renderOrder = 2;

      root.add(rippleOuter);
    } else if (realm === 'land') {
      const pebbleCushion = new THREE.Mesh(
        createSmoothBoulderGeometry(0.44, 0.18, glyph.charCodeAt(0) * 0.17, true),
        getSharedStandardMaterial('art-land-pebble-cushion', {
          map: getMottledStoneTexture(),
          vertexColors: true,
          roughness: 0.66,
        })
      );
      pebbleCushion.position.y = -0.02;
      pebbleCushion.receiveShadow = true;
      pebbleCushion.castShadow = true;
      root.add(pebbleCushion);
    } else if (realm === 'sky') {
      const cloudPuffs: THREE.BufferGeometry[] = [];
      for (const [cx, cy, cz, cr] of [
        [0, 0.01, 0, 0.38],
        [-0.24, -0.02, 0.1, 0.24],
        [0.24, -0.02, 0.09, 0.24],
        [-0.14, -0.03, -0.18, 0.21],
        [0.15, -0.03, -0.17, 0.22],
      ]) {
        const puff = new THREE.SphereGeometry(cr, 16, 12);
        puff.scale(1.15, 0.36, 1.05);
        puff.translate(cx, cy, cz);
        cloudPuffs.push(puff);
      }
      const cloudDisc = new THREE.Mesh(
        mergeGeometryParts(cloudPuffs),
        getSharedStandardMaterial(
          opts.isCorrupted ? 'art-sky-cloud-corrupt' : 'art-sky-cloud-warm',
          {
            color: opts.isCorrupted ? '#EDE9FE' : '#FFFDF9',
            emissive: opts.isCorrupted ? '#8B5CF6' : '#E0E7FF',
            emissiveIntensity: opts.isCorrupted ? 0.26 : 0.18,
            roughness: 0.55,
          }
        )
      );
      cloudDisc.receiveShadow = true;
      root.add(cloudDisc);
    } else if (!hasBlenderHeroSculpt || !opts.forMuseum) {
      // Bảo tàng (cho 52 bộ thủ không dùng GLB có sẵn bệ): Bệ gỗ trắc viền đồng mượt 32 cạnh
      const woodBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.64, 0.16, 32),
        getSharedStandardMaterial('art-museum-pedestal', { color: '#7C431C', roughness: 0.48 })
      );
      woodBase.position.y = 0.04;
      woodBase.castShadow = true;
      woodBase.receiveShadow = true;
      const goldTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.024, 10, 32),
        getSharedStandardMaterial('art-brass', { color: '#D97706', roughness: 0.28, metalness: 0.6 })
      );
      goldTrim.rotation.x = Math.PI / 2;
      goldTrim.position.y = 0.12;
      root.add(woodBase, goldTrim);
    }
  }

  const badgeTex = opts.textures.getFloatingCalligraphyBadgeTexture(
    glyph,
    pinyin,
    accentHex,
    showPinyin,
    opts.isCorrupted
  );
  const badgeMat = new THREE.MeshBasicMaterial({
    map: badgeTex,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const woodCrestMat = new THREE.MeshBasicMaterial({
    map: opts.textures.getWoodEngravedGlyphCrestTexture(glyph, accentHex, Boolean(opts.isCorrupted)),
    transparent: true,
    side: THREE.DoubleSide,
  });

  if (opts.forMuseum) {
    // Trong Bảo Tàng 3D: Dùng Điêu Khắc Tượng Hình 3D + Chữ khắc gỗ tròn trên bệ (giống hệt ảnh Gemini Bộ Thủ)
    const isPopUpRadical = Boolean(getPopupRadicalEntry(canonicalGlyph));

    if (hasBlenderHeroSculpt) {
      const sculptSlot = new THREE.Group();
      sculptSlot.position.set(0, 0.02, 0);
      sculptSlot.scale.setScalar(1.18);
      root.add(sculptSlot);

      let attached = false;
      const attachHero = () => {
        if (attached) return;
        const hero = getHeroRadicalMeshClone(canonicalGlyph);
        if (!hero) return;
        attached = true;
        sculptSlot.add(hero);
      };
      attachHero();
      if (!attached) {
        void preloadWaterV11Assets().then(() => {
          attachHero();
        });
      }

      const frontCrest = new THREE.Mesh(new THREE.CircleGeometry(0.145, 28), woodCrestMat);
      frontCrest.position.set(0, 0.145, 0.56);
      frontCrest.rotation.x = -0.18;
      frontCrest.renderOrder = 6;
      root.add(frontCrest);

      root.userData.animateRadical = (t: number) => {
        sculptSlot.position.y = 0.02 + Math.sin(t * 1.9) * 0.015;
        sculptSlot.rotation.y = Math.sin(t * 0.9) * 0.12;
      };
    } else if (isPopUpRadical) {
      const sculpture = buildHanziSculpture3D(glyph, { seamless: true, forMuseum: true });
      sculpture.scale.setScalar(1.32);
      sculpture.position.set(0, 0.12, 0);
      sculpture.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      root.add(sculpture);
      const baseAnim = sculpture.userData.animateRadical as ((t: number) => void) | undefined;
      root.userData.animateRadical = (t: number) => {
        baseAnim?.(t);
      };

      const frontCrest = new THREE.Mesh(new THREE.CircleGeometry(0.145, 28), woodCrestMat);
      frontCrest.position.set(0, 0.075, 0.61);
      frontCrest.rotation.x = -0.32;
      frontCrest.renderOrder = 6;
      root.add(frontCrest);
    } else {
      const sculpture = buildHanziSculpture3D(glyph, { seamless: true, forMuseum: true });
      sculpture.scale.setScalar(1.08);
      sculpture.position.set(-0.15, 0.12, -0.04);
      sculpture.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      root.add(sculpture);
      root.userData.animateRadical = sculpture.userData.animateRadical;

      const glyph3DMesh = new THREE.Mesh(
        getExtrudedCalligraphyGeometry(glyph),
        getSharedStandardMaterial(
          opts.isCorrupted ? 'art-glyph-3d-corrupt' : 'art-glyph-3d-gold',
          {
            color: opts.isCorrupted ? '#E9D5FF' : '#FDE047',
            emissive: opts.isCorrupted ? '#6D28D9' : '#B45309',
            emissiveIntensity: 0.35,
            roughness: 0.26,
            metalness: 0.38,
          }
        )
      );
      glyph3DMesh.position.set(0.24, 0.38, 0.04);
      glyph3DMesh.rotation.x = -0.22;
      glyph3DMesh.castShadow = true;
      root.add(glyph3DMesh);

      const badgeMesh = new THREE.Mesh(new THREE.CircleGeometry(0.15, 32), badgeMat);
      badgeMesh.position.set(0, 0.08, 0.59);
      badgeMesh.rotation.x = -0.45;
      root.add(badgeMesh);
    }
  } else {
    // Trên bản đồ Thủy Giới V12: Bộ Thủ là Điêu Khắc 3D Tượng Hình Thật Blender Cycles + Đế Gỗ Sồi + Huy Hiệu Chữ Hán + Đổ Bóng!
    const isPopUpRadical = Boolean(getPopupRadicalEntry(canonicalGlyph));
    const useSculptedWaterHero = realm === 'water' && withPedestal && hasBlenderHeroSculpt;

    if (useSculptedWaterHero) {
      const sculptSlot = new THREE.Group();
      sculptSlot.position.set(0, 0.14, 0);
      sculptSlot.scale.setScalar(1.48);
      root.add(sculptSlot);

      let attached = false;
      let fallbackNode: THREE.Object3D | null = null;
      const attachHero = () => {
        if (attached) return;
        const hero = getHeroRadicalMeshClone(canonicalGlyph);
        if (!hero) return;
        attached = true;
        fallbackNode?.removeFromParent();
        fallbackNode = null;
        sculptSlot.add(hero);
      };
      attachHero();
      if (!attached) {
        fallbackNode = buildHanziSculpture3D(glyph, { seamless: true, forMuseum: false });
        sculptSlot.add(fallbackNode);
        void preloadWaterV11Assets().then(() => {
          attachHero();
        });
      }

      // Quầng sáng ấm nhẹ dưới chân đế thay cho cột sáng mây mờ cũ (0% che khối 3D!)
      const glowHalo = new THREE.Mesh(
        new THREE.CircleGeometry(0.68, 24),
        new THREE.MeshBasicMaterial({
          map: getRadicalGlowHaloTexture(opts.isCorrupted ? '#A855F7' : accentHex),
          transparent: true,
          opacity: 0.56,
          depthWrite: false,
        })
      );
      glowHalo.rotation.x = -Math.PI / 2;
      glowHalo.position.y = 0.025;
      glowHalo.renderOrder = 2;
      root.add(glowHalo);

      // Huy hiệu chữ Hán khắc gỗ tròn mặt trước đế (chữ 日, 月, 氵, 木, 目 rõ nét 100% ngoài mép đế sồi, không che tượng 3D phía trên!)
      const crestMesh = new THREE.Mesh(new THREE.CircleGeometry(0.25, 28), woodCrestMat);
      crestMesh.position.set(0, 0.30, 0.76);
      crestMesh.rotation.x = -0.34;
      crestMesh.renderOrder = 6;
      root.add(crestMesh);

      // Nhãn ngọc tối mỏng gọn không cắt chữ "..."
      if (showPinyin) {
        const pillTex = opts.textures.getJadeWhisperPillTexture(
          pinyin,
          meta?.meaningVi ?? 'Bộ thủ',
          Boolean(opts.isCorrupted)
        );
        const pillMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1.18, 0.26),
          new THREE.MeshBasicMaterial({ map: pillTex, transparent: true, side: THREE.DoubleSide })
        );
        pillMesh.position.set(0, 0.06, 1.09);
        pillMesh.rotation.x = -Math.PI / 4;
        pillMesh.renderOrder = 7;
        root.add(pillMesh);
      }

      root.userData.animateRadical = (t: number) => {
        sculptSlot.position.y = 0.14 + Math.sin(t * 2.3) * 0.055;
        sculptSlot.rotation.y = Math.sin(t * 1.15) * 0.24;
        if (rippleOuter) {
          const pulse = (t * 0.52) % 1;
          rippleOuter.scale.setScalar(0.88 + pulse * 0.68);
          const m = rippleOuter.material as THREE.MeshBasicMaterial;
          m.opacity = (1 - pulse) * 0.54;
        }
      };
    } else {
      const sculpture = buildHanziSculpture3D(glyph, { seamless: true, forMuseum: false });
      sculpture.scale.setScalar(isPopUpRadical ? 1.18 : 1.08);
      sculpture.position.set(0, 0.03, isPopUpRadical ? -0.04 : -0.07);
      sculpture.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      root.add(sculpture);

      const baseAnimate = sculpture.userData.animateRadical as ((t: number) => void) | undefined;
      root.userData.animateRadical = (t: number) => {
        baseAnimate?.(t);
        if (rippleOuter) {
          const pulse = (t * 0.55) % 1;
          rippleOuter.scale.setScalar(0.85 + pulse * 0.7);
          const m = rippleOuter.material as THREE.MeshBasicMaterial;
          m.opacity = (1 - pulse) * 0.55;
        }
      };

      if (!isPopUpRadical) {
        const sealGroup = new THREE.Group();
        const puckGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.055, 32);
        puckGeo.rotateX(Math.PI / 2);
        const puckMat = getSharedStandardMaterial(
          opts.isCorrupted ? 'art-seal-puck-corrupt' : 'art-seal-puck-jade',
          {
            color: opts.isCorrupted ? '#4C1D95' : '#FAF5E8',
            roughness: 0.3,
            metalness: 0.06,
          }
        );
        const puckMesh = new THREE.Mesh(puckGeo, puckMat);
        puckMesh.castShadow = true;

        const faceMesh = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), badgeMat);
        faceMesh.position.z = 0.029;

        sealGroup.add(puckMesh, faceMesh);
        sealGroup.position.set(0, 0.13, 0.21);
        sealGroup.rotation.x = -0.72;
        root.add(sealGroup);
      }
    }
  }

  return root;
}

/**
 * Đúc viên Ngọc Ấn Bộ Thủ 3D thật vát cạnh: vành vàng + núm sen gộp chung 1 mesh kim loại, thân ngọc bích & mặt chữ Hán sắc nét.
 */
export function buildJadeGoldSealDisc(
  glyph: string,
  accentHex: string,
  textures: GlyphTextureCache,
  isCorrupted = false,
  radius = 0.54,
  doubleSidedFace = true
): THREE.Group {
  const grp = new THREE.Group();
  const faceTex = textures.getJadeSealFaceTexture(glyph, accentHex, isCorrupted);

  const rimMat = getSharedStandardMaterial(
    isCorrupted ? 'jade-seal-gold-corrupt' : 'jade-seal-gold-rim',
    {
      color: isCorrupted ? '#C084FC' : '#EAB308',
      roughness: 0.28,
      metalness: 0.72,
      emissive: isCorrupted ? '#6B21A8' : '#78350F',
      emissiveIntensity: 0.25,
    }
  );
  const jadeBodyMat = getSharedStandardMaterial(
    isCorrupted ? 'jade-seal-body-corrupt' : 'jade-seal-body-emerald',
    {
      color: isCorrupted ? '#312E81' : '#115E59',
      roughness: 0.34,
      metalness: 0.14,
      emissive: isCorrupted ? '#4C1D95' : '#0F766E',
      emissiveIntensity: 0.18,
    }
  );

  // Thân ngọc 3D + vành vàng gộp núm sen (chỉ 3–4 mesh/ấn ngọc -> tối ưu FPS mobile < 150)
  const jadeDiscGeo = new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, radius * 0.24, 24);
  jadeDiscGeo.rotateX(Math.PI / 2);
  const jadeDisc = new THREE.Mesh(jadeDiscGeo, jadeBodyMat);
  jadeDisc.castShadow = true;

  const bezelPart = new THREE.TorusGeometry(radius * 0.96, radius * 0.085, 8, 24);
  const knotPart = new THREE.OctahedronGeometry(radius * 0.16, 1);
  knotPart.scale(1.0, 1.35, 0.85);
  knotPart.translate(0, radius * 1.08, 0);
  const goldTrim = new THREE.Mesh(mergeGeometryParts([bezelPart, knotPart]), rimMat);
  bezelPart.dispose();
  knotPart.dispose();
  goldTrim.castShadow = true;

  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true });
  const frontFace = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 24), faceMat);
  frontFace.position.z = radius * 0.125;

  grp.add(jadeDisc, goldTrim, frontFace);

  if (doubleSidedFace) {
    const backFace = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 24), faceMat);
    backFace.rotation.y = Math.PI;
    backFace.position.z = -radius * 0.125;
    grp.add(backFace);
  }
  return grp;
}
