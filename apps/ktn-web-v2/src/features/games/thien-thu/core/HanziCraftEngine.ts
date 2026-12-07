import { makeRadicalBlock } from '../data/thienThuStageData';
import type {
  CraftedHistoryEntry,
  CraftRecipeDef,
  EngineStateSnapshot,
  GamePhaseId,
  HouseRuntimeState,
  InkBlobRuntime,
  RadicalBlockDef,
  SealStampFeedback,
  SpawnedRadicalRuntime,
  SplitNodeRuntimeState,
  StageSpec,
} from '../types/thienThu.types';
import { SeededRng } from './SeededRng';

function dist2D(a: [number, number], b: [number, number]): number {
  const dx = a[0] - b[0];
  const dz = a[1] - b[1];
  return Math.hypot(dx, dz);
}

/**
 * Máy trạng thái thuần TypeScript quản lý vòng lặp Ngày/Đêm, ghép chữ không gian,
 * tách chữ Bút Thần, vá khiên nhà dân và khoảnh khắc 3 giây cứu Ngọn Đèn Tâm Hỏa.
 */
export class HanziCraftEngine {
  public readonly stage: StageSpec;
  private readonly rng: SeededRng;

  private phase: GamePhaseId = 'scroll-intro';
  private phaseRemainingSec: number;
  private phaseDurationSec: number;
  private cycleCount = 1;

  private cargo: RadicalBlockDef[] = [];
  private retryLotusActive = false;
  private prestigeNoPinyin = false;

  private forgedHistory: CraftedHistoryEntry[] = [];
  private heartLampEmbers = 5;
  private readonly maxHeartLampEmbers = 5;
  private clutchRescueUsed = false;
  private clutchRemainingSec = 0;
  private nightSafetySpawnsUsed = 0;

  private correctActions = 0;
  private totalActions = 0;
  private score = 0;
  private worldHealRatio = 0.15;

  private feedbackBannerVi: string | null = null;
  private feedbackKind: EngineStateSnapshot['feedbackKind'] = null;
  private lastSealStamp: SealStampFeedback | null = null;

  private houses: HouseRuntimeState[] = [];
  private splitNodes: SplitNodeRuntimeState[] = [];
  private spawnedRadicals: SpawnedRadicalRuntime[] = [];
  private inkBlobs: InkBlobRuntime[] = [];

  private playerPos: [number, number] = [0, 4.5];
  private brushAwakened = false;
  private macChuAwakened = false;
  private uidCounter = 1;

  constructor(stage: StageSpec, seed = 202612, retryLotus = false) {
    this.stage = stage;
    this.rng = new SeededRng(seed);
    this.retryLotusActive = retryLotus;
    this.phaseDurationSec = stage.dayDurationSec;
    this.phaseRemainingSec = stage.dayDurationSec;
    this.brushAwakened = stage.reverseSplits.length === 0;
    this.initEntities();
  }

  private nextUid(prefix: string): string {
    this.uidCounter += 1;
    return `${prefix}_${this.uidCounter}`;
  }

  private initEntities(): void {
    this.houses = this.stage.houses.map((h) => ({
      id: h.id,
      villagerNameVi: h.villagerNameVi,
      shieldGlyph: h.shieldGlyph,
      shieldPinyin: h.shieldPinyin,
      shieldMeaningVi: h.shieldMeaningVi,
      thoughtGlyph: h.thoughtGlyph,
      totalStrokes: h.totalStrokes,
      activeStrokes: h.totalStrokes,
      position: [...h.position] as [number, number],
      style: h.style,
    }));

    this.splitNodes = this.stage.reverseSplits.map((s) => ({
      id: s.id,
      corruptedGlyph: s.corruptedGlyph,
      pinyin: s.pinyin,
      meaningVi: s.meaningVi,
      yieldsComponents: [...s.yieldsComponents],
      storyHintVi: s.storyHintVi,
      position: [...s.position] as [number, number],
      isBossCore: Boolean(s.isBossCore),
      isSplit: false,
    }));

    this.spawnInitialRadicals();
  }

