import * as THREE from 'three';
import type { RealmId, VillagerHouseDef } from '../types/thienThu.types';
import {
  buildCuppedPetalGeometry,
  createSweptPagodaRoofGroup,
  getSharedStandardMaterial,
  mergeGeometryParts,
} from './BotanicalAndCraftKit';
import { GlyphTextureCache } from './GlyphTextureCache';
import { createHanziArtifactRig } from './HanziArtifactFactory';
import { getBoat8DirTexture } from './PopUpStandeeKit';
import {
  createBoatV11ModelMaterial,
  getResolvedWaterV11Bundle,
  preloadWaterV11Assets,
} from './WaterV11ShaderKit';
import {
  createParametricBoatParts,
  createSmoothBoulderGeometry,
  createWoodDeckTexture,
  getCobblestoneCourtyardTexture,
  getLatticeWindowTexture,
  getMottledStoneTexture,
  getWovenStrawTexture,
} from './ProceduralMeshKit';

export interface PlayerVehicleRig {
  root: THREE.Group;
  cargoMounts: THREE.Vector3[];
  isScreenAlignedSprite?: boolean;
  animate: (timeSec: number, speed: number, heading?: number, nightFactor?: number) => void;
}

let sharedWarmHaloTex: THREE.DataTexture | null = null;
function getSoftWarmHaloTexture(): THREE.DataTexture {
  if (sharedWarmHaloTex) return sharedWarmHaloTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot((x - half) / half, (y - half) / half);
      const a = Math.pow(Math.max(0, 1 - r), 2.4);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 228;
      data[idx + 2] = 148;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  sharedWarmHaloTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  sharedWarmHaloTex.needsUpdate = true;
  return sharedWarmHaloTex;
}

/**
 * Thuyền Thanh Ngọc 8 Góc Xoay từ ảnh Gemini (không viền trắng, khớp góc 45°, 0% Rồng).
 */
export function createBoat8DirSpriteRig(): PlayerVehicleRig {
  const root = new THREE.Group();
  const boatPivot = new THREE.Group();
  boatPivot.position.set(0, 0.62, -0.2);

  const boatTex = getBoat8DirTexture();
  const boatGeo = new THREE.PlaneGeometry(3.02, 3.02);
  boatGeo.rotateX(-Math.PI / 4);

  const boatMat = new THREE.MeshBasicMaterial({
    map: boatTex,
    color: new THREE.Color('#FFFFFF'),
    transparent: true,
    alphaTest: 0.04,
    side: THREE.FrontSide,
  });

  const setUvCell = (dirIdx: number) => {
    const col = dirIdx % 4;
    const row = Math.floor(dirIdx / 4); // 0 = hàng trên (v 0.5..1.0), 1 = hàng dưới (v 0.0..0.5)
    const padU = 0.002;
    const padV = 0.004;
    const u0 = col * 0.25 + padU;
    const u1 = (col + 1) * 0.25 - padU;
    const vTop = 1.0 - row * 0.5 - padV;
    const vBot = 1.0 - (row + 1) * 0.5 + padV;
    const uv = boatGeo.attributes.uv;
    uv.setXY(0, u0, vTop);
    uv.setXY(1, u1, vTop);
    uv.setXY(2, u0, vBot);
    uv.setXY(3, u1, vBot);
    uv.needsUpdate = true;
  };
  setUvCell(4); // Bắt đầu hướng Bắc (-Z)

  const boatMesh = new THREE.Mesh(boatGeo, boatMat);
  boatMesh.renderOrder = 4;
  boatPivot.add(boatMesh);

  // Hào quang đèn lồng mềm tỏa dịu ở mũi thuyền (dùng radial gradient texture, 0 đĩa cứng)
  const bowGlowMat = new THREE.MeshBasicMaterial({
    map: getSoftWarmHaloTexture(),
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const bowGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), bowGlowMat);
  bowGlow.rotation.x = -Math.PI / 2;
  bowGlow.position.set(0, 0.05, -0.95);
  bowGlow.renderOrder = 3;

  root.add(boatPivot, bowGlow);

  let currentDirIdx = 4;
  const dayCol = new THREE.Color('#FFFFFF');
  const nightCol = new THREE.Color('#8BAECF');

  return {
    root,
    isScreenAlignedSprite: true,
    cargoMounts: [
      new THREE.Vector3(-1.42, 0.26, 0.45),
      new THREE.Vector3(1.42, 0.26, 0.45),
      new THREE.Vector3(-1.12, 0.26, 1.05),
      new THREE.Vector3(1.12, 0.26, 1.05),
    ],
    animate: (t, speed, heading = Math.PI, nightFactor = 0) => {
      const twoPi = Math.PI * 2;
      const norm = ((heading % twoPi) + twoPi) % twoPi;
      const dirIdx = Math.round(norm / (Math.PI / 4)) % 8;
      if (dirIdx !== currentDirIdx) {
        currentDirIdx = dirIdx;
        setUvCell(dirIdx);
      }

      const activeSpeed = Math.min(1.5, speed * 0.25);
      boatPivot.position.y = 0.62 + Math.sin(t * 2.5) * (0.022 + activeSpeed * 0.012);
      boatPivot.rotation.z = Math.sin(t * 1.9) * (0.015 + activeSpeed * 0.02);

      boatMat.color.copy(dayCol).lerp(nightCol, nightFactor * 0.78);
      bowGlow.position.set(Math.sin(heading) * 1.12, 0.05, Math.cos(heading) * 1.12);
      bowGlowMat.opacity = 0.06 + nightFactor * 0.42 + Math.sin(t * 4.2) * 0.025;
    },
  };
}

/**
 * Thuyền Thanh Ngọc 3D Thật V11 (Blender Cycles Baked + Draco GLB, xoay 360° thật, 0% cắt dán).
 */
