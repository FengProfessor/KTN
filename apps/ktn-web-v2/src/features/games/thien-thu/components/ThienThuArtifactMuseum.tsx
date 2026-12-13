import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Dices,
  Play,
  Sparkles,
  Sun,
  Moon,
  Sunset,
  Volume2,
  RotateCw,
} from 'lucide-react';
import { ThienThuAudio } from '../core/ThienThuAudio';
import { getPilotStageById } from '../data/thienThuStageData';
import {
  BOTANICAL_FLOWER_CATALOG,
  BOTANICAL_LEAF_CATALOG,
  createBambooWaterwheelRig,
  createBotanicalFlowerGroup,
  createBotanicalLeafGroup,
  type BotanicalFlowerSpeciesId,
  type BotanicalLeafSpeciesId,
} from '../three/BotanicalAndCraftKit';
import { createCompanionCrewRig, createMacChuRig } from '../three/CharacterFactory';
import { GlyphTextureCache } from '../three/GlyphTextureCache';
import {
  createHanziArtifactRig,
  HANZI_ARTIFACT_CATALOG,
  HANZI_COMPOUND_LIST,
  HANZI_RADICAL_LIST,
} from '../three/HanziArtifactFactory';
import {
  RADICAL_WORLD_META,
  type RadicalWorldId,
} from '../three/RadicalSculptureKit';
import {
  createWorldArtifactPreviewMesh,
  REALM_WORLD_ARTIFACTS_150,
  WORLD_ARTIFACT_BY_ID,
} from '../three/RealmWorldArtifactKit';
import { preloadPopupAtlases } from '../three/PopUpStandeeKit';
import type { RealmId } from '../types/thienThu.types';
import {
  createBoatV11ModelRig,
  createHeartLampLandmark,
  createHouseRig,
  createVehicleRig,
} from '../three/VehicleAndPropFactory';
import { preloadWaterV11Assets } from '../three/WaterV11ShaderKit';

export type MuseumTabId = 'radicals' | 'compounds' | 'world' | 'leaves' | 'flowers' | 'vehicles';
export type MuseumLightMood = 'morning' | 'autumn' | 'moonlit';

interface VehicleExhibitItem {
  id: string;
  titleVi: string;
  subtitleVi: string;
  detailVi: string;
}

const VEHICLE_AND_CRAFT_EXHIBITS: VehicleExhibitItem[] = [
  {
    id: 'thanh_ngoc_thuyen',
    titleVi: 'Thanh Liên Ô Bồng Thuyền',
    subtitleVi: 'Thuyền lá liễu Thủy Giới',
    detailVi:
      'Thân gỗ trầm mũi lái cong vút nguyên bản Đông Á, viền ngọc bích, vòm tre Ô Bồng, chèo đuôi cá và đèn lồng lục giác ở mũi.',
  },
  {
    id: 'loc_xa_tieu_hung',
    titleVi: 'Lộc Xa Tiểu Hùng',
    subtitleVi: 'Xe gỗ đầu hươu Lục Giới',
    detailVi:
      'Điêu khắc đầu hươu sao hiền hòa, gạc đồng uốn cong cùng 4 bánh xe nan hoa bọc đồng vượt dốc cầu gãy.',
  },
  {
    id: 'bach_hac_thu_phap',
    titleVi: 'Bạch Hạc Thư Pháp',
    subtitleVi: 'Chim hạc Thiên Giới',
    detailVi:
      'Đôi cánh xếp 6 tầng lông vũ vẩy mực nho ở chóp cánh và đuôi xòe quạt chao liệng qua Khuê Văn Đài.',
  },
  {
    id: 'waterwheel',
    titleVi: 'Guồng Nước Tre Thủy Xa',
    subtitleVi: 'Đạo cụ suối thu Lục Giới',
    detailVi:
      'Bánh xe tre đường kính lớn quay đều múc nước bằng 10 ống bương đặt bên bờ khe suối bậc thang.',
  },
  {
    id: 'khue_van_dai',
    titleVi: 'Khuê Văn Đài Mái Đao Cong',
    subtitleVi: 'Kiến trúc hai tầng Thiên Giới',
    detailVi:
      'Mái ngói cong yên ngựa 4 góc đao vểnh duyên dáng, cửa tròn Khuê Tinh tỏa sáng ấm trên bệ đá cổ.',
  },
  {
    id: 'thach_dang',
    titleVi: 'Thạch Đăng Tâm Hỏa',
    subtitleVi: 'Ngọn đèn trung tâm bản đồ',
    detailVi:
      'Đài sen đá 6 cạnh nâng 6 cột đồng chạm rỗng và ngọn lửa Tâm Hỏa bập bùng ở chính giữa.',
  },
  {
    id: 'crew_trio',
    titleVi: 'Bộ Ba Đồng Hành',
    subtitleVi: 'Tiểu Thư Đồng · Tiểu Hùng · Thỏ Ngọc',
    detailVi:
      'Thư đồng đội nón nan dải lụa đỏ dẫn đường, Tiểu Hùng gấu trúc và Thỏ Ngọc xoay tai dò bộ thủ.',
  },
  {
    id: 'mac_chu',
    titleVi: 'Cậu Bé Mặc Chủ',
    subtitleVi: 'Nhân vật chuyển hóa Thiên Giới',
    detailVi:
      'Từ cậu bé khép mình sau cánh cửa mực (闷) hóa thành học trò rạng rỡ dưới nắng chữ Gian (间).',
  },
];