  private spawnInitialRadicals(): void {
    this.spawnedRadicals = [];
    const spawnRing =
      this.stage.realm === 'water'
        ? ([
            [-4.6, 2.2],
            [4.4, 2.5],
            [-2.6, 5.4],
            [3.0, 5.5],
            [0.0, 0.9],
            [-4.1, 0.2],
            [4.1, 0.3],
            [-1.4, -1.9],
            [1.9, -1.8],
          ] as const)
        : ([
            [-5.2, 2.2],
            [4.8, 2.6],
            [-2.8, 6.2],
            [3.2, 6.4],
            [0.0, 1.4],
            [-6.8, -0.4],
            [6.4, -0.2],
            [-1.4, -2.5],
            [2.0, -2.2],
          ] as const);

    const pool = this.stage.radicalsPool;
    const count = Math.max(7, Math.min(9, pool.length + 3));
    for (let i = 0; i < count; i += 1) {
      const def = pool[i % pool.length];
      const anchor = spawnRing[i % spawnRing.length];
      const jitterX = this.rng.range(-0.65, 0.65);
      const jitterZ = this.rng.range(-0.65, 0.65);
      this.spawnedRadicals.push({
        uid: this.nextUid('rad'),
        glyph: def.glyph,
        pinyin: def.pinyin,
        meaningVi: def.meaningVi,
        colorHex: def.colorHex,
        position: [anchor[0] + jitterX, anchor[1] + jitterZ],
        collected: false,
      });
    }
  }

  public getMaxCargo(): number {
    return this.retryLotusActive ? 4 : 3;
  }

  public getSpeedMultiplier(): number {
    return Math.max(0.74, Number((1 - this.cargo.length * 0.065).toFixed(3)));
  }

  public startDayPhase(): void {
    this.phase = 'day';
    this.phaseDurationSec = this.stage.dayDurationSec;
    this.phaseRemainingSec = this.stage.dayDurationSec;
    this.feedbackBannerVi =
      this.stage.realm === 'water'
        ? 'Ban ngày thanh bình: Hãy lái thuyền vớt bộ thủ chất đầy khoang!'
        : this.stage.realm === 'land'
        ? 'Trời sáng rồi: Lái xe hươu gỗ qua cầu gãy gom chữ dựng xóm bếp!'
        : 'Biển mây rực nắng: Cưỡi Bạch Hạc vớt bộ thủ thắp Khuê Văn Đài!';
    this.feedbackKind = 'praise';
  }

  public setPrestigeNoPinyin(enabled: boolean): void {
    this.prestigeNoPinyin = enabled;
  }

  public activateRetryLotus(): void {
    this.retryLotusActive = true;
    this.heartLampEmbers = this.maxHeartLampEmbers;
    this.phase = 'day';
    this.phaseDurationSec = this.stage.dayDurationSec;
    this.phaseRemainingSec = this.stage.dayDurationSec;
    this.inkBlobs = [];
    for (const h of this.houses) {
      h.activeStrokes = h.totalStrokes;
    }
    this.feedbackBannerVi = 'Hoa Sen Bền Bỉ nở rộ: Khoang chở chữ mở rộng thành 4 ô!';
    this.feedbackKind = 'praise';
  }

  public setPlayerPosition(x: number, z: number): void {
    this.playerPos = [x, z];
  }

  public swapCargoOrder(indexA: number, indexB: number): void {
    if (
      indexA < 0 ||
      indexB < 0 ||
      indexA >= this.cargo.length ||
      indexB >= this.cargo.length ||
      indexA === indexB
    ) {
      return;
    }
    const copy = [...this.cargo];
    const tmp = copy[indexA];
    copy[indexA] = copy[indexB];
    copy[indexB] = tmp;
    this.cargo = copy;
  }

  public removeCargoAt(index: number): void {
    if (index < 0 || index >= this.cargo.length) return;
    this.cargo.splice(index, 1);
  }

  public collectRadicalByUid(uid: string): { ok: boolean; glyph?: string; reason?: string } {
    const item = this.spawnedRadicals.find((r) => r.uid === uid && !r.collected);
    if (!item) return { ok: false, reason: 'missing' };
    if (this.cargo.length >= this.getMaxCargo()) {
      this.feedbackBannerVi = 'Khoang chở đã đầy! Hãy bấm Đúc chữ ngay để rỗng khoang nhé.';
      this.feedbackKind = 'hint';
      return { ok: false, reason: 'cargo-full' };
    }
    item.collected = true;
    this.cargo.push(makeRadicalBlock(item.glyph, String(this.uidCounter)));
    this.score += 15;
    this.feedbackBannerVi = `Đã vớt bộ ${item.glyph} (${item.meaningVi})`;
    this.feedbackKind = 'praise';
    return { ok: true, glyph: item.glyph };
  }