export function createBoatV11ModelRig(): PlayerVehicleRig {
  const root = new THREE.Group();
  const boatPivot = new THREE.Group();

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };

  // Thân thuyền tạm nhẹ < 100ms trong lúc chờ tải GLB
  const fallbackHull = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.42, 1.4, 4, 12),
    getSharedStandardMaterial('boat-v11-fallback', { color: '#9C5A2B', roughness: 0.65 })
  );
  fallbackHull.rotation.x = Math.PI / 2;
  fallbackHull.scale.set(1.0, 1.0, 0.55);
  fallbackHull.position.y = 0.14;
  boatPivot.add(fallbackHull);

  // Quầng sáng đèn lồng mũi & bóng đổ mềm dưới đáy thuyền
  const bowGlowMat = new THREE.MeshBasicMaterial({
    map: getSoftWarmHaloTexture(),
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const bowGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), bowGlowMat);
  bowGlow.rotation.x = -Math.PI / 2;
  bowGlow.position.set(0, 0.05, 1.32);
  bowGlow.renderOrder = 2;

  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#063B3D',
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  });
  const underShadow = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20), shadowMat);
  underShadow.scale.set(0.74, 1.35, 1.0);
  underShadow.rotation.x = -Math.PI / 2;
  underShadow.position.set(0.14, 0.03, 0.12);
  underShadow.renderOrder = 2;

  root.add(underShadow, boatPivot, bowGlow);

  let modelAttached = false;
  let boatStdMat: THREE.MeshStandardMaterial | null = null;
  const attachBundle = () => {
    const bundle = getResolvedWaterV11Bundle();
    if (!bundle || modelAttached) return;
    modelAttached = true;
    fallbackHull.removeFromParent();
    boatStdMat = createBoatV11ModelMaterial(bundle.boatTex);
    const cloned = bundle.boatGltf.scene.clone(true);
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = boatStdMat!;
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    cloned.scale.setScalar(1.06);
    boatPivot.add(cloned);
  };

  if (getResolvedWaterV11Bundle()) {
    attachBundle();
  } else {
    void preloadWaterV11Assets().then(attachBundle);
  }

  let prevHeading = Math.PI;
  let bankRoll = 0;

  return {
    root,
    isScreenAlignedSprite: false,
    cargoMounts: [
      new THREE.Vector3(-0.32, 0.35, -1.65),
      new THREE.Vector3(0.32, 0.35, -2.25),
      new THREE.Vector3(0, 0.35, -2.85),
    ],
    animate: (t, speed, heading = Math.PI, nightFactor = 0) => {
      uniforms.uTime.value = t;
      uniforms.uNight.value = nightFactor;
      const activeSpeed = Math.min(1.6, speed * 0.25);
      boatPivot.position.y = Math.sin(t * 2.7) * (0.028 + activeSpeed * 0.015);
      boatPivot.rotation.x = -activeSpeed * 0.045 + Math.sin(t * 2.1) * 0.022;

      // Nghiêng nhẹ mạn thuyền theo góc cua
      let dH = heading - prevHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      prevHeading = heading;
      bankRoll = THREE.MathUtils.lerp(bankRoll, THREE.MathUtils.clamp(-dH * 2.8, -0.18, 0.18), 0.16);
      boatPivot.rotation.z = bankRoll + Math.sin(t * 1.9) * 0.025;

      if (boatStdMat) {
        boatStdMat.emissiveIntensity = THREE.MathUtils.lerp(0.34, 0.14, nightFactor);
      }
      bowGlowMat.opacity = 0.08 + nightFactor * 0.45 + Math.sin(t * 4.0) * 0.03;
      shadowMat.opacity = 0.12 * (1 - nightFactor * 0.45);
    },
  };
}

export interface HouseStructureRig {
  root: THREE.Group;
  shieldDisc: THREE.Mesh;
  lanternMesh: THREE.Mesh;
}

/**
 * 3 Phương Tiện Tam Giới Nguyên Bản Văn Hóa Đông Á (0% Rồng · bám sát 1:1 bản vẽ mô-đun Gemini).
 */
