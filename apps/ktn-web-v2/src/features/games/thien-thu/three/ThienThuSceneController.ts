import * as THREE from 'three';
import { ScreenShake, TimeScaleController } from '../core/GameFeel';
import { HanziCraftEngine } from '../core/HanziCraftEngine';
import { resolveSeedFromLocation } from '../core/SeededRng';
import { ThienThuAudio } from '../core/ThienThuAudio';
import { getPilotStageById } from '../data/thienThuStageData';
import type { EngineStateSnapshot, GamePhaseId, StageSpec } from '../types/thienThu.types';
import { createBiomeAdapter, type BiomeAdapter } from './BiomeAdapters';
import { createHanziArtifactRig } from './HanziArtifactFactory';
import {
  createCompanionCrewRig,
  createInkBlobRig,
  createMacChuRig,
  type CompanionCrewRig,
  type InkBlobRig,
  type MacChuRig,
} from './CharacterFactory';
import { DioramaRenderer } from './DioramaRenderer';
import { GlyphTextureCache } from './GlyphTextureCache';
import { preloadPopupAtlases } from './PopUpStandeeKit';
import {
  createBoat8DirSpriteRig,
  createHeartLampLandmark,
  createHouseRig,
  createRadicalCubeMesh,
  createVehicleRig,
  type HouseStructureRig,
  type PlayerVehicleRig,
} from './VehicleAndPropFactory';

declare global {
  interface Window {
    __THREE_GAME_TEST_HOOKS__?: {
      getState: () => EngineStateSnapshot & {
        playerPos: [number, number, number];
        drawCalls: number;
        triangles: number;
        isMobileProfile: boolean;
      };
      advanceTime: (ms: number) => void;
      loadStage: (stageId: StageSpec['id'], seed?: number) => void;
      skipIntro: () => void;
      forcePhase: (phase: GamePhaseId) => void;
      debugAutoForgeNext: () => boolean;
      debugTriggerVictory: () => void;
    };
  }
}

export interface SceneControllerCallbacks {
  onSnapshot: (snapshot: EngineStateSnapshot) => void;
  onStageSelectRequested?: (stageId: StageSpec['id']) => void;
}

/**
 * Điều phối toàn bộ vòng lặp 60Hz, tương tác 1 chạm trên Canvas/Joystick,
 * đồng bộ trạng thái Three.js ↔ React HUD và cổng kiểm thử tự động.
 */
export class ThienThuSceneController {
  private readonly rendererCore: DioramaRenderer;
  private readonly textures = new GlyphTextureCache();
  private readonly screenShake = new ScreenShake();
  private readonly timeScale = new TimeScaleController();
  private readonly callbacks: SceneControllerCallbacks;

  private engine!: HanziCraftEngine;
  private biome: BiomeAdapter | null = null;
  private playerRoot = new THREE.Group();
  private vehicleRig: PlayerVehicleRig | null = null;
  private crewRig: CompanionCrewRig | null = null;
  private macChuRig: MacChuRig | null = null;
  private heartLamp: { root: THREE.Group; flameOrb: THREE.Mesh } | null = null;
  private healWaveRing: THREE.Mesh;
  private healWaveProgress = 1;

  private houseRigs = new Map<string, HouseStructureRig>();
  private houseShieldStrokeMemo = new Map<string, number>();
  private splitMeshes = new Map<string, THREE.Object3D>();
  private radicalMeshes = new Map<string, THREE.Object3D>();
  private inkBlobRigs = new Map<string, InkBlobRig>();
  private cargoDeckMeshes: THREE.Object3D[] = [];
  private forgedMonumentMeshes: THREE.Object3D[] = [];
  private cargoDeckSignature = '';
  private forgedSignature = '';
  private lastSealStampTs = 0;
  private isPaused = false;

  private posX = 0;
  private posY = 0.08;
  private posZ = 4.6;
  private velY = 0;
  private lastVelX = 0;
  private lastVelZ = 0;
  private headingAngle = Math.PI;
  private elapsedSec = 0;
  private accumulator = 0;
  private lastFrameMs = 0;
  private rafId = 0;
  private snapshotTick = 0;
  private destroyed = false;

