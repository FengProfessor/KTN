import * as THREE from 'three';
import { getWovenStrawTexture } from './ProceduralMeshKit';

export interface CompanionCrewRig {
  root: THREE.Group;
  thoNgocEarPivot: THREE.Group;
  ribbonPivot: THREE.Group;
  lanternGlow: THREE.Mesh;
}

export interface InkBlobRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
}

export interface MacChuRig {
  root: THREE.Group;
  darkCloakGroup: THREE.Group;
  awakenedScholarGroup: THREE.Group;
}

/**
 * Bộ Ba Đồng Hành phong cách Miniature Diorama:
 * Tiểu Thư Đồng đội nón nan vàng rộng vành dải lụa đỏ + Tiểu Hùng + Thỏ Ngọc.
 */
export function createCompanionCrewRig(): CompanionCrewRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: '#FDE6C4', roughness: 0.65 });
  const robeMat = new THREE.MeshStandardMaterial({ color: '#1E3A8A', roughness: 0.5 });
  const sashMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45 });
  const strawHatMat = new THREE.MeshStandardMaterial({
    map: getWovenStrawTexture(),
    color: '#FDE047',
    roughness: 0.72,
  });
  const strawRimMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.75 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FAF8F5', roughness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.45 });

  // 1. Tiểu Thư Đồng ở băng ghế giữa
  const scholar = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.28, 6, 12), robeMat);
  body.position.y = 0.28;
  body.castShadow = true;
  scholar.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), skinMat);
  head.position.y = 0.64;
  head.castShadow = true;
  scholar.add(head);

  // Nón trúc/rơm rộng vành ấm áp kiểu thủy thủ sông quê
  const hatPts = [
    new THREE.Vector2(0.0, 0.26),
    new THREE.Vector2(0.18, 0.24),
    new THREE.Vector2(0.22, 0.12),
    new THREE.Vector2(0.48, 0.03),
    new THREE.Vector2(0.5, 0.0),
  ];
  const hatGeo = new THREE.LatheGeometry(hatPts, 24);
  const strawHat = new THREE.Mesh(hatGeo, strawHatMat);
  strawHat.position.y = 0.72;
  strawHat.castShadow = true;
  scholar.add(strawHat);

  const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.025, 8, 24), strawRimMat);
  hatRim.rotation.x = Math.PI / 2;
  hatRim.position.y = 0.72;
  scholar.add(hatRim);

  const hatBand = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.03, 8, 20), sashMat);
  hatBand.rotation.x = Math.PI / 2;
  hatBand.position.y = 0.84;
  scholar.add(hatBand);

  const ribbonPivot = new THREE.Group();
  ribbonPivot.position.set(0, 0.82, -0.2);
  const ribbonL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.34), sashMat);
  ribbonL.position.set(-0.07, -0.05, -0.14);
  const ribbonR = ribbonL.clone();
  ribbonR.position.x = 0.07;
  ribbonPivot.add(ribbonL, ribbonR);
  scholar.add(ribbonPivot);

  // Đèn lồng tay ấm
  const lanternGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 10, 10),
    new THREE.MeshStandardMaterial({
      color: '#FEF3C7',
      emissive: '#FBBF24',
      emissiveIntensity: 1.4,
      roughness: 0.25,
    })
  );
  lanternGlow.position.set(0.28, 0.44, 0.22);
  scholar.add(lanternGlow);

  root.add(scholar);

  // 2. Tiểu Hùng (Gấu Trúc tròn xoe ngồi mạn phải)
  const panda = new THREE.Group();
  panda.position.set(0.42, 0.02, -0.32);
  panda.scale.setScalar(0.74);
  const pBody = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), whiteMat);
  pBody.scale.set(1, 1.12, 0.95);
  pBody.position.y = 0.24;
  pBody.castShadow = true;
  const pChestBand = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), darkMat);
  pChestBand.rotation.x = Math.PI / 2;
  pChestBand.position.y = 0.36;
  const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), whiteMat);
  pHead.position.y = 0.56;
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), darkMat);
  earL.position.set(-0.16, 0.74, 0);
  const earR = earL.clone();
  earR.position.x = 0.16;
  const pandaHat = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), strawHatMat);
  pandaHat.scale.set(1.2, 0.55, 1.2);
  pandaHat.position.y = 0.77;
  panda.add(pBody, pChestBand, pHead, earL, earR, pandaHat);
  root.add(panda);

  // 3. Thỏ Ngọc (phía trước trái — tai ngọc xoay chỉ hướng bộ thủ gần nhất)
  const bunny = new THREE.Group();
  bunny.position.set(-0.38, 0.04, 0.28);
  bunny.scale.setScalar(0.64);
  const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), whiteMat);
  bBody.position.y = 0.2;
  bBody.castShadow = true;
  const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), whiteMat);
  bHead.position.y = 0.46;

  const thoNgocEarPivot = new THREE.Group();
  thoNgocEarPivot.position.y = 0.62;
  const jadeMat = new THREE.MeshStandardMaterial({
    color: '#34D399',
    emissive: '#059669',
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const bEarL = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.2, 4, 8), jadeMat);
  bEarL.position.set(-0.075, 0.13, 0.04);
  bEarL.rotation.x = 0.24;
  const bEarR = bEarL.clone();
  bEarR.position.x = 0.075;
  thoNgocEarPivot.add(bEarL, bEarR);
  bunny.add(bBody, bHead, thoNgocEarPivot);
  root.add(bunny);

  return { root, thoNgocEarPivot, ribbonPivot, lanternGlow };
}