export function createVehicleRig(vehicleId: string): PlayerVehicleRig {
  const root = new THREE.Group();

  const cedarHoneyMat = getSharedStandardMaterial('veh-cedar-honey', {
    color: '#9E5A2B',
    roughness: 0.56,
    side: THREE.DoubleSide,
  });
  const plankMat = getSharedStandardMaterial('veh-warm-bamboo', {
    color: '#D69F58',
    roughness: 0.58,
  });
  const jadeTrimMat = getSharedStandardMaterial('veh-jade-celadon', {
    color: '#6EC4AE',
    roughness: 0.36,
    metalness: 0.08,
  });
  const brassMat = getSharedStandardMaterial('art-brass', {
    color: '#D97706',
    roughness: 0.28,
    metalness: 0.55,
  });
  const silkGlowMat = getSharedStandardMaterial('veh-silk-lantern', {
    color: '#FEF3C7',
    emissive: '#F59E0B',
    emissiveIntensity: 1.15,
    roughness: 0.32,
  });

  if (vehicleId === 'thanh_ngoc_thuyen') {
    const { outerHullGeo, rimGeo, ribsGeo } = createParametricBoatParts();

    const hull = new THREE.Mesh(outerHullGeo, cedarHoneyMat);
    hull.castShadow = true;
    hull.receiveShadow = true;

    const gunwaleRim = new THREE.Mesh(rimGeo, jadeTrimMat);
    gunwaleRim.castShadow = true;

    for (const rGeo of ribsGeo) {
      root.add(new THREE.Mesh(rGeo, plankMat));
    }

    const deckWoodMat = getSharedStandardMaterial('veh-deck-wood', {
      map: createWoodDeckTexture(),
      roughness: 0.64,
    });
    const slattedDeck = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 1.98), deckWoodMat);
    slattedDeck.position.set(0, 0.06, -0.02);
    slattedDeck.receiveShadow = true;
    root.add(slattedDeck);

    // 2 băng ghế ngang
    for (const bz of [-0.66, 0.56]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.055, 0.26), plankMat);
      bench.position.set(0, 0.24, bz);
      bench.castShadow = true;
      root.add(bench);
    }

    // Mái vòm tre đan Ô Bồng khoang sau + 2 gờ viền tre xanh ngọc
    const canopyParts: THREE.BufferGeometry[] = [];
    for (let arch = 0; arch < 5; arch += 1) {
      const z = -0.35 - arch * 0.22;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.56, 0.36, z),
        new THREE.Vector3(-0.42, 0.96, z),
        new THREE.Vector3(0, 1.12, z),
        new THREE.Vector3(0.42, 0.96, z),
        new THREE.Vector3(0.56, 0.36, z),
      ]);
      canopyParts.push(new THREE.TubeGeometry(curve, 20, 0.024, 10, false));
    }
    for (const [rx, ry] of [
      [0, 1.12],
      [-0.42, 0.96],
      [0.42, 0.96],
    ]) {
      const rail = new THREE.CylinderGeometry(0.018, 0.018, 0.96, 8);
      rail.rotateX(Math.PI / 2);
      rail.translate(rx, ry, -0.79);
      canopyParts.push(rail);
    }
    const oBongCanopy = new THREE.Mesh(mergeGeometryParts(canopyParts), plankMat);
    oBongCanopy.castShadow = true;
    root.add(oBongCanopy);

    const wovenCoverGeo = new THREE.CylinderGeometry(
      0.56,
      0.56,
      0.92,
      28,
      1,
      true,
      -Math.PI * 0.44,
      Math.PI * 0.88
    );
    wovenCoverGeo.rotateX(Math.PI / 2);
    const wovenCoverMat = getSharedStandardMaterial('veh-obong-woven-cover', {
      map: getWovenStrawTexture(),
      color: '#EBD09B',
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const wovenCover = new THREE.Mesh(wovenCoverGeo, wovenCoverMat);
    wovenCover.rotation.z = Math.PI;
    wovenCover.position.set(0, 0.56, -0.79);
    wovenCover.castShadow = true;
    root.add(wovenCover);

    // Gờ tre xanh ngọc ở hai đầu vòm Ô Bồng (đúng mẫu gemini_kit_01)
    const archTrimParts: THREE.BufferGeometry[] = [];
    for (const tz of [-0.33, -1.25]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.56, 0.36, tz),
        new THREE.Vector3(-0.42, 0.97, tz),
        new THREE.Vector3(0, 1.13, tz),
        new THREE.Vector3(0.42, 0.97, tz),
        new THREE.Vector3(0.56, 0.36, tz),
      ]);
      archTrimParts.push(new THREE.TubeGeometry(c, 20, 0.032, 10, false));
    }
    root.add(new THREE.Mesh(mergeGeometryParts(archTrimParts), jadeTrimMat));

    // Ấm trà gốm thanh hoa nhỏ trên ghế sau
    const teapot = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 10),
      getSharedStandardMaterial('veh-ceramic-tea', { color: '#E0F2FE', roughness: 0.25 })
    );
    teapot.position.set(-0.28, 0.31, -0.66);
    root.add(teapot);

    // Cần gỗ mũi thuyền vuông góc treo Đèn Lồng Gỗ Vuông ấm áp (đúng mẫu gemini_kit_01)
    const bowPoleParts: THREE.BufferGeometry[] = [];
    const post = new THREE.CylinderGeometry(0.022, 0.028, 0.58, 10);
    post.translate(0, 0.72, 1.48);
    const arm = new THREE.CylinderGeometry(0.018, 0.02, 0.34, 8);
    arm.rotateX(Math.PI / 2);
    arm.translate(0, 0.99, 1.64);
    bowPoleParts.push(post, arm);
    const bowPole = new THREE.Mesh(mergeGeometryParts(bowPoleParts), cedarHoneyMat);

    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(0, 0.98, 1.79);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), brassMat);
    cord.position.y = -0.05;
    const lanternCap = createSweptPagodaRoofGroup(0.24, 0.24, '#8C4A22', '#D97706', 1);
    lanternCap.position.y = -0.1;
    const lanternBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), silkGlowMat);
    lanternBody.position.y = -0.18;
    lanternPivot.add(cord, lanternCap, lanternBody);

    // Mái chèo đơn đuôi cá (Lỗ chèo Á Đông) nâng góc gọn gàng phía lái
    const scullLock = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.11, 10), brassMat);
    scullLock.position.set(0.3, 0.44, -1.28);
    const scullPivot = new THREE.Group();
    scullPivot.position.set(0.3, 0.47, -1.28);
    const scullShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.55, 8), plankMat);
    scullShaft.rotation.x = 1.38;
    scullShaft.position.set(0, -0.14, -0.68);
    const scullBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.44), jadeTrimMat);
    scullBlade.rotation.x = 0.26;
    scullBlade.position.set(0, -0.26, -1.42);
    scullBlade.castShadow = true;
    scullPivot.add(scullShaft, scullBlade);

    root.add(hull, gunwaleRim, bowPole, lanternPivot, scullLock, scullPivot);

    return {
      root,
      cargoMounts: [
        new THREE.Vector3(-0.28, 0.34, 0.56),
        new THREE.Vector3(0.28, 0.34, 0.56),
        new THREE.Vector3(0, 0.36, 0.98),
        new THREE.Vector3(0, 0.34, 0.16),
      ],
      animate: (t, speed) => {
        const activeSpeed = Math.max(0.45, speed);
        root.position.y += Math.sin(t * 2.4) * 0.008;
        const scullWave = Math.sin(t * (2.8 + activeSpeed * 0.65));
        scullPivot.rotation.y = scullWave * 0.46;
        scullPivot.rotation.z = Math.cos(t * (2.8 + activeSpeed * 0.65)) * 0.14;
        lanternPivot.rotation.z = Math.sin(t * 2.2) * 0.09;
        lanternPivot.rotation.x = Math.cos(t * 1.9) * 0.07;
      },
    };
  }

  if (vehicleId === 'loc_xa_tieu_hung') {
    // Lục Giới: Xe Gỗ Thùng Chữ Nhật 4 Bánh + Chú Hươu Gỗ Sao Chạm Khắc kéo phía trước (đúng mẫu gemini_kit_02)
    const cartWoodMat = getSharedStandardMaterial('veh-cart-honey', {
      color: '#C27A3E',
      roughness: 0.56,
    });
    const cartTrimMat = getSharedStandardMaterial('veh-cart-oak', {
      color: '#8C4D20',
      roughness: 0.62,
    });
    const deerCoatMat = getSharedStandardMaterial('veh-deer-coat', {
      color: '#C97F3B',
      roughness: 0.52,
    });
    const deerCreamMat = getSharedStandardMaterial('veh-deer-cream', {
      color: '#FAF0DC',
      roughness: 0.56,
    });
    const antlerMat = getSharedStandardMaterial('veh-deer-antler', {
      color: '#5A3218',
      roughness: 0.65,
    });

    // 1. Thùng xe gỗ chữ nhật đóng ván + bậc để chân + 2 càng xe uốn cong (gộp 1 mesh gỗ + 1 mesh sàn)
    const cartDeckMat = getSharedStandardMaterial('veh-deck-wood', {
      map: createWoodDeckTexture(),
      roughness: 0.64,
    });
    const cartFloor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 1.32), cartDeckMat);
    cartFloor.position.set(0, 0.34, -0.22);
    cartFloor.castShadow = true;
    cartFloor.receiveShadow = true;
    root.add(cartFloor);

    const frameParts: THREE.BufferGeometry[] = [];
    // Bậc để chân trước
    const stepFront = new THREE.BoxGeometry(0.76, 0.06, 0.24);
    stepFront.translate(0, 0.3, 0.54);
    frameParts.push(stepFront);

    // Thành ván 3 mặt (trái, phải, sau) + ván thấp phía trước
    for (const sx of [-0.49, 0.49]) {
      for (const h of [0.46, 0.64]) {
        const rail = new THREE.BoxGeometry(0.06, 0.13, 1.34);
        rail.translate(sx, h, -0.22);
        frameParts.push(rail);
      }
      for (const pz of [-0.86, -0.22, 0.41]) {
        const post = new THREE.CylinderGeometry(0.04, 0.045, 0.46, 10);
        post.translate(sx, 0.56, pz);
        frameParts.push(post);
      }
    }
    for (const h of [0.46, 0.64]) {
      const backBoard = new THREE.BoxGeometry(1.02, 0.13, 0.06);
      backBoard.translate(0, h, -0.87);
      frameParts.push(backBoard);
    }
    const frontBoard = new THREE.BoxGeometry(0.96, 0.18, 0.055);
    frontBoard.translate(0, 0.44, 0.42);
    frameParts.push(frontBoard);

    // Đôi càng xe gỗ nối từ thùng xe ra hai vai Hươu Sao
    for (const side of [-1, 1] as const) {
      const shaftCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.32, 0.36, 0.4),
        new THREE.Vector3(side * 0.3, 0.48, 0.78),
        new THREE.Vector3(side * 0.22, 0.56, 1.18),
      ]);
      frameParts.push(new THREE.TubeGeometry(shaftCurve, 12, 0.032, 8, false));
    }
    // 2 trục ngang dưới gầm xe
    for (const az of [-0.54, 0.18]) {
      const axle = new THREE.CylinderGeometry(0.035, 0.035, 1.32, 10);
      axle.rotateZ(Math.PI / 2);
      axle.translate(0, 0.3, az);
      frameParts.push(axle);
    }
    const cartFrame = new THREE.Mesh(mergeGeometryParts(frameParts), cartWoodMat);
    cartFrame.castShadow = true;
    root.add(cartFrame);

    // 2. Bốn Bánh Xe Gỗ 8 Nan Hoa thực thụ (x = ±0.64, z = -0.54 & +0.18)
    const wheels: THREE.Group[] = [];
    const buildWheelGeo = (rad: number): THREE.BufferGeometry => {
      const parts: THREE.BufferGeometry[] = [];
      const tire = new THREE.TorusGeometry(rad, 0.044, 10, 26);
      tire.rotateY(Math.PI / 2);
      parts.push(tire);
      const hub = new THREE.CylinderGeometry(0.065, 0.065, 0.1, 12);
      hub.rotateZ(Math.PI / 2);
      parts.push(hub);
      for (let sp = 0; sp < 4; sp += 1) {
        const spoke = new THREE.CylinderGeometry(0.018, 0.018, rad * 1.9, 6);
        spoke.rotateX((sp / 4) * Math.PI);
        parts.push(spoke);
      }
      return mergeGeometryParts(parts);
    };
    const wheelGeo = buildWheelGeo(0.28);
    for (const [wx, wz] of [
      [-0.64, -0.54],
      [0.64, -0.54],
      [-0.64, 0.18],
      [0.64, 0.18],
    ] as const) {
      const wMesh = new THREE.Mesh(wheelGeo, cartTrimMat);
      wMesh.position.set(wx, 0.3, wz);
      wMesh.castShadow = true;
      const wg = new THREE.Group();
      wg.position.set(wx, 0.3, wz);
      wMesh.position.set(0, 0, 0);
      wg.add(wMesh);
      wheels.push(wg);
      root.add(wg);
    }

    // 3. Chú Hươu Gỗ Sao đứng kéo phía trước (thân + cổ + đầu + đốm sao + gạc nhánh + 4 chân chạy)
    const deerGroup = new THREE.Group();
    deerGroup.position.set(0, 0, 1.24);

    const deerBodyParts: THREE.BufferGeometry[] = [];
    const torso = new THREE.CapsuleGeometry(0.18, 0.42, 8, 14);
    torso.rotateX(Math.PI / 2);
    torso.translate(0, 0.52, -0.02);
    deerBodyParts.push(torso);

    const neck = new THREE.CapsuleGeometry(0.1, 0.28, 6, 12);
    neck.rotateX(-0.42);
    neck.translate(0, 0.74, 0.24);
    deerBodyParts.push(neck);

    const head = new THREE.SphereGeometry(0.15, 16, 12);
    head.scale(0.86, 0.88, 1.32);
    head.translate(0, 0.94, 0.36);
    deerBodyParts.push(head);

    for (const side of [-1, 1] as const) {
      const ear = new THREE.SphereGeometry(0.06, 10, 8);
      ear.scale(0.42, 1.35, 0.65);
      ear.rotateZ(side * -0.55);
      ear.rotateX(-0.25);
      ear.translate(side * 0.12, 1.06, 0.27);
      deerBodyParts.push(ear);
    }
    const tail = new THREE.SphereGeometry(0.055, 8, 6);
    tail.scale(0.7, 1.1, 0.7);
    tail.translate(0, 0.6, -0.34);
    deerBodyParts.push(tail);

    const deerBodyMesh = new THREE.Mesh(mergeGeometryParts(deerBodyParts), deerCoatMat);
    deerBodyMesh.castShadow = true;

    // Ngực trắng & 6 đốm sao trắng kem trên lưng Hươu Sao
    const spotParts: THREE.BufferGeometry[] = [];
    const chest = new THREE.SphereGeometry(0.135, 12, 10);
    chest.scale(0.85, 1.1, 0.75);
    chest.translate(0, 0.64, 0.24);
    spotParts.push(chest);
    for (const [sx, sy, sz] of [
      [-0.14, 0.64, 0.04],
      [-0.16, 0.6, -0.09],
      [-0.13, 0.65, -0.2],
      [0.14, 0.64, 0.04],
      [0.16, 0.6, -0.09],
      [0.13, 0.65, -0.2],
    ]) {
      const sp = new THREE.SphereGeometry(0.036, 8, 6);
      sp.translate(sx, sy, sz);
      spotParts.push(sp);
    }
    const spotMesh = new THREE.Mesh(mergeGeometryParts(spotParts), deerCreamMat);

    // Gạc Hươu Gỗ 2 nhánh cong
    const antlerParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const mainC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.06, 1.05, 0.31),
        new THREE.Vector3(side * 0.14, 1.22, 0.26),
        new THREE.Vector3(side * 0.11, 1.36, 0.21),
      ]);
      const forkC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, 1.18, 0.28),
        new THREE.Vector3(side * 0.18, 1.28, 0.38),
      ]);
      antlerParts.push(new THREE.TubeGeometry(mainC, 10, 0.02, 7, false));
      antlerParts.push(new THREE.TubeGeometry(forkC, 6, 0.015, 6, false));
    }
    const antlersMesh = new THREE.Mesh(mergeGeometryParts(antlerParts), antlerMat);
    antlersMesh.castShadow = true;

    // 4 chân hươu chia 2 nhóm chạy chéo
    const legGeo = new THREE.CylinderGeometry(0.038, 0.028, 0.4, 10);
    legGeo.translate(0, -0.18, 0);
    const legPairA = new THREE.Group();
    const legFL = new THREE.Mesh(legGeo, deerCoatMat);
    legFL.position.set(-0.11, 0.42, 0.16);
    const legBR = new THREE.Mesh(legGeo, deerCoatMat);
    legBR.position.set(0.11, 0.42, -0.2);
    legPairA.add(legFL, legBR);

    const legPairB = new THREE.Group();
    const legFR = new THREE.Mesh(legGeo, deerCoatMat);
    legFR.position.set(0.11, 0.42, 0.16);
    const legBL = new THREE.Mesh(legGeo, deerCoatMat);
    legBL.position.set(-0.11, 0.42, -0.2);
    legPairB.add(legFR, legBL);

    deerGroup.add(deerBodyMesh, spotMesh, antlersMesh, legPairA, legPairB);
    root.add(deerGroup);

    return {
      root,
      cargoMounts: [
        new THREE.Vector3(-0.28, 0.48, -0.45),
        new THREE.Vector3(0.28, 0.48, -0.45),
        new THREE.Vector3(0, 0.48, -0.68),
        new THREE.Vector3(0, 0.48, 0.2),
      ],
      animate: (t, speed) => {
        const spin = speed * 0.14;
        for (const w of wheels) w.rotation.x += spin;
        const stride = speed > 0.25 ? Math.sin(t * 9.5) * 0.34 : Math.sin(t * 2.0) * 0.04;
        legFL.rotation.x = stride;
        legBR.rotation.x = stride;
        legFR.rotation.x = -stride;
        legBL.rotation.x = -stride;
        deerGroup.position.y = speed > 0.25 ? Math.abs(Math.sin(t * 9.5)) * 0.03 : 0;
      },
    };
  }

  // Thiên Giới: Bạch Hạc Thư Pháp 9 phiến lông vũ mỗi cánh + chóp mực đen + đôi chân duỗi thanh thoát (theo gemini_kit_03)
  const paperMat = getSharedStandardMaterial('crane-feather-white', { color: '#FFFFFF', roughness: 0.34 });
  const inkTipMat = getSharedStandardMaterial('crane-feather-ink', { color: '#1E293B', roughness: 0.34 });
  const crownMat = getSharedStandardMaterial('crane-red-crown', { color: '#E11D48', roughness: 0.35 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 14), paperMat);
  body.scale.set(0.86, 0.5, 1.56);
  body.position.y = 0.44;
  body.castShadow = true;

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.52, 0.48),
    new THREE.Vector3(0, 0.84, 0.78),
    new THREE.Vector3(0, 1.12, 1.02),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 20, 0.088, 14, false), paperMat);
  const craneHead = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), paperMat);
  craneHead.position.set(0, 1.14, 1.06);
  const redCrown = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10), crownMat);
  redCrown.position.set(0, 1.24, 1.04);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.34, 12), brassMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 1.12, 1.28);

  // Đôi chân mảnh khép xuôi phía sau đuôi
  const legParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.08, 0.08]) {
    const leg = new THREE.CylinderGeometry(0.015, 0.012, 0.65, 8);
    leg.rotateX(Math.PI / 2 - 0.08);
    leg.translate(sx, 0.36, -0.95);
    legParts.push(leg);
  }
  const legsMesh = new THREE.Mesh(mergeGeometryParts(legParts), inkTipMat);

  // Đuôi lông hạc xòe quạt
  const tailFanParts: THREE.BufferGeometry[] = [];
  for (let tIdx = -2; tIdx <= 2; tIdx += 1) {
    const f = new THREE.SphereGeometry(0.12, 14, 10);
    f.scale(0.5, 0.22, 1.75);
    f.rotateY(tIdx * 0.22);
    f.translate(tIdx * 0.11, 0.45, -0.84);
    tailFanParts.push(f);
  }
  const tailFan = new THREE.Mesh(mergeGeometryParts(tailFanParts), inkTipMat);
  tailFan.castShadow = true;

  const makeWing = (side: -1 | 1): THREE.Group => {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(side * 0.32, 0.5, 0.08);
    const whitePlumes: THREE.BufferGeometry[] = [];
    const inkPlumes: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 9; f += 1) {
      const span = 0.2 + f * 0.16;
      const zOff = 0.18 - f * 0.068;
      const pGeo = new THREE.SphereGeometry(0.145, 14, 10);
      pGeo.scale(1.85, 0.18, 0.58);
      pGeo.rotateY(side * (-0.08 - f * 0.052));
      pGeo.translate(side * span, f * 0.01, zOff);
      if (f >= 6) {
        inkPlumes.push(pGeo);
      } else {
        whitePlumes.push(pGeo);
      }
    }
    const innerMesh = new THREE.Mesh(mergeGeometryParts(whitePlumes), paperMat);
    innerMesh.castShadow = true;
    const outerMesh = new THREE.Mesh(mergeGeometryParts(inkPlumes), inkTipMat);
    outerMesh.castShadow = true;
    wingPivot.add(innerMesh, outerMesh);
    return wingPivot;
  };
  const wingL = makeWing(-1);
  const wingR = makeWing(1);

  root.add(body, neck, craneHead, redCrown, beak, legsMesh, tailFan, wingL, wingR);

  return {
    root,
    cargoMounts: [
      new THREE.Vector3(-0.28, 0.72, -0.32),
      new THREE.Vector3(0.28, 0.72, -0.32),
      new THREE.Vector3(0, 0.72, 0.38),
      new THREE.Vector3(0, 0.72, -0.65),
    ],
    animate: (t, speed) => {
      const flapSpeed = 4.2 + Math.min(3.5, speed * 0.35);
      const angle = Math.sin(t * flapSpeed) * 0.28;
      wingL.rotation.z = angle;
      wingR.rotation.z = -angle;
      body.position.y = 0.44 + Math.sin(t * flapSpeed) * 0.05;
    },
  };
}

