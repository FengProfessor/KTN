import { describe, expect, it } from 'vitest';
import { HanziCraftEngine } from '@/features/games/thien-thu/core/HanziCraftEngine';
import {
  assertZeroDragonCompliance,
  getPilotStageById,
  THIEN_THU_PILOT_STAGES,
  VERIFIED_ETYMOLOGY_OVERRIDES,
} from '@/features/games/thien-thu/data/thienThuStageData';
import {
  BOTANICAL_FLOWER_CATALOG,
  BOTANICAL_LEAF_CATALOG,
} from '@/features/games/thien-thu/three/BotanicalAndCraftKit';
import { RADICALS_60 } from '@/features/radicals/data/radicals60';
import {
  buildHanziSculpture3D,
  HANZI_ARTIFACT_CATALOG,
  HANZI_RADICAL_LIST,
} from '@/features/games/thien-thu/three/HanziArtifactFactory';
import {
  buildWorldArtifactBuckets,
  REALM_WORLD_ARTIFACTS_150,
} from '@/features/games/thien-thu/three/RealmWorldArtifactKit';
import {
  POPUP_RADICAL_ATLAS_ENTRIES,
  POPUP_WORLD_ATLAS_ENTRIES,
} from '@/features/games/thien-thu/three/PopupAtlasManifest';
import { getPopupRadicalEntry } from '@/features/games/thien-thu/three/PopUpStandeeKit';
import { VIVID_RADICAL_62_CATALOG } from '@/features/games/thien-thu/three/RadicalSculptureKit';

