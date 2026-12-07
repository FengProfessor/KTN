import * as THREE from 'three';

/**
 * Bản đồ đáy hồ pre-baked (giống `pondMap` của Frog Ferry):
 * - R: Độ cao đáy cát / địa hình dưới nước (map từ [-2.2, +1.0] vào [0..255])
 * - G: Mặt nạ đá nổi & vùng bọt sóng ven bờ
 * - B: Bóng đổ mềm dưới đáy của lá sen / thẻ ấn nổi
 * - A: Độ tối tiếp xúc (Contact AO) quanh chân đá & bến gỗ
 */
export class PondMapGenerator {
  public readonly size: number;
  public readonly worldSpan: number;
  public readonly data: Uint8Array;
  public readonly texture: THREE.DataTexture;

  constructor(size = 256, worldSpan = 48) {
    this.size = size;
    this.worldSpan = worldSpan;
    this.data = new Uint8Array(size * size * 4);
    this.texture = new THREE.DataTexture(
      this.data,
      size,
      size,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  public bakeWaterLagoon(heightFn: (x: number, z: number) => number): void {
    const half = this.worldSpan * 0.5;
    for (let j = 0; j < this.size; j += 1) {
      const v = (j + 0.5) / this.size;
      const z = (v - 0.5) * this.worldSpan;
      for (let i = 0; i < this.size; i += 1) {
        const u = (i + 0.5) / this.size;
        const x = (u - 0.5) * this.worldSpan;
        const h = heightFn(x, z);
        const rByte = Math.round(THREE.MathUtils.clamp((h + 2.2) / 3.2, 0, 1) * 255);
        const idx = (j * this.size + i) * 4;
        this.data[idx] = rByte;
        this.data[idx + 1] = 0;
        this.data[idx + 2] = 0;
        this.data[idx + 3] = 0;
      }
    }
    this.texture.needsUpdate = true;
    void half;
  }

  public registerRockAndFoam(cx: number, cz: number, radius: number, emergentHeight = 0.85): void {
    const outerR = radius * 1.48;
    const minI = this.worldToPixel(cx - outerR);
    const maxI = this.worldToPixel(cx + outerR);
    const minJ = this.worldToPixel(cz - outerR);
    const maxJ = this.worldToPixel(cz + outerR);

    for (let j = minJ; j <= maxJ; j += 1) {
      const z = this.pixelToWorld(j);
      for (let i = minI; i <= maxI; i += 1) {
        const x = this.pixelToWorld(i);
        const d = Math.hypot(x - cx, z - cz);
        if (d > outerR) continue;

        const idx = (j * this.size + i) * 4;
        // G: gần mép đá = cao, lan dần ra 1.48*R để shader vẽ bọt sóng ven bờ
        const shoreT = THREE.MathUtils.clamp(1 - Math.max(0, d - radius * 0.65) / (radius * 0.83), 0, 1);
        const gVal = Math.round(shoreT * THREE.MathUtils.clamp(emergentHeight, 0.35, 1) * 255);
        if (gVal > this.data[idx + 1]) this.data[idx + 1] = gVal;

        // A: contact AO đậm ngay quanh chân đá
        const aoT = THREE.MathUtils.clamp(1 - d / (radius * 1.25), 0, 1);
        const aoVal = Math.round(aoT * aoT * 215);
        if (aoVal > this.data[idx + 3]) this.data[idx + 3] = aoVal;
      }
    }
  }

  public registerPadShadow(cx: number, cz: number, radius: number, sunOffsetX = -0.34, sunOffsetZ = -0.34): void {
    const sx = cx + sunOffsetX;
    const sz = cz + sunOffsetZ;
    const rOuter = radius * 1.28;
    const minI = this.worldToPixel(sx - rOuter);
    const maxI = this.worldToPixel(sx + rOuter);
    const minJ = this.worldToPixel(sz - rOuter);
    const maxJ = this.worldToPixel(sz + rOuter);

    for (let j = minJ; j <= maxJ; j += 1) {
      const z = this.pixelToWorld(j);
      for (let i = minI; i <= maxI; i += 1) {
        const x = this.pixelToWorld(i);
        const d = Math.hypot(x - sx, z - sz);
        if (d > rOuter) continue;
        const mask = THREE.MathUtils.smoothstep(d, rOuter, radius * 0.45);
        const val = Math.round(mask * 230);
        const idx = (j * this.size + i) * 4;
        if (val > this.data[idx + 2]) this.data[idx + 2] = val;
      }
    }
  }

  public commit(): void {
    this.texture.needsUpdate = true;
  }

  private worldToPixel(coord: number): number {
    const u = coord / this.worldSpan + 0.5;
    return THREE.MathUtils.clamp(Math.floor(u * this.size), 0, this.size - 1);
  }

  private pixelToWorld(px: number): number {
    return ((px + 0.5) / this.size - 0.5) * this.worldSpan;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