/**
 * 4 Kiểu Kiến Trúc Tam Giới bám sát 1:1 bản vẽ Mô-đun Gemini (0% Rồng · gộp BufferGeometry nhẹ draw calls).
 */
export function createHouseRig(
  house: VillagerHouseDef,
  textures: GlyphTextureCache,
  realm: RealmId = 'water',
  integratedBackdrop = false
): HouseStructureRig {
  const root = new THREE.Group();
  root.position.set(house.position[0], 0, house.position[1]);

  if (realm === 'water' && integratedBackdrop) {
    const glowWinMat = new THREE.MeshBasicMaterial({
      map: getSoftWarmHaloTexture(),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const lanternMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), glowWinMat);
    lanternMesh.rotation.x = -Math.PI / 4;
    lanternMesh.position.set(0, 1.15, 0.95);

    const shieldTex = textures.getShieldTexture(
      house.shieldGlyph,
      house.totalStrokes,
      house.totalStrokes,
      false
    );
    const shieldDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.47),
      new THREE.MeshBasicMaterial({ map: shieldTex, transparent: true, side: THREE.DoubleSide })
    );
    shieldDisc.position.set(0, 3.05, 2.95);
    shieldDisc.rotation.x = -Math.PI / 4;
    shieldDisc.renderOrder = 6;
    root.add(lanternMesh, shieldDisc);
    return { root, shieldDisc, lanternMesh };
  }

  const warmCedarMat = getSharedStandardMaterial('house-warm-cedar', { color: '#9C592D', roughness: 0.64 });
  const bambooRailMat = getSharedStandardMaterial('house-bamboo-rail', { color: '#D4A564', roughness: 0.62 });
  const vermilionMat = getSharedStandardMaterial('house-khue-van-vermilion', { color: '#BA3226', roughness: 0.48 });
  const creamStoneMat = getSharedStandardMaterial('house-marble-cream', { color: '#EAE4D8', roughness: 0.56 });
  const glowWinMat = getSharedStandardMaterial('house-warm-win', {
    color: '#FFF3C4',
    emissive: '#F59E0B',
    emissiveIntensity: 0.95,
  });

  let lanternMesh: THREE.Mesh;
  let plaqueY = 1.52;
  let plaqueZ = 1.02;

  if (house.style === 'khue-van-pavilion') {
    // MẪU C — KHUÊ VĂN ĐÀI 2 TẦNG (gemini_kit_03: bệ đá bậc tam cấp + 12 cột son + cửa sổ chấn song + gác cửa tròn)
    const stoneParts: THREE.BufferGeometry[] = [];
    const plinth = new THREE.BoxGeometry(2.7, 0.48, 2.5);
    plinth.translate(0, 0.24, 0);
    stoneParts.push(plinth);
    // Cầu thang 4 bậc mặt trước + tay vịn đá hai bên
    for (let st = 0; st < 4; st += 1) {
      const step = new THREE.BoxGeometry(0.95, 0.12, 0.16);
      step.translate(0, 0.06 + st * 0.11, 1.56 - st * 0.12);
      stoneParts.push(step);
    }
    for (const sx of [-0.52, 0.52]) {
      const rail = new THREE.BoxGeometry(0.1, 0.26, 0.62);
      rail.rotateX(0.45);
      rail.translate(sx, 0.28, 1.38);
      stoneParts.push(rail);
    }
    const stoneMesh = new THREE.Mesh(mergeGeometryParts(stoneParts), creamStoneMat);
    stoneMesh.receiveShadow = true;
    stoneMesh.castShadow = true;

    // 12 cột son quanh 4 mặt hiên tầng 1 + khung chấn song tầng 2
    const redParts: THREE.BufferGeometry[] = [];
    for (const [cx, cz] of [
      [-1.08, 0.98],
      [-0.38, 0.98],
      [0.38, 0.98],
      [1.08, 0.98],
      [-1.08, -0.98],
      [-0.38, -0.98],
      [0.38, -0.98],
      [1.08, -0.98],
      [-1.08, 0.32],
      [-1.08, -0.32],
      [1.08, 0.32],
      [1.08, -0.32],
    ]) {
      const col = new THREE.CylinderGeometry(0.068, 0.078, 1.18, 10);
      col.translate(cx, 1.06, cz);
      redParts.push(col);
    }
    const upperDeckRim = new THREE.BoxGeometry(1.72, 0.1, 1.62);
    upperDeckRim.translate(0, 2.15, 0);
    redParts.push(upperDeckRim);
    for (const [ux, uz] of [
      [-0.72, 0.68],
      [0.72, 0.68],
      [-0.72, -0.68],
      [0.72, -0.68],
    ]) {
      const uCol = new THREE.CylinderGeometry(0.055, 0.062, 0.9, 10);
      uCol.translate(ux, 2.6, uz);
      redParts.push(uCol);
    }
    const redMesh = new THREE.Mesh(mergeGeometryParts(redParts), vermilionMat);
    redMesh.castShadow = true;

    const latticeMat = getSharedStandardMaterial('house-lattice-son', {
      map: getLatticeWindowTexture('#8A421D', '#FFE082'),
      emissive: '#F59E0B',
      emissiveMap: getLatticeWindowTexture('#8A421D', '#FFE082'),
      emissiveIntensity: 0.45,
      roughness: 0.42,
    });
    const lowerHall = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.12, 1.56), latticeMat);
    lowerHall.position.y = 1.04;
    lowerHall.castShadow = true;

    const upperHall = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.84, 1.32), latticeMat);
    upperHall.position.y = 2.6;
    upperHall.castShadow = true;

    // 4 Ô Cửa Tròn Khuê Tinh tỏa sáng rực rỡ
    const sunWinParts: THREE.BufferGeometry[] = [];
    for (const [wx, wy, wz, ry] of [
      [0, 2.64, 0.675, 0],
      [0, 2.64, -0.675, Math.PI],
      [0.695, 2.64, 0, Math.PI / 2],
      [-0.695, 2.64, 0, -Math.PI / 2],
    ]) {
      const disc = new THREE.CircleGeometry(0.24, 24);
      disc.rotateY(ry);
      disc.translate(wx, wy, wz);
      sunWinParts.push(disc);
    }
    lanternMesh = new THREE.Mesh(mergeGeometryParts(sunWinParts), glowWinMat);

    const lowerRoof = createSweptPagodaRoofGroup(3.25, 3.05, '#4CA89A', '#F0E8D8', 1);
    lowerRoof.position.y = 1.62;
    const upperRoof = createSweptPagodaRoofGroup(2.3, 2.2, '#4CA89A', '#F0E8D8', 1);
    upperRoof.position.y = 3.0;

    root.add(stoneMesh, redMesh, lowerHall, upperHall, lanternMesh, lowerRoof, upperRoof);
    plaqueY = 3.16;
    plaqueZ = 1.06;
  } else if (realm === 'sky') {
    // MẪU D — ĐÌNH TRÀ MÂY NGỌC THIÊN GIỚI (4 cột son + bệ đá bậc thềm + bàn trà + mái lưu ly xanh ngọc)
    const stoneParts: THREE.BufferGeometry[] = [];
    const plinth = new THREE.BoxGeometry(1.95, 0.3, 1.95);
    plinth.translate(0, 0.15, 0);
    const step = new THREE.BoxGeometry(0.85, 0.14, 0.28);
    step.translate(0, 0.07, 1.08);
    stoneParts.push(plinth, step);
    const stoneMesh = new THREE.Mesh(mergeGeometryParts(stoneParts), creamStoneMat);
    stoneMesh.receiveShadow = true;
    stoneMesh.castShadow = true;

    const redParts: THREE.BufferGeometry[] = [];
    for (const [cx, cz] of [
      [-0.72, 0.72],
      [0.72, 0.72],
      [-0.72, -0.72],
      [0.72, -0.72],
    ]) {
      const col = new THREE.CylinderGeometry(0.06, 0.07, 1.05, 10);
      col.translate(cx, 0.82, cz);
      redParts.push(col);
    }
    const teaTable = new THREE.CylinderGeometry(0.32, 0.26, 0.26, 14);
    teaTable.translate(0, 0.42, 0);
    redParts.push(teaTable);
    const redMesh = new THREE.Mesh(mergeGeometryParts(redParts), vermilionMat);
    redMesh.castShadow = true;

    lanternMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), glowWinMat);
    lanternMesh.position.set(0, 1.15, 0.76);

    const roof = createSweptPagodaRoofGroup(2.42, 2.42, '#4CA89A', '#F0E8D8', 1);
    roof.position.y = 1.32;

    root.add(stoneMesh, redMesh, lanternMesh, roof);
    plaqueY = 1.48;
    plaqueZ = 0.98;
  } else if (realm === 'land') {
    // MẪU B — NHÀ GỖ XÓM BẾP LỤC GIỚI (sân đá cuội + hàng rào gỗ + bếp lò khói ấm + chum gốm + mái đất nung cam)
    const courtyardMat = getSharedStandardMaterial('house-cobble-courtyard', {
      map: getCobblestoneCourtyardTexture(),
      roughness: 0.72,
    });
    const courtyard = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.14, 2.58), courtyardMat);
    courtyard.position.set(0, 0.07, 0.18);
    courtyard.receiveShadow = true;
    courtyard.castShadow = true;

    const woodParts: THREE.BufferGeometry[] = [];
    // Thềm bậc gỗ trước cửa
    const porch = new THREE.BoxGeometry(1.62, 0.12, 0.46);
    porch.translate(0, 0.18, 0.42);
    woodParts.push(porch);
    // 4 cột hiên gỗ mộc
    for (const [px, pz] of [
      [-0.78, -0.76],
      [0.78, -0.76],
      [-0.78, 0.32],
      [0.78, 0.32],
    ]) {
      const post = new THREE.CylinderGeometry(0.058, 0.068, 1.06, 10);
      post.translate(px, 0.68, pz);
      woodParts.push(post);
    }
    // Hàng rào gỗ thấp bao 3 mặt sân (để hở lối cổng trước x = -0.35..+0.35)
    for (const [fx, fz] of [
      [-1.32, 1.34],
      [-0.56, 1.34],
      [0.56, 1.34],
      [1.32, 1.34],
      [-1.32, 0.42],
      [-1.32, -0.52],
      [1.32, 0.42],
      [1.32, -0.52],
    ]) {
      const fPost = new THREE.CylinderGeometry(0.042, 0.046, 0.36, 8);
      fPost.translate(fx, 0.3, fz);
      woodParts.push(fPost);
    }
    const railDefs: Array<[number, number, number, number]> = [
      [-0.94, 1.34, 0.78, 0.05],
      [0.94, 1.34, 0.78, 0.05],
      [-1.32, 0.4, 0.05, 1.92],
      [1.32, 0.4, 0.05, 1.92],
    ];
    for (const [rx, rz, rw, rd] of railDefs) {
      for (const ry of [0.26, 0.4]) {
        const rail = new THREE.BoxGeometry(rw, 0.045, rd);
        rail.translate(rx, ry, rz);
        woodParts.push(rail);
      }
    }
    const woodMesh = new THREE.Mesh(mergeGeometryParts(woodParts), warmCedarMat);
    woodMesh.castShadow = true;

    // Bếp lò đất nung ấm (trái) + 3 Chum Gốm nâu (phải)
    const clayParts: THREE.BufferGeometry[] = [];
    const stove = new THREE.BoxGeometry(0.46, 0.32, 0.42);
    stove.translate(-0.98, 0.28, 0.78);
    clayParts.push(stove);
    const clayStoveMesh = new THREE.Mesh(
      mergeGeometryParts(clayParts),
      getSharedStandardMaterial('house-clay-stove', { color: '#D97742', roughness: 0.68 })
    );
    clayStoveMesh.castShadow = true;

    const jarParts: THREE.BufferGeometry[] = [];
    const wok = new THREE.CylinderGeometry(0.16, 0.11, 0.08, 12);
    wok.translate(-0.98, 0.46, 0.76);
    jarParts.push(wok);
    for (const [jx, jz, jr] of [
      [0.98, 0.84, 0.14],
      [1.06, 0.48, 0.12],
      [0.78, 0.98, 0.11],
    ]) {
      const jar = new THREE.SphereGeometry(jr, 12, 10);
      jar.scale(1, 1.25, 1);
      jar.translate(jx, 0.14 + jr * 1.05, jz);
      jarParts.push(jar);
    }
    const jarMesh = new THREE.Mesh(
      mergeGeometryParts(jarParts),
      getSharedStandardMaterial('house-glazed-jar', { color: '#6D3B1E', roughness: 0.36 })
    );
    jarMesh.castShadow = true;

    // 3 cụm khói trắng nhẹ bay từ bếp lò
    const smokeParts: THREE.BufferGeometry[] = [];
    for (const [sy, sr, sx] of [
      [0.6, 0.08, -0.98],
      [0.76, 0.11, -0.94],
      [0.94, 0.09, -1.0],
    ]) {
      const puff = new THREE.SphereGeometry(sr, 10, 8);
      puff.translate(sx, sy, 0.76);
      smokeParts.push(puff);
    }
    const smokeMesh = new THREE.Mesh(
      mergeGeometryParts(smokeParts),
      getSharedStandardMaterial('house-stove-smoke', {
        color: '#FFFDF9',
        transparent: true,
        opacity: 0.58,
        roughness: 0.9,
      })
    );

    const latticeMat = getSharedStandardMaterial('house-lattice-wood', {
      map: getLatticeWindowTexture('#7C421C', '#FFE082'),
      emissive: '#F59E0B',
      emissiveMap: getLatticeWindowTexture('#7C421C', '#FFE082'),
      emissiveIntensity: 0.38,
      roughness: 0.45,
    });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.98, 1.06), latticeMat);
    walls.position.set(0, 0.68, -0.22);
    walls.castShadow = true;

    lanternMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), glowWinMat);
    lanternMesh.position.set(-0.98, 0.34, 0.96);

    const roof = createSweptPagodaRoofGroup(2.36, 2.08, '#DE6E2B', '#F5DEC4', 1);
    roof.position.set(0, 1.18, -0.18);

    root.add(courtyard, woodMesh, clayStoveMesh, jarMesh, smokeMesh, walls, lanternMesh, roof);
    plaqueY = 1.48;
    plaqueZ = 0.88;
  } else {
    // MẪU A — NHÀ SÀN BẾN ĐÒ THỦY GIỚI (gemini_kit_01: cọc gỗ + sàn hiên lan can con tiện + cầu tàu + xuồng nhỏ neo bến + mái lưu ly xanh ngọc)
    const woodParts: THREE.BufferGeometry[] = [];
    // Sàn hiên chính 2.2 × 1.95
    const deck = new THREE.BoxGeometry(2.2, 0.12, 1.95);
    deck.translate(0, 0.24, 0);
    woodParts.push(deck);

    // Cầu tàu gỗ vươn ra mặt nước phía trước (x = -0.35, z = +1.35)
    const pierDeck = new THREE.BoxGeometry(0.76, 0.1, 0.96);
    pierDeck.translate(-0.32, 0.16, 1.38);
    woodParts.push(pierDeck);
    for (const [px, pz] of [
      [-0.64, 1.78],
      [0.0, 1.78],
      [-0.95, 0.88],
      [0.95, 0.88],
      [-0.95, -0.88],
      [0.95, -0.88],
    ]) {
      const pile = new THREE.CylinderGeometry(0.068, 0.075, 0.65, 10);
      pile.translate(px, 0.04, pz);
      woodParts.push(pile);
    }

    // 4 cột hiên chính + khung tường gỗ
    for (const [px, pz] of [
      [-0.72, -0.62],
      [0.72, -0.62],
      [-0.72, 0.54],
      [0.72, 0.54],
    ]) {
      const col = new THREE.CylinderGeometry(0.056, 0.066, 1.04, 10);
      col.translate(px, 0.8, pz);
      woodParts.push(col);
    }
    const woodMesh = new THREE.Mesh(mergeGeometryParts(woodParts), warmCedarMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;

    // Lan can con tiện tre vàng bao quanh 3 mặt hiên (trừ miệng cầu tàu)
    const railParts: THREE.BufferGeometry[] = [];
    const railSegments: Array<[number, number, number, number]> = [
      [0.52, 0.92, 1.08, 0.05],
      [-0.86, 0.92, 0.34, 0.05],
      [-1.04, 0.0, 0.05, 1.84],
      [1.04, 0.0, 0.05, 1.84],
    ];
    for (const [rx, rz, rw, rd] of railSegments) {
      const topBar = new THREE.BoxGeometry(rw, 0.055, rd);
      topBar.translate(rx, 0.58, rz);
      railParts.push(topBar);
      const midBar = new THREE.BoxGeometry(rw, 0.035, rd);
      midBar.translate(rx, 0.4, rz);
      railParts.push(midBar);
      const steps = 4;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps - 0.5;
        const bx = rx + (rw > rd ? u * (rw - 0.08) : 0);
        const bz = rz + (rd > rw ? u * (rd - 0.08) : 0);
        const bal = new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6);
        bal.translate(bx, 0.44, bz);
        railParts.push(bal);
      }
    }
    const railMesh = new THREE.Mesh(mergeGeometryParts(railParts), bambooRailMat);
    railMesh.castShadow = true;

    // Chiếc xuồng gỗ nhỏ neo sát bên cầu tàu (đúng gemini_kit_01 & gemini_env_01)
    const { outerHullGeo } = createParametricBoatParts();
    const skiff = new THREE.Mesh(outerHullGeo, warmCedarMat);
    skiff.scale.set(0.36, 0.38, 0.36);
    skiff.position.set(0.58, -0.2, 1.54);
    skiff.rotation.y = 0.62;
    skiff.castShadow = true;

    const latticeMat = getSharedStandardMaterial('house-lattice-wood', {
      map: getLatticeWindowTexture('#7C421C', '#FFE082'),
      emissive: '#F59E0B',
      emissiveMap: getLatticeWindowTexture('#7C421C', '#FFE082'),
      emissiveIntensity: 0.4,
      roughness: 0.44,
    });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.98, 1.12), latticeMat);
    walls.position.set(0, 0.78, -0.04);
    walls.castShadow = true;

    // 2 đèn lồng lụa vàng treo 2 góc mái trước
    const lParts: THREE.BufferGeometry[] = [];
    for (const lx of [-0.96, 0.96]) {
      const l = new THREE.SphereGeometry(0.11, 12, 10);
      l.scale(0.85, 1.28, 0.85);
      l.translate(lx, 1.12, 0.86);
      lParts.push(l);
    }
    lanternMesh = new THREE.Mesh(mergeGeometryParts(lParts), glowWinMat);

    const roof = createSweptPagodaRoofGroup(2.44, 2.22, '#5BB3A2', '#EDE6D6', 1);
    roof.position.set(0, 1.28, 0);

    root.add(woodMesh, railMesh, skiff, walls, lanternMesh, roof);
    plaqueY = 1.54;
    plaqueZ = 1.04;
  }

  // Hoành phi gỗ sơn son chữ nhật 2:1 gắn gọn trên trán hiên mái
  const shieldTex = textures.getShieldTexture(
    house.shieldGlyph,
    house.totalStrokes,
    house.totalStrokes,
    false
  );
  const shieldDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.34),
    new THREE.MeshBasicMaterial({ map: shieldTex, transparent: true, side: THREE.DoubleSide })
  );
  shieldDisc.position.set(0, plaqueY, plaqueZ);
  shieldDisc.rotation.x = -0.35;
  root.add(shieldDisc);

  return { root, shieldDisc, lanternMesh };
}

