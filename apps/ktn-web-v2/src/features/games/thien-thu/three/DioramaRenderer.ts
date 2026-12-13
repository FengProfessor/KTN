import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { RealmId } from '../types/thienThu.types';
import { DioramaPostProcessor, type PostProcessThemeConfig } from './DioramaPostProcessor';

export interface RendererStats {
  drawCalls: number;
  triangles: number;
  width: number;
  height: number;
  isMobileProfile: boolean;
}

const PITCH_RAD = THREE.MathUtils.degToRad(45);

const THEME_VISUALS: Record<
  RealmId,
  {
    dayBg: THREE.Color;
    nightBg: THREE.Color;
    fogColor: THREE.Color;
    sunColor: string;
    sunIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    fillIntensity: number;
    post: PostProcessThemeConfig;
  }
> = {
  water: {
    dayBg: new THREE.Color('#094B45'),
    nightBg: new THREE.Color('#060A1E'),
    fogColor: new THREE.Color('#12685E'),
    sunColor: '#FFE4B0',
    sunIntensity: 2.85,
    hemiSky: '#C8E6FA',
    hemiGround: '#0D3842',
    hemiIntensity: 0.52,
    fillIntensity: 0.22,
    post: {
      bloomStrength: 0.34,
      bloomThreshold: 0.86,
      tiltStrength: 0.26,
      saturation: 1.09,
      exposure: 1.04,
      vignetteColor: new THREE.Color('#041520'),
      vignetteStrength: 0.24,
      dayShadowTint: new THREE.Color('#BEDFF2'),
      dayHighlightTint: new THREE.Color('#FFF2D4'),
      duskTint: new THREE.Color('#7C9EE6'),
    },
  },
  land: {
    dayBg: new THREE.Color('#274A2E'),
    nightBg: new THREE.Color('#14100A'),
    fogColor: new THREE.Color('#39633E'),
    sunColor: '#FFF2D6',
    sunIntensity: 2.52,
    hemiSky: '#FFF7E0',
    hemiGround: '#3A5428',
    hemiIntensity: 0.68,
    fillIntensity: 0.26,
    post: {
      bloomStrength: 0.18,
      bloomThreshold: 1.12,
      tiltStrength: 0.4,
      saturation: 1.06,
      exposure: 1.02,
      vignetteColor: new THREE.Color('#182414'),
      vignetteStrength: 0.16,
      dayShadowTint: new THREE.Color('#EDF5E1'),
      dayHighlightTint: new THREE.Color('#FFFBF0'),
      duskTint: new THREE.Color('#D99B66'),
    },
  },
  sky: {
    dayBg: new THREE.Color('#133B5C'),
    nightBg: new THREE.Color('#040817'),
    fogColor: new THREE.Color('#24587A'),
    sunColor: '#FFF4E0',
    sunIntensity: 2.38,
    hemiSky: '#EAF4FF',
    hemiGround: '#7A6A8E',
    hemiIntensity: 0.76,
    fillIntensity: 0.3,
    post: {
      bloomStrength: 0.2,
      bloomThreshold: 1.08,
      tiltStrength: 0.38,
      saturation: 1.06,
      exposure: 1.02,
      vignetteColor: new THREE.Color('#0C223B'),
      vignetteStrength: 0.16,
      dayShadowTint: new THREE.Color('#E8F4FF'),
      dayHighlightTint: new THREE.Color('#FFF7F2'),
      duskTint: new THREE.Color('#A5C4FF'),
    },
  },
};

export class DioramaRenderer {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;

  private readonly container: HTMLElement;
  private readonly postProcessor: DioramaPostProcessor;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunOffset = new THREE.Vector3(-22.0, 10.5, 5.5);
  private envRT: THREE.WebGLRenderTarget | null = null;

  private isMobileProfile = false;
  private currentRealm: RealmId = 'water';
  private baseTarget = new THREE.Vector3(0, 0.25, 0.2);
  private lookAhead = new THREE.Vector2(0, 0);
  private boatScreenProj = new THREE.Vector3();
  private smoothBoatUV = new THREE.Vector2(0.5, 0.46);
  private readonly shadowExtent = 16.5;
  private readonly shadowRes: number;

