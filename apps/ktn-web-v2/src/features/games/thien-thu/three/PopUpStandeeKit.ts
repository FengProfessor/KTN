import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RealmId } from '../types/thienThu.types';
import { getSharedStandardMaterial } from './BotanicalAndCraftKit';
import {
  POPUP_ATLAS_URLS,
  POPUP_RADICAL_ATLAS_ENTRIES,
  POPUP_WORLD_ATLAS_ENTRIES,
  type PopupAtlasKey,
  type PopupSpriteEntry,
} from './PopupAtlasManifest';

declare global {
  interface Window {
    __THIEN_THU_ATLASES_READY__?: boolean;
  }
}

const WATER_MAP_PLATE_URL = '/games/thien-thu/maps/water_v10_map_plate.webp';
const WATER_MAP_MASK_URL = '/games/thien-thu/maps/water_v10_map_mask.webp';
const BOAT_8DIR_SPRITE_URL = '/games/thien-thu/sprites/boat_8dir.webp';

type V10AssetKey = PopupAtlasKey | 'waterPlate' | 'waterMask' | 'boat8Dir';

const atlasTextureCache = new Map<PopupAtlasKey, THREE.Texture>();
const v10TextureCache = new Map<'waterPlate' | 'waterMask' | 'boat8Dir', THREE.Texture>();
const atlasFrontMaterialCache = new Map<PopupAtlasKey, THREE.MeshStandardMaterial>();
const atlasBackMaterialCache = new Map<PopupAtlasKey, THREE.MeshStandardMaterial>();
const seamlessAtlasMaterialCache = new Map<PopupAtlasKey, THREE.MeshBasicMaterial>();
const loadedAtlasKeys = new Set<V10AssetKey>();
const atlasListeners = new Set<() => void>();

let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let preloadStarted = false;

function createFallbackTexture(srgb = true): THREE.DataTexture {
  const data = new Uint8Array([248, 242, 228, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function markAssetLoaded(key: V10AssetKey): void {
  loadedAtlasKeys.add(key);
  if (loadedAtlasKeys.size >= 7 && typeof window !== 'undefined') {
    window.__THIEN_THU_ATLASES_READY__ = true;
  }
  for (const cb of atlasListeners) {
    cb();
  }
}

function loadCachedTexture(url: string, key: V10AssetKey, srgb: boolean): THREE.Texture {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return createFallbackTexture(srgb);
  }
  const loader = new THREE.TextureLoader();
  const tex = loader.load(
    url,
    (loaded) => {
      loaded.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      loaded.anisotropy = 8;
      loaded.minFilter = srgb ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      loaded.magFilter = THREE.LinearFilter;
      loaded.needsUpdate = true;
      markAssetLoaded(key);
    },
    undefined,
    () => {
      markAssetLoaded(key);
    }
  );
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = srgb;
  return tex;
}

function getOrLoadAtlasTexture(key: PopupAtlasKey): THREE.Texture {
  const cached = atlasTextureCache.get(key);
  if (cached) return cached;
  const tex = loadCachedTexture(POPUP_ATLAS_URLS[key], key, true);
  atlasTextureCache.set(key, tex);
  return tex;
}

export function getWaterV10MapPlateTexture(): THREE.Texture {
  const cached = v10TextureCache.get('waterPlate');
  if (cached) return cached;
  const tex = loadCachedTexture(WATER_MAP_PLATE_URL, 'waterPlate', true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  v10TextureCache.set('waterPlate', tex);
  return tex;
}

export function getWaterV10MapMaskTexture(): THREE.Texture {
  const cached = v10TextureCache.get('waterMask');
  if (cached) return cached;
  const tex = loadCachedTexture(WATER_MAP_MASK_URL, 'waterMask', false);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  v10TextureCache.set('waterMask', tex);
  return tex;
}

export function getBoat8DirTexture(): THREE.Texture {
  const cached = v10TextureCache.get('boat8Dir');
  if (cached) return cached;
  const tex = loadCachedTexture(BOAT_8DIR_SPRITE_URL, 'boat8Dir', true);
  v10TextureCache.set('boat8Dir', tex);
  return tex;
}

export function preloadPopupAtlases(onUpdate?: () => void): void {
  if (onUpdate) {
    atlasListeners.add(onUpdate);
  }
  if (!preloadStarted) {
    preloadStarted = true;
    (['radicals', 'water', 'land', 'sky'] as PopupAtlasKey[]).forEach((k) => {
      getOrLoadAtlasTexture(k);
    });
    getWaterV10MapPlateTexture();
    getWaterV10MapMaskTexture();
    getBoat8DirTexture();
  } else if (loadedAtlasKeys.size >= 7 && onUpdate) {
    onUpdate();
  }
}

export function getSeamlessAtlasMaterial(key: PopupAtlasKey): THREE.MeshBasicMaterial {
  const existing = seamlessAtlasMaterialCache.get(key);
  if (existing) return existing;
  const tex = getOrLoadAtlasTexture(key);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color('#FFFFFF'),
    transparent: true,
    alphaTest: 0.04,
    side: THREE.DoubleSide,
  });
  seamlessAtlasMaterialCache.set(key, mat);
  return mat;
}

const DAY_SPRITE_TINT = new THREE.Color('#FFFFFF');
const NIGHT_SPRITE_TINT = new THREE.Color('#6F96BA');

export function setSeamlessNightTint(nightFactor: number): void {
  const n = THREE.MathUtils.clamp(nightFactor, 0, 1);
  for (const mat of seamlessAtlasMaterialCache.values()) {
    mat.color.copy(DAY_SPRITE_TINT).lerp(NIGHT_SPRITE_TINT, n * 0.88);
  }
}

export function getPopupAtlasMaterial(key: PopupAtlasKey): THREE.MeshStandardMaterial {
  const existing = atlasFrontMaterialCache.get(key);
  if (existing) return existing;

  const tex = getOrLoadAtlasTexture(key);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: '#ECE7DC',
    roughness: 0.86,
    metalness: 0.0,
    alphaTest: 0.45,
    side: THREE.FrontSide,
  });
  atlasFrontMaterialCache.set(key, mat);
  return mat;
}