  // Input sources (joystick + canvas tap target + keyboard)
  private joyX = 0;
  private joyZ = 0;
  private keysDown = new Set<string>();
  private pointerTarget: [number, number] | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);

  constructor(
    container: HTMLElement,
    initialStageId: StageSpec['id'],
    callbacks: SceneControllerCallbacks,
    preserveDrawingBuffer = false
  ) {
    this.callbacks = callbacks;
    this.rendererCore = new DioramaRenderer(container, preserveDrawingBuffer);

    // Sóng sáng chữ Hán chữa lành kiểu Okami (vòng gợn thanh mảnh 1.6s)
    const ringGeo = new THREE.RingGeometry(0.76, 0.88, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#FEF08A',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.healWaveRing = new THREE.Mesh(ringGeo, ringMat);
    this.healWaveRing.position.y = 0.25;
    this.rendererCore.scene.add(this.healWaveRing);

    this.loadStage(initialStageId, resolveSeedFromLocation());
    preloadPopupAtlases(() => {
      if (!this.destroyed) {
        this.rendererCore.renderFrame();
      }
    });
    this.bindInputListeners();
    this.registerTestHooks();
    this.startLoop();
  }

  public loadStage(stageId: StageSpec['id'], seed = 202612, retryLotus = false): void {
    const stage = getPilotStageById(stageId);
    this.engine = new HanziCraftEngine(stage, seed, retryLotus);
    this.rebuildSceneForStage(stage);
    this.emitSnapshot(true);
    this.rendererCore.renderFrame();
  }

  private clearStageActors(): void {
    if (this.biome) {
      this.biome.dispose();
      this.biome = null;
    }
    this.playerRoot.removeFromParent();
    this.playerRoot = new THREE.Group();
    this.vehicleRig = null;
    this.crewRig = null;

    if (this.macChuRig) {
      this.macChuRig.root.removeFromParent();
      this.macChuRig = null;
    }
    if (this.heartLamp) {
      this.heartLamp.root.removeFromParent();
      this.heartLamp = null;
    }
    for (const h of this.houseRigs.values()) h.root.removeFromParent();
    this.houseRigs.clear();
    this.houseShieldStrokeMemo.clear();

    for (const m of this.splitMeshes.values()) m.removeFromParent();
    this.splitMeshes.clear();

    for (const m of this.radicalMeshes.values()) m.removeFromParent();
    this.radicalMeshes.clear();

    for (const b of this.inkBlobRigs.values()) b.root.removeFromParent();
    this.inkBlobRigs.clear();

    this.cargoDeckMeshes = [];
    this.cargoDeckSignature = '';
    for (const fm of this.forgedMonumentMeshes) fm.removeFromParent();
    this.forgedMonumentMeshes = [];
    this.forgedSignature = '';
  }

  private rebuildSceneForStage(stage: StageSpec): void {
    this.clearStageActors();
    this.screenShake.reset();
    this.timeScale.reset();

    const scene = this.rendererCore.scene;
    this.biome = createBiomeAdapter(stage.realm, scene);
    const isWaterIntegrated = stage.realm === 'water';

    this.posX = 0;
    this.posZ = stage.realm === 'sky' ? 4.9 : isWaterIntegrated ? 3.0 : 4.4;
    this.posY =
      this.biome.getSurfaceHeight(this.posX, this.posZ) + (stage.realm === 'sky' ? 0.42 : 0);
    this.velY = 0;
    this.headingAngle = Math.PI;
    this.pointerTarget = null;
    this.engine.setPlayerPosition(this.posX, this.posZ);

    // Ngọn Đèn Tâm Hỏa trung tâm (trên Thủy Giới V10 đặt khớp vào Thạch Đăng của bản đồ nền)
    this.heartLamp = createHeartLampLandmark(isWaterIntegrated);
    const lampX = isWaterIntegrated ? 0.55 : 0;
    const lampZ = isWaterIntegrated ? -5.8 : stage.realm === 'sky' ? 0.2 : 0;
    const centerGroundY =
      stage.realm === 'land'
        ? Math.max(0.05, this.biome.getSurfaceHeight(lampX, lampZ) - 0.14)
        : stage.realm === 'sky'
        ? this.biome.getSurfaceHeight(lampX, lampZ)
        : 0;
    this.heartLamp.root.position.set(lampX, centerGroundY, lampZ);
    scene.add(this.heartLamp.root);

    // Phương tiện + Bộ Ba Đồng Hành (Thủy Giới V10 dùng thuyền 8 hướng từ Gemini không dùng khối nhựa)
    if (isWaterIntegrated) {
      this.vehicleRig = createBoat8DirSpriteRig();
      this.crewRig = null;
      this.playerRoot.add(this.vehicleRig.root);
      this.playerRoot.position.set(this.posX, this.posY, this.posZ);
      this.playerRoot.rotation.y = 0;
    } else {
      this.vehicleRig = createVehicleRig(stage.vehicleId);
      this.crewRig = createCompanionCrewRig();
      const seatY = stage.realm === 'land' ? 0.56 : 0.44;
      this.crewRig.root.position.set(0, seatY, -0.05);
      this.playerRoot.add(this.vehicleRig.root, this.crewRig.root);
      this.playerRoot.position.set(this.posX, this.posY, this.posZ);
      this.playerRoot.rotation.y = this.headingAngle;
    }
    scene.add(this.playerRoot);

    // Nhà dân làng & Khuê Văn Đài (Thủy Giới V10 dùng hoành phi khiên chữ đồng bộ với nhà trên tranh nền)
    const houseRotations: Record<string, number> = {
      house_me_tan: 0.44,
      house_ben_tre: -0.5,
      house_me_con: 0.48,
      house_cu_can: -0.52,
      khue_van_dai: -0.38,
      dao_nguyen_am: 0.42,
    };
    for (const h of stage.houses) {
      const rig = createHouseRig(h, this.textures, stage.realm, isWaterIntegrated);
      rig.root.rotation.y = isWaterIntegrated ? 0 : houseRotations[h.id] ?? 0;
      if (h.id === 'khue_van_dai') {
        rig.root.scale.setScalar(0.84);
      }
      if (stage.realm === 'land') {
        rig.root.position.y = Math.max(0.14, this.biome.getSurfaceHeight(h.position[0], h.position[1]) - 0.04);
      } else if (stage.realm === 'sky') {
        rig.root.position.y = this.biome.getSurfaceHeight(h.position[0], h.position[1]) - 0.02;
      } else {
        rig.root.position.y = 0.02;
      }
      scene.add(rig.root);
      this.houseRigs.set(h.id, rig);
      this.houseShieldStrokeMemo.set(h.id, h.totalStrokes);
    }

    // Các nút tách chữ Bút Thần (Thiên Giới) dùng Cổ Vật 3D sống động (雷 & 闷)
    for (const s of stage.reverseSplits) {
      const rig = createHanziArtifactRig(s.corruptedGlyph, {
        realm: 'sky',
        showPinyin: true,
        withPedestal: true,
        isCorrupted: true,
        textures: this.textures,
      });
      rig.scale.setScalar(s.isBossCore ? 1.24 : 1.08);
      const sY = this.biome.getSurfaceHeight(s.position[0], s.position[1]) + 0.14;
      rig.position.set(s.position[0], sY, s.position[1]);
      scene.add(rig);
      this.splitMeshes.set(s.id, rig);
    }

    // Mặc Chủ xuất hiện gọn bên thềm Khuê Văn Đài (không đè chữ 闷)
    if (stage.realm === 'sky') {
      this.macChuRig = createMacChuRig();
      this.macChuRig.root.position.set(3.45, this.biome.getSurfaceHeight(3.45, -0.15) + 0.04, -0.15);
      scene.add(this.macChuRig.root);
    }

    this.syncDynamicActors(this.engine.getSnapshot());
    this.rendererCore.setRealmMood(stage.realm, 0, 0.25);
    this.rendererCore.updateCameraFollow(this.posX, this.posZ, 0, 0, [0, 0, 0], 1);
  }

  private syncDynamicActors(snap: EngineStateSnapshot): void {
    const scene = this.rendererCore.scene;

    // 1. Khối bộ thủ ngoài bản đồ
    const activeUids = new Set<string>();
    for (const r of snap.spawnedRadicals) {
      if (r.collected) {
        const existing = this.radicalMeshes.get(r.uid);
        if (existing) {
          existing.removeFromParent();
          this.radicalMeshes.delete(r.uid);
        }
        continue;
      }
      activeUids.add(r.uid);
      let mesh = this.radicalMeshes.get(r.uid);
      if (!mesh) {
        mesh = createRadicalCubeMesh(
          r.glyph,
          r.pinyin,
          r.colorHex,
          !snap.prestigeNoPinyin,
          this.textures,
          snap.realm,
          true
        );
        let dispX = r.position[0];
        let dispZ = r.position[1];
        if (snap.realm === 'land') {
          // Đảm bảo bộ thủ không rơi vào lòng suối chéo mới hay đè lên cầu chính
          const streamX = 1.65 + (dispZ - 0.5) * 0.34 + Math.sin(dispZ * 0.42) * 0.85;
          if (Math.abs(dispX - streamX) < 1.95) {
            dispX = dispX < streamX ? streamX - 2.2 : streamX + 2.2;
          }
        } else if (snap.realm === 'water') {
          // Kẹp hoàn toàn vào lòng hồ mở thoáng rộng, né trọn vẹn 3 đảo đá rêu & nhà sàn
          dispX = THREE.MathUtils.clamp(dispX, -6.0, 5.4);
          dispZ = THREE.MathUtils.clamp(dispZ, -2.0, 5.8);
          if (dispX < -2.4 && dispZ < -0.2) {
            dispZ = 0.85;
          }
          if (dispX > 4.0 && dispZ < -1.2) {
            dispZ = -0.4;
          }
          const dxL = dispX - 0.55;
          const dzL = dispZ + 5.8;
          const dL = Math.hypot(dxL, dzL);
          if (dL < 2.45 && dL > 0.001) {
            dispX = 0.55 + (dxL / dL) * 2.55;
            dispZ = -5.8 + (dzL / dL) * 2.55;
          }
          r.position[0] = dispX;
          r.position[1] = dispZ;
        }
        const yBase = this.biome
          ? this.biome.getSurfaceHeight(dispX, dispZ) + (snap.realm === 'water' ? 0.04 : 0.14)
          : 0.14;
        mesh.position.set(dispX, yBase, dispZ);
        scene.add(mesh);
        this.radicalMeshes.set(r.uid, mesh);
        this.biome?.registerSealShadow?.(dispX, dispZ, 0.64);
      }
    }

    // 2. Bộ thủ chở trên khoang phương tiện
    const sig = `${snap.realm}:${snap.prestigeNoPinyin ? '1' : '0'}:${snap.cargo.map((c) => c.glyph).join(',')}`;
    if (sig !== this.cargoDeckSignature && this.vehicleRig) {
      this.cargoDeckSignature = sig;
      for (const m of this.cargoDeckMeshes) m.removeFromParent();
      this.cargoDeckMeshes = [];
      snap.cargo.forEach((c, idx) => {
        if (!this.vehicleRig) return;
        if (this.vehicleRig.isScreenAlignedSprite) {
          // Viên Ngọc Ấn Thư Pháp tròn phát sáng bay nối đuôi theo thuyền (không che Bộ Ba Đồng Hành)
          const medallionGroup = new THREE.Group();
          const badgeTex = this.textures.getFloatingCalligraphyBadgeTexture(
            c.glyph,
            c.pinyin,
            c.colorHex,
            !snap.prestigeNoPinyin,
            false
          );
          const medallion = new THREE.Mesh(
            new THREE.PlaneGeometry(0.76, 0.76),
            new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, side: THREE.DoubleSide })
          );
          medallion.rotation.x = -Math.PI / 4;
          medallion.renderOrder = 8;
          const haloRing = new THREE.Mesh(
            new THREE.RingGeometry(0.36, 0.44, 24),
            new THREE.MeshBasicMaterial({
              color: '#FDE047',
              transparent: true,
              opacity: 0.55,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          haloRing.rotation.x = -Math.PI / 4;
          haloRing.position.z = -0.02;
          haloRing.renderOrder = 7;
          medallionGroup.add(haloRing, medallion);

          const trailDist = 1.45 + idx * 0.74;
          medallionGroup.position.set(
            -Math.sin(this.headingAngle) * trailDist,
            0.42,
            -Math.cos(this.headingAngle) * trailDist
          );
          this.playerRoot.add(medallionGroup);
          this.cargoDeckMeshes.push(medallionGroup);
          return;
        }

        const mount = this.vehicleRig.cargoMounts[idx] ?? new THREE.Vector3(0, 0.55, 0);
        const mini = createRadicalCubeMesh(
          c.glyph,
          c.pinyin,
          c.colorHex,
          !snap.prestigeNoPinyin,
          this.textures,
          snap.realm,
          false
        );
        mini.scale.setScalar(0.54);
        mini.position.copy(mount);
        this.playerRoot.add(mini);
        this.cargoDeckMeshes.push(mini);
      });
    }

    // 2b. Pháp Bảo Chữ Đúc 3D xuất hiện quanh đài trung tâm mỗi khi đúc xong chữ mới
    const fSig = `${snap.realm}:${snap.forgedHistory.map((f) => f.glyph).join(',')}`;
    if (fSig !== this.forgedSignature) {
      this.forgedSignature = fSig;
      for (const fm of this.forgedMonumentMeshes) fm.removeFromParent();
      this.forgedMonumentMeshes = [];
      snap.forgedHistory.slice(0, 4).forEach((item, idx) => {
        const monument = createHanziArtifactRig(item.glyph, {
          realm: snap.realm,
          showPinyin: !snap.prestigeNoPinyin,
          withPedestal: true,
          textures: this.textures,
        });
        const ang = snap.realm === 'water' ? 0.35 + idx * 0.72 : -Math.PI * 0.72 + idx * 0.65;
        const rad = snap.realm === 'water' ? 2.15 : 2.55;
        const hlPos = this.heartLamp?.root.position ?? new THREE.Vector3(0, 0, 0);
        const mx = hlPos.x + Math.cos(ang) * rad;
        const mz = hlPos.z + Math.sin(ang) * rad;
        const my = this.biome ? this.biome.getSurfaceHeight(mx, mz) + (snap.realm === 'water' ? 0.04 : 0.16) : 0.16;
        monument.position.set(mx, my, mz);
        monument.scale.setScalar(1.08);
        scene.add(monument);
        this.forgedMonumentMeshes.push(monument);
      });
    }

    // 3. Mặc Thực ban đêm
    for (const b of snap.inkBlobs) {
      if (b.dissolved) {
        const rig = this.inkBlobRigs.get(b.uid);
        if (rig) {
          rig.root.removeFromParent();
          this.inkBlobRigs.delete(b.uid);
        }
        continue;
      }
      let rig = this.inkBlobRigs.get(b.uid);
      if (!rig) {
        rig = createInkBlobRig();
        scene.add(rig.root);
        this.inkBlobRigs.set(b.uid, rig);
      }
      const gy = this.biome ? this.biome.getSurfaceHeight(b.position[0], b.position[1]) : 0.1;
      rig.root.position.set(b.position[0], gy + 0.1, b.position[1]);
    }

    // 4. Cập nhật đĩa khiên chữ nhà dân khi nét bị gặm hoặc vá lại
    for (const h of snap.houses) {
      const prev = this.houseShieldStrokeMemo.get(h.id);
      if (prev !== h.activeStrokes) {
        this.houseShieldStrokeMemo.set(h.id, h.activeStrokes);
        const rig = this.houseRigs.get(h.id);
        if (rig) {
          const mat = rig.shieldDisc.material;
          if (mat instanceof THREE.MeshBasicMaterial) {
            mat.map = this.textures.getShieldTexture(
              h.shieldGlyph,
              h.activeStrokes,
              h.totalStrokes,
              h.activeStrokes < h.totalStrokes
            );
            mat.needsUpdate = true;
          }
        }
      }
    }

    // 5. Trạng thái tách chữ & Mặc Chủ được giải cứu
    for (const s of snap.splitNodes) {
      const mesh = this.splitMeshes.get(s.id);
      if (mesh) {
        mesh.visible = !s.isSplit;
      }
    }

    if (this.macChuRig) {
      this.macChuRig.darkCloakGroup.visible = !snap.macChuAwakened;
      this.macChuRig.awakenedScholarGroup.visible = snap.macChuAwakened;
    }

    // 6. Kích hoạt Đại Ấn Chu Sa (khựng hình 0.12s + rung nhẹ + vòng sáng Okami)
    if (snap.lastSealStamp && snap.lastSealStamp.triggeredAtMs !== this.lastSealStampTs) {
      this.lastSealStampTs = snap.lastSealStamp.triggeredAtMs;
      this.timeScale.triggerHitstop(0.12);
      this.screenShake.addTrauma(0.32);
      this.healWaveProgress = 0;
      this.healWaveRing.position.set(snap.lastSealStamp.worldX, 0.35, snap.lastSealStamp.worldZ);
    }

    // 7. Làm chậm thời gian 3s quay chậm cứu đèn
    if (snap.phase === 'clutch-rescue' && this.timeScale.getSlowMoRemaining() <= 0) {
      this.timeScale.triggerSlowMo(3.0, 0.28);
      this.screenShake.addTrauma(0.42);
    } else if (snap.phase !== 'clutch-rescue' && this.timeScale.getSlowMoRemaining() > 0) {
      this.timeScale.clearSlowMo();
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
  }

  public startFromScrollIntro(): void {
    this.engine.startDayPhase();
    this.emitSnapshot(true);
  }

  public setJoystick(dx: number, dz: number): void {
    this.joyX = dx;
    this.joyZ = dz;
    if (Math.hypot(dx, dz) > 0.08) {
      this.pointerTarget = null;
    }
  }

  public setPrestigeNoPinyin(enabled: boolean): void {
    this.engine.setPrestigeNoPinyin(enabled);
    // Xóa cache khối để vẽ lại mặt khối theo tùy chọn Pinyin
    for (const m of this.radicalMeshes.values()) m.removeFromParent();
    this.radicalMeshes.clear();
    this.emitSnapshot(true);
  }

  public swapCargo(idxA: number, idxB: number): void {
    this.engine.swapCargoOrder(idxA, idxB);
    this.emitSnapshot(true);
  }

  public triggerPrimaryAction(): void {
    const snap = this.engine.getSnapshot();
    if (snap.phase === 'clutch-rescue') {
      const saved = this.engine.triggerClutchSave();
      if (saved) {
        ThienThuAudio.playDaiAnChuSaStamp();
      }
      this.emitSnapshot(true);
      return;
    }

    if (snap.craftableRecipe) {
      const res = this.engine.attemptCraft(false);
      if (res.status === 'crafted' && res.recipe) {
        ThienThuAudio.playDaiAnChuSaStamp();
        ThienThuAudio.speakHanzi(res.recipe.resultGlyph);
        if (res.isVictory) ThienThuAudio.playVictoryFanfare();
      }
      this.emitSnapshot(true);
      return;
    }

    if (snap.reversedRecipeMatch) {
      const res = this.engine.attemptCraft(false);
      if (res.status === 'misconception-hint') {
        ThienThuAudio.playHintSoft();
      }
      this.emitSnapshot(true);
      return;
    }

    if (snap.nearbySplitId) {
      const res = this.engine.attemptBrushSplit(snap.nearbySplitId);
      if (res.ok) {
        ThienThuAudio.playDaiAnChuSaStamp();
      } else {
        ThienThuAudio.playHintSoft();
      }
      this.emitSnapshot(true);
      return;
    }

    if (this.engine.healNearestHouse()) {
      ThienThuAudio.playRadicalPickup(2);
      this.emitSnapshot(true);
    }
  }

  public activateRetryLotus(): void {
    this.engine.activateRetryLotus();
    this.emitSnapshot(true);
  }

  private getMovementVector(): [number, number] {
    let mx = this.joyX;
    let mz = this.joyZ;

    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA')) mx -= 1;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD')) mx += 1;
    if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyW')) mz -= 1;
    if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS')) mz += 1;

    if (Math.hypot(mx, mz) < 0.05 && this.pointerTarget) {
      const dx = this.pointerTarget[0] - this.posX;
      const dz = this.pointerTarget[1] - this.posZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        mx = dx / dist;
        mz = dz / dist;
      } else {
        this.pointerTarget = null;
      }
    }

    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    return [mx, mz];
  }

  public stepFixedSimulation(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const { worldDt } = this.timeScale.step(dt);
    this.elapsedSec += dt;

    if (worldDt > 0) {
      const prevCargoLen = this.engine.getSnapshot().cargo.length;
      const [mx, mz] = this.getMovementVector();
      const baseSpeed = 5.4 * this.engine.getSpeedMultiplier();
      const vx = mx * baseSpeed;
      const vz = mz * baseSpeed;
      this.lastVelX = vx;
      this.lastVelZ = vz;

      if (this.biome && this.engine.getSnapshot().phase !== 'scroll-intro') {
        const phy = this.biome.stepPhysics(
          this.posX,
          this.posY,
          this.posZ,
          this.velY,
          vx,
          vz,
          worldDt
        );
        this.posX = phy.posX;
        this.posY = phy.posY;
        this.posZ = phy.posZ;
        this.velY = phy.velY;

        if (phy.boostEvent === 'bridge-jump') {
          ThienThuAudio.playBridgeJump();
          this.screenShake.addTrauma(0.16);
        } else if (phy.boostEvent === 'wind-boost') {
          ThienThuAudio.playWindBoost();
        }
      }

      if (Math.hypot(vx, vz) > 0.25) {
        const targetYaw = Math.atan2(vx, vz);
        let diff = targetYaw - this.headingAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.headingAngle += diff * Math.min(1, worldDt * 9);
      }

      this.engine.setPlayerPosition(this.posX, this.posZ);
      this.engine.step(worldDt);

      const newCargoLen = this.engine.getSnapshot().cargo.length;
      if (newCargoLen > prevCargoLen) {
        ThienThuAudio.playRadicalPickup(newCargoLen);
      }
    }

    const snap = this.engine.getSnapshot();
    this.syncDynamicActors(snap);

    // Cập nhật vị trí nhân vật & hoạt ảnh phương tiện
    const nightBlend = snap.phase === 'night' || snap.phase === 'clutch-rescue' ? 1 : 0;
    this.playerRoot.position.set(this.posX, this.posY, this.posZ);
    if (!this.vehicleRig?.isScreenAlignedSprite) {
      this.playerRoot.rotation.y = this.headingAngle;
    } else if (this.cargoDeckMeshes.length > 0) {
      this.cargoDeckMeshes.forEach((medallion, idx) => {
        const trailDist = 1.45 + idx * 0.74;
        medallion.position.set(
          -Math.sin(this.headingAngle) * trailDist,
          0.42 + Math.sin(this.elapsedSec * 3.1 + idx * 0.9) * 0.045,
          -Math.cos(this.headingAngle) * trailDist
        );
      });
    }
    const speedMag = Math.hypot(this.getMovementVector()[0], this.getMovementVector()[1]) * 5;
    this.vehicleRig?.animate(this.elapsedSec, speedMag, this.headingAngle, nightBlend);
    this.biome?.setPlayerMotion?.(this.posX, this.posZ, this.headingAngle, speedMag);

    // Thỏ Ngọc xoay tai chỉ hướng về bộ thủ gần nhất chưa nhặt
    if (this.crewRig) {
      this.crewRig.ribbonPivot.rotation.x = Math.sin(this.elapsedSec * 5.2) * 0.22;
      let nearestDist = 999;
      let targetYaw = 0;
      for (const r of snap.spawnedRadicals) {
        if (r.collected) continue;
        const d = Math.hypot(r.position[0] - this.posX, r.position[1] - this.posZ);
        if (d < nearestDist) {
          nearestDist = d;
          targetYaw = Math.atan2(r.position[0] - this.posX, r.position[1] - this.posZ) - this.headingAngle;
        }
      }
      this.crewRig.thoNgocEarPivot.rotation.y = targetYaw;
    }

    // Đong đưa nhẹ giữ mặt chữ Hán luôn hướng rõ camera & chạy hoạt ảnh sống động từng bộ thủ
    for (const [uid, mesh] of this.radicalMeshes.entries()) {
      const seedOffset = uid.charCodeAt(uid.length - 1) * 0.4;
      mesh.rotation.y = Math.sin(this.elapsedSec * 1.4 + seedOffset) * 0.16;
      mesh.position.y += Math.sin(this.elapsedSec * 2.4 + seedOffset) * 0.0022;
      mesh.userData.animateRadical?.(this.elapsedSec + seedOffset);
    }
    for (const fm of this.forgedMonumentMeshes) {
      fm.rotation.y += dt * 0.55;
    }
    for (const mesh of this.splitMeshes.values()) {
      mesh.rotation.y = Math.sin(this.elapsedSec * 1.3) * 0.15;
    }
    for (const [uid, rig] of this.inkBlobRigs.entries()) {
      const s = 1 + Math.sin(this.elapsedSec * 6 + uid.length) * 0.08;
      rig.bodyMesh.scale.set(s, 2 - s, s);
    }

    // Ngọn đèn tâm hỏa nhấp nháy theo số lửa còn lại
    if (this.heartLamp) {
      const ratio = snap.heartLampEmbers / Math.max(1, snap.maxHeartLampEmbers);
      this.heartLamp.flameOrb.scale.setScalar(0.55 + ratio * 0.55 + Math.sin(this.elapsedSec * 4) * 0.04);
    }

    // Hiệu ứng sóng sáng Okami thanh lịch 0.65s
    if (this.healWaveProgress < 1) {
      this.healWaveProgress = Math.min(1, this.healWaveProgress + dt / 0.65);
      const scale = 1 + this.healWaveProgress * 12;
      this.healWaveRing.scale.setScalar(scale);
      const mat = this.healWaveRing.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = (1 - this.healWaveProgress) * 0.36;
      }
    }

    this.biome?.updateVisuals(this.elapsedSec, nightBlend, snap.worldHealRatio);
    this.rendererCore.setRealmMood(snap.realm, nightBlend, snap.worldHealRatio);

    const shake = this.screenShake.update(dt);
    this.rendererCore.updateCameraFollow(
      this.posX,
      this.posZ,
      this.lastVelX,
      this.lastVelZ,
      shake,
      dt
    );

    this.snapshotTick += 1;
    if (this.snapshotTick >= 6) {
      this.snapshotTick = 0;
      this.emitSnapshot(false);
    }
  }

  private emitSnapshot(_force: boolean): void {
    this.callbacks.onSnapshot(this.engine.getSnapshot());
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.destroyed) return;
      if (this.isPaused) {
        this.lastFrameMs = nowMs;
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      if (!this.lastFrameMs) this.lastFrameMs = nowMs;
      const delta = Math.min(0.1, (nowMs - this.lastFrameMs) / 1000);
      this.lastFrameMs = nowMs;

      this.accumulator += delta;
      const fixedStep = 1 / 60;
      while (this.accumulator >= fixedStep) {
        this.stepFixedSimulation(fixedStep);
        this.accumulator -= fixedStep;
      }

      this.rendererCore.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private readonly onResize = (): void => {
    this.rendererCore.resize();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' || e.code === 'Enter') {
      this.triggerPrimaryAction();
      return;
    }
    this.keysDown.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly onCanvasPointerDown = (e: PointerEvent): void => {
    const canvas = this.rendererCore.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.rendererCore.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      this.pointerTarget = [
        THREE.MathUtils.clamp(hit.x, -9.0, 9.0),
        THREE.MathUtils.clamp(hit.z, -8.2, 8.2),
      ];
    }
  };

  private bindInputListeners(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.rendererCore.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
  }

  private registerTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      getState: () => {
        const snap = this.engine.getSnapshot();
        const stats = this.rendererCore.getStats();
        return {
          ...snap,
          playerPos: [this.posX, this.posY, this.posZ],
          placedArtifactCount: this.biome?.getPlacedArtifactIds?.().length ?? 0,
          ...stats,
        };
      },
      advanceTime: (ms: number) => {
        const steps = Math.max(1, Math.round(ms / (1000 / 60)));
        for (let i = 0; i < steps; i += 1) {
          this.stepFixedSimulation(1 / 60);
        }
        this.rendererCore.renderFrame();
        this.emitSnapshot(true);
      },
      loadStage: (stageId, seed = 202612) => {
        this.loadStage(stageId, seed);
        this.callbacks.onStageSelectRequested?.(stageId);
      },
      skipIntro: () => {
        this.startFromScrollIntro();
        this.rendererCore.renderFrame();
      },
      forcePhase: (phase) => {
        this.engine.forcePhaseForTest(phase);
        this.syncDynamicActors(this.engine.getSnapshot());
        this.rendererCore.renderFrame();
        this.emitSnapshot(true);
      },
      debugAutoForgeNext: () => {
        const snap = this.engine.getSnapshot();
        const recipe = snap.stageId === 'stage_6_1_pilot'
          ? (!snap.brushAwakened ? this.engine.stage.recipes[0] : this.engine.stage.recipes[1])
          : this.engine.stage.recipes[snap.forgedHistory.length % this.engine.stage.recipes.length];
        if (!recipe) return false;
        if (snap.stageId === 'stage_6_1_pilot' && recipe.resultGlyph === '间') {
          this.engine.collectRadicalGlyphDirect('⺮');
          this.engine.collectRadicalGlyphDirect('毛');
          this.engine.attemptCraft(true);
          this.engine.attemptBrushSplit('split_men_core');
        }
        for (const c of recipe.components) {
          this.engine.collectRadicalGlyphDirect(c);
        }
        const res = this.engine.attemptCraft(true);
        this.syncDynamicActors(this.engine.getSnapshot());
        this.rendererCore.renderFrame();
        this.emitSnapshot(true);
        return res.status === 'crafted';
      },
      debugTriggerVictory: () => {
        this.engine.forcePhaseForTest('victory');
        this.syncDynamicActors(this.engine.getSnapshot());
        this.rendererCore.renderFrame();
        this.emitSnapshot(true);
      },
    };
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.rendererCore.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDown);
    if (window.__THREE_GAME_TEST_HOOKS__) {
      delete window.__THREE_GAME_TEST_HOOKS__;
    }
    this.clearStageActors();
    this.textures.disposeAll();
    this.rendererCore.dispose();
    ThienThuAudio.stopSpeech();
  }
}
