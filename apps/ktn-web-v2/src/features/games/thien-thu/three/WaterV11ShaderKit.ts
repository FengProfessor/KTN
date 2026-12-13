import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const WATER_V11_MODEL_URLS = {
  dioramaGlb: '/assets/thien-thu/models/water_v11_diorama.glb',
  boatGlb: '/assets/thien-thu/models/boat_v11_hero.glb',
  radicalsGlb: '/assets/thien-thu/models/radicals_v12_hero.glb',
  dayTex: '/assets/thien-thu/models/water_v11_baked_day.webp',
  nightGlowTex: '/assets/thien-thu/models/water_v11_baked_night_glow.webp',
  lakebedTex: '/assets/thien-thu/models/water_v11_lakebed_baked.webp',
  boatTex: '/assets/thien-thu/models/boat_v11_baked.webp',
  radicalsTex: '/assets/thien-thu/models/radicals_v12_baked.webp',
  depthMapTex: '/assets/thien-thu/models/water_v11_depth_map.png',
} as const;

export interface WaterV11Bundle {
  dioramaGltf: GLTF;
  boatGltf: GLTF;
  radicalsGltf: GLTF;
  dayTex: THREE.Texture;
  nightGlowTex: THREE.Texture;
  lakebedTex: THREE.Texture;
  boatTex: THREE.Texture;
  radicalsTex: THREE.Texture;
  depthMapTex: THREE.Texture;
}

export const HERO_RADICAL_NODE_MAP: Record<string, string> = {
  日: 'Radical_ri',
  月: 'Radical_yue',
  水: 'Radical_shui',
  '氵': 'Radical_shui',
  木: 'Radical_mu_tree',
  目: 'Radical_mu_eye',
  鱼: 'Radical_yu',
  火: 'Radical_huo',
  心: 'Radical_xin',
  山: 'Radical_shan',
  雨: 'Radical_yu_rain',
};

let sharedRadicalHeroMat: THREE.MeshStandardMaterial | null = null;

export function getHeroRadicalMeshClone(glyph: string): THREE.Group | null {
  if (!resolvedBundle) return null;
  const nodeName = HERO_RADICAL_NODE_MAP[glyph];
  if (!nodeName) return null;
  const srcObj = resolvedBundle.radicalsGltf.scene.getObjectByName(nodeName);
  if (!srcObj) return null;

  if (!sharedRadicalHeroMat) {
    sharedRadicalHeroMat = new THREE.MeshStandardMaterial({
      map: resolvedBundle.radicalsTex,
      emissiveMap: resolvedBundle.radicalsTex,
      emissive: new THREE.Color('#FFF6E0'),
      emissiveIntensity: 0.34,
      roughness: 0.42,
      metalness: 0.08,
    });
  }

  const wrap = new THREE.Group();
  const cloned = srcObj.clone(true);
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.material = sharedRadicalHeroMat!;
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  wrap.add(cloned);
  return wrap;
}

const texLoader = new THREE.TextureLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/assets/thien-thu/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

let cachedBundlePromise: Promise<WaterV11Bundle> | null = null;
let resolvedBundle: WaterV11Bundle | null = null;