export function getPopupCardstockBackMaterial(key: PopupAtlasKey): THREE.MeshStandardMaterial {
  const existing = atlasBackMaterialCache.get(key);
  if (existing) return existing;

  const tex = getOrLoadAtlasTexture(key);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: '#FFFFFF',
    roughness: 0.92,
    metalness: 0.0,
    alphaTest: 0.45,
    side: THREE.FrontSide,
  });
  mat.customProgramCacheKey = () => 'popup-cardstock-back-v9';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      diffuseColor.rgb = vec3(0.92, 0.86, 0.74);
      `
    );
  };
  atlasBackMaterialCache.set(key, mat);
  return mat;
}

export function getContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (sharedContactShadowMat) return sharedContactShadowMat;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const a = Math.max(0, Math.pow(Math.max(0, 1 - r), 2.1)) * 0.34;
      const idx = (y * size + x) * 4;
      data[idx] = 7;
      data[idx + 1] = 36;
      data[idx + 2] = 40;
      data[idx + 3] = Math.round(a * 1.06 * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  sharedContactShadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  return sharedContactShadowMat;
}

/**
 * Tạo hình phẳng cắt die-cut Sách Bật Nổi 2.5D có đáy chạm đúng y = 0, UV cắt chính xác từ Atlas.
 */
export function createPopUpCardGeometry(
  entry: PopupSpriteEntry,
  height: number,
  options?: { tiltX?: number; backFace?: boolean; zOffset?: number }
): THREE.BufferGeometry {
  const w = Math.max(0.12, height * entry.aspect);
  const h = height;
  const isBack = Boolean(options?.backFace);
  const tiltX = options?.tiltX ?? -0.24;
  const zOffset = options?.zOffset ?? (isBack ? -0.024 : 0);

  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h * 0.5, 0);

  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    const rawU = uv.getX(i);
    const rawV = uv.getY(i);
    const uSample = isBack ? 1 - rawU : rawU;
    uv.setXY(
      i,
      THREE.MathUtils.lerp(entry.u0, entry.u1, uSample),
      THREE.MathUtils.lerp(entry.v0, entry.v1, rawV)
    );
  }

  if (isBack) {
    geo.rotateY(Math.PI);
  }
  if (zOffset !== 0) {
    geo.translate(0, 0, zOffset);
  }
  if (tiltX !== 0) {
    geo.rotateX(tiltX);
  }

  // Pháp tuyến hướng chéo lên trên giúp đón nắng xiên tự nhiên mà không tối sầm mặt dựng đứng
  const nrm = geo.attributes.normal;
  const nx = 0;
  const ny = isBack ? 0.42 : 0.62;
  const nz = isBack ? -0.9 : 0.78;
  for (let i = 0; i < nrm.count; i += 1) {
    nrm.setXYZ(i, nx, ny, nz);
  }
  return geo;
}

export function createPopUpStandeeGroup(
  entry: PopupSpriteEntry,
  opts?: {
    height?: number;
    tiltX?: number;
    withWoodBase?: boolean;
    withShadow?: boolean;
    shadowScale?: number;
    mode?: 'standee' | 'ground-flat';
    seamless?: boolean;
  }
): THREE.Group {
  const height = opts?.height ?? 1.05;
  const mode = opts?.mode ?? 'standee';
  const seamless = opts?.seamless ?? false;
  const tiltX = mode === 'ground-flat' ? -Math.PI / 2 + 0.08 : opts?.tiltX ?? -0.24;

  const root = new THREE.Group();
  const cardPivot = new THREE.Group();

  const frontGeo = createPopUpCardGeometry(entry, height, { tiltX, backFace: false, zOffset: 0.012 });
  const frontMesh = new THREE.Mesh(
    frontGeo,
    seamless ? getSeamlessAtlasMaterial(entry.atlas) : getPopupAtlasMaterial(entry.atlas)
  );
  frontMesh.castShadow = !seamless && mode === 'standee';
  frontMesh.receiveShadow = !seamless;
  cardPivot.add(frontMesh);

  if (mode === 'standee' && !seamless) {
    const backGeo = createPopUpCardGeometry(entry, height, { tiltX, backFace: true, zOffset: -0.014 });
    const backMesh = new THREE.Mesh(backGeo, getPopupCardstockBackMaterial(entry.atlas));
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    cardPivot.add(backMesh);
  } else if (mode === 'ground-flat') {
    cardPivot.position.y = 0.03;
    cardPivot.position.z = height * 0.45;
  }

  root.add(cardPivot);

  if (opts?.withWoodBase && mode === 'standee') {
    const baseW = Math.max(0.28, height * entry.aspect * 0.56);
    const slotBase = new THREE.Mesh(
      new THREE.CylinderGeometry(baseW * 0.48, baseW * 0.52, 0.022, 16),
      getSharedStandardMaterial('popup-wood-slot', { color: '#7D4E24', roughness: 0.68 })
    );
    slotBase.position.set(0, -0.006, 0.01);
    slotBase.receiveShadow = true;
    slotBase.castShadow = true;
    root.add(slotBase);
  }

  if (opts?.withShadow) {
    const sw = Math.max(0.42, height * entry.aspect * (opts.shadowScale ?? 1.1));
    const shGeo = new THREE.PlaneGeometry(sw, sw * 0.72);
    shGeo.rotateX(-Math.PI / 2);
    shGeo.translate(seamless ? 0.14 : 0, 0.014, seamless ? 0.18 : 0);
    const shMesh = new THREE.Mesh(shGeo, getContactShadowMaterial());
    shMesh.renderOrder = 2;
    root.add(shMesh);
  }

  root.userData.cardPivot = cardPivot;
  return root;
}

const POPUP_RADICAL_ALIAS_MAP: Record<string, string> = {
  '氵': '水',
  '亻': '人',
  '⺮': '竹',
  '艸': '艹',
  '辵': '辶',
  '攴': '攵',
  '扌': '手',
  '忄': '心',
  '⻊': '足',
};

export function getPopupRadicalEntry(glyph: string): PopupSpriteEntry | null {
  if (POPUP_RADICAL_ATLAS_ENTRIES[glyph]) return POPUP_RADICAL_ATLAS_ENTRIES[glyph];
  const mapped = POPUP_RADICAL_ALIAS_MAP[glyph];
  if (mapped && POPUP_RADICAL_ATLAS_ENTRIES[mapped]) {
    return POPUP_RADICAL_ATLAS_ENTRIES[mapped];
  }
  return null;
}

export interface WorldPopUpPlacement {
  id: string;
  x: number;
  z: number;
  yOffset: number;
  ry: number;
  height: number;
  mode?: 'standee' | 'ground-flat';
  animated?: boolean;
  tiltX?: number;
  integratedInBackdrop?: boolean;
}

export interface BatchedWorldPopUpLayer {
  group: THREE.Group;
  placedIds: string[];
  animate: (timeSec: number) => void;
}

function mergeSimpleTexturedGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (geos.length === 0) return new THREE.BoxGeometry(0.001, 0.001, 0.001);
  const prepared = geos.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  return merged ?? geos[0];
}

/**
 * Gộp tới ~45 vật phẩm Sách Bật Nổi 2.5D tĩnh của 1 cõi về đúng 3 draw calls (mặt hình + mặt lưng + bóng tiếp xúc)
 * và giữ nhóm sinh vật động riêng để nhún nhảy sống động.
 */
export function buildBatchedPopUpWorldLayer(
  realm: RealmId,
  placements: WorldPopUpPlacement[],
  getSurfaceY: (x: number, z: number) => number,
  options?: { seamless?: boolean }
): BatchedWorldPopUpLayer {
  const atlasKey: PopupAtlasKey = realm;
  const seamless = options?.seamless ?? realm === 'water';
  const frontGeos: THREE.BufferGeometry[] = [];
  const backGeos: THREE.BufferGeometry[] = [];
  const shadowGeos: THREE.BufferGeometry[] = [];
  const animRoot = new THREE.Group();
  const animNodes: Array<{ mesh: THREE.Object3D; baseY: number; phase: number; isFloat: boolean }> = [];
  const placedIds: string[] = [];

  const dummy = new THREE.Object3D();

  placements.forEach((p, idx) => {
    placedIds.push(p.id);
    if (p.integratedInBackdrop) return;
    const entry = POPUP_WORLD_ATLAS_ENTRIES[p.id];
    if (!entry) return;

    const surfaceY = getSurfaceY(p.x, p.z) + p.yOffset;
    const mode = p.mode ?? 'standee';

    if (p.animated) {
      const standee = createPopUpStandeeGroup(entry, {
        height: p.height,
        tiltX: p.tiltX ?? (seamless ? -0.42 : -0.22),
        withShadow: mode === 'standee',
        mode,
        seamless,
      });
      standee.position.set(p.x, surfaceY, p.z);
      standee.rotation.y = p.ry;
      animRoot.add(standee);
      animNodes.push({
        mesh: standee,
        baseY: surfaceY,
        phase: idx * 0.85,
        isFloat: realm === 'sky' || realm === 'water',
      });
      return;
    }

    const tiltX = mode === 'ground-flat' ? -Math.PI / 2 + 0.08 : p.tiltX ?? (seamless ? -0.45 : -0.24);
    dummy.position.set(p.x, mode === 'ground-flat' ? surfaceY + 0.028 : surfaceY, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();

    const fg = createPopUpCardGeometry(entry, p.height, {
      tiltX,
      backFace: false,
      zOffset: mode === 'ground-flat' ? 0 : 0.012,
    });
    if (mode === 'ground-flat') {
      fg.translate(0, 0, p.height * 0.42);
    }
    fg.applyMatrix4(dummy.matrix);
    frontGeos.push(fg);

    if (mode === 'standee') {
      if (!seamless) {
        const bg = createPopUpCardGeometry(entry, p.height, { tiltX, backFace: true, zOffset: -0.014 });
        bg.applyMatrix4(dummy.matrix);
        backGeos.push(bg);
      }

      const sw = Math.max(0.45, p.height * entry.aspect * 1.05);
      const sg = new THREE.PlaneGeometry(sw, sw * 0.68);
      sg.rotateX(-Math.PI / 2);
      sg.translate(seamless ? 0.14 : 0, 0.014, seamless ? 0.18 : 0);
      sg.applyMatrix4(dummy.matrix);
      shadowGeos.push(sg);
    }
  });

  const group = new THREE.Group();

  if (frontGeos.length > 0) {
    const frontMesh = new THREE.Mesh(
      mergeSimpleTexturedGeos(frontGeos),
      seamless ? getSeamlessAtlasMaterial(atlasKey) : getPopupAtlasMaterial(atlasKey)
    );
    frontMesh.castShadow = !seamless;
    frontMesh.receiveShadow = !seamless;
    frontMesh.renderOrder = seamless ? 3 : 0;
    group.add(frontMesh);
    for (const g of frontGeos) g.dispose();
  }

  if (backGeos.length > 0 && !seamless) {
    const backMesh = new THREE.Mesh(
      mergeSimpleTexturedGeos(backGeos),
      getPopupCardstockBackMaterial(atlasKey)
    );
    backMesh.castShadow = true;
    backMesh.receiveShadow = true;
    group.add(backMesh);
    for (const g of backGeos) g.dispose();
  }

  if (shadowGeos.length > 0) {
    const shMesh = new THREE.Mesh(mergeSimpleTexturedGeos(shadowGeos), getContactShadowMaterial());
    shMesh.renderOrder = 2;
    group.add(shMesh);
    for (const g of shadowGeos) g.dispose();
  }

  group.add(animRoot);

  return {
    group,
    placedIds,
    animate: (timeSec: number) => {
      for (const item of animNodes) {
        const bob = item.isFloat ? Math.sin(timeSec * 2.4 + item.phase) * 0.06 : Math.abs(Math.sin(timeSec * 3.1 + item.phase)) * 0.04;
        item.mesh.position.y = item.baseY + bob;
        const pivot = item.mesh.userData.cardPivot as THREE.Object3D | undefined;
        if (pivot) {
          pivot.rotation.z = Math.sin(timeSec * 2.2 + item.phase) * 0.055;
        }
      }
    },
  };
}