  constructor(container: HTMLElement, preserveDrawingBuffer = false) {
    this.container = container;
    const width = Math.max(320, container.clientWidth || window.innerWidth || 390);
    const height = Math.max(240, container.clientHeight || window.innerHeight || 640);
    this.isMobileProfile = width < 768;

    this.scene = new THREE.Scene();
    this.scene.background = THEME_VISUALS.water.dayBg.clone();
    this.scene.fog = new THREE.Fog('#12685E', 18, 52);

    // Góc máy Diorama V10 (Thủy Giới ống kính telephoto 26°/33° bắt trọn 2 mái nhà tới đầm sen; Lục/Thiên giữ 34°/40°)
    const aspect = width / height;
    const isPortrait = aspect < 0.78;
    const fov = this.currentRealm === 'water' ? (isPortrait ? 38 : 26) : isPortrait ? 40 : 34;
    const dist = this.currentRealm === 'water' ? (isPortrait ? 33.5 : 29.0) : isPortrait ? 23.6 : 18.8;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.5, 220);
    this.camera.position.set(0, Math.sin(PITCH_RAD) * dist, Math.cos(PITCH_RAD) * dist);
    this.camera.lookAt(this.baseTarget);

    const effectiveDpr = Math.min(2.0, Math.max(1.5, window.devicePixelRatio || 1.5));

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('data-testid', 'thien-thu-webgl-canvas');
    container.appendChild(canvas);

    // Ánh sáng bầu trời dịu (tỉ lệ 3.5:1 với nắng xiên tạo khối sắc nét)
    this.hemiLight = new THREE.HemisphereLight('#E8FFFC', '#1B5E5A', 0.72);
    this.scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight('#E0F2FE', 0.28);
    this.fillLight.position.set(9.5, 8.5, -7.5);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    this.shadowRes = this.isMobileProfile ? 1024 : 2048;
    this.sunLight = new THREE.DirectionalLight('#FFE4B0', 2.85);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = !this.isMobileProfile || this.currentRealm === 'water';
    this.sunLight.shadow.mapSize.set(this.shadowRes, this.shadowRes);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 65;
    this.sunLight.shadow.camera.left = -this.shadowExtent;
    this.sunLight.shadow.camera.right = this.shadowExtent;
    this.sunLight.shadow.camera.top = this.shadowExtent;
    this.sunLight.shadow.camera.bottom = -this.shadowExtent;
    this.sunLight.shadow.radius = 2.8;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.032;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Ánh sáng môi trường nhẹ (IBL) cho độ phản chiếu kim loại vàng trên Ngọc Ấn Bộ Thủ 3D
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.45;
    roomEnv.dispose();
    pmrem.dispose();