  public collectRadicalGlyphDirect(glyph: string): boolean {
    if (this.cargo.length >= this.getMaxCargo()) return false;
    this.cargo.push(makeRadicalBlock(glyph, String(this.uidCounter++)));
    return true;
  }

  /**
   * Kiểm tra xem trong khoang hiện tại có khớp đúng thứ tự 1 công thức hoặc bị ngược thứ tự không.
   */
  public findCraftMatches(): {
    exact: CraftRecipeDef | null;
    reversed: CraftRecipeDef | null;
  } {
    const glyphs = this.cargo.map((c) => c.glyph);

    for (const recipe of this.stage.recipes) {
      if (this.matchesInOrder(glyphs, recipe.components)) {
        return { exact: recipe, reversed: null };
      }
    }

    for (const recipe of this.stage.recipes) {
      if (
        recipe.components.length === 2 &&
        recipe.components[0] !== recipe.components[1] &&
        this.matchesMultiset(glyphs, recipe.components)
      ) {
        return { exact: null, reversed: recipe };
      }
    }

    return { exact: null, reversed: null };
  }

  private matchesInOrder(cargoGlyphs: string[], needed: string[]): boolean {
    if (cargoGlyphs.length < needed.length) return false;
    let cursor = 0;
    for (const target of needed) {
      const idx = cargoGlyphs.indexOf(target, cursor);
      if (idx === -1) return false;
      cursor = idx + 1;
    }
    return true;
  }

  private matchesMultiset(cargoGlyphs: string[], needed: string[]): boolean {
    if (cargoGlyphs.length < needed.length) return false;
    const counts = new Map<string, number>();
    for (const g of cargoGlyphs) counts.set(g, (counts.get(g) ?? 0) + 1);
    for (const n of needed) {
      const c = counts.get(n) ?? 0;
      if (c <= 0) return false;
      counts.set(n, c - 1);
    }
    return true;
  }

  private consumeComponentsInOrder(needed: string[]): void {
    for (const target of needed) {
      const idx = this.cargo.findIndex((c) => c.glyph === target);
      if (idx !== -1) this.cargo.splice(idx, 1);
    }
  }

  /**
   * Tự động đảo 2 bộ thủ đang giữ về đúng vị trí Trái–Phải / Trên–Dưới sau lời nhắc dịu dàng.
   */
  public alignCargoForRecipe(recipe: CraftRecipeDef): void {
    const reordered: RadicalBlockDef[] = [];
    const remaining = [...this.cargo];
    for (const target of recipe.components) {
      const idx = remaining.findIndex((c) => c.glyph === target);
      if (idx !== -1) {
        reordered.push(remaining[idx]);
        remaining.splice(idx, 1);
      }
    }
    this.cargo = [...reordered, ...remaining];
  }

