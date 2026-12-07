export type RealmId = 'water' | 'land' | 'sky';

export type SpatialStructure = 'left-right' | 'top-bottom' | 'enclose' | 'triple';

export type GamePhaseId = 'scroll-intro' | 'day' | 'night' | 'clutch-rescue' | 'victory';

export interface RadicalBlockDef {
  id: string;
  glyph: string;
  pinyin: string;
  meaningVi: string;
  colorHex: string;
}

export interface CraftRecipeDef {
  id: string;
  resultGlyph: string;
  pinyin: string;
  hanViet: string;
  meaningVi: string;
  structure: SpatialStructure;
  structureLabelVi: string;
  components: string[];
  effectLabelVi: string;
  misconceptionHintVi?: string;
  worldHealBonus: number;
}

export interface ReverseSplitDef {
  id: string;
  corruptedGlyph: string;
  pinyin: string;
  hanViet?: string;
  meaningVi: string;
  yieldsComponents: string[];
  storyHintVi: string;
  position: [number, number];
  isBossCore?: boolean;
}

export interface VillagerHouseDef {
  id: string;
  villagerNameVi: string;
  shieldGlyph: string;
  shieldPinyin: string;
  shieldMeaningVi: string;
  thoughtGlyph: string;
  totalStrokes: number;
  position: [number, number];
  style: 'stilt' | 'terrace-cottage' | 'khue-van-pavilion';
}

export interface ScrollFrameDef {
  speakerVi: string;
  textVi: string;
  highlightGlyph: string;
  highlightPinyin: string;
  highlightMeaningVi: string;
  moodBgClass: string;
}

export interface ParentReportSpec {
  headlineVi: string;
  bulletsVi: string[];
  practiceQuestionVi: string;
}

export interface StageSpec {
  id: 'stage_1_1' | 'stage_2_2' | 'stage_6_1_pilot';
  order: number;
  realm: RealmId;
  realmLabelVi: string;
  titleVi: string;
  subtitleVi: string;
  vehicleNameVi: string;
  vehicleId: 'thanh_ngoc_thuyen' | 'loc_xa_tieu_hung' | 'bach_hac_thu_phap';
  dayDurationSec: number;
  nightDurationSec: number;
  targetForgeGoal: number;
  accentHex: string;
  scrollFrames: ScrollFrameDef[];
  radicalsPool: RadicalBlockDef[];
  recipes: CraftRecipeDef[];
  reverseSplits: ReverseSplitDef[];
  houses: VillagerHouseDef[];
  memoryBambooSlipVi: string;
  parentReport: ParentReportSpec;
}

export interface HouseRuntimeState {
  id: string;
  villagerNameVi: string;
  shieldGlyph: string;
  shieldPinyin: string;
  shieldMeaningVi: string;
  thoughtGlyph: string;
  totalStrokes: number;
  activeStrokes: number;
  position: [number, number];
  style: 'stilt' | 'terrace-cottage' | 'khue-van-pavilion';
}

export interface SplitNodeRuntimeState {
  id: string;
  corruptedGlyph: string;
  pinyin: string;
  meaningVi: string;
  yieldsComponents: string[];
  storyHintVi: string;
  position: [number, number];
  isBossCore: boolean;
  isSplit: boolean;
}

export interface SpawnedRadicalRuntime {
  uid: string;
  glyph: string;
  pinyin: string;
  meaningVi: string;
  colorHex: string;
  position: [number, number];
  collected: boolean;
}

export interface InkBlobRuntime {
  uid: string;
  position: [number, number];
  targetHouseId: string;
  speed: number;
  nibbleCooldown: number;
  dissolved: boolean;
}

export interface CraftedHistoryEntry {
  glyph: string;
  pinyin: string;
  hanViet: string;
  meaningVi: string;
  timestampMs: number;
}

export interface SealStampFeedback {
  glyph: string;
  meaningVi: string;
  titleVi: string;
  worldX: number;
  worldZ: number;
  triggeredAtMs: number;
}

export interface EngineStateSnapshot {
  stageId: StageSpec['id'];
  realm: RealmId;
  titleVi: string;
  phase: GamePhaseId;
  phaseRemainingSec: number;
  phaseDurationSec: number;
  cycleCount: number;
  cargo: RadicalBlockDef[];
  maxCargo: number;
  speedMultiplier: number;
  forgedHistory: CraftedHistoryEntry[];
  targetForgeGoal: number;
  heartLampEmbers: number;
  maxHeartLampEmbers: number;
  prestigeNoPinyin: boolean;
  retryLotusActive: boolean;
  clutchRescueUsed: boolean;
  clutchRemainingSec: number;
  nightSafetySpawnsUsed: number;
  correctActions: number;
  totalActions: number;
  accuracy: number;
  score: number;
  worldHealRatio: number;
  feedbackBannerVi: string | null;
  feedbackKind: 'praise' | 'hint' | 'alert' | 'clutch' | null;
  houses: HouseRuntimeState[];
  splitNodes: SplitNodeRuntimeState[];
  spawnedRadicals: SpawnedRadicalRuntime[];
  inkBlobs: InkBlobRuntime[];
  macChuAwakened: boolean;
  brushAwakened: boolean;
  nearbyHouseId: string | null;
  nearbySplitId: string | null;
  craftableRecipe: CraftRecipeDef | null;
  reversedRecipeMatch: CraftRecipeDef | null;
  lastSealStamp: SealStampFeedback | null;
}
