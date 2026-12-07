import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RealmId } from '../types/thienThu.types';
import {
  buildCuppedPetalGeometry,
  createArchedTimberBridgeGroup,
  createBambooWaterwheelRig,
  createBotanicalFlowerGroup,
  createBotanicalLeafGroup,
  createFloatingCliffIslandGroup,
  createLushAutumnTreeGroup,
  createLushPeachBlossomTreeGroup,
  createSubmergedWatergrassCluster,
  mergeGeometryParts,
  type BotanicalFlowerSpeciesId,
  type BotanicalLeafSpeciesId,
} from './BotanicalAndCraftKit';
import { PondMapGenerator } from './PondMapGenerator';
import {
  createKoiFishMesh,
  createSmoothBoulderGeometry,
  getMottledStoneTexture,
} from './ProceduralMeshKit';
import {
  POPUP_WORLD_ATLAS_ENTRIES,
  POPUP_ATLAS_URLS,
} from './PopupAtlasManifest';
import {
  getSeamlessAtlasMaterial,
  getWaterV10MapMaskTexture,
  getWaterV10MapPlateTexture,
  setSeamlessNightTint,
} from './PopUpStandeeKit';
import {
  buildRealmWorldArtifactLayer,
  type RealmWorldArtifactLayer,
} from './RealmWorldArtifactKit';

function mergeUvColoredGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const prepared = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.color) {
      const cols = new Float32Array(g.attributes.position.count * 3).fill(1);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    }
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  return merged ?? prepared[0] ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
}

export interface BiomePhysicsStep {
  posX: number;
  posZ: number;
  posY: number;
  velY: number;
  boostEvent?: 'bridge-jump' | 'wind-boost' | 'cloud-bounce';
}

export interface BiomeAdapter {
  readonly realm: RealmId;
  readonly group: THREE.Group;
  getSurfaceHeight: (x: number, z: number) => number;
  getPlacedArtifactIds?: () => string[];
  setPlayerMotion?: (x: number, z: number, heading: number, speed: number) => void;
  registerSealShadow?: (x: number, z: number, radius: number) => void;
  stepPhysics: (
    x: number,
    y: number,
    z: number,
    velY: number,
    vx: number,
    vz: number,
    dt: number
  ) => BiomePhysicsStep;
  updateVisuals: (timeSec: number, nightFactor: number, healRatio: number) => void;
  dispose: () => void;
}

const NOISE_AND_CAUSTIC_GLSL = `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }
  float valNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float voronoiFilament(vec2 x, float t) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float m1 = 8.0;
    float m2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = hash22(n + g);
        o = 0.5 + 0.42 * sin(t + 6.2831 * o);
        vec2 r = g + o - f;
        float d = length(r);
        if (d < m1) {
          m2 = m1;
          m1 = d;
        } else if (d < m2) {
          m2 = d;
        }
      }
    }
    return pow(1.0 - smoothstep(0.015, 0.18, m2 - m1), 2.1);
  }
  float warpedCaustics(vec2 xz, float t) {
    vec2 sinCurl = vec2(
      sin(xz.y * 1.35 + t * 0.65) + cos(xz.x * 0.9 - t * 0.4),
      cos(xz.x * 1.25 - t * 0.55) + sin(xz.y * 0.85 + t * 0.45)
    ) * 0.22;
    vec2 warp = (vec2(
      valNoise(xz * 0.85 + vec2(t * 0.18, -t * 0.12)),
      valNoise(xz * 0.85 + vec2(-t * 0.14, t * 0.17) + 4.3)
    ) - 0.5) * 1.45 + sinCurl;
    vec2 p1 = xz * 0.68 + warp + vec2(t * 0.12, -t * 0.08);
    float c = cos(0.52);
    float s = sin(0.52);
    vec2 rot = mat2(c, -s, s, c) * (xz * 0.86 + warp * 0.95);
    float f1 = voronoiFilament(p1, t * 0.9);
    float f2 = voronoiFilament(rot - vec2(t * 0.09, t * 0.11), t * 1.08 + 1.9);
    return clamp(max(f1, f2 * 0.78), 0.0, 1.0);
  }
  float evalBoatHalfBeamGLSL(float zNorm) {
    float s = clamp(abs(zNorm), 0.0, 1.0);
    return 0.72 * pow(max(0.001, 1.0 - pow(s, 1.85)), 0.65);
  }
`;

const TRAIL_COUNT = 18;

/**
 * 1) Thủy Giới V10 — Thế Giới 2.5D Đa Lớp Đẹp Như Tranh Gemini (0% viền trắng · 0% 3D nhựa):
 *    - Lớp 0: Mặt hồ mở rộng vô tận chuyển sắc theo ngày/đêm
 *    - Lớp 1: Bản đồ tranh nền Gemini 2048×1152 + Mặt nạ 4 kênh (gợn sóng khúc xạ riêng vùng nước,
 *             nắng caustics vùng nông, bọt mép bờ, bóng & vệt rẽ nước thuyền, đèn cửa sổ rực ấm ban đêm)
 *    - Lớp 2: Cá Koi & cá nhỏ bơi uốn lượn trong làn nước trong
 *    - Lớp 3: 50 vật phẩm Thủy Giới đồng bộ tỉ lệ thực tế, tách nền sạch không viền giấy
 */
class WaterBiomeAdapter implements BiomeAdapter {
  public readonly realm: RealmId = 'water';
  public readonly group = new THREE.Group();

  private readonly trailArray: THREE.Vector4[] = [];
  private trailSampleTimer = 0;

  private backdropUniforms: {
    uTime: { value: number };
    uNight: { value: number };
    uHeal: { value: number };
    uMapPlate: { value: THREE.Texture };
    uMapMask: { value: THREE.Texture };
    uBoatPos: { value: THREE.Vector2 };
    uBoatHeading: { value: number };
    uTrail: { value: THREE.Vector4[] };
  };
  private surroundUniforms: {
    uTime: { value: number };
    uNight: { value: number };
  };
  private submergedKoiMat: THREE.MeshBasicMaterial | null = null;
  private submergedKois: Array<{
    mesh: THREE.Mesh;
    center: [number, number];
    rx: number;
    rz: number;
    speed: number;
    phase: number;
  }> = [];
  private worldArtifacts: RealmWorldArtifactLayer;

  private boatX = 0;
  private boatZ = 3.0;
  private boatHeading = Math.PI;
  private boatSpeed = 0;