  public attemptCraft(autoAlignReversed = false): {
    status: 'crafted' | 'misconception-hint' | 'none';
    recipe?: CraftRecipeDef;
    hintVi?: string;
    isVictory?: boolean;
  } {
    const { exact, reversed } = this.findCraftMatches();

    if (!exact && reversed) {
      this.totalActions += 1;
      const hint =
        reversed.misconceptionHintVi ??
        `Hãy xếp đúng thứ tự ${reversed.structureLabelVi} để tạo thành ${reversed.resultGlyph} nhé!`;
      this.feedbackBannerVi = hint;
      this.feedbackKind = 'hint';
      if (autoAlignReversed) {
        this.alignCargoForRecipe(reversed);
        return this.attemptCraft(false);
      }
      return { status: 'misconception-hint', recipe: reversed, hintVi: hint };
    }

    if (!exact) {
      return { status: 'none' };
    }

    this.totalActions += 1;
    this.correctActions += 1;
    this.consumeComponentsInOrder(exact.components);

    const multiplier = this.prestigeNoPinyin ? 1.5 : 1;
    this.score += Math.round(120 * multiplier);

    this.forgedHistory.push({
      glyph: exact.resultGlyph,
      pinyin: exact.pinyin,
      hanViet: exact.hanViet,
      meaningVi: exact.meaningVi,
      timestampMs: Date.now(),
    });

    this.worldHealRatio = Math.min(1, this.worldHealRatio + exact.worldHealBonus);
    this.heartLampEmbers = Math.min(this.maxHeartLampEmbers, this.heartLampEmbers + 1);

    if (exact.resultGlyph === '笔') {
      this.brushAwakened = true;
    }
    if (exact.resultGlyph === '间') {
      this.macChuAwakened = true;
    }

    // Hồi phục khiên chữ của nhà gần nhất hoặc nhà đang bị mẻ nét
    const targetHouse =
      this.findMostDamagedHouse() ?? this.findNearbyHouse(99);
    if (targetHouse && targetHouse.activeStrokes < targetHouse.totalStrokes) {
      targetHouse.activeStrokes = targetHouse.totalStrokes;
    }

    // Dẹp bớt 1 giọt mực ở gần nhất khi ánh sáng Đại Ấn lan tỏa
    const activeBlob = this.inkBlobs.find((b) => !b.dissolved);
    if (activeBlob) {
      activeBlob.dissolved = true;
    }

    this.lastSealStamp = {
      glyph: exact.resultGlyph,
      meaningVi: exact.meaningVi,
      titleVi: exact.effectLabelVi,
      worldX: this.playerPos[0],
      worldZ: this.playerPos[1],
      triggeredAtMs: Date.now(),
    };

    this.feedbackBannerVi = `Đúc thành chữ ${exact.resultGlyph} (${exact.hanViet} — ${exact.meaningVi})! ${exact.effectLabelVi}`;
    this.feedbackKind = 'praise';

    // Nếu vừa đúc trong khoảnh khắc cứu đèn 3s, thoát cứu đèn ngay rực rỡ
    if (this.phase === 'clutch-rescue') {
      this.phase = 'night';
      this.clutchRemainingSec = 0;
      this.heartLampEmbers = 4;
      for (const blob of this.inkBlobs) blob.dissolved = true;
    }

    // Kiểm tra điều kiện chiến thắng ải
    const skyBossCleared =
      this.stage.realm !== 'sky' || this.macChuAwakened;
    const isVictory =
      this.forgedHistory.length >= this.stage.targetForgeGoal && skyBossCleared;

    if (isVictory) {
      this.phase = 'victory';
      this.worldHealRatio = 1;
      for (const blob of this.inkBlobs) blob.dissolved = true;
      for (const h of this.houses) h.activeStrokes = h.totalStrokes;
    } else {
      this.replenishMissingRadicals();
    }

    return { status: 'crafted', recipe: exact, isVictory };
  }

  public attemptBrushSplit(splitId: string): {
    ok: boolean;
    splitNode?: SplitNodeRuntimeState;
    reason?: string;
  } {
    const node = this.splitNodes.find((s) => s.id === splitId && !s.isSplit);
    if (!node) return { ok: false, reason: 'already-split' };

    if (!this.brushAwakened) {
      this.feedbackBannerVi =
        'Hãy ghép Trúc (⺮) + Lông (毛) thành Bút Thần (笔) trước khi tách chữ mực nhé!';
      this.feedbackKind = 'hint';
      return { ok: false, reason: 'brush-locked' };
    }

    this.totalActions += 1;
    this.correctActions += 1;
    node.isSplit = true;
    this.score += Math.round(140 * (this.prestigeNoPinyin ? 1.5 : 1));

    // Đưa bộ thủ hữu ích vào khoang hoặc thả ngay cạnh nhân vật
    for (const glyph of node.yieldsComponents) {
      if (this.cargo.length < this.getMaxCargo()) {
        this.cargo.push(makeRadicalBlock(glyph, String(this.uidCounter++)));
      } else {
        const def = makeRadicalBlock(glyph);
        this.spawnedRadicals.push({
          uid: this.nextUid('split_rad'),
          glyph: def.glyph,
          pinyin: def.pinyin,
          meaningVi: def.meaningVi,
          colorHex: def.colorHex,
          position: [node.position[0] + this.rng.range(-1.2, 1.2), node.position[1] + 1.4],
          collected: false,
        });
      }
    }

    this.worldHealRatio = Math.min(1, this.worldHealRatio + 0.2);
    this.lastSealStamp = {
      glyph: '笔',
      meaningVi: 'Tách chữ cứu lòng',
      titleVi: node.storyHintVi,
      worldX: node.position[0],
      worldZ: node.position[1],
      triggeredAtMs: Date.now(),
    };
    this.feedbackBannerVi = node.storyHintVi;
    this.feedbackKind = 'praise';

    return { ok: true, splitNode: node };
  }