    this.postProcessor = new DioramaPostProcessor(this.renderer, width, height, effectiveDpr);
    this.setRealmMood('water', 0, 0.25);
  }

  private updateCameraProjectionForRealm(): void {
    const aspect = this.camera.aspect || 1;
    const isPortrait = aspect < 0.78;
    const targetFov =
      this.currentRealm === 'water' ? (isPortrait ? 38 : 26) : isPortrait ? 40 : 34;
    if (this.camera.fov !== targetFov) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public setRealmMood(realm: RealmId, nightFactor: number, healRatio: number): void {
    const realmChanged = this.currentRealm !== realm;
    this.currentRealm = realm;
    if (realmChanged) {
      this.updateCameraProjectionForRealm();
    }
    const tv = THEME_VISUALS[realm];
    const bg = tv.dayBg.clone().lerp(tv.nightBg, nightFactor * 0.85);
    if (healRatio > 0.75 && realm !== 'sky') {
      bg.lerp(new THREE.Color('#D97706'), (healRatio - 0.75) * 0.14);
    }
    this.scene.background = bg;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(bg).lerp(tv.fogColor, 0.45);
    }

    this.sunLight.color.set(tv.sunColor);
    this.sunLight.intensity = tv.sunIntensity * (1 - nightFactor * 0.42 + healRatio * 0.08);
    this.sunLight.castShadow = !this.isMobileProfile || realm === 'water';
    this.hemiLight.color.set(tv.hemiSky);
    this.hemiLight.groundColor.set(tv.hemiGround);
    this.hemiLight.intensity = tv.hemiIntensity * (1 - nightFactor * 0.22);
    this.fillLight.intensity = tv.fillIntensity * (1 - nightFactor * 0.2);

    this.postProcessor.setTheme(tv.post, nightFactor);
  }

  public updateCameraFollow(
    focusX: number,
    focusZ: number,
    vx: number,
    vz: number,
    shakeOffset: [number, number, number],
    dt: number
  ): void {
    const aspect = this.camera.aspect || 1;
    const isPortrait = aspect < 0.78;
    const isWater = this.currentRealm === 'water';
    const dist = isWater ? (isPortrait ? 33.5 : 29.0) : isPortrait ? 23.6 : 18.8;

    // Look-ahead mượt theo hướng di chuyển giống CameraRig rM của Frog Ferry
    const laAlpha = 1 - Math.exp(-2.8 * dt);
    const desiredLaX = THREE.MathUtils.clamp(vx * 0.26, -1.6, 1.6);
    const desiredLaZ = THREE.MathUtils.clamp(vz * 0.26, -1.6, 1.6);
    this.lookAhead.x = THREE.MathUtils.lerp(this.lookAhead.x, desiredLaX, laAlpha);
    this.lookAhead.y = THREE.MathUtils.lerp(this.lookAhead.y, desiredLaZ, laAlpha);

    const followScale = isWater ? (isPortrait ? 0.42 : 0.26) : isPortrait ? 0.44 : 0.42;
    const zBias = isWater ? (isPortrait ? 1.65 : 1.1) : 0.55;
    const desiredTargetX = focusX * followScale + this.lookAhead.x;
    const desiredTargetZ = focusZ * followScale - zBias + this.lookAhead.y;

    const alpha = 1 - Math.exp(-4.8 * dt);
    this.baseTarget.x = THREE.MathUtils.lerp(this.baseTarget.x, desiredTargetX, alpha);
    this.baseTarget.z = THREE.MathUtils.lerp(this.baseTarget.z, desiredTargetZ, alpha);

    this.camera.position.set(
      this.baseTarget.x + shakeOffset[0],
      Math.sin(PITCH_RAD) * dist + shakeOffset[1],
      this.baseTarget.z + Math.cos(PITCH_RAD) * dist + shakeOffset[2]
    );
    this.camera.lookAt(this.baseTarget.x, 0.25, this.baseTarget.z);
    this.camera.updateMatrixWorld();

    // Khóa bóng đổ vào lưới texel để không bao giờ bị rung viền (Shadow Texel-Snapping)
    const step = (this.shadowExtent * 2) / this.shadowRes;
    const snappedX = Math.round(this.baseTarget.x / step) * step;
    const snappedZ = Math.round(this.baseTarget.z / step) * step;
    this.sunLight.target.position.set(snappedX, 0, snappedZ);
    this.sunLight.position.set(
      snappedX + this.sunOffset.x,
      this.sunOffset.y,
      snappedZ + this.sunOffset.z
    );
    this.sunLight.target.updateMatrixWorld();

    // Cập nhật vị trí UV thuyền trên màn hình cho ống kính Tilt-Shift GPU
    this.boatScreenProj.set(focusX, 0.35, focusZ).project(this.camera);
    const uvAlpha = 1 - Math.exp(-8.5 * dt);
    this.smoothBoatUV.x = THREE.MathUtils.lerp(
      this.smoothBoatUV.x,
      this.boatScreenProj.x * 0.5 + 0.5,
      uvAlpha
    );
    this.smoothBoatUV.y = THREE.MathUtils.lerp(
      this.smoothBoatUV.y,
      this.boatScreenProj.y * 0.5 + 0.5,
      uvAlpha
    );
    this.postProcessor.setBoatScreenUV(this.smoothBoatUV.x, this.smoothBoatUV.y);
  }

  public resize(): void {
    const width = Math.max(320, this.container.clientWidth || window.innerWidth || 390);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight || 640);
    this.isMobileProfile = width < 768;
    const aspect = width / height;
    const isPortrait = aspect < 0.78;
    this.camera.fov =
      this.currentRealm === 'water' ? (isPortrait ? 38 : 26) : isPortrait ? 40 : 34;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const effectiveDpr = Math.min(2.0, Math.max(1.5, window.devicePixelRatio || 1.5));
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(effectiveDpr);
    this.postProcessor.resize(width, height, effectiveDpr);
    this.setRealmMood(this.currentRealm, 0, 0.25);
  }

  public renderFrame(): void {
    this.postProcessor.render(this.scene, this.camera);
  }

  public getStats(): RendererStats {
    return {
      drawCalls: (this.postProcessor.lastSceneDrawCalls || this.renderer.info.render.calls) + 5,
      triangles: this.postProcessor.lastSceneTriangles || this.renderer.info.render.triangles,
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
      isMobileProfile: this.isMobileProfile,
    };
  }

  public dispose(): void {
    this.envRT?.dispose();
    this.postProcessor.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
