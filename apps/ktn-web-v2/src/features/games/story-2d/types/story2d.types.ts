export type StoryEpisodeId = 'ep1_baozi' | 'ep2_tadpoles' | 'ep3_kongrong' | 'ep4_simaguang';

export type StoryBeatId = 0 | 1 | 2 | 3;

export interface StoryPhrase {
  id: string;
  hanzi: string;
  pinyin: string;
  vi: string;
  contextVi: string;
}

export interface DialogueOption {
  id: string;
  hanzi: string;
  pinyin: string;
  vi: string;
  isCorrect: boolean;
  funnyReplySpeaker?: string;
  funnyReplyHanzi?: string;
  funnyReplyPinyin?: string;
  funnyReplyVi?: string;
  emoji?: string;
  /** Optional custom branch transition triggered on click */
  actionTag?: string;
}

export interface HanziHighlight {
  char: string;
  pinyin: string;
  meaningVi: string;
  storyNoteVi: string;
}

export interface DialogueNode {
  id: string;
  speakerName: string;
  speakerRole: string;
  speakerAvatarKey: string;
  hanzi: string;
  pinyin: string;
  vi: string;
  options?: DialogueOption[];
  continueLabel?: string;
  clueUnlockId?: string;
  hanziHighlight?: HanziHighlight;
  coinChallenge?: {
    targetAmount: number;
    choices: number[];
  };
  pearSharingChallenge?: boolean;
  smashChallenge?: boolean;
}

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'ground' | 'awning' | 'bridge' | 'lilypad' | 'rockstep' | 'porch' | 'table';
  bouncy?: boolean;
  bounceVelocity?: number;
  label?: string;
  dipY?: number;
  dipVel?: number;
}

export interface InteractiveEntity {
  id: string;
  kind: 'npc' | 'prop' | 'tree' | 'bush' | 'vat' | 'boulder' | 'pedestal' | 'spot' | 'gate';
  x: number;
  y: number;
  w: number;
  h: number;
  labelVi: string;
  hanziTag?: string;
  avatarKey: string;
  activeFromBeat?: number;
  completed?: boolean;
  hidden?: boolean;
  meta?: Record<string, string | number | boolean>;
}

export interface StoryBeatSpec {
  id: StoryBeatId;
  shortLabelVi: string;
  objectiveVi: string;
}

export interface StoryThemePalette {
  skyTop: string;
  skyBottom: string;
  distantHill: string;
  midAccent: string;
  groundTop: string;
  groundFill: string;
  waterTop: string;
  waterBottom: string;
  accentHex: string;
}

export interface StoryEpisodeSpec {
  id: StoryEpisodeId;
  episodeNumber: 1 | 2 | 3 | 4;
  titleVi: string;
  titleZh: string;
  subtitleVi: string;
  levelBadge: string;
  themePalette: StoryThemePalette;
  bgImageUrl: string;
  worldWidth: number;
  groundY: number;
  startX: number;
  moralTitleVi: string;
  idiomZh: string;
  idiomPinyin: string;
  moralDescVi: string;
  hanziHighlight: HanziHighlight;
  phrases: StoryPhrase[];
  beats: [StoryBeatSpec, StoryBeatSpec, StoryBeatSpec, StoryBeatSpec];
  platforms: PlatformDef[];
  entities: InteractiveEntity[];
  dialogues: Record<string, DialogueNode>;
}

export interface StoryClueMeta {
  id: string;
  hanzi: string;
  pinyin: string;
  vi: string;
  radicalChar: string;
}

export interface FunnyReactionState {
  speaker: string;
  hanzi: string;
  pinyin: string;
  vi: string;
}

export interface FallingPearItem {
  id: string;
  x: number;
  y: number;
  vy: number;
  size: 'big' | 'medium' | 'small';
  collected: boolean;
}

export interface StoryParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'steam' | 'petal' | 'leaf' | 'ripple' | 'dust' | 'sparkle' | 'shard' | 'waterflood' | 'heart';
  rotation?: number;
  rotSpeed?: number;
}

export interface CompanionFollower {
  id: string;
  kind: 'panda' | 'tadpole' | 'kongrong' | 'rabbit' | 'kid';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  phaseOffset: number;
}

export interface Story2dSnapshot {
  view: 'shelf' | 'playing' | 'completed';
  episodeId: StoryEpisodeId;
  beatIndex: StoryBeatId;
  objectiveVi: string;
  playerX: number;
  playerY: number;
  facing: 1 | -1;
  grounded: boolean;
  carryingBoulder: boolean;
  pearsCollected: number;
  cluesUnlocked: string[];
  vatSmashed: boolean;
  basketLocation: 'roof' | 'table';
  activeDialogue: DialogueNode | null;
  funnyReaction: FunnyReactionState | null;
  nearbyPrompt: { entityId: string; labelVi: string; actionLabelVi: string } | null;
  toastVi: string | null;
  hanziReveal: HanziHighlight | null;
  pearChoiceStage: 'idle' | 'picking' | 'empathy_prompt' | 'shared';
  smashAimActive: boolean;
  smashAimPos: number;
  completedEpisodes: StoryEpisodeId[];
  phrasesHeard: string[];
  rescueChecksDone: string[];
  fpsEstimate: number;
}