  public healNearestHouse(): boolean {
    const house = this.findNearbyHouse(4.2) ?? this.findMostDamagedHouse();
    if (!house || house.activeStrokes >= house.totalStrokes) return false;
    house.activeStrokes = Math.min(house.totalStrokes, house.activeStrokes + 2);
    this.score += 30;
    this.feedbackBannerVi = `Đã vá thêm 2 nét khiên ${house.shieldGlyph} bảo vệ ${house.villagerNameVi}!`;
    this.feedbackKind = 'praise';
    return true;
  }

  /**
   * Tự động cứu Ngọn Đèn trong 3 giây quay chậm khi trẻ bấm nút "Thắp sáng Tâm Đăng!".
   */
  public triggerClutchSave(): boolean {
    if (this.phase !== 'clutch-rescue') return false;
    const res = this.attemptCraft(true);
    if (res.status === 'crafted') return true;
    this.phase = 'night';
    this.clutchRemainingSec = 0;
    this.heartLampEmbers = 4;
    for (const blob of this.inkBlobs) blob.dissolved = true;
    this.feedbackBannerVi = 'Ngọn Đèn Tâm Hỏa bừng sáng, xua tan giọt mực đêm!';
    this.feedbackKind = 'praise';
    return true;
  }

  public forcePhaseForTest(target: GamePhaseId): void {
    this.phase = target;
    if (target === 'day') {
      this.phaseDurationSec = this.stage.dayDurationSec;
      this.phaseRemainingSec = this.stage.dayDurationSec;
    } else if (target === 'night') {
      this.enterNightPhase();
    } else if (target === 'clutch-rescue') {
      this.heartLampEmbers = 1;
      this.enterClutchRescue();
    } else if (target === 'victory') {
      if (this.forgedHistory.length === 0) {
        const first = this.stage.recipes[0];
        this.forgedHistory.push({
          glyph: first.resultGlyph,
          pinyin: first.pinyin,
          hanViet: first.hanViet,
          meaningVi: first.meaningVi,
          timestampMs: Date.now(),
        });
      }
      this.macChuAwakened = true;
      this.worldHealRatio = 1;
    }
  }

  private enterNightPhase(): void {
    this.phase = 'night';
    this.phaseDurationSec = this.stage.nightDurationSec;
    this.phaseRemainingSec = this.stage.nightDurationSec;
    this.spawnNightInkBlobs();
    this.ensureNightSafetyNet();
    this.feedbackBannerVi =
      'Đêm xuống rồi! Hãy bảo vệ khiên chữ cho nhà dân làng trước Mặc Thực!';
    this.feedbackKind = 'alert';
  }

  private spawnNightInkBlobs(): void {
    this.inkBlobs = this.houses.map((h, idx) => ({
      uid: this.nextUid(`ink_${idx}`),
      position: [h.position[0] * 1.45, h.position[1] - 4.5],
      targetHouseId: h.id,
      speed: 1.05 + idx * 0.15,
      nibbleCooldown: 2.2,
      dissolved: false,
    }));
  }

  /**
   * Đảm bảo ban đêm trẻ KHÔNG BAO GIỜ bị kẹt thiếu bộ thủ: tự thả tối đa 2 bộ cơ bản cạnh đèn.
   */
  public ensureNightSafetyNet(): number {
    if (this.nightSafetySpawnsUsed >= 2) return 0;
    const { exact, reversed } = this.findCraftMatches();
    if (exact || reversed) return 0;

    const candidateRecipe = this.stage.recipes.find((r) =>
      r.components.every((c) => this.stage.radicalsPool.some((p) => p.glyph === c))
    ) ?? this.stage.recipes[0];

    const availableGlyphs = new Set<string>([
      ...this.cargo.map((c) => c.glyph),
      ...this.spawnedRadicals.filter((r) => !r.collected).map((r) => r.glyph),
    ]);

    let spawnedNow = 0;
    for (const neededGlyph of candidateRecipe.components) {
      if (this.nightSafetySpawnsUsed >= 2) break;
      if (!availableGlyphs.has(neededGlyph)) {
        const def = makeRadicalBlock(neededGlyph);
        this.spawnedRadicals.push({
          uid: this.nextUid('safety'),
          glyph: def.glyph,
          pinyin: def.pinyin,
          meaningVi: def.meaningVi,
          colorHex: def.colorHex,
          position: [
            (this.nightSafetySpawnsUsed === 0 ? -1.4 : 1.4),
            0.8,
          ],
          collected: false,
        });
        availableGlyphs.add(neededGlyph);
        this.nightSafetySpawnsUsed += 1;
        spawnedNow += 1;
      }
    }
    return spawnedNow;
  }