function loadTextureAsync(
  url: string,
  opts: { flipY: boolean; srgb: boolean; wrapClamp?: boolean }
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    texLoader.load(
      url,
      (tex) => {
        tex.flipY = opts.flipY;
        tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 8;
        if (opts.wrapClamp) {
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
        }
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

function loadGltfAsync(url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(url, resolve, undefined, reject);
  });
}

/**
 * Tải trước toàn bộ tài nguyên Blender 3D + Cycles Baked cho Thủy Giới V11
 * và gắn cờ `__THIEN_THU_V11_WATER_READY__` để Playwright chờ chuẩn từng khung.
 */
export function preloadWaterV11Assets(): Promise<WaterV11Bundle> {
  if (resolvedBundle) {
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__THIEN_THU_V11_WATER_READY__ = true;
    }
    return Promise.resolve(resolvedBundle);
  }
  if (!cachedBundlePromise) {
    cachedBundlePromise = Promise.all([
      loadGltfAsync(WATER_V11_MODEL_URLS.dioramaGlb),
      loadGltfAsync(WATER_V11_MODEL_URLS.boatGlb),
      loadGltfAsync(WATER_V11_MODEL_URLS.radicalsGlb),
      loadTextureAsync(WATER_V11_MODEL_URLS.dayTex, { flipY: false, srgb: true }),
      loadTextureAsync(WATER_V11_MODEL_URLS.nightGlowTex, { flipY: false, srgb: true }),
      loadTextureAsync(WATER_V11_MODEL_URLS.lakebedTex, { flipY: false, srgb: true }),
      loadTextureAsync(WATER_V11_MODEL_URLS.boatTex, { flipY: false, srgb: true }),
      loadTextureAsync(WATER_V11_MODEL_URLS.radicalsTex, { flipY: false, srgb: true }),
      loadTextureAsync(WATER_V11_MODEL_URLS.depthMapTex, { flipY: true, srgb: false, wrapClamp: true }),
    ])
      .then(
        ([
          dioramaGltf,
          boatGltf,
          radicalsGltf,
          dayTex,
          nightGlowTex,
          lakebedTex,
          boatTex,
          radicalsTex,
          depthMapTex,
        ]) => {
          resolvedBundle = {
            dioramaGltf,
            boatGltf,
            radicalsGltf,
            dayTex,
            nightGlowTex,
            lakebedTex,
            boatTex,
            radicalsTex,
            depthMapTex,
          };
          if (typeof window !== 'undefined') {
            (window as unknown as Record<string, unknown>).__THIEN_THU_V11_WATER_READY__ = true;
          }
          return resolvedBundle;
        }
      )
      .catch((err) => {
        cachedBundlePromise = null;
        throw err;
      });
  }
  return cachedBundlePromise;
}

export function getResolvedWaterV11Bundle(): WaterV11Bundle | null {
  return resolvedBundle;
}

const GLSL_NOISE_HELPERS = `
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
  float voronoiCaustic(vec2 x, float t) {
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
    return pow(1.0 - smoothstep(0.015, 0.22, m2 - m1), 2.2);
  }
  float evalBoatHalfBeamGLSL(float zNorm) {
    float s = clamp(abs(zNorm), 0.0, 1.0);
    return 0.58 * pow(max(0.001, 1.0 - pow(s, 1.8)), 0.68);
  }
`;

/**
 * Shader chuẩn Bruno Simon folio-2025 cho khối 3D đã nướng ánh sáng Cycles:
 * - Ánh sáng ngày ấm dịu chuyển sang ánh trăng lam ngọc về đêm
 * - Hắt ánh đèn lồng/cửa sổ ban đêm từ nightGlowTex (đẩy HDR > 1.0 để PostProcessor nở hoa Bloom)
 * - Vệt thấm ẩm + đường viền bọt trắng ôm sát chân đá & cọc cầu tàu tại mực nước y = 0
 * - Ánh nước ngọc phản chiếu nhẹ lên mặt gầm công trình
 */