/**
 * Mọi bộ thủ trên bản đồ & trên khoang chở đều là Cổ Vật Điêu Khắc 3D.
 */
export function createRadicalCubeMesh(
  glyph: string,
  _pinyin: string,
  _colorHex: string,
  showPinyin: boolean,
  textures: GlyphTextureCache,
  realm: RealmId = 'water',
  withCradle = true
): THREE.Group {
  return createHanziArtifactRig(glyph, {
    realm: withCradle ? realm : 'museum',
    showPinyin,
    withPedestal: withCradle,
    textures,
  });
}

/**
 * Thạch Đăng Tâm Hỏa: Đèn đá chạm Đài Sen 2 tầng cánh 3D lục giác (bám sát gemini_kit_01).
 */
export function createHeartLampLandmark(
  integratedBackdrop = false
): { root: THREE.Group; flameOrb: THREE.Mesh } {
  const root = new THREE.Group();

  if (integratedBackdrop) {
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#FEF08A',
      transparent: true,
      opacity: 0.72,
    });
    const flameOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 1), flameMat);
    flameOrb.scale.set(0.9, 1.35, 0.9);
    flameOrb.position.set(0, 2.14, 0);
    flameOrb.renderOrder = 6;
    root.add(flameOrb);
    return { root, flameOrb };
  }

  const islandRock = new THREE.Mesh(
    createSmoothBoulderGeometry(1.48, 0.34, 7.1, true),
    getSharedStandardMaterial('lamp-island-stone', {
      map: getMottledStoneTexture(),
      vertexColors: true,
      roughness: 0.72,
    })
  );
  islandRock.position.y = 0.02;
  islandRock.receiveShadow = true;
  islandRock.castShadow = true;

  const limestoneMat = getSharedStandardMaterial('lamp-carved-limestone', {
    color: '#E5DFD2',
    roughness: 0.56,
    side: THREE.DoubleSide,
  });

  // Đài Sen Đá chạm nổi 2 tầng (đế lục giác + 8 cánh ngửa + 8 cánh úp gộp 1 mesh)
  const stoneParts: THREE.BufferGeometry[] = [];
  const hexBase = new THREE.CylinderGeometry(0.46, 0.56, 0.14, 6);
  hexBase.translate(0, 0.34, 0);
  stoneParts.push(hexBase);

  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const upperPetal = buildCuppedPetalGeometry(0.24, 0.14, 0.035);
    upperPetal.rotateX(-0.55);
    upperPetal.rotateY(a);
    upperPetal.translate(Math.cos(a) * 0.14, 0.44, Math.sin(a) * 0.14);
    stoneParts.push(upperPetal);

    const lowerPetal = buildCuppedPetalGeometry(0.2, 0.13, 0.03);
    lowerPetal.rotateX(0.32);
    lowerPetal.rotateY(a + Math.PI / 8);
    lowerPetal.translate(Math.cos(a + Math.PI / 8) * 0.2, 0.42, Math.sin(a + Math.PI / 8) * 0.2);
    stoneParts.push(lowerPetal);
  }
  const stemTray = new THREE.CylinderGeometry(0.38, 0.24, 0.1, 6);
  stemTray.translate(0, 0.58, 0);
  stoneParts.push(stemTray);

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const post = new THREE.CylinderGeometry(0.038, 0.045, 0.46, 8);
    post.translate(Math.cos(a) * 0.3, 0.84, Math.sin(a) * 0.3);
    stoneParts.push(post);
  }
  const carvedBody = new THREE.Mesh(mergeGeometryParts(stoneParts), limestoneMat);
  carvedBody.castShadow = true;
  carvedBody.receiveShadow = true;

  const flameMat = new THREE.MeshStandardMaterial({
    color: '#FEF08A',
    emissive: '#F59E0B',
    emissiveIntensity: 1.55,
    roughness: 0.16,
  });
  const flameOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 1), flameMat);
  flameOrb.scale.set(0.88, 1.38, 0.88);
  flameOrb.position.y = 0.84;

  const capRoof = createSweptPagodaRoofGroup(1.06, 1.06, '#BEB49E', '#E8E0D0', 1);
  capRoof.position.y = 1.06;

  root.add(islandRock, carvedBody, flameOrb, capRoof);
  return { root, flameOrb };
}