describe('Thien Thu Ho Tu 3-Realm Engine & Zero-Dragon Guard', () => {
  it('enforces 100% Zero-Dragon compliance on all pilot stages and rejects forbidden terms', () => {
    expect(() => assertZeroDragonCompliance(THIEN_THU_PILOT_STAGES)).not.toThrow();
    expect(() => assertZeroDragonCompliance(VERIFIED_ETYMOLOGY_OVERRIDES)).not.toThrow();

    expect(() => assertZeroDragonCompliance({ name: 'Thuyền Rồng' })).toThrow();
    expect(() => assertZeroDragonCompliance({ glyph: '龙' })).toThrow();
    expect(() => assertZeroDragonCompliance({ glyph: '龍' })).toThrow();
    expect(() => assertZeroDragonCompliance({ npc: 'Tiểu Long' })).toThrow();
    // Chữ tiếng Việt hợp lệ như "trồng cây" không bị báo nhầm
    expect(() => assertZeroDragonCompliance({ note: 'Cùng trồng cây giữ làng' })).not.toThrow();
  });

  it('fixes legacy etymology overrides so 课 uses 田+木 (果) instead of 日', () => {
    expect(VERIFIED_ETYMOLOGY_OVERRIDES['课'].components).toEqual(['讠', '田', '木']);
    expect(VERIFIED_ETYMOLOGY_OVERRIDES['课'].components).not.toContain('日');
  });

  it('verifies 100% Day-to-Night ingredient parity for every villager shield across all 3 stages', () => {
    for (const stage of THIEN_THU_PILOT_STAGES) {
      const producedBySplits = new Set(stage.reverseSplits.flatMap((s) => s.yieldsComponents));
      const poolGlyphs = new Set(stage.radicalsPool.map((r) => r.glyph));

      for (const house of stage.houses) {
        const recipe = stage.recipes.find((r) => r.resultGlyph === house.shieldGlyph);
        expect(recipe).toBeDefined();
        for (const comp of recipe!.components) {
          expect(poolGlyphs.has(comp) || producedBySplits.has(comp)).toBe(true);
        }
      }
    }
  });

  it('enforces directional spatial composition and gives gentle misconception hint without penalty', () => {
    const landStage = getPilotStageById('stage_2_2');
    const engine = new HanziCraftEngine(landStage, 42);
    engine.startDayPhase();

    // Đặt ngược: 女 rồi đến 宀
    engine.collectRadicalGlyphDirect('女');
    engine.collectRadicalGlyphDirect('宀');

    const wrongOrder = engine.attemptCraft(false);
    expect(wrongOrder.status).toBe('misconception-hint');
    expect(wrongOrder.hintVi).toContain('宀');

    // Hoán đổi vị trí đúng: 宀 trên 女 → 安
    engine.swapCargoOrder(0, 1);
    const crafted = engine.attemptCraft(false);
    expect(crafted.status).toBe('crafted');
    expect(crafted.recipe?.resultGlyph).toBe('安');
  });

  it('supports Bút Thần (笔) reverse split of 闷 -> 门 + 心 and awakens Mặc Chủ with 间', () => {
    const skyStage = getPilotStageById('stage_6_1_pilot');
    const engine = new HanziCraftEngine(skyStage, 99);
    engine.startDayPhase();

    // Thử tách khi chưa đúc 笔 → nhắc nhẹ
    const locked = engine.attemptBrushSplit('split_men_core');
    expect(locked.ok).toBe(false);
    expect(locked.reason).toBe('brush-locked');

    // Đúc Bút Thần: ⺮ + 毛 = 笔
    engine.collectRadicalGlyphDirect('⺮');
    engine.collectRadicalGlyphDirect('毛');
    const brushRes = engine.attemptCraft(false);
    expect(brushRes.recipe?.resultGlyph).toBe('笔');

    // Tách chữ 闷 → thu 门 + 心
    const splitRes = engine.attemptBrushSplit('split_men_core');
    expect(splitRes.ok).toBe(true);

    // Ghép 门 + 日 = 间 → đánh thức Mặc Chủ
    engine.collectRadicalGlyphDirect('日');
    const jianRes = engine.attemptCraft(true);
    expect(jianRes.status).toBe('crafted');
    expect(jianRes.recipe?.resultGlyph).toBe('间');
    expect(engine.getSnapshot().macChuAwakened).toBe(true);
  });

  it('provides Night emergency fallback radicals and 3s Slow-Motion Clutch auto-piece rescue', () => {
    const waterStage = getPilotStageById('stage_1_1');
    const engine = new HanziCraftEngine(waterStage, 7);
    engine.forcePhaseForTest('clutch-rescue');

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('clutch-rescue');
    expect(snap.clutchRemainingSec).toBeCloseTo(3.0, 1);
    expect(snap.craftableRecipe || snap.reversedRecipeMatch).not.toBeNull();

    const saved = engine.triggerClutchSave();
    expect(saved).toBe(true);
    expect(engine.getSnapshot().heartLampEmbers).toBeGreaterThanOrEqual(4);
  });

  it('covers 100% of pilot radicals, forged Hanzi, and split targets in HANZI_ARTIFACT_CATALOG with 0% dragon', () => {
    expect(() => assertZeroDragonCompliance(HANZI_ARTIFACT_CATALOG)).not.toThrow();
    expect(() => assertZeroDragonCompliance(BOTANICAL_LEAF_CATALOG)).not.toThrow();
    expect(() => assertZeroDragonCompliance(BOTANICAL_FLOWER_CATALOG)).not.toThrow();
    expect(BOTANICAL_LEAF_CATALOG.length).toBe(6);
    expect(BOTANICAL_FLOWER_CATALOG.length).toBe(6);

    for (const stage of THIEN_THU_PILOT_STAGES) {
      for (const r of stage.radicalsPool) {
        expect(HANZI_ARTIFACT_CATALOG[r.glyph]).toBeDefined();
      }
      for (const recipe of stage.recipes) {
        expect(HANZI_ARTIFACT_CATALOG[recipe.resultGlyph]).toBeDefined();
      }
      for (const s of stage.reverseSplits) {
        expect(HANZI_ARTIFACT_CATALOG[s.corruptedGlyph]).toBeDefined();
        for (const comp of s.yieldsComponents) {
          expect(HANZI_ARTIFACT_CATALOG[comp]).toBeDefined();
        }
      }
    }
  });

  it('covers 62 vivid radicals (all RADICALS_60 + 丁, 毛) with valid 3D sculptures and 0% dragon', () => {
    expect(() => assertZeroDragonCompliance(VIVID_RADICAL_62_CATALOG)).not.toThrow();
    expect(HANZI_RADICAL_LIST.length).toBe(62);

    const radicalGlyphs = new Set(HANZI_RADICAL_LIST.map((r) => r.glyph));
    for (const item of RADICALS_60) {
      expect(radicalGlyphs.has(item.char)).toBe(true);
    }
    expect(radicalGlyphs.has('丁')).toBe(true);
    expect(radicalGlyphs.has('毛')).toBe(true);

    for (const r of HANZI_RADICAL_LIST) {
      const sculpture = buildHanziSculpture3D(r.glyph);
      expect(sculpture.children.length).toBeGreaterThanOrEqual(2);
      expect(typeof sculpture.userData.animateRadical).toBe('function');
    }
  });

  it('provides 150 distinct realm artifacts (50 water + 50 land + 50 sky) with 0% dragon and non-empty 3D geometry', () => {
    expect(() => assertZeroDragonCompliance(REALM_WORLD_ARTIFACTS_150)).not.toThrow();
    expect(REALM_WORLD_ARTIFACTS_150.length).toBe(150);

    const uniqueIds = new Set(REALM_WORLD_ARTIFACTS_150.map((a) => a.id));
    expect(uniqueIds.size).toBe(150);

    for (const realm of ['water', 'land', 'sky'] as const) {
      const subset = REALM_WORLD_ARTIFACTS_150.filter((a) => a.realm === realm);
      expect(subset.length).toBe(50);
    }

    for (const item of REALM_WORLD_ARTIFACTS_150) {
      const bk = buildWorldArtifactBuckets(item.id);
      const totalParts =
        bk.matte.length + bk.glossy.length + bk.foliage.length + bk.emissive.length;
      expect(totalParts).toBeGreaterThan(0);
    }
  });

  it('maps all 62 radicals and 150 world artifacts to valid 2.5D Pop-Up WebP atlas UVs', () => {
    expect(Object.keys(POPUP_RADICAL_ATLAS_ENTRIES).length).toBe(62);
    expect(Object.keys(POPUP_WORLD_ATLAS_ENTRIES).length).toBe(150);

    for (const r of HANZI_RADICAL_LIST) {
      const entry = getPopupRadicalEntry(r.glyph)!;
      expect(entry).toBeDefined();
      expect(entry.atlas).toBe('radicals');
      expect(entry.u0).toBeGreaterThanOrEqual(0);
      expect(entry.u1).toBeLessThanOrEqual(1);
      expect(entry.u1).toBeGreaterThan(entry.u0);
      expect(entry.v0).toBeGreaterThanOrEqual(0);
      expect(entry.v1).toBeLessThanOrEqual(1);
      expect(entry.v1).toBeGreaterThan(entry.v0);
      expect(entry.aspect).toBeGreaterThan(0);
    }

    for (const item of REALM_WORLD_ARTIFACTS_150) {
      const entry = POPUP_WORLD_ATLAS_ENTRIES[item.id];
      expect(entry).toBeDefined();
      expect(entry.atlas).toBe(item.realm);
      expect(entry.u1).toBeGreaterThan(entry.u0);
      expect(entry.v1).toBeGreaterThan(entry.v0);
      expect(entry.aspect).toBeGreaterThan(0);
    }
  });
});
