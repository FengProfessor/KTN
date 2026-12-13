import * as THREE from 'three';

/**
 * Bộ nhớ đệm CanvasTexture chữ Hán & bộ thủ độ phân giải cao (tự dọn GPU khi rời màn).
 */
export class GlyphTextureCache {
  private readonly cache = new Map<string, THREE.CanvasTexture>();

  public getRadicalTexture(glyph: string, pinyin: string, colorHex: string, showPinyin: boolean): THREE.CanvasTexture {
    const key = `rad:${glyph}:${pinyin}:${colorHex}:${showPinyin ? '1' : '0'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, '#FFFDF7');
      grad.addColorStop(1, '#F5ECD8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      ctx.strokeStyle = colorHex || '#0D9488';
      ctx.lineWidth = 26;
      ctx.strokeRect(20, 20, 472, 472);

      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 6;
      ctx.strokeRect(44, 44, 424, 424);

      ctx.fillStyle = '#1E293B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 246px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 256, showPinyin && pinyin ? 220 : 256);

      if (showPinyin && pinyin) {
        ctx.fillStyle = '#991B1B';
        ctx.font = 'bold 64px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(pinyin, 256, 408);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Huy hiệu triện chữ Hán hình đồng tiền / bát giác thanh nhã gắn trước điêu khắc 3D.
   */
  public getFloatingCalligraphyBadgeTexture(
    glyph: string,
    pinyin: string,
    accentHex: string,
    showPinyin: boolean,
    isCorrupted = false
  ): THREE.CanvasTexture {
    const key = `badge:${glyph}:${pinyin}:${accentHex}:${showPinyin ? '1' : '0'}:${isCorrupted ? 'c' : 'n'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 512);

      // Nền tròn giấy Tuyên ấm hoặc tím mực (khi là chữ mực 雷 / 闷)
      ctx.beginPath();
      ctx.arc(256, 256, 232, 0, Math.PI * 2);
      const grad = ctx.createRadialGradient(256, 210, 20, 256, 256, 236);
      if (isCorrupted) {
        grad.addColorStop(0, '#312E81');
        grad.addColorStop(1, '#1E1B4B');
      } else {
        grad.addColorStop(0, '#FFFDF7');
        grad.addColorStop(1, '#F3E5C8');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Vòng viền đồng & màu bộ thủ
      ctx.lineWidth = 22;
      ctx.strokeStyle = isCorrupted ? '#A855F7' : accentHex || '#0D9488';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(256, 256, 204, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = isCorrupted ? '#E9D5FF' : '#D97706';
      ctx.stroke();

      // Chữ Hán sắc nét
      ctx.fillStyle = isCorrupted ? '#F5F3FF' : '#18222F';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 232px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 256, showPinyin && pinyin ? 228 : 258);

      if (showPinyin && pinyin) {
        ctx.fillStyle = isCorrupted ? '#DDD6FE' : '#991B1B';
        ctx.font = 'bold 58px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(pinyin, 256, 392);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Thẻ Ngọc Thư Pháp cỡ lớn gắn chân bộ thủ ngoài bản đồ:
   * hiển thị to, rõ chữ Hán + Pinyin + nghĩa tiếng Việt ngắn dễ đọc trên cả Desktop & Mobile.
   */
  public getRadicalHeroPlaqueTexture(
    glyph: string,
    pinyin: string,
    meaningVi: string,
    accentHex: string,
    showPinyin: boolean,
    isCorrupted = false
  ): THREE.CanvasTexture {
    const cleanMeaning =
      meaningVi.length > 11 ? `${meaningVi.slice(0, 10).trimEnd()}…` : meaningVi;
    const key = `plaque:${glyph}:${pinyin}:${cleanMeaning}:${accentHex}:${showPinyin ? '1' : '0'}:${isCorrupted ? 'c' : 'n'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 240);

      const pad = 10;
      const w = 512 - pad * 2;
      const h = 240 - pad * 2;
      const bgGrad = ctx.createLinearGradient(0, pad, 0, 240 - pad);
      if (isCorrupted) {
        bgGrad.addColorStop(0, '#312E81');
        bgGrad.addColorStop(1, '#1E1B4B');
      } else {
        bgGrad.addColorStop(0, '#FFFDF7');
        bgGrad.addColorStop(1, '#F5E4BE');
      }
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.roundRect(pad, pad, w, h, 34);
      ctx.fill();

      // Viền kim ấm ngoài + viền chỉ màu bộ thủ bên trong
      ctx.lineWidth = 14;
      ctx.strokeStyle = isCorrupted ? '#A855F7' : '#D97706';
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(22, 22, 468, 196, 24);
      ctx.lineWidth = 6;
      ctx.strokeStyle = isCorrupted ? '#E9D5FF' : accentHex || '#0D9488';
      ctx.stroke();

      if (showPinyin && pinyin) {
        // Chữ Hán thư pháp đen đậm cực rõ bên trái
        ctx.fillStyle = isCorrupted ? '#F5F3FF' : '#141E2B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 156px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
        ctx.fillText(glyph, 132, 124);

        // Đường chia thanh mảnh
        ctx.strokeStyle = isCorrupted ? 'rgba(233,213,255,0.35)' : 'rgba(180,83,9,0.35)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(228, 42);
        ctx.lineTo(228, 198);
        ctx.stroke();

        // Pinyin đỏ son đậm + Nghĩa ngắn bên phải
        ctx.fillStyle = isCorrupted ? '#DDD6FE' : '#B91C1C';
        ctx.font = 'bold 60px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(pinyin, 362, 86);

        ctx.fillStyle = isCorrupted ? '#FDE68A' : '#451A03';
        ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(cleanMeaning || 'Bộ thủ', 362, 162);
      } else {
        ctx.fillStyle = isCorrupted ? '#F5F3FF' : '#141E2B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 168px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
        ctx.fillText(glyph, 256, 124);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public getShieldTexture(
    glyph: string,
    activeStrokes: number,
    totalStrokes: number,
    isDamaged: boolean
  ): THREE.CanvasTexture {
    const key = `shield:${glyph}:${activeStrokes}:${totalStrokes}:${isDamaged ? 'd' : 'ok'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 256);

      // Hoành Phi Gỗ Sơn Son Chữ Nhật Bo Góc (tỷ lệ 2:1) + Giấy Tuyên Kem Ấm
      const pad = 12;
      const w = 512 - pad * 2;
      const h = 256 - pad * 2;
      ctx.fillStyle = isDamaged ? '#7C2D12' : '#991B1B';
      ctx.beginPath();
      ctx.roundRect(pad, pad, w, h, 26);
      ctx.fill();

      ctx.lineWidth = 10;
      ctx.strokeStyle = '#F59E0B';
      ctx.stroke();

      // Mặt giấy Tuyên bên trong
      const grad = ctx.createLinearGradient(0, 28, 0, 228);
      if (isDamaged) {
        grad.addColorStop(0, '#7F1D1D');
        grad.addColorStop(1, '#450A0A');
      } else {
        grad.addColorStop(0, '#FFFDF7');
        grad.addColorStop(1, '#F1DEC0');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(26, 26, 460, 204, 18);
      ctx.fill();

      ctx.lineWidth = 5;
      ctx.strokeStyle = isDamaged ? '#F59E0B' : '#0D9488';
      ctx.stroke();

      // Chữ Hán mực tàu sắc nét bên trái
      ctx.fillStyle = isDamaged ? '#FEF3C7' : '#1E293B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 148px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 165, 132);

      // Các viên ngọc chỉ nét khiên bên phải
      const count = Math.max(1, totalStrokes);
      const cols = 2;
      const startX = 338;
      const startY = count <= 2 ? 128 : 96;
      const stepX = 56;
      const stepY = 56;
      for (let i = 0; i < totalStrokes; i += 1) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = startX + col * stepX;
        const cy = startY + row * stepY;
        const r = 16;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fillStyle =
          i < activeStrokes
            ? isDamaged
              ? '#FBBF24'
              : '#10B981'
            : isDamaged
            ? 'rgba(255,255,255,0.28)'
            : 'rgba(30,41,59,0.22)';
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public getCorruptedSealTexture(glyph: string, isSplit: boolean): THREE.CanvasTexture {
    const key = `corrupt:${glyph}:${isSplit ? '1' : '0'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = isSplit ? '#FEF3C7' : '#1E1B4B';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = isSplit ? '#F59E0B' : '#A855F7';
      ctx.lineWidth = 12;
      ctx.strokeRect(12, 12, 232, 232);

      ctx.fillStyle = isSplit ? '#991B1B' : '#E9D5FF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 132px "Noto Serif SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 128, 128);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Mặt Ngọc Ấn Hoàng Kim V11 (512×512): đĩa ngọc ngà sáng + viền chỉ kim + chữ Hán thư pháp cực nét 248px.
   */
  public getJadeSealFaceTexture(
    glyph: string,
    accentHex: string,
    isCorrupted = false
  ): THREE.CanvasTexture {
    const key = `jadeseal:${glyph}:${accentHex}:${isCorrupted ? 'c' : 'n'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 512);
      const grad = ctx.createRadialGradient(210, 185, 24, 256, 256, 256);
      if (isCorrupted) {
        grad.addColorStop(0, '#4338CA');
        grad.addColorStop(1, '#1E1B4B');
      } else {
        grad.addColorStop(0, '#FFFDF7');
        grad.addColorStop(0.68, '#F6ECCF');
        grad.addColorStop(1, '#DFC48C');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(256, 256, 248, 0, Math.PI * 2);
      ctx.fill();

      // Vòng chỉ màu bộ thủ thanh lịch + vòng kim tuyến trong
      ctx.strokeStyle = isCorrupted ? '#C084FC' : accentHex || '#0D9488';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(256, 256, 224, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isCorrupted ? 'rgba(233,213,255,0.45)' : 'rgba(180,83,9,0.36)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(256, 256, 206, 0, Math.PI * 2);
      ctx.stroke();

      // Chữ Hán thư pháp lớn rõ từ bên kia hồ
      ctx.fillStyle = isCorrupted ? '#F5F3FF' : '#111E2B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 246px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 256, 266);

      // Triện đỏ chu sa nhỏ tinh tế góc dưới phải
      if (!isCorrupted) {
        ctx.fillStyle = '#B91C1C';
        ctx.beginPath();
        ctx.roundRect(368, 372, 46, 46, 10);
        ctx.fill();
        ctx.fillStyle = '#FFF7ED';
        ctx.font = 'bold 26px "Noto Serif SC", serif';
        ctx.fillText('印', 391, 397);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Dải nhãn ngọc tối mỏng trang nhã (KHÔNG cắt dấu ... bao giờ): pinyin + nghĩa vừa khít độ rộng.
   */
  public getJadeWhisperPillTexture(
    pinyin: string,
    meaningVi: string,
    isCorrupted = false
  ): THREE.CanvasTexture {
    const label = pinyin ? `${pinyin} · ${meaningVi}` : meaningVi;
    const key = `whisper:${label}:${isCorrupted ? 'c' : 'n'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 112);

      ctx.fillStyle = isCorrupted ? 'rgba(30, 27, 75, 0.86)' : 'rgba(6, 36, 38, 0.84)';
      ctx.beginPath();
      ctx.roundRect(8, 8, 496, 96, 48);
      ctx.fill();

      ctx.lineWidth = 5;
      ctx.strokeStyle = isCorrupted ? '#C084FC' : '#FBBF24';
      ctx.stroke();

      // Tự co cỡ chữ vừa khít 460px để tuyệt đối không cắt dấu "..."
      let fontSize = 40;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      while (fontSize > 22) {
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        if (ctx.measureText(label).width <= 454) break;
        fontSize -= 2;
      }
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(label, 256, 58);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Huy hiệu gỗ sồi khắc chữ Hán thư pháp viền vàng (gắn gọn lên chân đế Bộ Thủ 3D, không che điêu khắc phía trên).
   */
  public getWoodEngravedGlyphCrestTexture(
    glyph: string,
    accentHex: string,
    isCorrupted = false
  ): THREE.CanvasTexture {
    const key = `woodcrest:${glyph}:${accentHex}:${isCorrupted ? 'c' : 'n'}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 256);
      const grad = ctx.createRadialGradient(108, 96, 16, 128, 128, 126);
      if (isCorrupted) {
        grad.addColorStop(0, '#4338CA');
        grad.addColorStop(1, '#1E1B4B');
      } else {
        grad.addColorStop(0, '#FFF5DC');
        grad.addColorStop(0.72, '#E9BF7E');
        grad.addColorStop(1, '#B46F2F');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(128, 128, 122, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isCorrupted ? '#C084FC' : '#F59E0B';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(128, 128, 117, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isCorrupted ? 'rgba(233,213,255,0.45)' : accentHex || '#0D9488';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(128, 128, 102, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = isCorrupted ? '#FAF5FF' : '#29150A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 142px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillText(glyph, 128, 134);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public disposeAll(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}