  private enterClutchRescue(): void {
    this.clutchRescueUsed = true;
    this.phase = 'clutch-rescue';
    this.clutchRemainingSec = 3.0;

    // Tự động bơm mảnh ghép cuối vào khoang để trẻ bấm 1 nút cứu đèn trong 3s quay chậm
    const { exact, reversed } = this.findCraftMatches();
    if (!exact && !reversed) {
      const targetRecipe = this.stage.recipes[0];
      for (const c of targetRecipe.components) {
        if (this.cargo.length < this.getMaxCargo() && !this.cargo.some((k) => k.glyph === c)) {
          this.cargo.push(makeRadicalBlock(c, String(this.uidCounter++)));
        }
      }
      if (this.cargo.length < targetRecipe.components.length) {
        this.cargo = targetRecipe.components.map((c) =>
          makeRadicalBlock(c, String(this.uidCounter++))
        );
      }
    }

    this.feedbackBannerVi =
      'Ngọn Đèn sắp tắt! Trong 3 giây quay chậm, bấm "🔥 Cứu Tâm Đăng!" để giữ sáng!';
    this.feedbackKind = 'clutch';
  }

  private replenishMissingRadicals(): void {
    const active = this.spawnedRadicals.filter((r) => !r.collected);
    if (active.length >= 4) return;
    const ring = [
      [-4.4, 3.8],
      [4.2, 4.0],
      [-3.5, -1.6],
      [3.6, -1.5],
      [0.0, 5.2],
    ] as const;

    for (let i = 0; i < 4; i += 1) {
      const def = this.rng.pick(this.stage.radicalsPool);
      const anchor = ring[(i + this.uidCounter) % ring.length];
      this.spawnedRadicals.push({
        uid: this.nextUid('rad'),
        glyph: def.glyph,
        pinyin: def.pinyin,
        meaningVi: def.meaningVi,
        colorHex: def.colorHex,
        position: [anchor[0] + this.rng.range(-0.5, 0.5), anchor[1] + this.rng.range(-0.5, 0.5)],
        collected: false,
      });
    }
  }

  public step(dt: number): void {
    if (this.phase === 'scroll-intro' || this.phase === 'victory') return;

    // Tự nhặt bộ thủ khi đi lướt qua trong bán kính 1.35m
    for (const r of this.spawnedRadicals) {
      if (!r.collected && dist2D(this.playerPos, r.position) <= 1.35) {
        if (this.cargo.length < this.getMaxCargo()) {
          this.collectRadicalByUid(r.uid);
        }
      }
    }

    if (this.phase === 'clutch-rescue') {
      this.clutchRemainingSec = Math.max(0, this.clutchRemainingSec - dt);
      if (this.clutchRemainingSec <= 0) {
        // An toàn dịu nhẹ: hết 3s tự động hỗ trợ hồi lại đêm với 2 đốm lửa thay vì game over gắt
        this.phase = 'night';
        this.heartLampEmbers = 2;
        for (const blob of this.inkBlobs) blob.dissolved = true;
        this.feedbackBannerVi = 'Ngọn Đèn vẫn kiên cường cháy! Hãy giữ thêm chữ nhé.';
        this.feedbackKind = 'hint';
      }
      return;
    }

    this.phaseRemainingSec = Math.max(0, this.phaseRemainingSec - dt);

    if (this.phase === 'day') {
      if (this.phaseRemainingSec <= 0) {
        this.enterNightPhase();
      }
      return;
    }

    if (this.phase === 'night') {
      for (const blob of this.inkBlobs) {
        if (blob.dissolved) continue;
        const house = this.houses.find((h) => h.id === blob.targetHouseId);
        if (!house) continue;
        const dx = house.position[0] - blob.position[0];
        const dz = house.position[1] - blob.position[1];
        const d = Math.hypot(dx, dz);
        if (d > 1.35) {
          blob.position[0] += (dx / d) * blob.speed * dt;
          blob.position[1] += (dz / d) * blob.speed * dt;
        } else {
          blob.nibbleCooldown -= dt;
          if (blob.nibbleCooldown <= 0) {
            blob.nibbleCooldown = 4.2;
            if (house.activeStrokes > 1) {
              house.activeStrokes -= 1;
              this.feedbackBannerVi = `Mặc Thực đang gặm bớt nét khiên ${house.shieldGlyph} của ${house.villagerNameVi}!`;
              this.feedbackKind = 'alert';
            } else if (this.heartLampEmbers > 1) {
              this.heartLampEmbers -= 1;
              if (this.heartLampEmbers === 1 && !this.clutchRescueUsed) {
                this.enterClutchRescue();
                return;
              }
            }
          }
        }
      }

      if (this.phaseRemainingSec <= 0) {
        this.cycleCount += 1;
        for (const blob of this.inkBlobs) blob.dissolved = true;
        if (
          this.forgedHistory.length >= this.stage.targetForgeGoal &&
          (this.stage.realm !== 'sky' || this.macChuAwakened)
        ) {
          this.phase = 'victory';
          this.worldHealRatio = 1;
        } else {
          this.startDayPhase();
          this.replenishMissingRadicals();
        }
      }
    }
  }