const LIGHT_MOOD_CONFIG: Record<
  MuseumLightMood,
  { labelVi: string; bgHex: string; floorHex: string; sunHex: string; sunInt: number; hemiSky: string; hemiGround: string; hemiInt: number }
> = {
  morning: {
    labelVi: 'Nắng Sớm Đầm Sen',
    bgHex: '#0D4B54',
    floorHex: '#135E68',
    sunHex: '#FFF6E0',
    sunInt: 2.38,
    hemiSky: '#E8FFFC',
    hemiGround: '#1E5B55',
    hemiInt: 0.72,
  },
  autumn: {
    labelVi: 'Nắng Thu Bậc Thang',
    bgHex: '#4E3F2A',
    floorHex: '#665133',
    sunHex: '#FEF3C7',
    sunInt: 2.45,
    hemiSky: '#FFF9E8',
    hemiGround: '#4B3A21',
    hemiInt: 0.7,
  },
  moonlit: {
    labelVi: 'Đêm Sao Khuê Văn',
    bgHex: '#0F1A3E',
    floorHex: '#19295B',
    sunHex: '#BFDBFE',
    sunInt: 2.32,
    hemiSky: '#E0F2FE',
    hemiGround: '#24305E',
    hemiInt: 0.76,
  },
};

declare global {
  interface Window {
    __THIEN_THU_MUSEUM_HOOKS__?: {
      setTab: (tab: MuseumTabId) => void;
      selectItem: (id: string) => void;
      triggerCombineDemo: () => void;
      randomizeFlora: () => void;
    };
  }
}

export interface ThienThuArtifactMuseumProps {
  onBack: () => void;
  onPlayNow?: () => void;
  initialTab?: MuseumTabId;
}