  private static readonly ISLAND_COLLIDERS: Array<[number, number, number]> = [
    [-7.2, -5.2, 4.15], // Đảo Nhà Mẹ Tần & gờ đá (Tây-Bắc)
    [8.4, -6.0, 3.45],  // Đảo Lều Bến Tre (Đông-Bắc)
    [0.55, -5.8, 1.85], // Đảo Thạch Đăng Tâm Hỏa
  ];

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < TRAIL_COUNT; i += 1) {
      this.trailArray.push(new THREE.Vector4(0, 3.0, 0, 0));
    }

    const plateTex = getWaterV10MapPlateTexture();
    const maskTex = getWaterV10MapMaskTexture();

    this.surroundUniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
    };

    this.backdropUniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uHeal: { value: 0.25 },
      uMapPlate: { value: plateTex },
      uMapMask: { value: maskTex },
      uBoatPos: { value: new THREE.Vector2(0, 3.0) },
      uBoatHeading: { value: Math.PI },
      uTrail: { value: this.trailArray },
    };

    // Lớp 0: Mặt hồ mở rộng liền màu biên ngoài bản đồ
    const surroundGeo = new THREE.PlaneGeometry(76, 76);
    surroundGeo.rotateX(-Math.PI / 2);
    const surroundMat = new THREE.ShaderMaterial({
      uniforms: this.surroundUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        varying vec3 vWorldPos;
        ${NOISE_AND_CAUSTIC_GLSL}
        void main() {
          float g = valNoise(vWorldPos.xz * 0.45 + vec2(uTime * 0.08, -uTime * 0.06));
          vec3 dayEdge = mix(vec3(0.08, 0.56, 0.52), vec3(0.18, 0.72, 0.65), g * 0.65);
          vec3 nightEdge = mix(vec3(0.025, 0.11, 0.22), vec3(0.05, 0.18, 0.34), g * 0.5);
          vec3 col = mix(dayEdge, nightEdge, uNight * 0.88);
          float c = warpedCaustics(vWorldPos.xz * 0.85, uTime) * 0.08 * (1.0 - uNight * 0.5);
          col += vec3(0.65, 0.96, 0.92) * c;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const surroundMesh = new THREE.Mesh(surroundGeo, surroundMat);
    surroundMesh.position.y = -0.05;
    this.group.add(surroundMesh);

    // Lớp 1: Bản Đồ Tranh Nền Thủy Giới V10 (26.0 × 20.68 bù góc chiếu 45°)
    const mapGeo = new THREE.PlaneGeometry(26.0, 20.68);
    mapGeo.rotateX(-Math.PI / 2);
    const mapMat = new THREE.ShaderMaterial({
      uniforms: this.backdropUniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        uniform float uHeal;
        uniform sampler2D uMapPlate;
        uniform sampler2D uMapMask;
        uniform vec2 uBoatPos;
        uniform float uBoatHeading;
        uniform vec4 uTrail[${TRAIL_COUNT}];
        varying vec2 vUv;
        varying vec3 vWorldPos;
        ${NOISE_AND_CAUSTIC_GLSL}

        void main() {
          vec4 mask = texture2D(uMapMask, vUv);
          float waterMask = mask.r;
          float shoreMask = mask.g;
          float emissiveMask = mask.b;
          float depthMask = mask.a;

          // 1. Khúc xạ gợn sóng êm CHỈ trên mặt nước (mái nhà, đảo rêu, cầu đứng yên sắc nét 100%)
          vec2 waveUv = vec2(
            sin(vWorldPos.z * 1.45 + uTime * 1.65) + cos(vWorldPos.x * 0.92 - uTime * 1.15),
            cos(vWorldPos.x * 1.32 - uTime * 1.45) + sin(vWorldPos.z * 1.08 + uTime * 1.25)
          ) * 0.0014 * smoothstep(0.08, 0.65, waterMask);
          vec2 sampleUv = clamp(vUv + waveUv, vec2(0.002), vec2(0.998));
          vec3 plateCol = texture2D(uMapPlate, sampleUv).rgb;

          // 2. Tia nắng đáy nước chuyển động nhẹ ở vùng cạn
          float caust = warpedCaustics(vWorldPos.xz * 0.92, uTime);
          vec3 caustTint = mix(vec3(0.86, 1.0, 0.96), vec3(0.32, 0.85, 1.0), uNight);
          plateCol += caustTint * caust * waterMask * depthMask * mix(0.14, 0.10, uNight);

          // 3. Gợn sáng nhẹ ngay mép tiếp xúc nước–rêu (không tạo đường viền trắng bao quanh đảo!)
          float shoreNoise = valNoise(vWorldPos.xz * 2.6 + vec2(uTime * 0.22, -uTime * 0.18));
          float shoreFoam = pow(shoreMask, 2.4) * (0.35 + 0.65 * shoreNoise) * waterMask * 0.13;
          plateCol = mix(plateCol, mix(vec3(0.88, 1.0, 0.97), vec3(0.42, 0.86, 0.95), uNight), shoreFoam);

          // 4. Bóng mềm dưới đáy nước & vệt sóng mờ mượt chữ V sau đuôi thuyền
          float wEnable = smoothstep(0.22, 0.72, waterMask);
          vec2 shadowDelta = (vWorldPos.xz - (uBoatPos + vec2(0.26, 0.34))) / vec2(0.88, 0.74);
          float boatUnderShadow = exp(-dot(shadowDelta, shadowDelta) * 1.85) * wEnable;
          plateCol *= (1.0 - boatUnderShadow * mix(0.28, 0.18, uNight));

          float wakeGlow = 0.0;
          for (int i = 0; i < ${TRAIL_COUNT}; i++) {
            vec4 tp = uTrail[i];
            float d = length(vWorldPos.xz - tp.xy);
            float age = float(i) / float(${TRAIL_COUNT});
            float rWave = 0.14 + age * 0.62;
            float ring = exp(-pow((d - rWave) / 0.11, 2.0)) * tp.z * (1.0 - age);
            wakeGlow = max(wakeGlow, ring);
          }
          float wakeNoise = 0.55 + 0.45 * valNoise(vWorldPos.xz * 3.2 - vec2(uTime * 0.35, uTime * 0.28));
          float wakeAlpha = clamp(wakeGlow * wakeNoise * wEnable * 0.26, 0.0, 0.28);
          vec3 wakeCol = mix(vec3(0.88, 1.0, 0.98), vec3(0.45, 0.92, 1.0), uNight);
          plateCol = mix(plateCol, wakeCol, wakeAlpha);

          // 5. Ánh sáng Ngày -> Đêm lam ngọc dịu + Cửa sổ & đèn lồng tỏa ấm ban đêm
          vec3 nightGrade = plateCol * vec3(0.27, 0.43, 0.72) + vec3(0.01, 0.03, 0.06);
          vec3 col = mix(plateCol, nightGrade, uNight * 0.86);
          vec3 warmLantern = vec3(1.18, 0.72, 0.22) * emissiveMask * mix(0.08, 1.35, uNight);
          col += warmLantern;

          // Hòa mờ 5% mép ngoài vào Lớp 0 để hoàn toàn không thấy ranh ảnh
          float ex = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
          float ey = smoothstep(0.0, 0.055, vUv.y) * smoothstep(1.0, 0.945, vUv.y);
          gl_FragColor = vec4(col, ex * ey);
        }
      `,
    });
    const mapMesh = new THREE.Mesh(mapGeo, mapMat);
    mapMesh.position.y = 0.0;
    mapMesh.renderOrder = 1;
    this.group.add(mapMesh);

    // Lớp 2: Đàn cá Koi & cá nhỏ bơi uốn lượn dưới mặt nước trong
    const koiAtlasTex = getSeamlessAtlasMaterial('water').map;
    if (koiAtlasTex) {
      this.submergedKoiMat = new THREE.MeshBasicMaterial({
        map: koiAtlasTex,
        color: new THREE.Color('#9FEAE2'),
        transparent: true,
        opacity: 0.76,
        alphaTest: 0.04,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const koiConfigs: Array<{ id: string; center: [number, number]; rx: number; rz: number; speed: number; phase: number; size: number }> = [
        { id: 'w_19_koi_kohaku', center: [-2.2, 1.2], rx: 1.75, rz: 1.15, speed: 0.48, phase: 0.2, size: 0.62 },
        { id: 'w_20_koi_yamabuki', center: [2.4, -0.4], rx: 1.85, rz: 1.2, speed: -0.42, phase: 2.3, size: 0.62 },
        { id: 'w_19_koi_kohaku', center: [1.5, 5.6], rx: 1.4, rz: 0.95, speed: 0.54, phase: 4.1, size: 0.54 },
        { id: 'w_21_minnow_trio', center: [-3.3, 3.8], rx: 1.2, rz: 0.85, speed: 0.62, phase: 1.1, size: 0.58 },
      ];

      for (const cfg of koiConfigs) {
        const entry = POPUP_WORLD_ATLAS_ENTRIES[cfg.id];
        if (!entry) continue;
        const w = cfg.size * entry.aspect;
        const h = cfg.size;
        const geo = new THREE.PlaneGeometry(w, h);
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i += 1) {
          uv.setXY(
            i,
            THREE.MathUtils.lerp(entry.u0, entry.u1, uv.getX(i)),
            THREE.MathUtils.lerp(entry.v0, entry.v1, uv.getY(i))
          );
        }
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, this.submergedKoiMat);
        mesh.position.set(cfg.center[0], 0.018, cfg.center[1]);
        mesh.renderOrder = 2;
        this.group.add(mesh);
        this.submergedKois.push({
          mesh,
          center: cfg.center,
          rx: cfg.rx,
          rz: cfg.rz,
          speed: cfg.speed,
          phase: cfg.phase,
        });
      }
    }

    // Lớp 3: 50 Vật Phẩm Thủy Giới (40 món rải hài hòa quanh bờ, 10 kiến trúc đã tích hợp trên tranh nền)
    this.worldArtifacts = buildRealmWorldArtifactLayer('water', () => 0.02);
    this.group.add(this.worldArtifacts.group);

    void POPUP_ATLAS_URLS;
    scene.add(this.group);
  }

  public getPlacedArtifactIds(): string[] {
    return this.worldArtifacts.placedIds;
  }

  public registerSealShadow(_x: number, _z: number, _radius: number): void {
    // Bộ thủ V10 đã tích hợp bóng nước mềm trực tiếp quanh tượng
  }

  public getSurfaceHeight(): number {
    return 0.02;
  }

  public setPlayerMotion(x: number, z: number, heading: number, speed: number): void {
    this.boatX = x;
    this.boatZ = z;
    this.boatHeading = heading;
    this.boatSpeed = speed;
    this.backdropUniforms.uBoatPos.value.set(x, z);
    this.backdropUniforms.uBoatHeading.value = heading;
  }

  public stepPhysics(
    x: number,
    _y: number,
    z: number,
    _velY: number,
    vx: number,
    vz: number,
    dt: number
  ): BiomePhysicsStep {
    const inChannel = Math.abs(z) > 1.8 && Math.abs(x) < 7.5 ? 0.35 : 0;
    let nextX = THREE.MathUtils.clamp(x + (vx + inChannel) * dt, -9.8, 9.8);
    let nextZ = THREE.MathUtils.clamp(z + vz * dt, -7.8, 8.2);

    // Đẩy nhẹ thuyền không chạy đè lên 3 đảo nhà sàn & Thạch Đăng
    for (const [cx, cz, rad] of WaterBiomeAdapter.ISLAND_COLLIDERS) {
      const dx = nextX - cx;
      const dz = nextZ - cz;
      const dist = Math.hypot(dx, dz);
      if (dist < rad && dist > 0.001) {
        nextX = cx + (dx / dist) * rad;
        nextZ = cz + (dz / dist) * rad;
      }
    }

    this.trailSampleTimer += dt;
    if (this.trailSampleTimer >= 0.09) {
      this.trailSampleTimer = 0;
      for (let i = TRAIL_COUNT - 1; i > 0; i -= 1) {
        this.trailArray[i].copy(this.trailArray[i - 1]);
      }
      const tailX = nextX - Math.sin(this.boatHeading) * 0.98;
      const tailZ = nextZ - Math.cos(this.boatHeading) * 0.98;
      const energy = this.boatSpeed > 0.25 ? Math.min(0.85, this.boatSpeed * 0.18) : 0.0;
      this.trailArray[0].set(tailX, tailZ, energy, 1);
    }

    return { posX: nextX, posZ: nextZ, posY: 0.02, velY: 0 };
  }

  public updateVisuals(timeSec: number, nightFactor: number, healRatio: number): void {
    this.surroundUniforms.uTime.value = timeSec;
    this.surroundUniforms.uNight.value = nightFactor;
    this.backdropUniforms.uTime.value = timeSec;
    this.backdropUniforms.uNight.value = nightFactor;
    this.backdropUniforms.uHeal.value = healRatio;

    setSeamlessNightTint(nightFactor);
    if (this.submergedKoiMat) {
      this.submergedKoiMat.color
        .set('#9FEAE2')
        .lerp(new THREE.Color('#4A8AA8'), nightFactor * 0.85);
    }

    for (const k of this.submergedKois) {
      const ang = timeSec * k.speed + k.phase;
      const nx = k.center[0] + Math.cos(ang) * k.rx;
      const nz = k.center[1] + Math.sin(ang) * k.rz;
      const dx = -Math.sin(ang) * k.speed * k.rx;
      const dz = Math.cos(ang) * k.speed * k.rz;
      k.mesh.position.set(nx, 0.018, nz);
      k.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI * 0.35;
    }

    this.worldArtifacts.animate(timeSec);
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
      }
    });
    this.group.removeFromParent();
  }
}

/**
 * 2) Lục Giới V5 — Thung Lũng Ngọc Khê & Ruộng Bậc Thang Thu Vàng:
 *    - Địa hình 50×50 hữu cơ liên tục (suối chữ S quanh đảo trung tâm, 4 bậc ruộng vòng cung, đường làng đá cuội)
 *    - Mặt suối ngọc trong suốt + cá Koi + Guồng Nước Tre + 2 Cầu Gỗ Vòm
 *    - Rừng Ngân Hạnh vàng · Hồng Phong đỏ · Tùng xanh thẫm + 48 bông lúa chín đung đưa
 */
class LandBiomeAdapter implements BiomeAdapter {
  public readonly realm: RealmId = 'land';
  public readonly group = new THREE.Group();

  private readonly pondMap = new PondMapGenerator(256, 50);
  private boulderMeshes: THREE.Mesh[] = [];
  private riceMesh: THREE.InstancedMesh;
  private riceAnchors: Array<{ x: number; y: number; z: number; phase: number; sc: number }> = [];
  private kois: Array<{ root: THREE.Group; tail: THREE.Mesh; phase: number; zSpan: number; speed: number }> = [];
  private terrainUniforms: {
    uTime: { value: number };
    uNight: { value: number };
    uPondMap: { value: THREE.DataTexture };
  };
  private waterwheel: ReturnType<typeof createBambooWaterwheelRig>;
  private worldArtifacts: RealmWorldArtifactLayer;
  private jumpCooldown = 0;

  public static streamCenterX(z: number): number {
    return 1.65 + (z - 0.5) * 0.34 + Math.sin(z * 0.42) * 0.85;
  }

  private static bridgeCenter(): { x: number; z: number; ry: number } {
    const bz = 1.55;
    return { x: LandBiomeAdapter.streamCenterX(bz), z: bz, ry: -0.34 };
  }

  private static bridgeArcLift(x: number, z: number): number {
    const b = LandBiomeAdapter.bridgeCenter();
    const dx = x - b.x;
    const dz = z - b.z;
    const c = Math.cos(b.ry);
    const s = Math.sin(b.ry);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lz) < 1.0 && Math.abs(lx) < 2.45) {
      const t = lx / 2.45;
      return Math.max(0.1, 0.44 * (1 - t * t));
    }
    return -99;
  }

  private static roadDistance(x: number, z: number): number {
    const distSeg = (ax: number, az: number, bx: number, bz: number): number => {
      const pax = x - ax;
      const paz = z - az;
      const bax = bx - ax;
      const baz = bz - az;
      const h = Math.max(0, Math.min(1, (pax * bax + paz * baz) / Math.max(0.0001, bax * bax + baz * baz)));
      return Math.hypot(pax - bax * h, paz - baz * h);
    };
    const br = LandBiomeAdapter.bridgeCenter();
    const d1 = distSeg(0, 4.5, -0.4, 1.4);
    const d2 = distSeg(-0.4, 1.4, -4.4, -0.5);
    const d3 = distSeg(-0.4, 1.4, 0.26, 0.75);
    const d4 = distSeg(4.78, 2.35, 4.7, -1.6);
    const dPlaza = Math.max(0, Math.hypot(x, z - 4.4) - 1.15);
    return Math.min(d1, d2, d3, d4, dPlaza);
    void br;
  }

  private static evalTerrainHeight(x: number, z: number): number {
    const cx = LandBiomeAdapter.streamCenterX(z);
    const dStream = Math.abs(x - cx);
    // Bán đảo Đèn Tâm Hỏa nằm êm bên bờ Tây suối chéo
    const centerIsland = Math.exp(-((x + 0.25) ** 2 + (z + 0.15) ** 2) / 5.2) * 0.42;
    // Khắc lòng suối Ngọc uốn chéo sâu -0.78m
    const streamTrough = Math.exp(-(dStream * dStream) / 2.8) * -0.82;

    // 4 tầng Ruộng Bậc Thang cong có bờ đất sét bo tròn nổi gờ
    const hillDist = Math.max(0, dStream - 2.35 + Math.sin(z * 0.34 + x * 0.2) * 0.36);
    const terraceU = Math.min(3.8, hillDist * 0.44);
    const fl = Math.floor(terraceU);
    const fr = terraceU - fl;
    const smoothStepT = THREE.MathUtils.smoothstep(fr, 0.66, 0.98);
    const padL = Math.exp(-((x + 5.4) ** 2 + (z + 1.6) ** 2) / 5.6);
    const padR = Math.exp(-((x - 5.4) ** 2 + (z + 2.6) ** 2) / 5.6);
    const padMax = Math.max(padL, padR);
    const dRoad = LandBiomeAdapter.roadDistance(x, z);
    const roadSuppress = Math.exp(-(dRoad * dRoad) / 0.85);
    const lipMask = hillDist > 0.12 ? Math.max(0, 1 - padMax - roadSuppress * 0.95) : 0;
    const bundLip = Math.exp(-Math.pow((fr - 0.82) / 0.12, 2)) * 0.14 * lipMask;
    const streamBank =
      Math.exp(-Math.pow((dStream - 1.98) / 0.34, 2)) *
      0.13 *
      Math.max(0, 1 - roadSuppress);
    const terraceH = (fl + smoothStepT) * 0.28 + bundLip + streamBank;

    let y = 0.06 + terraceH + streamTrough + centerIsland;
    y = THREE.MathUtils.lerp(y, 0.34, padMax * 0.94);
    y = THREE.MathUtils.lerp(y, 0.16, roadSuppress * 0.52 * (dStream > 1.85 ? 1 : 0));
    return y;
  }

  constructor(scene: THREE.Scene) {
    this.pondMap.bakeWaterLagoon((x, z) => LandBiomeAdapter.evalTerrainHeight(x, z));

    this.terrainUniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uPondMap: { value: this.pondMap.texture },
    };

    // 1. Lưới địa hình Thung Lũng & Ruộng Bậc Thang liên tục 50×50 (112×112)
    const terrainGeo = new THREE.PlaneGeometry(50, 50, 112, 112);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    for (let i = 0; i < tPos.count; i += 1) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      tPos.setY(i, LandBiomeAdapter.evalTerrainHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.ShaderMaterial({
      uniforms: this.terrainUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        uniform sampler2D uPondMap;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        ${NOISE_AND_CAUSTIC_GLSL}

        float distToSeg(vec2 p, vec2 a, vec2 b) {
          vec2 pa = p - a;
          vec2 ba = b - a;
          float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
          return length(pa - ba * h);
        }

        void main() {
          vec2 mapUv = vWorldPos.xz / 50.0 + 0.5;
          vec4 pm = texture2D(uPondMap, clamp(mapUv, 0.0, 1.0));
          float y = vWorldPos.y;
          float grain = valNoise(vWorldPos.xz * 2.4);

          float cx = 1.65 + (vWorldPos.z - 0.5) * 0.34 + sin(vWorldPos.z * 0.42) * 0.85;
          float dStream = abs(vWorldPos.x - cx);
          float hillDist = max(0.0, dStream - 2.35 + sin(vWorldPos.z * 0.34 + vWorldPos.x * 0.2) * 0.36);
          float terraceU = min(3.8, hillDist * 0.44);
          float fr = fract(terraceU);
          float isBundLip = step(0.12, hillDist) * smoothstep(0.62, 0.84, fr) * (1.0 - smoothstep(0.92, 0.99, fr));

          float slope = clamp(1.0 - vNormalW.y, 0.0, 1.0);
          float bankMask = smoothstep(0.08, 0.28, slope);

          // V9: Tông cỏ rêu đất sét dịu ấm (bớt bệch chanh, tăng tương phản thảm lúa)
          vec3 deepStreamBed = mix(vec3(0.06, 0.28, 0.24), vec3(0.03, 0.14, 0.18), grain);
          vec3 creekSand = mix(vec3(0.84, 0.78, 0.64), vec3(0.92, 0.86, 0.72), grain);
          vec3 clayMeadow = mix(vec3(0.18, 0.34, 0.11), vec3(0.25, 0.42, 0.14), grain);
          vec3 harvestSoil = mix(vec3(0.55, 0.38, 0.12), vec3(0.64, 0.46, 0.16), grain);
          vec3 clayBundCol = mix(vec3(0.70, 0.46, 0.20), vec3(0.78, 0.54, 0.26), grain);
          vec3 riserClayCol = mix(vec3(0.46, 0.28, 0.11), vec3(0.54, 0.34, 0.15), grain);

          float terraceSoilMask = smoothstep(0.50, 1.35, hillDist) * smoothstep(0.32, 0.76, y);
          vec3 groundCol = mix(clayMeadow, harvestSoil, terraceSoilMask * 0.76);
          groundCol = mix(groundCol, clayBundCol, isBundLip * 0.94);
          groundCol = mix(groundCol, riserClayCol, bankMask * 0.85);

          float streamBlend = smoothstep(-0.34, 0.12, y);
          vec3 wetBed = mix(deepStreamBed, creekSand, smoothstep(-0.58, -0.04, y));
          vec3 col = mix(wetBed, groundCol, streamBlend);

          // Đường làng lát đá cuội hình chữ Y nối Quảng trường Nam -> Đèn Trung Tâm -> Cổng Nhà Mẹ Con & Cầu Chính -> Hiên Cụ Cẩn
          vec2 pXZ = vWorldPos.xz;
          float d1 = distToSeg(pXZ, vec2(0.0, 4.5), vec2(-0.4, 1.4));
          float d2 = distToSeg(pXZ, vec2(-0.4, 1.4), vec2(-4.4, -0.5));
          float d3 = distToSeg(pXZ, vec2(-0.4, 1.4), vec2(0.26, 0.75));
          float d4 = distToSeg(pXZ, vec2(4.78, 2.35), vec2(4.7, -1.6));
          float dPlaza = max(0.0, length(pXZ - vec2(0.0, 4.4)) - 0.95);
          float dRoad = min(min(d1, d2), min(min(d3, d4), dPlaza));
          float roadMask = exp(-(dRoad * dRoad) / 0.52) * smoothstep(-0.02, 0.12, y);
          float cobbleCell = voronoiFilament(vWorldPos.xz * 2.5, 0.0);
          vec3 cobbleCol = mix(vec3(0.84, 0.78, 0.65), vec3(0.65, 0.58, 0.47), cobbleCell * 0.48);
          col = mix(col, cobbleCol, roadMask * 0.88);

          float sunDot = clamp(dot(vNormalW, normalize(vec3(-0.62, 0.72, 0.50))), 0.34, 1.0);
          col *= mix(0.76, 1.14, sunDot);
          float outerDark = smoothstep(10.0, 18.0, length(vWorldPos.xz * vec2(0.88, 1.05)));
          col = mix(col, vec3(0.20, 0.32, 0.14), outerDark * 0.46);

          col *= (1.0 - pm.b * 0.26) * (1.0 - pm.a * 0.32);
          col = mix(col, col * vec3(0.48, 0.55, 0.82), uNight * 0.62);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // 2. Mặt nước Suối Ngọc trong suốt gợn sóng tại y = -0.05
    const waterGeo = new THREE.PlaneGeometry(50, 50, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.terrainUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 p = position;
          p.y += sin(p.z * 0.8 - uTime * 2.2 + p.x * 0.5) * 0.012;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNight;
        uniform sampler2D uPondMap;
        varying vec3 vWorldPos;
        ${NOISE_AND_CAUSTIC_GLSL}
        void main() {
          vec2 mapUv = vWorldPos.xz / 50.0 + 0.5;
          vec4 pm = texture2D(uPondMap, clamp(mapUv, 0.0, 1.0));
          float floorY = pm.r * 3.2 - 2.2;
          if (floorY > -0.01) discard;

          float depth = max(0.02, -floorY - 0.02);
          vec3 shallowCol = mix(vec3(0.32, 0.78, 0.66), vec3(0.08, 0.28, 0.38), uNight);
          vec3 deepCol = mix(vec3(0.04, 0.38, 0.34), vec3(0.03, 0.14, 0.26), uNight);
          vec3 col = mix(shallowCol, deepCol, smoothstep(0.08, 0.65, depth));

          // Gợn sóng chảy dịu tự nhiên không đa giác sắc cạnh
          float ripple = sin(vWorldPos.z * 2.8 - uTime * 2.6 + valNoise(vWorldPos.xz * 1.4) * 3.8) * 0.5 + 0.5;
          float shimmer = pow(ripple, 2.8) * valNoise(vWorldPos.xz * 1.8 + vec2(0.0, -uTime * 0.4));
          col += mix(vec3(0.75, 0.98, 0.92), vec3(0.36, 0.84, 1.0), uNight) * shimmer * 0.16;

          float foam = smoothstep(0.38, 0.78, pm.g + (valNoise(vWorldPos.xz * 3.0 - uTime * 0.4) - 0.5) * 0.22);
          col = mix(col, vec3(0.95, 1.0, 0.98), foam * 0.55);
          float alpha = clamp(mix(0.28, 0.82, 1.0 - exp(-depth * 1.8)) + foam * 0.45, 0.25, 0.92);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const streamWater = new THREE.Mesh(waterGeo, waterMat);
    streamWater.position.y = -0.05;
    streamWater.renderOrder = 4;
    this.group.add(streamWater);

    // 3. V9: 1 Cây Cầu Vòm Gỗ Lớn duy nhất ở trung cảnh bắc vuông góc dòng suối chéo (không cắt xén, không đâm xe!)
    const mainBridge = LandBiomeAdapter.bridgeCenter();
    const bridge = createArchedTimberBridgeGroup(4.8, 1.85);
    bridge.position.set(mainBridge.x, 0.05, mainBridge.z);
    bridge.rotation.y = mainBridge.ry;
    this.group.add(bridge);

    // 4. Guồng Nước Tre đặt ngay mép suối thượng lưu
    const wheelX = LandBiomeAdapter.streamCenterX(-4.6) - 1.35;
    this.waterwheel = createBambooWaterwheelRig();
    this.waterwheel.root.position.set(wheelX, -0.34, -4.6);
    this.waterwheel.root.rotation.y = Math.PI / 2 - 0.22;
    this.group.add(this.waterwheel.root);
    this.pondMap.registerRockAndFoam(wheelX, -4.6, 1.15, 0.85);

    // 5. Cá Koi bơi dọc suối ngọc chéo
    for (const [col, zSpan, speed, phase] of [
      ['#F97316', 4.6, 0.48, 0.2],
      ['#FB7185', 5.2, -0.42, 2.3],
      ['#FACC15', 3.8, 0.54, 4.1],
    ] as const) {
      const koi = createKoiFishMesh(col);
      this.kois.push({ ...koi, phase, zSpan, speed });
      this.group.add(koi.root);
    }

    // 6. Cụm Đá cuội rêu Mẹ–Con bất đối xứng bên bờ suối chéo
    const mossyMat = new THREE.MeshStandardMaterial({
      map: getMottledStoneTexture(),
      vertexColors: true,
      roughness: 0.72,
    });
    const landBankBoulders: THREE.BufferGeometry[] = [];
    for (const [rx, rz, rad, seed] of [
      [-1.05, -0.65, 0.72, 2.2],
      [0.95, 0.55, 0.62, 3.7],
      [-3.5, 4.9, 0.85, 4.9],
      [3.9, -4.6, 0.82, 6.1],
      [-7.8, 3.2, 0.96, 7.2],
      [7.6, 3.8, 0.92, 8.4],
    ] as const) {
      const gy = LandBiomeAdapter.evalTerrainHeight(rx, rz);
      const geo = createSmoothBoulderGeometry(rad, 0.42, seed, true);
      geo.translate(rx, gy - 0.08, rz);
      landBankBoulders.push(geo);
      this.pondMap.registerRockAndFoam(rx, rz, rad * 0.9, 0.75);
    }
    const mergedLandRocks = new THREE.Mesh(mergeUvColoredGeometries(landBankBoulders), mossyMat);
    mergedLandRocks.receiveShadow = true;
    mergedLandRocks.castShadow = true;
    this.group.add(mergedLandRocks);
    for (const gp of landBankBoulders) gp.dispose();

    const boulderGeo = createSmoothBoulderGeometry(0.42, 0.82, 8.2, true);
    for (let i = 0; i < 2; i += 1) {
      const b = new THREE.Mesh(boulderGeo, mossyMat);
      b.position.set(i === 0 ? -5.8 : 5.9, 0.55, 5.8);
      b.castShadow = true;
      this.boulderMeshes.push(b);
      this.group.add(b);
    }

    // 7. Cây Thu khung góc (gọn 5 cây bất đối xứng quanh rìa map, kết hợp cây 2.5D trong 6 cụm)
    const treeSpecs: Array<[number, number, 'ginkgo' | 'maple' | 'pine', number, number]> = [
      [-8.3, -4.8, 'ginkgo', 11, 1.28],
      [8.2, -4.8, 'maple', 23, 1.28],
      [-8.6, 4.9, 'maple', 37, 1.22],
      [8.4, 5.2, 'ginkgo', 61, 1.24],
      [-3.9, -5.6, 'maple', 85, 1.12],
    ];
    for (const [tx, tz, variant, seed, sc] of treeSpecs) {
      const ty = LandBiomeAdapter.evalTerrainHeight(tx, tz);
      const tree = createLushAutumnTreeGroup(variant, seed, sc);
      tree.position.set(tx, ty - 0.04, tz);
      this.group.add(tree);
      this.pondMap.registerPadShadow(tx, tz, 1.05);

      const mum = createBotanicalFlowerGroup('hoang-cuc-thu', seed + 3, { scale: 1.02 });
      const fx = tx + (tx < 0 ? 0.95 : -0.95);
      const fz = tz + 0.72;
      mum.position.set(fx, LandBiomeAdapter.evalTerrainHeight(fx, fz), fz);
      this.group.add(mum);
    }

    // 8. V9: 420 Khóm Lúa Chín Vàng Dày Đặc (10 bông nở rộng/khóm) phủ kín lòng các bậc ruộng vòng cung (1 InstancedMesh = 1 draw call!)
    const stalkParts: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 10; s += 1) {
      const a = (s / 10) * Math.PI * 2 + 0.25;
      const distR = s < 5 ? 0.08 : 0.16;
      const blade = new THREE.CylinderGeometry(0.015, 0.028, 0.46, 4);
      blade.translate(0, 0.23, 0);
      blade.rotateZ(0.28);
      blade.rotateY(a);
      blade.translate(Math.cos(a) * distR * 0.35, 0, Math.sin(a) * distR * 0.35);
      const ear = new THREE.SphereGeometry(0.052, 6, 5);
      ear.scale(0.75, 2.05, 0.75);
      ear.rotateZ(0.46);
      ear.rotateY(a);
      ear.translate(
        Math.cos(a) * distR * 0.35 - Math.sin(a + Math.PI / 2) * 0.1,
        0.41,
        Math.sin(a) * distR * 0.35 + Math.cos(a + Math.PI / 2) * 0.1
      );
      stalkParts.push(blade, ear);
    }
    const stalkGeo = mergeGeometryParts(stalkParts);
    const stalkMat = new THREE.MeshStandardMaterial({
      color: '#ECA824',
      emissive: '#92400E',
      emissiveIntensity: 0.12,
      roughness: 0.58,
    });
    const riceCandidates: Array<{ x: number; y: number; z: number; phase: number; sc: number }> = [];
    for (const side of [-1, 1] as const) {
      for (let gx = 0; gx < 15; gx += 1) {
        for (let gz = 0; gz < 28; gz += 1) {
          const baseOff = 2.55 + gx * 0.4;
          const rz = -5.6 + gz * 0.48 + Math.cos(gx * 1.7 + gz) * 0.07;
          const cx = LandBiomeAdapter.streamCenterX(rz);
          const rx = cx + side * baseOff + Math.sin(gx * 2.1 + gz * 1.4) * 0.07;
          if (Math.abs(rx) > 9.4 || Math.abs(rz) > 7.4) continue;
          const nearHomeL = Math.hypot(rx + 5.4, rz + 1.6) < 2.2;
          const nearHomeR = Math.hypot(rx - 5.4, rz + 2.6) < 2.2;
          const nearLamp = Math.hypot(rx, rz) < 1.6;
          const onRoad = LandBiomeAdapter.roadDistance(rx, rz) < 0.98;
          const dStream = Math.abs(rx - cx);
          const hillDist = Math.max(0, dStream - 2.35 + Math.sin(rz * 0.34 + rx * 0.2) * 0.36);
          const fr = (hillDist * 0.44) % 1;
          if (nearHomeL || nearHomeR || nearLamp || onRoad || dStream < 2.5 || fr > 0.78) continue;
          const ry = LandBiomeAdapter.evalTerrainHeight(rx, rz);
          riceCandidates.push({
            x: rx,
            y: ry,
            z: rz,
            phase: (gx * 7 + gz) * 0.37,
            sc: 1.18 + ((gx + gz) % 3) * 0.16,
          });
        }
      }
    }
    this.riceAnchors = riceCandidates.slice(0, 580);
    this.riceMesh = new THREE.InstancedMesh(stalkGeo, stalkMat, Math.max(1, this.riceAnchors.length));
    this.group.add(this.riceMesh);

    // 9. Rặng Trúc Xanh góc làng (36 cây trên 1 InstancedMesh) + Sỏi cuội ven suối (1 InstancedMesh)
    const landBambooParts: THREE.BufferGeometry[] = [];
    const lCane = new THREE.CylinderGeometry(0.042, 0.052, 1.72, 7);
    lCane.translate(0, 0.86, 0);
    landBambooParts.push(lCane);
    for (const [lx, ly, ry] of [
      [0.14, 1.32, 0.4],
      [-0.14, 1.48, 2.2],
      [0.12, 1.62, -0.9],
    ]) {
      const lf = new THREE.ConeGeometry(0.075, 0.34, 4);
      lf.scale(0.35, 1, 0.85);
      lf.rotateZ(-0.95);
      lf.rotateY(ry);
      lf.translate(lx, ly, 0);
      landBambooParts.push(lf);
    }
    const landBambooMesh = new THREE.InstancedMesh(
      mergeGeometryParts(landBambooParts),
      new THREE.MeshStandardMaterial({ color: '#4B8E2E', roughness: 0.52 }),
      36
    );
    const bDummy = new THREE.Object3D();
    for (let i = 0; i < 36; i += 1) {
      const corner = i < 18 ? 1 : -1;
      const k = i % 18;
      const bx = corner * (7.2 + (k % 3) * 0.65);
      const bz = corner > 0 ? -5.8 + Math.floor(k / 3) * 0.55 : 2.8 + Math.floor(k / 3) * 0.55;
      bDummy.position.set(bx, LandBiomeAdapter.evalTerrainHeight(bx, bz) - 0.06, bz);
      bDummy.rotation.set((k % 3 - 1) * 0.04, k * 1.1, (k % 2 - 0.5) * 0.06);
      bDummy.scale.setScalar(0.95 + (k % 3) * 0.14);
      bDummy.updateMatrix();
      landBambooMesh.setMatrixAt(i, bDummy.matrix);
    }
    landBambooMesh.instanceMatrix.needsUpdate = true;
    this.group.add(landBambooMesh);

    const streamPebbleGeo = new THREE.SphereGeometry(0.16, 12, 8);
    const streamPebbleMesh = new THREE.InstancedMesh(
      streamPebbleGeo,
      new THREE.MeshStandardMaterial({ color: '#D6D1C4', roughness: 0.7 }),
      24
    );
    for (let p = 0; p < 24; p += 1) {
      const pz = -6.5 + (p / 24) * 13.0;
      const side = p % 2 === 0 ? -1 : 1;
      const px = LandBiomeAdapter.streamCenterX(pz) + side * (1.15 + (p % 3) * 0.28);
      bDummy.position.set(px, -0.22, pz);
      bDummy.rotation.set(0, p * 0.8, 0);
      bDummy.scale.set(1.25, 0.62, 1.0);
      bDummy.updateMatrix();
      streamPebbleMesh.setMatrixAt(p, bDummy.matrix);
    }
    streamPebbleMesh.instanceMatrix.needsUpdate = true;
    this.group.add(streamPebbleMesh);

    // 10. Lớp 50 Vật Phẩm Lục Giới đa dạng bám đúng cao độ ruộng bậc thang
    this.worldArtifacts = buildRealmWorldArtifactLayer('land', (x, z) =>
      LandBiomeAdapter.evalTerrainHeight(x, z)
    );
    this.group.add(this.worldArtifacts.group);

    // Đăng ký bóng mềm vừa khít nền thềm gỗ hai ngôi nhà (khớp vị trí mới)
    this.pondMap.registerPadShadow(-5.4, -1.6, 1.15, 0, 0);
    this.pondMap.registerPadShadow(5.4, -2.6, 1.15, 0, 0);
    this.pondMap.commit();
    scene.add(this.group);
  }

  public getPlacedArtifactIds(): string[] {
    return this.worldArtifacts.placedIds;
  }

  public registerSealShadow(x: number, z: number, radius: number): void {
    this.pondMap.registerPadShadow(x, z, radius);
    this.pondMap.commit();
  }

  public getSurfaceHeight(x: number, z: number): number {
    const bLift = LandBiomeAdapter.bridgeArcLift(x, z);
    if (bLift > -10) return bLift;
    return LandBiomeAdapter.evalTerrainHeight(x, z);
  }

  public stepPhysics(
    x: number,
    y: number,
    z: number,
    velY: number,
    vx: number,
    vz: number,
    dt: number
  ): BiomePhysicsStep {
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    const nextX = THREE.MathUtils.clamp(x + vx * dt, -9.0, 9.0);
    const nextZ = THREE.MathUtils.clamp(z + vz * dt, -8.2, 8.2);
    let nextVelY = velY;
    let boostEvent: BiomePhysicsStep['boostEvent'];

    const onBridgeLift = LandBiomeAdapter.bridgeArcLift(nextX, nextZ);
    if (onBridgeLift > 0.36 && this.jumpCooldown <= 0 && y <= 0.52 && Math.hypot(vx, vz) > 1.8) {
      nextVelY = 7.4;
      this.jumpCooldown = 0.85;
      boostEvent = 'bridge-jump';
    }

    const groundY = this.getSurfaceHeight(nextX, nextZ);
    nextVelY -= 24.0 * dt;
    let nextY = y + nextVelY * dt;
    if (nextY <= groundY) {
      nextY = groundY;
      nextVelY = 0;
    }

    let safeX = nextX;
    if (nextY < -0.22 && onBridgeLift < -10) {
      const cx = LandBiomeAdapter.streamCenterX(nextZ);
      safeX = nextX < cx ? cx - 2.1 : cx + 2.1;
      nextY = LandBiomeAdapter.evalTerrainHeight(safeX, nextZ) + 0.12;
      nextVelY = 2.6;
    }

    return { posX: safeX, posZ: nextZ, posY: nextY, velY: nextVelY, boostEvent };
  }

  public updateVisuals(timeSec: number, nightFactor: number): void {
    this.terrainUniforms.uTime.value = timeSec;
    this.terrainUniforms.uNight.value = nightFactor;
    this.waterwheel.animate(timeSec);

    // Bông lúa chín đung đưa dịu nhẹ
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.riceAnchors.length; i += 1) {
      const a = this.riceAnchors[i];
      dummy.position.set(a.x, a.y - 0.02, a.z);
      dummy.rotation.set(Math.sin(timeSec * 2.2 + a.phase) * 0.16, a.phase, Math.cos(timeSec * 1.9 + a.phase) * 0.12);
      dummy.scale.setScalar(a.sc);
      dummy.updateMatrix();
      this.riceMesh.setMatrixAt(i, dummy.matrix);
    }
    this.riceMesh.instanceMatrix.needsUpdate = true;

    // Cá Koi lượn quanh dòng suối chữ S
    for (const k of this.kois) {
      const z = Math.sin(timeSec * k.speed + k.phase) * k.zSpan;
      const cx = LandBiomeAdapter.streamCenterX(z) + Math.cos(timeSec * 0.9 + k.phase) * 0.35;
      const dz = Math.cos(timeSec * k.speed + k.phase) * k.zSpan * k.speed;
      k.root.position.set(cx, -0.24, z);
      k.root.rotation.y = dz >= 0 ? 0 : Math.PI;
      k.tail.rotation.y = Math.sin(timeSec * 10 + k.phase) * 0.35;
    }

    this.boulderMeshes.forEach((b, idx) => {
      const dir = idx === 0 ? -1 : 1;
      const bx = dir * (4.1 + Math.sin(timeSec * 0.85 + idx) * 2.1);
      const bz = 5.4 + Math.cos(timeSec * 0.6 + idx) * 1.3;
      b.position.set(bx, LandBiomeAdapter.evalTerrainHeight(bx, bz) + 0.34, bz);
      b.rotation.z -= dir * 0.04;
    });
    this.worldArtifacts.animate(timeSec);
  }

  public dispose(): void {
    this.pondMap.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
      }
    });
    this.group.removeFromParent();
  }
}

/**
 * 3) Thiên Giới V5 — Vân Hải Ngân Hà & Quần Đảo Núi Đá Khuê Văn:
 *    - Nền đêm Ngân Hà + Sao kim cương sâu thẫm (XÓA SẠCH vân bể bơi!)
 *    - Biển mây 3D bồng bềnh phân tầng + 24 cụm mây trôi
 *    - 5 Đảo Núi Đá Treo viền cẩm thạch + Đào Tiên nở rộ + Vân Tùng + 2 Dải Lụa Gió mảnh + 18 Đèn Trời Thiên Đăng
 */
class SkyBiomeAdapter implements BiomeAdapter {
  public readonly realm: RealmId = 'sky';
  public readonly group = new THREE.Group();
  private windTubes: { center: THREE.Vector3; boostDir: [number, number] }[] = [];
  private petalsMesh: THREE.InstancedMesh;
  private cloudsMesh: THREE.InstancedMesh;
  private lanternBodyMesh: THREE.InstancedMesh;
  private petalPositions: { x: number; y: number; z: number; phase: number }[] = [];
  private cloudAnchors: Array<{ x: number; y: number; z: number; sx: number; sy: number; phase: number }> = [];
  private lanternAnchors: Array<{ x: number; y: number; z: number; phase: number }> = [];
  private cosmosUniforms: {
    uTime: { value: number };
    uHeal: { value: number };
    uCranePos: { value: THREE.Vector2 };
  };
  private worldArtifacts: RealmWorldArtifactLayer;
  private windCooldown = 0;

  private static readonly SKY_ISLANDS: Array<[number, number, number, number, number, number]> = [
    [4.05, -1.45, 3.05, 3.1, 1.4, 0.46], // Đảo Chủ Khuê Văn Đài (lọt trọn dưới HUD, cao nhất)
    [-5.4, -0.8, 2.55, 2.6, 3.6, 0.18],  // Đảo Đình Trà Đào Tiên
    [0.0, 0.2, 1.95, 2.1, 2.5, 0.0],     // Đảo Đèn Tâm Hỏa Trung Tâm
    [5.4, 2.8, 1.85, 2.0, 5.1, -0.15],   // Đảo Vườn Đá Đông-Nam
    [0.0, 4.8, 2.6, 2.3, 6.8, -0.22],    // Đảo Bãi Đáp Bạch Hạc (rộng thoáng!)
  ];

  private static evalIslandHeight(x: number, z: number): number {
    for (const [ix, iz, rad, , , iy] of SkyBiomeAdapter.SKY_ISLANDS) {
      if (Math.hypot(x - ix, z - iz) <= rad * 0.96) {
        return iy;
      }
    }
    return -0.08;
  }

  constructor(scene: THREE.Scene) {
    this.cosmosUniforms = {
      uTime: { value: 0 },
      uHeal: { value: 0.25 },
      uCranePos: { value: new THREE.Vector2(0, 5.0) },
    };

    // 1. Bầu Trời Đêm Dải Ngân Hà & Sao Kim Cương Sâu Thẫm (tại y = -3.2)
    const galaxyGeo = new THREE.PlaneGeometry(66, 66);
    galaxyGeo.rotateX(-Math.PI / 2);
    const galaxyMat = new THREE.ShaderMaterial({
      uniforms: this.cosmosUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uHeal;
        varying vec3 vWorldPos;
        ${NOISE_AND_CAUSTIC_GLSL}
        void main() {
          vec2 p = vWorldPos.xz;
          vec3 nightSky = vec3(0.06, 0.20, 0.33);
          vec3 nebulaBlue = vec3(0.14, 0.38, 0.49);
          float bandCoord = (p.x * 0.65 + p.y * 0.76) * 0.14;
          float fbm = valNoise(p * 0.18) * 0.6 + valNoise(p * 0.42) * 0.4;
          float milkyWay = exp(-pow(bandCoord + (fbm - 0.5) * 1.4, 2.0));
          vec3 col = mix(nightSky, nebulaBlue, milkyWay * 0.85);
          col += vec3(0.32, 0.56, 0.62) * milkyWay * (0.28 + uHeal * 0.25) * fbm;

          // Chấm sao lấp lánh thưa tinh tế
          float twinkle = 0.72 + 0.28 * sin(uTime * 2.2 + p.x * 0.9 + p.y * 1.3);
          float star1 = pow(valNoise(p * 3.1), 20.0) * 2.4 * twinkle;
          float star2 = pow(valNoise(p * 4.7 + 5.7), 24.0) * 2.8;
          col += vec3(1.0, 0.96, 0.88) * star1 + vec3(0.78, 0.95, 1.0) * star2;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const galaxyFloor = new THREE.Mesh(galaxyGeo, galaxyMat);
    galaxyFloor.position.y = -3.2;
    this.group.add(galaxyFloor);

    // 2. Biển Mây 3D Bồng Bềnh Phân Tầng (lượn sóng đỉnh 3D + mở khe nhìn xuống Ngân Hà)
    const cloudSeaGeo = new THREE.PlaneGeometry(60, 60, 96, 96);
    cloudSeaGeo.rotateX(-Math.PI / 2);
    const cloudSeaMat = new THREE.ShaderMaterial({
      uniforms: this.cosmosUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;
        ${NOISE_AND_CAUSTIC_GLSL}
        void main() {
          vec3 p = position;
          float w = valNoise(p.xz * 0.16 + vec2(uTime * 0.04, uTime * 0.025)) * 0.65
                  + valNoise(p.xz * 0.34 - vec2(uTime * 0.03, 0.0)) * 0.35;
          p.y += (w - 0.45) * 0.72;
          vWave = w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uHeal;
        uniform vec2 uCranePos;
        varying vec3 vWorldPos;
        varying float vWave;
        ${NOISE_AND_CAUSTIC_GLSL}
        void main() {
          float detail = valNoise(vWorldPos.xz * 0.55 + vec2(uTime * 0.06, -uTime * 0.03));
          float density = clamp(vWave * 0.72 + detail * 0.35, 0.0, 1.0);

          vec3 troughCol = vec3(0.32, 0.48, 0.62);
          vec3 ridgeCol = vec3(0.82, 0.76, 0.78);
          vec3 crestCol = mix(vec3(1.0, 0.96, 0.94), vec3(0.98, 0.86, 0.84), uHeal * 0.42);
          vec3 col = mix(troughCol, ridgeCol, smoothstep(0.20, 0.54, density));
          col = mix(col, crestCol, smoothstep(0.50, 0.84, density));

          // Hào quang vàng ngọc dịu tỏa dưới cánh Bạch Hạc
          float craneGlow = exp(-length(vWorldPos.xz - uCranePos) * 0.45);
          col += vec3(0.98, 0.86, 0.62) * craneGlow * 0.24;

          float alpha = smoothstep(0.32, 0.74, density) * 0.92;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const cloudSea = new THREE.Mesh(cloudSeaGeo, cloudSeaMat);
    cloudSea.position.y = -1.55;
    this.group.add(cloudSea);

    // 3. V9: 76 Cụm Mây Bồng Bềnh ôm cổ đá ngọc quanh 5 đảo + biển mây tầng dưới (InstancedMesh = 1 draw call!)
    const puffParts: THREE.BufferGeometry[] = [];
    for (const [cx, cy, cz, cr, sy] of [
      [0, 0.08, 0, 0.56, 0.58],
      [-0.42, -0.02, 0.14, 0.38, 0.52],
      [0.44, -0.02, -0.1, 0.4, 0.52],
      [0.06, 0.02, 0.34, 0.34, 0.5],
    ]) {
      const sph = new THREE.SphereGeometry(cr, 18, 14);
      sph.scale(1.15, sy, 1.05);
      sph.translate(cx, cy, cz);
      puffParts.push(sph);
    }
    const puffGeo = mergeGeometryParts(puffParts);
    const puffMat = new THREE.MeshStandardMaterial({
      color: '#FFF9F5',
      emissive: '#F4D5CC',
      emissiveIntensity: 0.2,
      roughness: 0.78,
      transparent: true,
      opacity: 0.95,
    });
    this.cloudsMesh = new THREE.InstancedMesh(puffGeo, puffMat, 76);
    // 36 cụm mây ôm sát cổ đá dưới đáy 5 đảo (giấu vết cắt ngang!)
    let cloudIdx = 0;
    for (const [ix, iz, rad, , , iy] of SkyBiomeAdapter.SKY_ISLANDS) {
      const count = 7;
      for (let k = 0; k < count; k += 1) {
        const a = (k / count) * Math.PI * 2 + ix * 0.4;
        const rr = rad * (0.78 + (k % 2) * 0.24);
        this.cloudAnchors.push({
          x: ix + Math.cos(a) * rr,
          y: iy - 0.78 + (k % 3) * 0.16,
          z: iz + Math.sin(a) * rr * 0.88,
          sx: 1.05 + (k % 3) * 0.28,
          sy: 0.85 + (k % 2) * 0.22,
          phase: cloudIdx * 0.45,
        });
        cloudIdx += 1;
      }
    }
    // 41 cụm mây lơ lửng biển mây nền
    for (let i = cloudIdx; i < 76; i += 1) {
      const a = ((i - cloudIdx) / (76 - cloudIdx)) * Math.PI * 2;
      const rr = 3.4 + (i % 5) * 2.35;
      this.cloudAnchors.push({
        x: Math.cos(a) * rr,
        y: -1.38 + (i % 4) * 0.16,
        z: Math.sin(a) * rr * 0.88,
        sx: 0.95 + (i % 3) * 0.36,
        sy: 0.82 + (i % 2) * 0.26,
        phase: i * 0.55,
      });
    }
    this.group.add(this.cloudsMesh);

    // 4. 5 Đảo Thanh Lục Sơn Thủy PHÂN TẦNG CAO ĐỘ + 2 Đỉnh Núi Đá Ngọc phía chân trời
    for (const [ix, iz, rad, dep, seed, iy] of SkyBiomeAdapter.SKY_ISLANDS) {
      const isl = createFloatingCliffIslandGroup(rad, dep, seed);
      isl.position.set(ix, iy, iz);
      this.group.add(isl);
    }
    for (const [px, pz, rad, dep, seed] of [
      [-7.8, -4.6, 1.55, 3.6, 9.1],
      [8.2, -4.4, 1.55, 3.5, 11.4],
    ] as const) {
      const crag = createFloatingCliffIslandGroup(rad, dep, seed, { peakOnly: true });
      crag.position.set(px, -0.35, pz);
      this.group.add(crag);
    }

    // Đá Bước Mây cẩm thạch nối các tầng đảo (InstancedMesh = 1 draw call)
    const stepCoords: Array<[number, number, number]> = [
      [-2.6, 2.8, 0.65],
      [2.6, 3.2, 0.65],
      [-2.8, -0.4, 0.68],
      [1.8, -1.2, 0.72],
      [3.4, 0.4, 0.64],
      [-1.1, 2.3, 0.62],
    ];
    const stepGeo = new THREE.SphereGeometry(0.62, 20, 14);
    stepGeo.scale(1, 0.22, 1);
    const stepMat = new THREE.MeshStandardMaterial({ color: '#F5EFE6', roughness: 0.45 });
    const stepInst = new THREE.InstancedMesh(stepGeo, stepMat, stepCoords.length);
    const sDummy = new THREE.Object3D();
    stepCoords.forEach(([sx, sz, sc], idx) => {
      sDummy.position.set(sx, (SkyBiomeAdapter.evalIslandHeight(sx, sz) - 0.04) * 0.5, sz);
      sDummy.scale.set(sc * 1.1, 1, sc * 0.9);
      sDummy.updateMatrix();
      stepInst.setMatrixAt(idx, sDummy.matrix);
    });
    stepInst.instanceMatrix.needsUpdate = true;
    this.group.add(stepInst);

    // 5. Vườn Đào Tiên hồng phấn & Vân Tùng bonsai đặt đúng mặt trên các Đảo Núi Mây (tránh sân Bạch Hạc!)
    for (const [px, pz, seed] of [
      [-6.3, -1.6, 15],
      [5.85, -2.4, 29],
      [-2.1, 5.45, 43],
    ] as const) {
      const peachTree = createLushPeachBlossomTreeGroup(seed, 1.08);
      peachTree.position.set(px, SkyBiomeAdapter.evalIslandHeight(px, pz) + 0.04, pz);
      this.group.add(peachTree);
    }
    for (const [vx, vz, seed] of [
      [1.9, -3.4, 18],
      [-4.4, 0.4, 33],
      [5.8, 3.3, 47],
    ] as const) {
      const pine = createBotanicalLeafGroup('van-tung-dao-chi', seed, { scale: 1.16 });
      pine.position.set(vx, SkyBiomeAdapter.evalIslandHeight(vx, vz) + 0.04, vz);
      this.group.add(pine);
    }

    // 6. 2 Dải Lụa Phong Đạo Thanh Lục Viền Chỉ Vàng nối thẳng các đảo (theo gemini_env_03)
    const ribbonShaderMat = new THREE.ShaderMaterial({
      uniforms: this.cosmosUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float flow = vUv.y - uTime * 0.55;
          float waveA = sin(vUv.x * 14.0 + sin(flow * 5.0) * 1.4) * 0.5 + 0.5;
          float coreSilk = smoothstep(0.25, 0.85, waveA * 0.65 + 0.35);
          float goldEdge = smoothstep(0.14, 0.28, vUv.x) * (1.0 - smoothstep(0.28, 0.42, vUv.x))
                         + smoothstep(0.58, 0.72, vUv.x) * (1.0 - smoothstep(0.72, 0.86, vUv.x));

          float edgeFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float endFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
          float shimmer = 0.82 + 0.18 * sin(flow * 9.0);

          vec3 jadeSilk = vec3(0.46, 0.78, 0.64);
          vec3 goldThread = vec3(0.92, 0.72, 0.28);
          vec3 col = mix(jadeSilk, goldThread, clamp(goldEdge * 1.15, 0.0, 1.0));
          float alpha = (coreSilk * 0.62 + goldEdge * 0.35) * edgeFade * endFade * shimmer * 0.72;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const tubeDefs: { pts: THREE.Vector3[]; dir: [number, number] }[] = [
      {
        pts: [
          new THREE.Vector3(-2.6, 0.35, 3.6),
          new THREE.Vector3(-3.4, 0.56, 2.2),
          new THREE.Vector3(-3.8, 0.72, 0.9),
          new THREE.Vector3(-2.6, 0.68, -0.3),
          new THREE.Vector3(-0.9, 0.52, -0.5),
        ],
        dir: [-1.8, -5.2],
      },
      {
        pts: [
          new THREE.Vector3(2.4, 0.38, 3.2),
          new THREE.Vector3(3.1, 0.62, 1.6),
          new THREE.Vector3(3.4, 0.82, 0.2),
          new THREE.Vector3(3.2, 0.92, -1.0),
          new THREE.Vector3(2.8, 0.88, -2.0),
        ],
        dir: [1.5, -5.2],
      },
    ];
    tubeDefs.forEach((def) => {
      const curve = new THREE.CatmullRomCurve3(def.pts);
      const segU = 8;
      const segV = 42;
      const ribbonGeo = new THREE.PlaneGeometry(0.68, 1, segU, segV);
      const rPos = ribbonGeo.attributes.position;
      const rUv = ribbonGeo.attributes.uv;
      const upVec = new THREE.Vector3(0, 1, 0);
      const tangent = new THREE.Vector3();
      const sideVec = new THREE.Vector3();

      for (let i = 0; i < rPos.count; i += 1) {
        const u = rUv.getX(i);
        const v = rUv.getY(i);
        const pt = curve.getPointAt(v);
        curve.getTangentAt(v, tangent).normalize();
        sideVec.crossVectors(tangent, upVec).normalize();
        const lateral = (u - 0.5) * 0.72;
        const flutterY = Math.sin(v * Math.PI * 3 + u * 2.0) * 0.04;
        rPos.setXYZ(
          i,
          pt.x + sideVec.x * lateral,
          pt.y + flutterY,
          pt.z + sideVec.z * lateral
        );
      }
      ribbonGeo.computeVertexNormals();
      const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonShaderMat);
      ribbonMesh.renderOrder = 6;
      this.group.add(ribbonMesh);
      this.windTubes.push({ center: def.pts[2], boostDir: def.dir });
    });

    // 7. 18 Đèn Trời Thiên Đăng cam vàng ấm áp (InstancedMesh = 1 draw call)
    const lanGeo = new THREE.CylinderGeometry(0.14, 0.1, 0.28, 6);
    const lanMat = new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: '#F59E0B',
      emissiveIntensity: 1.35,
      roughness: 0.3,
    });
    this.lanternBodyMesh = new THREE.InstancedMesh(lanGeo, lanMat, 18);
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2;
      const rr = 3.8 + (i % 4) * 2.4;
      this.lanternAnchors.push({
        x: Math.cos(a) * rr,
        y: 0.45 + (i % 5) * 0.45,
        z: Math.sin(a) * rr * 0.85,
        phase: i * 0.9,
      });
    }
    this.group.add(this.lanternBodyMesh);

    // 8. Cánh hoa đào bay theo luồng gió
    const petalGeo = new THREE.PlaneGeometry(0.22, 0.14);
    const petalMat = new THREE.MeshBasicMaterial({ color: '#FDA4AF', side: THREE.DoubleSide });
    this.petalsMesh = new THREE.InstancedMesh(petalGeo, petalMat, 36);
    for (let i = 0; i < 36; i += 1) {
      this.petalPositions.push({
        x: ((i % 9) - 4) * 2.2,
        y: 0.6 + (i % 4) * 0.7,
        z: (Math.floor(i / 9) - 1.5) * 4.2,
        phase: i * 0.65,
      });
    }
    this.group.add(this.petalsMesh);

    // 9. Lớp 50 Vật Phẩm Thiên Giới Sách Bật Nổi 2.5D đặt đúng cao độ từng đảo
    this.worldArtifacts = buildRealmWorldArtifactLayer('sky', (x, z) =>
      this.getSurfaceHeight(x, z)
    );
    this.group.add(this.worldArtifacts.group);

    scene.add(this.group);
  }

  public getPlacedArtifactIds(): string[] {
    return this.worldArtifacts.placedIds;
  }

  public getSurfaceHeight(x = 0, z = 0): number {
    return SkyBiomeAdapter.evalIslandHeight(x, z) + 0.04;
  }

  public setPlayerMotion(x: number, z: number): void {
    this.cosmosUniforms.uCranePos.value.set(x, z);
  }

  public stepPhysics(
    x: number,
    y: number,
    z: number,
    velY: number,
    vx: number,
    vz: number,
    dt: number
  ): BiomePhysicsStep {
    this.windCooldown = Math.max(0, this.windCooldown - dt);
    let boostVx = 0;
    let boostVz = 0;
    let boostEvent: BiomePhysicsStep['boostEvent'];

    for (const tube of this.windTubes) {
      if (Math.hypot(x - tube.center.x, z - tube.center.z) < 2.1 && this.windCooldown <= 0) {
        boostVx = tube.boostDir[0];
        boostVz = tube.boostDir[1];
        this.windCooldown = 0.85;
        boostEvent = 'wind-boost';
      }
    }

    const nextX = THREE.MathUtils.clamp(x + (vx + boostVx) * dt, -9.0, 9.0);
    const nextZ = THREE.MathUtils.clamp(z + (vz + boostVz) * dt, -8.2, 8.2);
    const flightFloorY = this.getSurfaceHeight(nextX, nextZ) + 0.42;
    let nextVelY = velY;
    let nextY = y;

    if (nextY < flightFloorY - 0.16) {
      nextVelY = 4.2;
      nextY = flightFloorY;
      if (!boostEvent) boostEvent = 'cloud-bounce';
    } else {
      const targetHover = flightFloorY + Math.sin(performance.now() * 0.003) * 0.07;
      nextY = THREE.MathUtils.lerp(y, targetHover, Math.min(1, dt * 8));
    }

    return { posX: nextX, posZ: nextZ, posY: nextY, velY: nextVelY, boostEvent };
  }

  public updateVisuals(timeSec: number, _nightFactor: number, healRatio: number): void {
    this.cosmosUniforms.uTime.value = timeSec;
    this.cosmosUniforms.uHeal.value = healRatio;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.cloudAnchors.length; i += 1) {
      const c = this.cloudAnchors[i];
      dummy.position.set(
        c.x + Math.sin(timeSec * 0.25 + c.phase) * 0.45,
        c.y + Math.cos(timeSec * 0.4 + c.phase) * 0.08,
        c.z
      );
      dummy.rotation.set(0, c.phase * 0.5, 0);
      dummy.scale.set(c.sx, c.sy, c.sx * 0.9);
      dummy.updateMatrix();
      this.cloudsMesh.setMatrixAt(i, dummy.matrix);
    }
    this.cloudsMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.lanternAnchors.length; i += 1) {
      const l = this.lanternAnchors[i];
      dummy.position.set(
        l.x + Math.sin(timeSec * 0.6 + l.phase) * 0.25,
        l.y + Math.sin(timeSec * 1.1 + l.phase) * 0.18,
        l.z + Math.cos(timeSec * 0.5 + l.phase) * 0.22
      );
      dummy.rotation.set(0, timeSec * 0.4 + l.phase, Math.sin(timeSec + l.phase) * 0.08);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.lanternBodyMesh.setMatrixAt(i, dummy.matrix);
    }
    this.lanternBodyMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.petalPositions.length; i += 1) {
      const p = this.petalPositions[i];
      dummy.position.set(
        p.x + Math.sin(timeSec * 0.8 + p.phase) * 0.9,
        p.y + Math.cos(timeSec * 1.1 + p.phase) * 0.35,
        p.z + ((timeSec * 1.2 + p.phase) % 6) - 3
      );
      dummy.rotation.set(timeSec + p.phase, timeSec * 0.7, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.petalsMesh.setMatrixAt(i, dummy.matrix);
    }
    this.petalsMesh.instanceMatrix.needsUpdate = true;
    this.worldArtifacts.animate(timeSec);
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
      }
    });
    this.group.removeFromParent();
  }
}

export function createBiomeAdapter(realm: RealmId, scene: THREE.Scene): BiomeAdapter {
  if (realm === 'land') return new LandBiomeAdapter(scene);
  if (realm === 'sky') return new SkyBiomeAdapter(scene);
  return new WaterBiomeAdapter(scene);
}