/**
 * Mặc Thực — giọt mực tinh nghịch bo tròn dễ thương với vòng gợn mực phía dưới.
 */
export function createInkBlobRig(): InkBlobRig {
  const root = new THREE.Group();

  const inkMat = new THREE.MeshStandardMaterial({
    color: '#1E1B4B',
    roughness: 0.16,
    metalness: 0.25,
    emissive: '#4338CA',
    emissiveIntensity: 0.35,
  });
  const bodyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 14), inkMat);
  bodyMesh.position.y = 0.32;
  bodyMesh.castShadow = true;

  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.48, 20),
    new THREE.MeshBasicMaterial({
      color: '#818CF8',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
  );
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = 0.03;

  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#0F172A' });

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.088, 8, 8), eyeWhiteMat);
  eyeL.position.set(-0.13, 0.4, 0.32);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.13;

  const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.044, 6, 6), pupilMat);
  pupilL.position.set(-0.13, 0.4, 0.39);
  const pupilR = pupilL.clone();
  pupilR.position.x = 0.13;

  root.add(bodyMesh, ripple, eyeL, eyeR, pupilL, pupilR);
  return { root, bodyMesh };
}

/**
 * Mặc Chủ 2 trạng thái tại Khuê Văn Đài (khép kín trong mực 闷 ↔ cậu bé thư sinh rạng rỡ).
 */
export function createMacChuRig(): MacChuRig {
  const root = new THREE.Group();

  const darkCloakGroup = new THREE.Group();
  const cloakPts = [
    new THREE.Vector2(0.01, 1.2),
    new THREE.Vector2(0.28, 1.05),
    new THREE.Vector2(0.45, 0.55),
    new THREE.Vector2(0.58, 0.0),
  ];
  const cloak = new THREE.Mesh(
    new THREE.LatheGeometry(cloakPts, 18),
    new THREE.MeshStandardMaterial({
      color: '#1E1B4B',
      roughness: 0.32,
      emissive: '#4F46E5',
      emissiveIntensity: 0.35,
    })
  );
  cloak.castShadow = true;
  const maskOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.22 })
  );
  maskOrb.position.y = 1.32;
  darkCloakGroup.add(cloak, maskOrb);

  const awakenedScholarGroup = new THREE.Group();
  awakenedScholarGroup.visible = false;
  const warmRobe = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.55, 6, 14),
    new THREE.MeshStandardMaterial({ color: '#0D9488', roughness: 0.45 })
  );
  warmRobe.position.y = 0.52;
  warmRobe.castShadow = true;
  const boyHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#FDE6C4', roughness: 0.65 })
  );
  boyHead.position.y = 1.18;
  const goldHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.04, 8, 24),
    new THREE.MeshStandardMaterial({
      color: '#FBBF24',
      emissive: '#F59E0B',
      emissiveIntensity: 1.1,
    })
  );
  goldHalo.rotation.x = Math.PI / 2;
  goldHalo.position.y = 0.08;
  awakenedScholarGroup.add(warmRobe, boyHead, goldHalo);

  root.add(darkCloakGroup, awakenedScholarGroup);
  return { root, darkCloakGroup, awakenedScholarGroup };
}