export const ThienThuArtifactMuseum: React.FC<ThienThuArtifactMuseumProps> = ({
  onBack,
  onPlayNow,
  initialTab = 'radicals',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const texturesRef = useRef<GlyphTextureCache | null>(null);

  const [activeTab, setActiveTab] = useState<MuseumTabId>(initialTab);
  const [selectedRadical, setSelectedRadical] = useState<string>('人');
  const [selectedRadicalWorld, setSelectedRadicalWorld] = useState<'all' | RadicalWorldId>('all');
  const [selectedCompound, setSelectedCompound] = useState<string>('明');
  const [selectedWorldRealm, setSelectedWorldRealm] = useState<RealmId>('water');
  const [selectedWorldArtifact, setSelectedWorldArtifact] = useState<string>('w_24_frog_on_pad');
  const [selectedLeaf, setSelectedLeaf] = useState<BotanicalLeafSpeciesId>('lien-diep-co');
  const [selectedFlower, setSelectedFlower] = useState<BotanicalFlowerSpeciesId>('sen-man-khai');
  const [selectedVehicle, setSelectedVehicle] = useState<string>('thanh_ngoc_thuyen');
  const [floraSeed, setFloraSeed] = useState<number>(17);
  const [lightMood, setLightMood] = useState<MuseumLightMood>('morning');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [combineAnimProgress, setCombineAnimProgress] = useState<number>(0); // 0 = tắt, >0 = đang bay hợp chữ
  const [v12ReadyTick, setV12ReadyTick] = useState<number>(0);

  const threeStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    stageGroup: THREE.Group;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    plinthMesh: THREE.Mesh;
    combineGroups: Array<{ group: THREE.Group; startPos: THREE.Vector3 }>;
    combineResultGroup: THREE.Group | null;
    combineActive: boolean;
    combineElapsed: number;
    animateExtra: ((t: number) => void) | null;
    autoSpin: boolean;
  } | null>(null);

  // Giữ đồng bộ cờ autoSpin không cần khởi tạo lại WebGL
  useEffect(() => {
    if (threeStateRef.current) {
      threeStateRef.current.autoSpin = autoSpin;
    }
  }, [autoSpin]);

  // Khởi tạo WebGLRenderer + OrbitControls 1 lần duy nhất
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const search = typeof window !== 'undefined' ? window.location.search : '';
    const preserveDrawing = search.includes('e2e=1') || search.includes('audit=1');

    const width = Math.max(300, host.clientWidth || 640);
    const height = Math.max(260, host.clientHeight || 420);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(LIGHT_MOOD_CONFIG.morning.bgHex);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.2, 60);
    camera.position.set(2.4, 1.85, 2.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: preserveDrawing,
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio || 1.5)));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('data-testid', 'thien-thu-museum-canvas');
    host.appendChild(canvas);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.4;
    controls.maxDistance = 8.5;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 0.42, 0);
    controls.update();

    const hemiLight = new THREE.HemisphereLight('#E8FFFC', '#1E5B55', 0.72);
    scene.add(hemiLight);

    const fillLight = new THREE.DirectionalLight('#C8E8FF', 0.32);
    fillLight.position.set(3.4, 3.8, -2.6);
    fillLight.castShadow = false;
    scene.add(fillLight);

    const sunLight = new THREE.DirectionalLight('#FFE4B0', 2.85);
    sunLight.position.set(-4.8, 5.4, 4.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 18;
    sunLight.shadow.camera.left = -2.8;
    sunLight.shadow.camera.right = 2.8;
    sunLight.shadow.camera.top = 2.8;
    sunLight.shadow.camera.bottom = -2.8;
    sunLight.shadow.radius = 2.6;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    // Đĩa bệ trưng bày đá ngọc nhẹ dưới mẫu vật
    const plinthMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.92, 0.16, 36),
      new THREE.MeshStandardMaterial({ color: '#0E4C56', roughness: 0.7 })
    );
    plinthMesh.position.y = -0.09;
    plinthMesh.receiveShadow = true;
    scene.add(plinthMesh);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;
    roomEnv.dispose();
    pmrem.dispose();

    texturesRef.current = new GlyphTextureCache();
    preloadPopupAtlases(() => {
      const s = threeStateRef.current;
      if (s) s.renderer.render(s.scene, s.camera);
    });
    void preloadWaterV11Assets().then(() => {
      setV12ReadyTick((n) => n + 1);
      const s = threeStateRef.current;
      if (s) s.renderer.render(s.scene, s.camera);
    });

    threeStateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      stageGroup,
      sunLight,
      hemiLight,
      plinthMesh,
      combineGroups: [],
      combineResultGroup: null,
      combineActive: false,
      combineElapsed: 0,
      animateExtra: null,
      autoSpin,
    };

    const onResize = () => {
      if (!hostRef.current || !threeStateRef.current) return;
      const w = Math.max(300, hostRef.current.clientWidth);
      const h = Math.max(260, hostRef.current.clientHeight);
      threeStateRef.current.camera.aspect = w / h;
      threeStateRef.current.camera.updateProjectionMatrix();
      threeStateRef.current.renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    let lastMs = performance.now();
    let elapsed = 0;
    const loop = (now: number) => {
      const st = threeStateRef.current;
      if (!st) return;
      const dt = Math.min(0.05, (now - lastMs) / 1000);
      lastMs = now;
      elapsed += dt;

      if (st.autoSpin && !st.combineActive) {
        st.stageGroup.rotation.y += dt * 0.48;
      }

      st.animateExtra?.(elapsed);

      if (st.combineActive) {
        st.combineElapsed += dt;
        const progress = Math.min(1, st.combineElapsed / 1.8);
        setCombineAnimProgress(progress);
        if (progress < 0.62) {
          const t = progress / 0.62;
          const ease = 1 - Math.pow(1 - t, 3);
          for (const part of st.combineGroups) {
            part.group.position.lerpVectors(part.startPos, new THREE.Vector3(0, 0.12, 0), ease);
            part.group.scale.setScalar(1 - ease * 0.35);
          }
        } else {
          for (const part of st.combineGroups) part.group.visible = false;
          if (st.combineResultGroup) {
            st.combineResultGroup.visible = true;
            const popT = (progress - 0.62) / 0.38;
            st.combineResultGroup.scale.setScalar(0.6 + Math.sin(popT * Math.PI * 0.6) * 0.55);
          }
          if (progress >= 1) {
            st.combineActive = false;
            if (st.combineResultGroup) st.combineResultGroup.scale.setScalar(1);
          }
        }
      }

      st.controls.update();
      st.renderer.render(st.scene, st.camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      envRT.dispose();
      texturesRef.current?.disposeAll();
      renderer.dispose();
      if (canvas.parentNode === host) host.removeChild(canvas);
      threeStateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cập nhật bầu ánh sáng
  useEffect(() => {
    const st = threeStateRef.current;
    if (!st) return;
    const cfg = LIGHT_MOOD_CONFIG[lightMood];
    st.scene.background = new THREE.Color(cfg.bgHex);
    st.sunLight.color.set(cfg.sunHex);
    st.sunLight.intensity = cfg.sunInt;
    st.hemiLight.color.set(cfg.hemiSky);
    st.hemiLight.groundColor.set(cfg.hemiGround);
    st.hemiLight.intensity = cfg.hemiInt;
    if (st.plinthMesh.material instanceof THREE.MeshStandardMaterial) {
      st.plinthMesh.material.color.set(cfg.floorHex);
    }
  }, [lightMood]);

  // Dựng lại vật thể 3D trên bàn xoay mỗi khi đổi tab / mẫu vật / hạt giống
  useEffect(() => {
    const st = threeStateRef.current;
    const textures = texturesRef.current;
    if (!st || !textures) return;

    while (st.stageGroup.children.length > 0) {
      st.stageGroup.remove(st.stageGroup.children[0]);
    }
    st.stageGroup.rotation.set(0, 0, 0);
    st.combineGroups = [];
    st.combineResultGroup = null;
    st.combineActive = false;
    st.animateExtra = null;
    setCombineAnimProgress(0);

    if (activeTab === 'radicals') {
      const meta = HANZI_ARTIFACT_CATALOG[selectedRadical];
      const rig = createHanziArtifactRig(selectedRadical, {
        realm: meta?.preferredRealm ?? 'water',
        showPinyin: true,
        withPedestal: true,
        forMuseum: true,
        textures,
      });
      rig.scale.setScalar(1.25);
      rig.position.y = 0.0;
      st.stageGroup.add(rig);
      st.animateExtra = (t) => rig.userData.animateRadical?.(t);
      st.camera.position.set(1.65, 1.42, 2.55);
      st.controls.target.set(0, 0.54, 0);
    } else if (activeTab === 'compounds') {
      const meta = HANZI_ARTIFACT_CATALOG[selectedCompound];
      const resultRig = createHanziArtifactRig(selectedCompound, {
        realm: meta?.preferredRealm ?? 'water',
        showPinyin: true,
        withPedestal: true,
        isCorrupted: meta?.category === 'boss',
        forMuseum: true,
        textures,
      });
      resultRig.scale.setScalar(1.85);
      resultRig.position.y = 0.08;
      st.stageGroup.add(resultRig);
      st.combineResultGroup = resultRig;
      st.camera.position.set(2.1, 1.6, 2.45);
      st.controls.target.set(0, 0.56, 0);
    } else if (activeTab === 'world') {
      const preview = createWorldArtifactPreviewMesh(selectedWorldArtifact);
      preview.position.y = 0.02;
      st.stageGroup.add(preview);
      const popStart = performance.now();
      st.animateExtra = (t) => {
        const age = Math.min(1, (performance.now() - popStart) / 360);
        const fold = 1 - Math.pow(1 - age, 3);
        const pivot = preview.userData.cardPivot as THREE.Object3D | undefined;
        if (pivot) {
          pivot.rotation.x = THREE.MathUtils.lerp(1.1, 0, fold);
        }
        preview.rotation.z = Math.sin(t * 1.7) * 0.02;
      };
      st.camera.position.set(1.85, 1.48, 2.35);
      st.controls.target.set(0, 0.52, 0);
    } else if (activeTab === 'leaves') {
      const leafRig = createBotanicalLeafGroup(selectedLeaf, floraSeed, {
        scale: 1.65,
        moonlit: lightMood === 'moonlit',
      });
      leafRig.position.y = selectedLeaf === 'lo-vi-bong-lau' ? 0 : 0.08;
      st.stageGroup.add(leafRig);
      st.camera.position.set(2.15, 1.65, 2.35);
      st.controls.target.set(0, 0.45, 0);
    } else if (activeTab === 'flowers') {
      const flowerRig = createBotanicalFlowerGroup(selectedFlower, floraSeed, { scale: 2.2 });
      flowerRig.position.y = 0.08;
      st.stageGroup.add(flowerRig);
      st.camera.position.set(1.85, 1.35, 2.05);
      st.controls.target.set(0, 0.35, 0);
    } else {
      // Phương Tiện, Kiến Trúc & Nhân Vật
      if (selectedVehicle === 'thanh_ngoc_thuyen') {
        const rig = createBoatV11ModelRig();
        st.stageGroup.add(rig.root);
        st.animateExtra = (t) => rig.animate(t, 1.8);
        st.camera.position.set(2.8, 2.05, 3.2);
        st.controls.target.set(0, 0.35, 0);
      } else if (
        selectedVehicle === 'loc_xa_tieu_hung' ||
        selectedVehicle === 'bach_hac_thu_phap'
      ) {
        const rig = createVehicleRig(selectedVehicle);
        st.stageGroup.add(rig.root);
        st.animateExtra = (t) => rig.animate(t, 1.8);
        st.camera.position.set(3.2, 2.25, 3.6);
        st.controls.target.set(0, 0.5, 0);
      } else if (selectedVehicle === 'waterwheel') {
        const wheel = createBambooWaterwheelRig();
        wheel.root.position.y = -0.05;
        st.stageGroup.add(wheel.root);
        st.animateExtra = (t) => wheel.animate(t);
        st.camera.position.set(3.2, 2.1, 3.4);
        st.controls.target.set(0, 1.0, 0);
      } else if (selectedVehicle === 'khue_van_dai') {
        const stage6 = getPilotStageById('stage_6_1_pilot');
        const khueVan = createHouseRig(stage6.houses[0], textures, 'sky');
        khueVan.root.position.set(0, -0.08, 0);
        khueVan.root.scale.setScalar(0.68);
        st.stageGroup.add(khueVan.root);
        st.camera.position.set(3.8, 2.8, 4.2);
        st.controls.target.set(0, 1.25, 0);
      } else if (selectedVehicle === 'thach_dang') {
        const lamp = createHeartLampLandmark();
        lamp.root.scale.setScalar(1.25);
        st.stageGroup.add(lamp.root);
        st.camera.position.set(2.4, 1.9, 2.8);
        st.controls.target.set(0, 0.72, 0);
      } else if (selectedVehicle === 'crew_trio') {
        const crew = createCompanionCrewRig();
        crew.root.scale.setScalar(1.85);
        st.stageGroup.add(crew.root);
        st.animateExtra = (t) => {
          crew.ribbonPivot.rotation.x = Math.sin(t * 4) * 0.2;
          crew.thoNgocEarPivot.rotation.y = Math.sin(t * 1.4) * 0.45;
        };
        st.camera.position.set(2.2, 1.7, 2.4);
        st.controls.target.set(0, 0.7, 0);
      } else {
        const macChu = createMacChuRig();
        macChu.darkCloakGroup.visible = false;
        macChu.awakenedScholarGroup.visible = true;
        macChu.root.scale.setScalar(1.35);
        st.stageGroup.add(macChu.root);
        st.camera.position.set(2.1, 1.65, 2.5);
        st.controls.target.set(0, 0.78, 0);
      }
    }

    st.controls.update();
  }, [activeTab, selectedRadical, selectedCompound, selectedWorldArtifact, selectedLeaf, selectedFlower, selectedVehicle, floraSeed, lightMood, v12ReadyTick]);

  // Kích hoạt hoạt ảnh hợp chữ 3D (ví dụ 日 + 月 → 明)
  const triggerCombineDemo = () => {
    const st = threeStateRef.current;
    const textures = texturesRef.current;
    if (!st || !textures || activeTab !== 'compounds') return;

    const meta = HANZI_ARTIFACT_CATALOG[selectedCompound];
    if (!meta || meta.components.length < 2) return;

    // Xóa nhóm ghép cũ nếu đang chạy
    for (const old of st.combineGroups) st.stageGroup.remove(old.group);
    st.combineGroups = [];

    if (st.combineResultGroup) st.combineResultGroup.visible = false;

    const offsets =
      meta.components.length === 3
        ? [
            new THREE.Vector3(-1.35, 0.2, 0),
            new THREE.Vector3(0, 1.15, 0),
            new THREE.Vector3(1.35, 0.2, 0),
          ]
        : [new THREE.Vector3(-1.25, 0.2, 0), new THREE.Vector3(1.25, 0.2, 0)];

    meta.components.forEach((compGlyph, idx) => {
      const part = createHanziArtifactRig(compGlyph, {
        realm: 'museum',
        showPinyin: true,
        withPedestal: true,
        textures,
      });
      part.scale.setScalar(1.35);
      const startPos = offsets[idx] ?? new THREE.Vector3(0, 0.3, 0);
      part.position.copy(startPos);
      st.stageGroup.add(part);
      st.combineGroups.push({ group: part, startPos });
    });

    st.combineElapsed = 0;
    st.combineActive = true;
    ThienThuAudio.speakHanzi(selectedCompound);
  };

  // Hooks phục vụ nghiệm thu Playwright
  useEffect(() => {
    window.__THIEN_THU_MUSEUM_HOOKS__ = {
      setTab: (tab) => setActiveTab(tab),
      selectItem: (id) => {
        if (id in WORLD_ARTIFACT_BY_ID) {
          setActiveTab('world');
          setSelectedWorldRealm(WORLD_ARTIFACT_BY_ID[id].realm);
          setSelectedWorldArtifact(id);
        } else if (id in HANZI_ARTIFACT_CATALOG) {
          const meta = HANZI_ARTIFACT_CATALOG[id];
          if (meta.category === 'radical') {
            setActiveTab('radicals');
            setSelectedRadical(id);
          } else {
            setActiveTab('compounds');
            setSelectedCompound(id);
          }
        } else if (BOTANICAL_LEAF_CATALOG.some((l) => l.id === id)) {
          setActiveTab('leaves');
          setSelectedLeaf(id as BotanicalLeafSpeciesId);
        } else if (BOTANICAL_FLOWER_CATALOG.some((f) => f.id === id)) {
          setActiveTab('flowers');
          setSelectedFlower(id as BotanicalFlowerSpeciesId);
        } else {
          setActiveTab('vehicles');
          setSelectedVehicle(id);
        }
      },
      triggerCombineDemo,
      randomizeFlora: () => setFloraSeed((s) => s + 13),
    };
    return () => {
      if (window.__THIEN_THU_MUSEUM_HOOKS__) {
        delete window.__THIEN_THU_MUSEUM_HOOKS__;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedCompound]);

  const currentInfo = useMemo(() => {
    if (activeTab === 'radicals') {
      const m = HANZI_ARTIFACT_CATALOG[selectedRadical];
      const variantLabel = m.variants && m.variants.length > 0 ? ` · Biến thể: ${m.variants.join(', ')}` : '';
      const tipLabel = m.confusableTipVi ? ` Mẹo nhớ: ${m.confusableTipVi}` : '';
      return {
        badge: `Bộ Thủ · ${m.hanViet}${variantLabel}`,
        title: `${m.glyph} (${m.pinyin}) — ${m.sculptureTitleVi}`,
        desc: `${m.meaningVi}. ${m.storyVi}${tipLabel}`,
        speakGlyph: m.glyph,
      };
    }
    if (activeTab === 'world') {
      const w = WORLD_ARTIFACT_BY_ID[selectedWorldArtifact] ?? REALM_WORLD_ARTIFACTS_150[0];
      const realmName =
        w.realm === 'water' ? 'Thủy Giới' : w.realm === 'land' ? 'Lục Giới' : 'Thiên Giới';
      return {
        badge: `${realmName} · #${String(w.indexInRealm).padStart(2, '0')} · ${w.groupLabelVi}`,
        title: w.nameVi,
        desc: w.descriptionVi,
        speakGlyph: null,
      };
    }
    if (activeTab === 'compounds') {
      const m = HANZI_ARTIFACT_CATALOG[selectedCompound];
      return {
        badge: `${m.components.join(' + ')} = ${m.glyph}`,
        title: `${m.glyph} (${m.pinyin}) — ${m.sculptureTitleVi}`,
        desc: `${m.meaningVi}. ${m.storyVi}`,
        speakGlyph: m.glyph,
      };
    }
    if (activeTab === 'leaves') {
      const l = BOTANICAL_LEAF_CATALOG.find((i) => i.id === selectedLeaf) ?? BOTANICAL_LEAF_CATALOG[0];
      return {
        badge: l.realmLabelVi,
        title: l.nameVi,
        desc: `${l.descriptionVi} (Hạt giống biến thể #${floraSeed})`,
        speakGlyph: null,
      };
    }
    if (activeTab === 'flowers') {
      const f =
        BOTANICAL_FLOWER_CATALOG.find((i) => i.id === selectedFlower) ?? BOTANICAL_FLOWER_CATALOG[0];
      return {
        badge: f.realmLabelVi,
        title: f.nameVi,
        desc: `${f.descriptionVi} (Hạt giống biến thể #${floraSeed})`,
        speakGlyph: null,
      };
    }
    const v =
      VEHICLE_AND_CRAFT_EXHIBITS.find((i) => i.id === selectedVehicle) ??
      VEHICLE_AND_CRAFT_EXHIBITS[0];
    return {
      badge: v.subtitleVi,
      title: v.titleVi,
      desc: v.detailVi,
      speakGlyph: null,
    };
  }, [activeTab, selectedRadical, selectedCompound, selectedWorldArtifact, selectedLeaf, selectedFlower, selectedVehicle, floraSeed]);

  return (
    <div
      data-testid="thien-thu-artifact-museum"
      className="fixed inset-0 z-50 flex flex-col bg-[#08242B] text-[#FFFDF7]"
    >
      {/* Thanh trên cùng */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#051B20]/90 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="museum-back-btn"
            onClick={onBack}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-extrabold text-amber-100 transition hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại</span>
          </button>
          <div>
            <h1 className="font-display text-sm font-black text-amber-200 sm:text-base">
              Bảo Tàng Cổ Vật 3D · 62 Bộ Thủ &amp; 150 Vật Phẩm
            </h1>
            <p className="text-[10.5px] font-medium text-teal-200/80 sm:text-xs">
              Chạm kéo xoay 360° mọi góc độ · Cuộn để phóng cận cảnh từng chi tiết
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoSpin((s) => !s)}
            className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition ${
              autoSpin
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100'
                : 'border-white/15 bg-white/5 text-slate-300'
            }`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{autoSpin ? 'Đang tự xoay' : 'Tạm đứng'}</span>
          </button>

          {(['morning', 'autumn', 'moonlit'] as MuseumLightMood[]).map((m) => {
            const Icon = m === 'morning' ? Sun : m === 'autumn' ? Sunset : Moon;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setLightMood(m)}
                title={LIGHT_MOOD_CONFIG[m].labelVi}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
                  lightMood === m
                    ? 'border-amber-300 bg-amber-400 text-slate-950'
                    : 'border-white/15 bg-white/5 text-amber-100 hover:bg-white/15'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          {onPlayNow && (
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-amber-400 px-3 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-300"
            >
              <Play className="h-3.5 w-3.5 fill-slate-950" />
              <span className="hidden sm:inline">Vào chơi 3D</span>
            </button>
          )}
        </div>
      </header>

      {/* Khu chính: Sân khấu xoay 3D + Bảng chọn 5 ngăn */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_390px]">
        {/* Cột Trái: Sân khấu WebGL 3D OrbitControls */}
        <div className="relative min-h-[290px] min-w-0 flex-1 overflow-hidden lg:min-h-0">
          <div ref={hostRef} className="h-full w-full" />

          {/* Thẻ mô tả nổi đáy sân khấu */}
          <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="pointer-events-auto max-w-lg rounded-2xl border border-amber-300/35 bg-[#061D23]/92 p-3 shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10.5px] font-black text-amber-200">
                  {currentInfo.badge}
                </span>
                {currentInfo.speakGlyph && (
                  <button
                    type="button"
                    onClick={() => ThienThuAudio.speakHanzi(currentInfo.speakGlyph!)}
                    className="inline-flex items-center gap-1 rounded-full bg-teal-500/25 px-2.5 py-0.5 text-[10.5px] font-bold text-teal-100 hover:bg-teal-500/40"
                  >
                    <Volume2 className="h-3 w-3" />
                    <span>Nghe đọc</span>
                  </button>
                )}
              </div>
              <h2 className="mt-1 font-display text-sm font-black text-white sm:text-base">
                {currentInfo.title}
              </h2>
              <p className="mt-0.5 text-[11px] leading-snug text-teal-100/85 sm:text-xs">
                {currentInfo.desc}
              </p>
            </div>

            <div className="pointer-events-auto flex flex-wrap gap-2">
              {activeTab === 'compounds' && (
                <button
                  type="button"
                  data-testid="museum-combine-demo-btn"
                  onClick={triggerCombineDemo}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E03E24] to-[#C2410C] px-4 py-2 text-xs font-black text-white shadow-lg transition hover:brightness-110 active:scale-95"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {combineAnimProgress > 0 && combineAnimProgress < 1
                      ? 'Đang hợp chữ 3D...'
                      : 'Xem phép hợp chữ 3D'}
                  </span>
                </button>
              )}
              {(activeTab === 'leaves' || activeTab === 'flowers') && (
                <button
                  type="button"
                  data-testid="museum-randomize-flora-btn"
                  onClick={() => setFloraSeed((s) => s + 13)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-lg transition hover:bg-emerald-500 active:scale-95"
                >
                  <Dices className="h-4 w-4" />
                  <span>Đổi dáng tự nhiên</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cột Phải: 6 Ngăn Cổ Vật & Chữ Hán */}
        <aside className="flex min-h-0 flex-col overflow-hidden border-t border-white/10 bg-[#0A262D] lg:border-t-0 lg:border-l">
          {/* Thanh chuyển 6 ngăn */}
          <nav className="grid grid-cols-3 gap-1 border-b border-white/10 bg-[#061D23] p-1.5 sm:grid-cols-6">
            {(
              [
                ['radicals', 'Bộ Thủ (62)'],
                ['compounds', 'Chữ Đúc (13)'],
                ['world', '3 Cõi (150)'],
                ['leaves', 'Họ Lá (6)'],
                ['flowers', 'Họ Hoa (6)'],
                ['vehicles', 'Thuyền & Đài'],
              ] as [MuseumTabId, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`museum-tab-${id}`}
                onClick={() => setActiveTab(id)}
                className={`rounded-xl px-1.5 py-2 text-center text-[10px] leading-tight font-extrabold sm:text-[11px] ${
                  activeTab === id
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-teal-100/80 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Danh sách vật thể */}
          <div className="flex-1 overflow-y-auto p-3">
            {activeTab === 'radicals' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedRadicalWorld('all')}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                      selectedRadicalWorld === 'all'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/10 text-teal-100 hover:bg-white/15'
                    }`}
                  >
                    Tất cả (62)
                  </button>
                  {RADICAL_WORLD_META.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setSelectedRadicalWorld(w.id)}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                        selectedRadicalWorld === w.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-teal-100 hover:bg-white/15'
                      }`}
                    >
                      {w.labelVi}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
                  {HANZI_RADICAL_LIST.filter(
                    (item) => selectedRadicalWorld === 'all' || item.world === selectedRadicalWorld
                  ).map((item) => {
                    const active = selectedRadical === item.glyph;
                    return (
                      <button
                        key={item.glyph}
                        type="button"
                        data-testid={`museum-item-${item.glyph}`}
                        onClick={() => {
                          setSelectedRadical(item.glyph);
                          ThienThuAudio.speakHanzi(item.glyph);
                        }}
                        className={`flex flex-col items-center rounded-2xl border p-2 text-center transition ${
                          active
                            ? 'border-amber-300 bg-amber-400/20 text-white shadow-md'
                            : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                        }`}
                      >
                        <span className="font-serif text-2xl font-black text-amber-200">
                          {item.glyph}
                          {item.variants && item.variants[0] ? (
                            <span className="ml-0.5 text-sm font-bold text-teal-200/80">
                              ·{item.variants[0]}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 text-[10px] font-bold">{item.hanViet}</span>
                        <span className="line-clamp-1 text-[9.5px] opacity-75">{item.meaningVi}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'world' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['water', 'Thủy Giới (50)'],
                      ['land', 'Lục Giới (50)'],
                      ['sky', 'Thiên Giới (50)'],
                    ] as [RealmId, string][]
                  ).map(([rId, label]) => (
                    <button
                      key={rId}
                      type="button"
                      data-testid={`museum-world-realm-${rId}`}
                      onClick={() => setSelectedWorldRealm(rId)}
                      className={`rounded-xl py-1.5 text-[10.5px] font-extrabold transition ${
                        selectedWorldRealm === rId
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-white/10 text-teal-100 hover:bg-white/15'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  {REALM_WORLD_ARTIFACTS_150.filter((w) => w.realm === selectedWorldRealm).map(
                    (w) => {
                      const active = selectedWorldArtifact === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          data-testid={`museum-item-${w.id}`}
                          onClick={() => setSelectedWorldArtifact(w.id)}
                          className={`w-full rounded-xl border p-2.5 text-left transition ${
                            active
                              ? 'border-emerald-300 bg-emerald-500/20 text-white shadow-md'
                              : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black">
                              #{String(w.indexInRealm).padStart(2, '0')} · {w.nameVi}
                            </span>
                            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-emerald-200">
                              {w.groupLabelVi}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10.5px] leading-snug opacity-80">
                            {w.descriptionVi}
                          </p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            )}

            {activeTab === 'compounds' && (
              <div className="grid grid-cols-2 gap-2">
                {HANZI_COMPOUND_LIST.map((item) => {
                  const active = selectedCompound === item.glyph;
                  return (
                    <button
                      key={item.glyph}
                      type="button"
                      data-testid={`museum-item-${item.glyph}`}
                      onClick={() => {
                        setSelectedCompound(item.glyph);
                        ThienThuAudio.speakHanzi(item.glyph);
                      }}
                      className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 text-white shadow-md'
                          : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#991B1B] font-serif text-2xl font-black text-amber-200">
                        {item.glyph}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-black">
                          {item.hanViet} ({item.pinyin})
                        </p>
                        <p className="truncate text-[10px] font-bold text-amber-200/90">
                          {item.components.join(' + ')}
                        </p>
                        <p className="truncate text-[10px] opacity-75">{item.meaningVi}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'leaves' && (
              <div className="space-y-2">
                {BOTANICAL_LEAF_CATALOG.map((leaf) => {
                  const active = selectedLeaf === leaf.id;
                  return (
                    <button
                      key={leaf.id}
                      type="button"
                      data-testid={`museum-item-${leaf.id}`}
                      onClick={() => setSelectedLeaf(leaf.id)}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-emerald-300 bg-emerald-500/20 text-white shadow-md'
                          : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black">{leaf.nameVi}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-emerald-200">
                          {leaf.realmLabelVi}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug opacity-80">{leaf.descriptionVi}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'flowers' && (
              <div className="space-y-2">
                {BOTANICAL_FLOWER_CATALOG.map((fl) => {
                  const active = selectedFlower === fl.id;
                  return (
                    <button
                      key={fl.id}
                      type="button"
                      data-testid={`museum-item-${fl.id}`}
                      onClick={() => setSelectedFlower(fl.id)}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-rose-300 bg-rose-500/20 text-white shadow-md'
                          : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black">{fl.nameVi}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-rose-200">
                          {fl.realmLabelVi}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug opacity-80">{fl.descriptionVi}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'vehicles' && (
              <div className="space-y-2">
                {VEHICLE_AND_CRAFT_EXHIBITS.map((v) => {
                  const active = selectedVehicle === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-testid={`museum-item-${v.id}`}
                      onClick={() => setSelectedVehicle(v.id)}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-amber-300 bg-amber-400/20 text-white shadow-md'
                          : 'border-white/10 bg-white/5 text-teal-100 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black">{v.titleVi}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-amber-200">
                          {v.subtitleVi}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug opacity-80">{v.detailVi}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default ThienThuArtifactMuseum;