  private findNearbyHouse(radius: number): HouseRuntimeState | null {
    let best: HouseRuntimeState | null = null;
    let bestDist = radius;
    for (const h of this.houses) {
      const d = dist2D(this.playerPos, h.position);
      if (d <= bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private findMostDamagedHouse(): HouseRuntimeState | null {
    let damaged: HouseRuntimeState | null = null;
    for (const h of this.houses) {
      if (h.activeStrokes < h.totalStrokes) {
        if (!damaged || h.activeStrokes < damaged.activeStrokes) {
          damaged = h;
        }
      }
    }
    return damaged;
  }

  private findNearbySplit(radius: number): SplitNodeRuntimeState | null {
    let best: SplitNodeRuntimeState | null = null;
    let bestDist = radius;
    for (const s of this.splitNodes) {
      if (s.isSplit) continue;
      const d = dist2D(this.playerPos, s.position);
      if (d <= bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  public getSnapshot(): EngineStateSnapshot {
    const { exact, reversed } = this.findCraftMatches();
    const nearbyHouse = this.findNearbyHouse(4.0);
    const nearbySplit = this.findNearbySplit(4.2);
    const accuracy =
      this.totalActions === 0
        ? 100
        : Math.round((this.correctActions / this.totalActions) * 100);

    return {
      stageId: this.stage.id,
      realm: this.stage.realm,
      titleVi: this.stage.titleVi,
      phase: this.phase,
      phaseRemainingSec: Math.ceil(this.phaseRemainingSec),
      phaseDurationSec: this.phaseDurationSec,
      cycleCount: this.cycleCount,
      cargo: this.cargo.map((c) => ({ ...c })),
      maxCargo: this.getMaxCargo(),
      speedMultiplier: this.getSpeedMultiplier(),
      forgedHistory: [...this.forgedHistory],
      targetForgeGoal: this.stage.targetForgeGoal,
      heartLampEmbers: this.heartLampEmbers,
      maxHeartLampEmbers: this.maxHeartLampEmbers,
      prestigeNoPinyin: this.prestigeNoPinyin,
      retryLotusActive: this.retryLotusActive,
      clutchRescueUsed: this.clutchRescueUsed,
      clutchRemainingSec: Number(this.clutchRemainingSec.toFixed(1)),
      nightSafetySpawnsUsed: this.nightSafetySpawnsUsed,
      correctActions: this.correctActions,
      totalActions: this.totalActions,
      accuracy,
      score: this.score,
      worldHealRatio: this.worldHealRatio,
      feedbackBannerVi: this.feedbackBannerVi,
      feedbackKind: this.feedbackKind,
      houses: this.houses.map((h) => ({ ...h })),
      splitNodes: this.splitNodes.map((s) => ({ ...s })),
      spawnedRadicals: this.spawnedRadicals.map((r) => ({ ...r })),
      inkBlobs: this.inkBlobs.map((b) => ({ ...b })),
      macChuAwakened: this.macChuAwakened,
      brushAwakened: this.brushAwakened,
      nearbyHouseId: nearbyHouse?.id ?? null,
      nearbySplitId: nearbySplit?.id ?? null,
      craftableRecipe: exact,
      reversedRecipeMatch: reversed,
      lastSealStamp: this.lastSealStamp,
    };
  }
}