export function createBakedDioramaMaterial(
  dayTex: THREE.Texture,
  nightGlowTex: THREE.Texture,
  uniforms: {
    uTime: { value: number };
    uNight: { value: number };
    uHeal: { value: number };
  }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDay: { value: dayTex },
      tNightGlow: { value: nightGlowTex },
      uTime: uniforms.uTime,
      uNight: uniforms.uNight,
      uHeal: uniforms.uHeal,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tDay;
      uniform sampler2D tNightGlow;
      uniform float uTime;
      uniform float uNight;
      uniform float uHeal;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      ${GLSL_NOISE_HELPERS}

      void main() {
        vec3 dayCol = texture2D(tDay, vUv).rgb;
        vec3 nightSpill = texture2D(tNightGlow, vUv).rgb;

        // Ánh nắng hoàng hôn xiên vàng ấm tôn mép mái & sắc xanh mát vùng khuất nắng
        vec3 sunDir = normalize(vec3(-22.0, 10.2, 5.5));
        float sunGraze = smoothstep(0.18, 0.85, dot(normalize(vWorldNormal), sunDir));
        float shadowSide = smoothstep(0.15, -0.55, dot(normalize(vWorldNormal), sunDir));
        dayCol *= 1.0 + sunGraze * 0.16;
        dayCol = mix(dayCol, dayCol * vec3(0.76, 0.88, 0.98), shadowSide * 0.24);

        // Nước hắt ánh sáng ngọc lên mặt dưới gần mặt hồ (Bruno Simon hasLightBounce)
        float downFacing = smoothstep(-0.05, -0.75, vWorldNormal.y);
        float nearWater = smoothstep(2.2, 0.0, abs(vWorldPos.y));
        vec3 bounceTint = mix(vec3(0.24, 0.78, 0.74), vec3(0.10, 0.35, 0.56), uNight);
        dayCol = mix(dayCol, dayCol * 0.55 + bounceTint * 0.45, downFacing * nearWater * 0.34);

        // Chuyển sắc ban ngày tươi tắn -> ban đêm lam ngọc huyền ảo (giữ chi tiết không bệt đen)
        vec3 moonCol = dayCol * vec3(0.24, 0.36, 0.62) + vec3(0.015, 0.03, 0.07);
        vec3 col = mix(dayCol, moonCol, uNight * 0.86);

        // Thêm ánh đèn cửa sổ & Thạch Đăng ban đêm (>1.0 HDR sẽ kích hoạt Bloom thực)
        float glowBoost = mix(0.10, 2.05 + uHeal * 0.35, uNight);
        col += nightSpill * glowBoost;

        // Vành ẩm tối & gợn bọt mép nước kiểu Bruno Simon tại y ≈ 0.0
        float wetBand = smoothstep(0.24, -0.05, vWorldPos.y) * smoothstep(-0.35, -0.02, vWorldPos.y);
        col *= mix(1.0, 0.74, wetBand * 0.55);

        float rippleN = valNoise(vWorldPos.xz * 2.8 + vec2(uTime * 0.45, -uTime * 0.32));
        float foamDist = abs(vWorldPos.y - (sin(vWorldPos.x * 1.4 + uTime * 2.1) * 0.018));
        float waterLineFoam = smoothstep(0.055, 0.008, foamDist) * smoothstep(0.28, 0.75, rippleN);
        vec3 foamCol = mix(vec3(0.92, 1.0, 0.98), vec3(0.45, 0.78, 0.86), uNight * 0.7);
        col = mix(col, foamCol, waterLineFoam * 0.72);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Shader lòng hồ 3D đã nướng AO (bãi cát vàng nông nối vào lòng sông sâu xanh ngọc).
 */
export function createBakedLakebedMaterial(
  bedTex: THREE.Texture,
  uniforms: { uTime: { value: number }; uNight: { value: number } }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tBed: { value: bedTex },
      uTime: uniforms.uTime,
      uNight: uniforms.uNight,
    },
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
      uniform sampler2D tBed;
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${GLSL_NOISE_HELPERS}
      void main() {
        vec3 col = texture2D(tBed, vUv).rgb;
        // Nắng đáy nước (caustics) dịu in trên bãi cát vàng & đá cuội
        float caust = voronoiCaustic(vWorldPos.xz * 0.78, uTime * 0.85);
        float shallowMask = smoothstep(-1.35, -0.15, vWorldPos.y);
        col += vec3(0.42, 0.56, 0.48) * caust * shallowMask * (1.0 - uNight * 0.8) * 0.42;
        vec3 moonCol = col * vec3(0.22, 0.34, 0.54);
        col = mix(col, moonCol, uNight * 0.88);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Shader cho Thuyền Thanh Ngọc 3D (Cycles Baked AO + ánh nước xanh hắt gầm + đèn mũi phát sáng).
 */
export function createBoatV11ModelMaterial(boatTex: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: boatTex,
    emissiveMap: boatTex,
    emissive: new THREE.Color('#FFF4DE'),
    emissiveIntensity: 0.34,
    roughness: 0.56,
    metalness: 0.05,
  });
}

export function createBakedBoatMaterial(
  boatTex: THREE.Texture,
  uniforms: { uTime: { value: number }; uNight: { value: number } }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tBoat: { value: boatTex },
      uTime: uniforms.uTime,
      uNight: uniforms.uNight,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tBoat;
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 dayCol = texture2D(tBoat, vUv).rgb * 1.05;
        // Ánh sáng mặt trời nhẹ tôn khối nổi + phản chiếu nước xanh lên mạn dưới thuyền
        float sunDot = clamp(dot(vWorldNormal, normalize(vec3(-0.55, 0.72, 0.42))), 0.0, 1.0);
        dayCol *= 0.88 + sunDot * 0.22;
        float underBoat = smoothstep(0.0, -0.75, vWorldNormal.y);
        dayCol = mix(dayCol, dayCol * 0.65 + vec3(0.14, 0.56, 0.52) * 0.35, underBoat * 0.35);

        vec3 moonCol = dayCol * vec3(0.42, 0.54, 0.80);
        vec3 col = mix(dayCol, moonCol, uNight * 0.72);

        // Giữ đèn mũi thuyền (phần mũi z > 1.08, y > 0.35 sau khi export GLTF) tỏa sáng ấm ban đêm!
        float isBowLantern = smoothstep(1.06, 1.24, vLocalPos.z) * smoothstep(0.35, 0.48, vLocalPos.y);
        float lanternPulse = 1.0 + 0.08 * sin(uTime * 3.8);
        col += vec3(1.0, 0.74, 0.28) * isBowLantern * (0.25 + uNight * 1.15) * lanternPulse;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export const WATER_TRAIL_COUNT = 18;

/**
 * Mặt Nước Hồ 3D Thực (Bruno Simon folio-2025 + Beautiful Water):
 * - Trong suốt theo độ sâu thật (bãi cát Tây Nam hiện rõ đáy, giữa hồ xanh ngọc thẳm)
 * - Gợn sóng đường viền bờ (contour ripples) tự động bám quanh mọi hòn đảo, cầu tàu & đá
 * - Lưới sóng rẽ nước chữ V & vệt bọt thuyền động 18 điểm + phản chiếu đèn lồng ấm ban đêm
 */
export function createStylizedLakeWaterMaterial(
  depthTex: THREE.Texture,
  uniforms: {
    uTime: { value: number };
    uNight: { value: number };
    uBoatPos: { value: THREE.Vector2 };
    uBoatHeading: { value: number };
    uTrail: { value: THREE.Vector4[] };
  }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: depthTex },
      uTime: uniforms.uTime,
      uNight: uniforms.uNight,
      uBoatPos: uniforms.uBoatPos,
      uBoatHeading: uniforms.uBoatHeading,
      uTrail: uniforms.uTrail,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 0.85 + uTime * 1.5) * cos(wp.z * 0.75 + uTime * 1.15) * 0.018;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tDepth;
      uniform float uTime;
      uniform float uNight;
      uniform vec2 uBoatPos;
      uniform float uBoatHeading;
      uniform vec4 uTrail[${WATER_TRAIL_COUNT}];
      varying vec3 vWorldPos;
      ${GLSL_NOISE_HELPERS}

      void main() {
        // Map thế giới XZ [-14,14] x [-12,12] -> UV của water_v11_depth_map.png
        vec2 depthUv = vec2(
          (vWorldPos.x + 14.0) / 28.0,
          1.0 - (vWorldPos.z + 12.0) / 24.0
        );
        float insideMap = step(0.0, depthUv.x) * step(depthUv.x, 1.0) * step(0.0, depthUv.y) * step(depthUv.y, 1.0);
        vec2 clampedUv = clamp(depthUv, vec2(0.008), vec2(0.992));
        vec4 dm = texture2D(tDepth, clampedUv);
        // Làm mượt đẳng mức bờ biển 9 điểm (khử hoàn toàn răng cưa lưới BFS 512px)
        float blurShore = dm.g * 0.28
          + (texture2D(tDepth, clampedUv + vec2(0.007, 0.0)).g
           + texture2D(tDepth, clampedUv - vec2(0.007, 0.0)).g
           + texture2D(tDepth, clampedUv + vec2(0.0, 0.007)).g
           + texture2D(tDepth, clampedUv - vec2(0.0, 0.007)).g) * 0.12
          + (texture2D(tDepth, clampedUv + vec2(0.005, 0.005)).g
           + texture2D(tDepth, clampedUv + vec2(-0.005, 0.005)).g
           + texture2D(tDepth, clampedUv + vec2(0.005, -0.005)).g
           + texture2D(tDepth, clampedUv + vec2(-0.005, -0.005)).g) * 0.06;

        float depthVal = mix(0.95, dm.r, insideMap);
        float shoreProx = mix(0.0, blurShore, insideMap);
        float sandShoal = mix(0.0, dm.b, insideMap);

        // Màu nước chuyển theo độ sâu: nước nông ngọc lam dịu -> giữa hồ lục bảo sâu cho khối & bóng đổ nổi bật
        vec3 shallowDay = vec3(0.22, 0.78, 0.74);
        vec3 deepDay = vec3(0.035, 0.38, 0.46);
        vec3 dayWater = mix(shallowDay, deepDay, smoothstep(0.05, 0.88, depthVal));

        vec3 shallowNight = vec3(0.05, 0.23, 0.36);
        vec3 deepNight = vec3(0.012, 0.07, 0.18);
        vec3 nightWater = mix(shallowNight, deepNight, smoothstep(0.05, 0.88, depthVal));

        vec3 col = mix(dayWater, nightWater, uNight * 0.90);

        // Độ tối phản xạ bóng đảo sát chân đá (ambient water darkening near shores)
        float shoreAO = smoothstep(0.68, 0.96, shoreProx);
        col *= mix(1.0, 0.78, shoreAO * (1.0 - uNight * 0.5));

        // Ánh nắng hoàng hôn lấp lánh trên đỉnh sóng (Blinn-Phong specular over dual-octave ripples)
        float w1 = valNoise(vWorldPos.xz * 1.45 + vec2(uTime * 0.22, -uTime * 0.16));
        float w2 = valNoise(vWorldPos.xz * 2.85 - vec2(uTime * 0.18, uTime * 0.24));
        vec3 waveN = normalize(vec3((w1 - 0.5) * 0.22 + (w2 - 0.5) * 0.12, 1.0, (w2 - 0.5) * 0.22 - (w1 - 0.5) * 0.12));
        vec3 sunDir = normalize(vec3(-22.0, 10.2, 5.5));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfVec = normalize(sunDir + viewDir);
        float sunSpec = pow(max(dot(waveN, halfVec), 0.0), 42.0);
        vec3 specCol = mix(vec3(1.0, 0.84, 0.50), vec3(0.58, 0.78, 1.0), uNight);
        col += specCol * sunSpec * mix(0.42, 0.16, uNight) * (1.0 - shoreAO * 0.6);

        // Độ trong suốt thấy đáy cát thật ở vùng nông & cá Koi bơi dưới nước
        float alpha = mix(0.42, 0.88, smoothstep(0.04, 0.82, depthVal));
        alpha = mix(alpha, max(alpha, 0.82), uNight * 0.7);
        alpha *= smoothstep(0.01, 0.08, depthVal + (1.0 - insideMap));

        // 1. Chỉ 2 gợn sóng bờ mềm như lụa ôm sát đảo & cầu tàu (tuyệt đối không kẻ 5 vòng radar cứng)
        float nBreak = valNoise(vWorldPos.xz * 1.15 + vec2(uTime * 0.12, -uTime * 0.09));
        float outerWave = exp(-pow((shoreProx - 0.56 - sin(uTime * 1.4 + nBreak * 3.1) * 0.07) / 0.045, 2.0));
        float innerKiss = smoothstep(0.84, 0.97, shoreProx);
        float softShoreFoam = (outerWave * (0.28 + 0.42 * nBreak) * 0.26) + (innerKiss * 0.34);

        vec3 foamColor = mix(vec3(0.90, 0.99, 0.97), vec3(0.40, 0.76, 0.88), uNight * 0.72);
        col = mix(col, foamColor, clamp(softShoreFoam, 0.0, 0.45));
        alpha = max(alpha, innerKiss * 0.72);

        // 2. Gợn nắng Voronoi mềm, dịu mắt, không lộ lưới đa giác
        vec2 cWarp = vec2(valNoise(vWorldPos.xz * 0.65 + uTime * 0.08), valNoise(vWorldPos.xz * 0.65 - uTime * 0.07 + 3.1)) * 0.85;
        float glintRaw = voronoiCaustic(vWorldPos.xz * 1.15 + cWarp, uTime * 0.78);
        float glint = pow(clamp(glintRaw, 0.0, 1.0), 2.2);
        col += vec3(0.42, 0.90, 0.86) * glint * mix(0.038, 0.015, uNight) * (1.0 - sandShoal * 0.25);

        // 3. Sóng rẽ nước chữ V & dải rẽ nước liền mạch mở dần sau lái thuyền
        vec2 rel = vWorldPos.xz - uBoatPos;
        vec2 fwd = vec2(sin(uBoatHeading), cos(uBoatHeading));
        vec2 right = vec2(fwd.y, -fwd.x);
        float zLocal = dot(rel, fwd);
        float xLocal = dot(rel, right);
        float halfBeam = evalBoatHalfBeamGLSL(zLocal / 1.25);
        float inHullDist = max(abs(xLocal) - halfBeam, max(0.0, abs(zLocal) - 1.25));
        float bowWave = smoothstep(0.32, 0.0, abs(zLocal - 0.82 + abs(xLocal) * 0.9))
          * smoothstep(1.1, 0.15, abs(xLocal))
          * smoothstep(-0.08, 0.30, zLocal);
        float hullRimFoam = smoothstep(0.18, 0.02, abs(inHullDist)) * 0.42;

        float minTrailDist = 999.0;
        float bestAge = 1.0;
        float bestStr = 0.0;
        float maxActiveAge = 0.001;
        for (int i = 0; i < ${WATER_TRAIL_COUNT} - 1; i++) {
          vec4 tpA = uTrail[i];
          vec4 tpB = uTrail[i + 1];
          if (tpA.z > 0.02 && tpB.z > 0.02) {
            vec2 ab = tpB.xy - tpA.xy;
            float abLenSq = dot(ab, ab);
            maxActiveAge = float(i + 1) / float(${WATER_TRAIL_COUNT} - 1);
            if (abLenSq > 0.0004) {
              float h = clamp(dot(vWorldPos.xz - tpA.xy, ab) / abLenSq, 0.0, 1.0);
              vec2 closest = tpA.xy + ab * h;
              float dSeg = length(vWorldPos.xz - closest);
              if (dSeg < minTrailDist) {
                minTrailDist = dSeg;
                bestAge = (float(i) + h) / float(${WATER_TRAIL_COUNT} - 1);
                bestStr = mix(tpA.z, tpB.z, h);
              }
            }
          }
        }
        float trailFoam = 0.0;
        if (minTrailDist < 2.2 && bestStr > 0.02 && maxActiveAge > 0.02) {
          float normAge = clamp(bestAge / maxActiveAge, 0.0, 1.0);
          float spreadWidth = 0.22 + bestAge * 0.68;
          float feather = 0.11 + bestAge * 0.10;
          float foamNoise = 0.65 + 0.35 * valNoise(vWorldPos.xz * 2.4 - uTime * 0.55);
          float vRibbon = exp(-pow((minTrailDist - spreadWidth) / feather, 2.0));
          float centerWash = smoothstep(spreadWidth * 0.95, 0.0, minTrailDist) * 0.22;
          float headFade = smoothstep(0.0, 0.12, normAge);
          float tailFade = smoothstep(1.0, 0.32, normAge);
          trailFoam = (vRibbon * 0.85 + centerWash) * bestStr * headFade * tailFade * foamNoise * 0.44;
        }
        float wakeMix = clamp(bowWave * 0.44 + hullRimFoam * 0.85 + trailFoam, 0.0, 0.56);
        col = mix(col, foamColor, wakeMix);
        alpha = max(alpha, wakeMix * 0.72);

        // 4. Phản chiếu ánh vàng đèn lồng trên mặt hồ về đêm
        float refMeTan = exp(-dot(vWorldPos.xz - vec2(-6.2, -3.2), (vWorldPos.xz - vec2(-6.2, -3.2)) * vec2(0.22, 0.14)));
        float refLantern = exp(-dot(vWorldPos.xz - vec2(0.55, -4.4), (vWorldPos.xz - vec2(0.55, -4.4)) * vec2(0.45, 0.20)));
        float refBenTre = exp(-dot(vWorldPos.xz - vec2(7.5, -4.2), (vWorldPos.xz - vec2(7.5, -4.2)) * vec2(0.25, 0.14)));
        float waterShimmer = 0.65 + 0.35 * sin(vWorldPos.x * 4.2 + uTime * 3.1 + sin(vWorldPos.z * 2.5));
        float nightReflect = (refMeTan + refLantern + refBenTre) * waterShimmer * uNight;
        col += vec3(1.0, 0.72, 0.26) * nightReflect * 0.38;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
      }
    `,
  });
}

/**
 * Cột ánh sáng đứng mềm kiểu Zelda/Genshin tôn Bộ Thủ Ngọc Ấn 3D trên mặt nước (không viền cứng).
 */
export function createJadeSealGlowBeamMaterial(accentHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(accentHex) },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        // Mờ dần ra 2 mép xi-lanh (edge fade) để tuyệt đối không thấy cạnh hình học cứng
        float centerAlign = pow(abs(dot(vNormalView, viewDir)), 1.65);
        float vFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
        float pulse = 0.78 + 0.22 * sin(uTime * 2.8);
        float alpha = centerAlign * vFade * 0.34 * pulse;
        gl_FragColor = vec4(uColor * 1.35 + vec3(0.28, 0.22, 0.06), alpha);
      }
    `,
  });
}

/**
 * Tia nắng chiều xiên nhẹ qua mặt hồ (Volumetric God-Ray Shafts) mờ dần 4 cạnh, tắt êm về đêm.
 */
export function createSunbeamShaftMaterial(uniforms: {
  uTime: { value: number };
  uNight: { value: number };
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uNight: uniforms.uNight,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        float xSoft = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float ySoft = smoothstep(0.0, 0.26, vUv.y) * smoothstep(1.0, 0.16, vUv.y);
        float streak = 0.72 + 0.28 * sin(vUv.x * 11.0 + uTime * 0.45);
        float alpha = pow(xSoft, 1.6) * ySoft * streak * 0.13 * (1.0 - uNight);
        gl_FragColor = vec4(1.0, 0.88, 0.62, clamp(alpha, 0.0, 0.16));
      }
    `,
  });
}
