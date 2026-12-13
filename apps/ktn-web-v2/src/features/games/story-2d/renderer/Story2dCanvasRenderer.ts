import type { Story2dRenderState } from '../core/Story2dEngine';
import type { InteractiveEntity, PlatformDef } from '../types/story2d.types';

const INK = '#2A1C13';

export class Story2dCanvasRenderer {
  private bgCache = new Map<string, HTMLImageElement>();
  private cameraX = 0;

  public preloadBackgrounds(urls: string[]): void {
    if (typeof Image === 'undefined') return;
    for (const url of urls) {
      if (!url || this.bgCache.has(url)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      this.bgCache.set(url, img);
    }
  }

  public render(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, state: Story2dRenderState): void {
    if (viewW <= 0 || viewH <= 0) return;
    const { episode } = state;
    const isPortrait = viewH > viewW * 1.1;
    const scale = isPortrait
      ? Math.max(0.68, Math.min(viewW / 440, 1.05))
      : Math.max(0.84, Math.min(viewH / 540, 1.52));

    // Smoothly lift the ground line when dialogue card opens so both characters stay clearly visible!
    const groundScreenY = state.isDialogueOpen
      ? Math.round(viewH * (isPortrait ? 0.44 : 0.5))
      : Math.round(viewH * (isPortrait ? 0.67 : 0.72));

    const visibleWorldW = viewW / scale;

    const targetCamX = Math.max(
      0,
      Math.min(
        Math.max(0, episode.worldWidth - visibleWorldW),
        state.playerX - visibleWorldW * 0.42
      )
    );
    this.cameraX += (targetCamX - this.cameraX) * 0.16;
    if (Math.abs(targetCamX - this.cameraX) > 360) {
      this.cameraX = targetCamX;
    }

    const camX = this.cameraX + state.shakeOffsetX / scale;
    const baseOffsetY = groundScreenY - episode.groundY * scale + state.shakeOffsetY;

    ctx.save();
    // 1. Sky backdrop & seamless mirrored watercolor painting
    this.drawSkyAndBackdrop(ctx, viewW, viewH, groundScreenY, camX, state);

    // 2. World coordinate space
    ctx.save();
    ctx.translate(-camX * scale, baseOffsetY);
    ctx.scale(scale, scale);

    // 2a. Canal / Lotus pond water strip
    this.drawWaterZones(ctx, state);

    // 2b. Subtle foreground architectural accents
    this.drawWorldSetpieces(ctx, state);

    // 2c. Platforms (ground, bridge, spring lily pads, awnings, rock steps, porch)
    for (const p of state.platforms) {
      this.drawPlatform(ctx, p, state);
    }

    // 2d. Interactive entities & NPCs
    for (const ent of state.entities) {
      if (ent.hidden) continue;
      this.drawInteractiveEntity(ctx, ent, state);
    }

    // 2e. Falling pears (Ep3)
    for (const pear of state.fallingPears) {
      if (!pear.collected) {
        this.drawPear(ctx, pear.x, pear.y, pear.size === 'big' ? 1.32 : pear.size === 'small' ? 0.72 : 1.0);
      }
    }

    // 2f. Companions (spring-lag)
    for (const comp of state.companions) {
      this.drawCompanion(ctx, comp.kind, comp.x, comp.y, comp.facing, state.timeSec, comp.phaseOffset);
    }

    // 2g. Hero Tiểu Thư Đồng / Khổng Dung / Tư Mã Quang
    this.drawHero(ctx, state);

    // 2h. Water flood overlay if vat smashed (Ep4)
    if (episode.id === 'ep4_simaguang' && state.vatSmashed && state.floodProgress > 0) {
      this.drawFloodWave(ctx, state);
    }

    // 2i. Particles
    this.drawParticles(ctx, state);

    ctx.restore();
    ctx.restore();
  }

  private drawSkyAndBackdrop(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    groundScreenY: number,
    camX: number,
    state: Story2dRenderState
  ): void {
    const { themePalette, bgImageUrl, id: epId } = state.episode;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, groundScreenY);
    skyGrad.addColorStop(0, themePalette.skyTop);
    skyGrad.addColorStop(1, themePalette.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Seamless horizontally-mirrored watercolor panorama
    const img = this.bgCache.get(bgImageUrl);
    if (img && img.complete && img.naturalWidth > 0) {
      const targetH = Math.max(groundScreenY + 48, viewH * 0.72);
      const drawW = (img.naturalWidth / img.naturalHeight) * targetH;
      const tileW = Math.max(viewW, drawW);
      const parallaxOffset = camX * 0.24;
      const firstIdx = Math.floor(parallaxOffset / tileW) - 1;
      const lastIdx = Math.ceil((parallaxOffset + viewW) / tileW) + 1;
      const imgTop = Math.max(0, groundScreenY - targetH * 0.85);

      ctx.save();
      ctx.globalAlpha = 0.9;
      for (let idx = firstIdx; idx <= lastIdx; idx += 1) {
        const drawX = idx * tileW - parallaxOffset;
        const mirrored = Math.abs(idx) % 2 === 1;
        ctx.save();
        if (mirrored) {
          ctx.translate(drawX + tileW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(img, 0, imgTop, tileW, targetH);
        } else {
          ctx.drawImage(img, drawX, imgTop, tileW, targetH);
        }
        ctx.restore();
      }
      ctx.restore();

      const hazeGrad = ctx.createLinearGradient(0, 0, 0, groundScreenY);
      hazeGrad.addColorStop(0, 'rgba(255, 250, 240, 0.10)');
      hazeGrad.addColorStop(0.75, 'rgba(255, 250, 240, 0.04)');
      hazeGrad.addColorStop(1, 'rgba(255, 250, 240, 0.20)');
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, viewW, groundScreenY);
    } else {
      ctx.fillStyle = themePalette.distantHill;
      ctx.beginPath();
      ctx.moveTo(0, groundScreenY);
      for (let x = 0; x <= viewW + 40; x += 40) {
        const y =
          groundScreenY -
          75 -
          Math.sin((x + camX * 0.15) * 0.008) * 32 -
          Math.cos((x + camX * 0.15) * 0.017) * 18;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(viewW, groundScreenY);
      ctx.closePath();
      ctx.fill();
    }

    // Diagonal sunbeams
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#FEF3C7';
    for (let i = 0; i < 3; i += 1) {
      const bx = ((i * 340 - camX * 0.12) % (viewW + 400)) - 120;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 110, 0);
      ctx.lineTo(bx + 260, groundScreenY);
      ctx.lineTo(bx + 90, groundScreenY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Rich lower ground surface below groundScreenY (textured courtyard pavers / pond mist)
    const lowGrad = ctx.createLinearGradient(0, groundScreenY, 0, viewH);
    if (epId === 'ep2_tadpoles') {
      lowGrad.addColorStop(0, '#2C6E73');
      lowGrad.addColorStop(1, '#143F49');
    } else {
      lowGrad.addColorStop(0, themePalette.groundFill);
      lowGrad.addColorStop(1, '#2B1B12');
    }
    ctx.fillStyle = lowGrad;
    ctx.fillRect(0, groundScreenY, viewW, viewH - groundScreenY);

    // Subtle stone tiles / water ripples across lower band so mobile portrait looks crafted
    ctx.save();
    if (epId === 'ep2_tadpoles') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
      ctx.lineWidth = 2;
      for (let row = groundScreenY + 26; row < viewH; row += 34) {
        for (let col = ((row * 1.7) % 70) - (camX * 0.35) % 90; col < viewW; col += 90) {
          ctx.beginPath();
          ctx.moveTo(col, row);
          ctx.lineTo(col + 36, row);
          ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = 'rgba(255, 240, 215, 0.10)';
      ctx.lineWidth = 1.5;
      for (let row = groundScreenY + 28; row < viewH; row += 36) {
        ctx.beginPath();
        ctx.moveTo(0, row);
        ctx.lineTo(viewW, row);
        ctx.stroke();
        const stagger = (Math.round(row / 36) % 2) * 40;
        for (let col = stagger - ((camX * 0.7) % 80); col < viewW + 80; col += 80) {
          ctx.beginPath();
          ctx.moveTo(col, row);
          ctx.lineTo(col, row + 36);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private drawWaterZones(ctx: CanvasRenderingContext2D, state: Story2dRenderState): void {
    const { episode, timeSec } = state;
    const gy = episode.groundY;
    const waterBands: Array<{ x: number; w: number }> =
      episode.id === 'ep1_baozi'
        ? [{ x: 1110, w: 350 }]
        : episode.id === 'ep2_tadpoles'
        ? [
            { x: 350, w: 410 },
            { x: 1020, w: 220 },
            { x: 1530, w: 220 },
            { x: 2100, w: 650 },
          ]
        : [];

    for (const band of waterBands) {
      const wGrad = ctx.createLinearGradient(0, gy + 6, 0, gy + 160);
      wGrad.addColorStop(0, episode.themePalette.waterTop);
      wGrad.addColorStop(1, episode.themePalette.waterBottom);
      ctx.fillStyle = wGrad;
      ctx.fillRect(band.x, gy + 8, band.w, 160);

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.52)';
      ctx.lineWidth = 2;
      for (let rx = band.x + 18; rx < band.x + band.w - 28; rx += 54) {
        const waveY = gy + 22 + Math.sin(timeSec * 2.2 + rx * 0.05) * 2.5;
        ctx.beginPath();
        ctx.moveTo(rx, waveY);
        ctx.lineTo(rx + 24, waveY);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawWorldSetpieces(ctx: CanvasRenderingContext2D, state: Story2dRenderState): void {
    const { episode, timeSec } = state;
    const gy = episode.groundY;

    if (episode.id === 'ep1_baozi') {
      this.drawTimberGate(ctx, 70, gy);
      // Baozi cart wooden canopy with hanging glowing lanterns attached cleanly
      ctx.save();
      ctx.fillStyle = '#7C2D12';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(855, gy - 140, 7, 140);
      ctx.fillRect(962, gy - 140, 7, 140);
      ctx.fillStyle = '#CB3D30';
      ctx.beginPath();
      ctx.moveTo(838, gy - 138);
      ctx.lineTo(852, gy - 156);
      ctx.lineTo(974, gy - 156);
      ctx.lineTo(988, gy - 138);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      this.drawLantern(ctx, 858, gy - 122, timeSec);
      this.drawLantern(ctx, 965, gy - 122, timeSec + 1.1);

      // Tea house behind roof awning (x: 1778..1930)
      ctx.save();
      ctx.fillStyle = '#F5E6D3';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(1778, gy - 138, 152, 138);
      ctx.strokeRect(1778, gy - 138, 152, 138);
      ctx.fillStyle = '#7C2D12';
      ctx.fillRect(1828, gy - 78, 48, 78);
      ctx.restore();
      this.drawLantern(ctx, 1794, gy - 122, timeSec + 0.4);
      this.drawLantern(ctx, 1916, gy - 122, timeSec + 2.0);
      this.drawTimberGate(ctx, 2440, gy);
    } else if (episode.id === 'ep2_tadpoles') {
      const reedXs = [310, 770, 1260, 1770, 2060];
      for (const rx of reedXs) {
        for (let k = -1; k <= 1; k += 1) {
          const sway = Math.sin(timeSec * 1.8 + rx + k) * 6;
          ctx.save();
          ctx.strokeStyle = '#15803D';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(rx + k * 9, gy);
          ctx.quadraticCurveTo(rx + k * 9 + sway * 0.5, gy - 44, rx + k * 9 + sway, gy - 82);
          ctx.stroke();
          ctx.fillStyle = '#78350F';
          ctx.beginPath();
          ctx.ellipse(rx + k * 9 + sway, gy - 78, 4, 10, 0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      const bloomScale = 0.72 + state.lotusBloomFactor * 0.52;
      for (const lx of [2170, 2475, 2675]) {
        this.drawLotusFlower(ctx, lx, gy - 6, bloomScale);
      }
    } else if (episode.id === 'ep3_kongrong') {
      // Open wooden veranda railing & golden chrysanthemum pots (letting watercolor backdrop shine cleanly!)
      ctx.save();
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4;
      for (let px = 1640; px <= 2320; px += 170) {
        ctx.beginPath();
        ctx.moveTo(px, 368);
        ctx.lineTo(px, 326);
        ctx.stroke();
      }
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(1635, 330);
      ctx.lineTo(2325, 330);
      ctx.stroke();
      // Chrysanthemum pot beside Grandpa
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(1788, 342, 26, 26);
      ctx.strokeRect(1788, 342, 26, 26);
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(1795, 336, 8, 0, Math.PI * 2);
      ctx.arc(1808, 334, 8, 0, Math.PI * 2);
      ctx.arc(1801, 326, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (episode.id === 'ep4_simaguang') {
      // Dragonfly above vat before fall (bamboo forest already painted richly in bg-ep4-bamboo.jpg!)
      if (state.beatIndex < 2) {
        const dx = 1500 + Math.sin(timeSec * 3.1) * 26;
        const dy = 285 + Math.cos(timeSec * 4.4) * 9;
        ctx.save();
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.ellipse(dx - 8, dy - 3, 9, 3, -0.3, 0, Math.PI * 2);
        ctx.ellipse(dx + 8, dy - 3, 9, 3, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(dx - 2, dy - 2, 4, 12);
        ctx.restore();
      }
    }
  }

  private drawPlatform(ctx: CanvasRenderingContext2D, p: PlatformDef, state: Story2dRenderState): void {
    const dip = p.dipY ?? 0;
    const py = p.y + dip;

    ctx.save();
    if (p.kind === 'ground') {
      if (state.episode.id === 'ep2_tadpoles') {
        // Lush rounded mossy lotus-pond islands
        ctx.fillStyle = state.episode.themePalette.groundFill;
        ctx.beginPath();
        ctx.roundRect(p.x, py, p.w, p.h + 40, [14, 14, 0, 0]);
        ctx.fill();
        ctx.fillStyle = state.episode.themePalette.groundTop;
        ctx.beginPath();
        ctx.roundRect(p.x, py, p.w, 16, [12, 12, 4, 4]);
        ctx.fill();
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = state.episode.themePalette.groundFill;
        ctx.fillRect(p.x, py, p.w, p.h + 40);
        ctx.fillStyle = state.episode.themePalette.groundTop;
        ctx.fillRect(p.x, py, p.w, 14);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, py);
        ctx.lineTo(p.x + p.w, py);
        ctx.stroke();
      }
    } else if (p.kind === 'lilypad') {
      ctx.fillStyle = 'rgba(14, 116, 144, 0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x + p.w / 2, py + 14, p.w / 2 + 4, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const padGrad = ctx.createRadialGradient(p.x + p.w * 0.4, py + 4, 6, p.x + p.w / 2, py + 6, p.w * 0.6);
      padGrad.addColorStop(0, '#86EFAC');
      padGrad.addColorStop(1, '#16A34A');
      ctx.fillStyle = padGrad;
      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(p.x + p.w / 2, py + 6, p.w / 2, 11, 0, 0.16, Math.PI * 1.92);
      ctx.lineTo(p.x + p.w / 2, py + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'bridge') {
      ctx.fillStyle = '#D6D3D1';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(p.x, py, p.w, p.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E7E5E4';
      for (let bx = p.x + 12; bx < p.x + p.w - 10; bx += 54) {
        ctx.fillRect(bx, py - 18, 8, 18);
        ctx.strokeRect(bx, py - 18, 8, 18);
      }
      ctx.beginPath();
      ctx.moveTo(p.x + 12, py - 14);
      ctx.lineTo(p.x + p.w - 12, py - 14);
      ctx.stroke();
    } else if (p.kind === 'awning') {
      ctx.fillStyle = '#CB3D30';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(p.x, py, p.w, p.h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FCD34D';
      ctx.fillRect(p.x + 6, py + p.h - 4, p.w - 12, 3);
    } else if (p.kind === 'table') {
      ctx.fillStyle = '#92400E';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(p.x, py, p.w, 14);
      ctx.strokeRect(p.x, py, p.w, 14);
      ctx.fillRect(p.x + 12, py + 14, 10, 54);
      ctx.fillRect(p.x + p.w - 22, py + 14, 10, 54);
    } else if (p.kind === 'rockstep') {
      ctx.fillStyle = '#78716C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(p.x, py, p.w, p.h + 4, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#84CC16';
      ctx.fillRect(p.x + 10, py, p.w - 20, 4);
    } else {
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(p.x, py, p.w, p.h, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawInteractiveEntity(
    ctx: CanvasRenderingContext2D,
    ent: InteractiveEntity,
    state: Story2dRenderState
  ): void {
    const isNearby = state.nearbyEntityId === ent.id;
    const t = state.timeSec;
    const x = ent.x;
    const y = ent.y;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, ent.w * 0.36, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    if (ent.kind === 'tree') {
      const shake = state.treeShakeMap[ent.id] ?? 0;
      const tilt = shake > 0 ? Math.sin(t * 42) * shake * 0.08 : 0;
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.fillStyle = '#78350F';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-12, -96, 24, 96, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, -126, 48, 0, Math.PI * 2);
      ctx.arc(-34, -108, 32, 0, Math.PI * 2);
      ctx.arc(34, -108, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!ent.completed) {
        this.drawPear(ctx, -20, -118, 0.9);
        this.drawPear(ctx, 18, -112, ent.id === 'ep3_tree_1' ? 1.15 : 0.78);
      }
      ctx.restore();
    } else if (ent.kind === 'bush') {
      const wobble = !ent.completed ? Math.sin(t * 5) * 3 : 0;
      ctx.fillStyle = '#15803D';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(x - 18 + wobble, y - 24, 24, 0, Math.PI * 2);
      ctx.arc(x + 18 + wobble, y - 24, 24, 0, Math.PI * 2);
      ctx.arc(x + wobble, y - 38, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!ent.completed) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(x - 7, y - 32, 4, 0, Math.PI * 2);
        ctx.arc(x + 7, y - 32, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(x - 7, y - 32, 2, 0, Math.PI * 2);
        ctx.arc(x + 7, y - 32, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (ent.kind === 'vat') {
      this.drawGiantVat(ctx, x, y, state);
      ctx.restore();
    } else if (ent.kind === 'boulder') {
      if (!ent.completed) {
        ctx.fillStyle = '#A8A29E';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(x, y - 24, 28, 24, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF3C7';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('石', x, y - 19);
      }
      ctx.restore();
    } else if (ent.kind === 'gate') {
      this.drawMoonGate(ctx, x, y);
      ctx.restore();
    } else if (ent.kind === 'spot') {
      const isTrue =
        (ent.id === 'ep1_spot_roof' && state.basketLocation === 'roof') ||
        (ent.id === 'ep1_spot_table' && state.basketLocation === 'table');
      if (isTrue && state.basketDroppedOnBridge && !state.basketPickedUp) {
        this.drawBasket(ctx, x, y - 20);
      } else {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.beginPath();
        ctx.arc(x, y - 24, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.restore();
      this.drawNpcFigure(ctx, ent.avatarKey, x, y, t, ent);
    }

    if (isNearby) {
      const pulse = Math.sin(t * 6) * 3;
      ctx.save();
      ctx.fillStyle = '#CB3D30';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 2;
      const py = y - ent.h - 26 + pulse;
      ctx.beginPath();
      ctx.roundRect(x - 42, py - 14, 84, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.kind === 'tree' ? 'Rung cây' : 'Chạm nói!', x, py - 1);
      ctx.restore();
    }
  }

  private drawHero(ctx: CanvasRenderingContext2D, state: Story2dRenderState): void {
    const { playerX: x, playerY: y, facing, scaleX, scaleY, walkCycle, grounded, carryingBoulder } = state;
    const bob = grounded && Math.abs(state.playerVx) > 20 ? Math.abs(Math.sin(walkCycle)) * 4 : Math.sin(state.timeSec * 3) * 1.5;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y - bob);
    ctx.scale(facing * scaleX, scaleY);

    const legSwing = grounded && Math.abs(state.playerVx) > 20 ? Math.sin(walkCycle) * 7 : 0;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -15);
    ctx.lineTo(-6 + legSwing, -2);
    ctx.moveTo(6, -15);
    ctx.lineTo(6 - legSwing, -2);
    ctx.stroke();

    // Shoes
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(-4 + legSwing, -1, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(8 - legSwing, -1, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vermilion scholar tunic + collar
    ctx.fillStyle = '#CB3D30';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-14, -40, 28, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(-13, -24, 26, 5);
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.moveTo(-7, -40);
    ctx.lineTo(0, -33);
    ctx.lineTo(7, -40);
    ctx.closePath();
    ctx.fill();

    // Expressive arm swing
    ctx.strokeStyle = '#CB3D30';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(8, -34);
    ctx.lineTo(14 - legSwing * 0.4, -22);
    ctx.stroke();
    ctx.fillStyle = '#FDE2C4';
    ctx.beginPath();
    ctx.arc(14 - legSwing * 0.4, -21, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Head + Scholar cap
    ctx.fillStyle = '#FDE2C4';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -52, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -58, 15, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(0, -72, 4, 0, Math.PI * 2);
    ctx.fill();

    // Cheerful face with eye sparkle, blush, & happy smile
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(6, -52, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(6.8, -52.8, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(3, -47, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(8, -47, 3.5, 0.2, Math.PI * 0.85);
    ctx.stroke();

    if (carryingBoulder) {
      ctx.fillStyle = '#A8A29E';
      ctx.beginPath();
      ctx.ellipse(4, -84, 20, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF3C7';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('石', 4, -79);
    }

    if (state.episode.id === 'ep1_baozi' && state.basketPickedUp) {
      this.drawBasket(ctx, 16, -24, 0.72);
    }

    ctx.restore();
  }

  private drawPanda(ctx: CanvasRenderingContext2D, t: number, phase: number): void {
    const bounce = Math.abs(Math.sin(t * 3.8 + phase)) * 2.5;
    ctx.translate(0, -bounce);
    // Legs
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(-7, -4, 5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(7, -4, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // White torso + dark shoulder band
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -20, 17, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(-14, -33, 28, 8, 4);
    ctx.fill();
    // Ears
    ctx.beginPath();
    ctx.arc(-10, -48, 6, 0, Math.PI * 2);
    ctx.arc(10, -48, 6, 0, Math.PI * 2);
    ctx.fill();
    // Head
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -39, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cute panda eye patch & rosy cheek
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(5, -40, 4.4, 3.4, 0.2, 0, Math.PI * 2);
    ctx.ellipse(-4, -40, 3.6, 3.0, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(5.5, -40.5, 1.5, 0, Math.PI * 2);
    ctx.arc(-3.5, -40.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(1, -33, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawRabbit(ctx: CanvasRenderingContext2D, t: number, phase: number): void {
    const hop = Math.abs(Math.sin(t * 3.2 + phase)) * 1.5;
    ctx.translate(0, -hop);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    // Long ears with pink inner ear
    ctx.beginPath();
    ctx.ellipse(-4, -56, 4.5, 14, -0.1, 0, Math.PI * 2);
    ctx.ellipse(4, -56, 4.5, 14, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FBCFE8';
    ctx.beginPath();
    ctx.ellipse(-4, -56, 2, 9, -0.1, 0, Math.PI * 2);
    ctx.ellipse(4, -56, 2, 9, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // Vest body
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.roundRect(-10, -25, 20, 23, 7);
    ctx.fill();
    ctx.stroke();
    // Fluffy white head
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -35, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(-4, -36, 1.8, 0, Math.PI * 2);
    ctx.arc(4, -36, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(0, -33, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawCompanion(
    ctx: CanvasRenderingContext2D,
    kind: string,
    x: number,
    y: number,
    facing: 1 | -1,
    t: number,
    phase: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);

    if (kind === 'tadpole') {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.quadraticCurveTo(-15, Math.sin(t * 10 + phase) * 5, -22, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(4, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'panda') {
      this.drawPanda(ctx, t, phase);
    } else if (kind === 'rabbit') {
      this.drawRabbit(ctx, t, phase);
    } else {
      ctx.fillStyle = '#D97706';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-11, -32, 22, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE2C4';
      ctx.beginPath();
      ctx.arc(0, -42, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(4, -43, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(2, -39, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawNpcFigure(
    ctx: CanvasRenderingContext2D,
    avatarKey: string,
    x: number,
    y: number,
    t: number,
    ent: InteractiveEntity
  ): void {
    ctx.save();
    ctx.translate(x, y);

    if (avatarKey === 'panda') {
      ctx.scale(-1, 1);
      this.drawPanda(ctx, t, 0.5);
    } else if (avatarKey === 'rabbit') {
      this.drawRabbit(ctx, t, 1.2);
    } else if (avatarKey === 'uncle_wang') {
      // Bamboo baozi steamer cart + Uncle Wang with apron & hat
      ctx.fillStyle = '#FDE2C4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      // Uncle Wang behind cart
      ctx.fillStyle = '#0F766E';
      ctx.beginPath();
      ctx.roundRect(-28, -56, 28, 34, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE2C4';
      ctx.beginPath();
      ctx.arc(-14, -68, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-14, -74, 12, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-17, -69, 1.8, 0, Math.PI * 2);
      ctx.arc(-10, -69, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-13.5, -65, 4, 0.15, Math.PI * 0.85);
      ctx.stroke();

      // Cart
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-38, -46, 76, 36);
      ctx.strokeRect(-38, -46, 76, 36);
      ctx.fillStyle = '#451A03';
      ctx.beginPath();
      ctx.arc(-22, -8, 10, 0, Math.PI * 2);
      ctx.arc(22, -8, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      for (let i = 0; i < 3; i += 1) {
        ctx.fillRect(10, -60 - i * 11, 24, 10);
        ctx.strokeRect(10, -60 - i * 11, 24, 10);
      }
    } else if (avatarKey === 'goldfish') {
      const floatY = Math.sin(t * 2.5) * 4;
      ctx.translate(0, floatY - 26);
      ctx.fillStyle = '#FB923C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(38, -14);
      ctx.lineTo(34, 0);
      ctx.lineTo(38, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-9, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-10, -4, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (avatarKey === 'turtle') {
      ctx.fillStyle = '#3F6212';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -14, 26, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#84CC16';
      ctx.beginPath();
      ctx.arc(-28, -22, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-30, -24, 4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (avatarKey === 'goose') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(4, -22, 22, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-16, -64, 12, 42, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.ellipse(-22, -56, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (avatarKey === 'duck') {
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -22, 18, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-6, -38, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EA580C';
      ctx.fillRect(-20, -40, 8, 5);
    } else if (avatarKey === 'crab') {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -18, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-22, -32, 7, 0, Math.PI * 2);
      ctx.arc(22, -32, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (avatarKey === 'mother_frog') {
      ctx.fillStyle = '#16A34A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, -28, 26, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, -22, 15, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-11, -50, 8, 0, Math.PI * 2);
      ctx.arc(11, -50, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-11, -50, 3.5, 0, Math.PI * 2);
      ctx.arc(11, -50, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (avatarKey === 'tea_table') {
      ctx.fillStyle = '#92400E';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-48, -32, 96, 12);
      ctx.strokeRect(-48, -32, 96, 12);
      ctx.fillRect(-38, -20, 8, 20);
      ctx.fillRect(30, -20, 8, 20);
      this.drawPear(ctx, -28, -38, 1.15);
      this.drawPear(ctx, -8, -38, 0.9);
      this.drawPear(ctx, 10, -38, 0.9);
      this.drawPear(ctx, 28, -38, 0.65);
    } else {
      // Expressive human villager / grandpa / Aunt Hua / Mother Tần / A Minh
      const tunicColor =
        avatarKey === 'grandpa'
          ? '#78350F'
          : avatarKey === 'mother_qin'
          ? '#0E7490'
          : avatarKey === 'aunt_hua'
          ? '#D97706'
          : '#0369A1';
      // Feet & shoes
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(-6, -2, 5, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(6, -2, 5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tunicColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-14, -46, 28, 41, 8);
      ctx.fill();
      ctx.stroke();
      // White apron for Aunt Hua
      if (avatarKey === 'aunt_hua') {
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(-9, -32, 18, 24);
        ctx.strokeRect(-9, -32, 18, 24);
      }

      // Head + hair / kerchief
      ctx.fillStyle = '#FDE2C4';
      ctx.beginPath();
      ctx.arc(0, -60, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (avatarKey === 'grandpa') {
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, -65, 13, Math.PI, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-4, -47);
        ctx.lineTo(0, -34);
        ctx.lineTo(4, -47);
        ctx.fill();
      } else {
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(0, -65, 14, Math.PI * 0.95, Math.PI * 0.05);
        ctx.fill();
        if (avatarKey === 'mother_qin' || avatarKey === 'aunt_hua') {
          ctx.beginPath();
          ctx.arc(0, -76, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Smiling face & rosy cheeks
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-4.5, -60, 2, 0, Math.PI * 2);
      ctx.arc(4.5, -60, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(-7, -56, 2.2, 0, Math.PI * 2);
      ctx.arc(7, -56, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -56, 4, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    if (ent.hanziTag) {
      ctx.fillStyle = 'rgba(253, 251, 247, 0.94)';
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-24, -ent.h - 2, 48, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#991B1B';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ent.hanziTag, 0, -ent.h + 8);
    }

    ctx.restore();
  }

  private drawGiantVat(ctx: CanvasRenderingContext2D, x: number, y: number, state: Story2dRenderState): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;

    if (!state.vatSmashed) {
      const vGrad = ctx.createLinearGradient(-44, -95, 44, 0);
      vGrad.addColorStop(0, '#B45309');
      vGrad.addColorStop(0.55, '#92400E');
      vGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = vGrad;
      ctx.beginPath();
      ctx.moveTo(-36, -96);
      ctx.quadraticCurveTo(-54, -48, -34, 0);
      ctx.lineTo(34, 0);
      ctx.quadraticCurveTo(54, -48, 36, -96);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.ellipse(0, -96, 38, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (state.beatIndex >= 2) {
        ctx.fillStyle = '#FDE2C4';
        ctx.beginPath();
        ctx.arc(0, -106 + Math.sin(state.timeSec * 8) * 3, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.strokeStyle = state.carryingBoulder ? '#FDE047' : '#FCA5A5';
      ctx.lineWidth = state.carryingBoulder ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(-4, -52);
      ctx.lineTo(6, -38);
      ctx.lineTo(-2, -22);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#78350F';
      ctx.beginPath();
      ctx.moveTo(-44, -42);
      ctx.lineTo(-16, -24);
      ctx.lineTo(-34, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(44, -42);
      ctx.lineTo(14, -22);
      ctx.lineTo(34, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFloodWave(ctx: CanvasRenderingContext2D, state: Story2dRenderState): void {
    const gy = state.episode.groundY;
    const spread = state.floodProgress * 220;
    ctx.save();
    ctx.globalAlpha = Math.max(0.2, 0.72 - state.floodProgress * 0.45);
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(1500, gy - 4, 48 + spread, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPear(ctx: CanvasRenderingContext2D, x: number, y: number, s = 1): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#FBBF24';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 4, 9, 0, Math.PI * 2);
    ctx.arc(0, -4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.ellipse(4, -12, 4, 2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBasket(ctx: CanvasRenderingContext2D, x: number, y: number, s = 1): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#D97706';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-16, -12, 32, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6, -14, 7, Math.PI, 0);
    ctx.arc(6, -14, 7, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawTimberGate(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = '#7C2D12';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fillRect(x - 30, y - 96, 10, 96);
    ctx.fillRect(x + 20, y - 96, 10, 96);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(x - 44, y - 96);
    ctx.lineTo(x, y - 118);
    ctx.lineTo(x + 44, y - 96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMoonGate(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.fillRect(x - 46, y - 114, 92, 114);
    ctx.strokeRect(x - 46, y - 114, 92, 114);
    ctx.strokeStyle = '#CB3D30';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(x, y - 52, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawLantern(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
    const sway = Math.sin(t * 2.2) * 3;
    ctx.save();
    ctx.translate(x + sway, y);
    ctx.fillStyle = 'rgba(251, 146, 60, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawLotusFlower(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#F472B6';
    ctx.strokeStyle = '#9D174D';
    ctx.lineWidth = 1.4;
    for (let a = -0.6; a <= 0.6; a += 0.3) {
      ctx.beginPath();
      ctx.ellipse(a * 16, -6, 6, 12, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, state: Story2dRenderState): void {
    for (const pt of state.particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, pt.y);
      if (pt.rotation) ctx.rotate(pt.rotation);
      ctx.fillStyle = pt.color;
      if (pt.kind === 'ripple') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size + pt.life * 22, (pt.size + pt.life * 22) * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'shard') {
        ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.7);
      } else if (pt.kind === 'leaf' || pt.kind === 'petal') {
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size, pt.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
