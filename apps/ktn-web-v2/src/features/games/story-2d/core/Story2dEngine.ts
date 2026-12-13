import { STORY_2D_EPISODES, getStoryEpisodeById } from '../data/story2dEpisodes';
import type {
  CompanionFollower,
  DialogueNode,
  FallingPearItem,
  FunnyReactionState,
  HanziHighlight,
  InteractiveEntity,
  PlatformDef,
  Story2dSnapshot,
  StoryBeatId,
  StoryEpisodeId,
  StoryEpisodeSpec,
  StoryParticle,
} from '../types/story2d.types';
import { Story2dAudio } from './Story2dAudio';

export interface Story2dRenderState {
  episode: StoryEpisodeSpec;
  view: 'shelf' | 'playing' | 'completed';
  beatIndex: StoryBeatId;
  timeSec: number;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  facing: 1 | -1;
  grounded: boolean;
  scaleX: number;
  scaleY: number;
  walkCycle: number;
  carryingBoulder: boolean;
  basketPickedUp: boolean;
  basketLocation: 'roof' | 'table';
  basketDroppedOnBridge: boolean;
  vatSmashed: boolean;
  floodProgress: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
  lotusBloomFactor: number;
  isDialogueOpen: boolean;
  treeShakeMap: Record<string, number>;
  treeYieldedMap: Record<string, number>;
  smashAimActive: boolean;
  smashAimPos: number;
  platforms: PlatformDef[];
  entities: InteractiveEntity[];
  companions: CompanionFollower[];
  fallingPears: FallingPearItem[];
  particles: StoryParticle[];
  nearbyEntityId: string | null;
}

const STORAGE_KEY_COMPLETED = 'ktn_story2d_completed_v1';

export const FIXED_DT = 1 / 60;
export const COYOTE_TIME = 0.12;
export const JUMP_BUFFER = 0.14;
export const RISE_GRAVITY = 1420;
export const FALL_GRAVITY = 1950;
export const JUMP_VELOCITY = -565;
export const LILY_BOUNCE_VELOCITY = -640;
export const MOVE_ACCEL = 2600;
export const MOVE_FRICTION = 2200;
export const MAX_RUN_SPEED = 295;
export const PLAYER_HALF_W = 19;
export const PLAYER_H = 58;

function loadCompletedEpisodes(): StoryEpisodeId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_COMPLETED);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is StoryEpisodeId =>
      STORY_2D_EPISODES.some((ep) => ep.id === id)
    );
  } catch {
    return [];
  }
}

function saveCompletedEpisodes(list: StoryEpisodeId[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_COMPLETED, JSON.stringify(list));
  } catch {
    // ignore storage failures
  }
}

export class Story2dEngine {
  private view: 'shelf' | 'playing' | 'completed' = 'shelf';
  private episode: StoryEpisodeSpec = STORY_2D_EPISODES[0];
  private beatIndex: StoryBeatId = 0;

  private playerX = 120;
  private playerY = 430;
  private playerVx = 0;
  private playerVy = 0;
  private facing: 1 | -1 = 1;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpHeld = false;
  private moveLeft = false;
  private moveRight = false;

  private scaleX = 1;
  private scaleY = 1;
  private walkCycle = 0;
  private timeSec = 0;
  private ambientTimer = 0;

  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private shakePhase = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;

  private platforms: PlatformDef[] = [];
  private entities: InteractiveEntity[] = [];
  private companions: CompanionFollower[] = [];
  private fallingPears: FallingPearItem[] = [];
  private particles: StoryParticle[] = [];

  private carryingBoulder = false;
  private vatSmashed = false;
  private floodProgress = 0;
  private basketLocation: 'roof' | 'table' = 'roof';
  private basketDroppedOnBridge = false;
  private basketPickedUp = false;
  private lotusBloomFactor = 0;

  private pearsCollected = 0;
  private treeShakeMap: Record<string, number> = {};
  private treeYieldedMap: Record<string, number> = {};
  private cluesUnlocked: string[] = [];
  private phrasesHeard: string[] = [];
  private rescueChecksDone: string[] = [];
  private completedEpisodes: StoryEpisodeId[] = [];

  private activeDialogue: DialogueNode | null = null;
  private funnyReaction: FunnyReactionState | null = null;
  private toastVi: string | null = null;
  private toastTimer = 0;
  private hanziReveal: HanziHighlight | null = null;
  private hanziRevealTimer = 0;
  private pearChoiceStage: 'idle' | 'picking' | 'empathy_prompt' | 'shared' = 'idle';
  private smashAimActive = false;
  private smashAimPos = 0.25;
  private smashAimDir = 1;

  private onSnapshot?: (snap: Story2dSnapshot) => void;
  private accumulator = 0;
  private fpsEstimate = 60;
  private emitCooldown = 0;

  constructor(options?: {
    initialEpisodeId?: StoryEpisodeId | null;
    startOnShelf?: boolean;
    onSnapshot?: (snap: Story2dSnapshot) => void;
  }) {
    this.completedEpisodes = loadCompletedEpisodes();
    this.onSnapshot = options?.onSnapshot;
    const ep = getStoryEpisodeById(options?.initialEpisodeId ?? 'ep1_baozi');
    this.loadEpisode(ep.id, { openPlaying: options?.startOnShelf === false });
  }

  public setOnSnapshot(cb: ((snap: Story2dSnapshot) => void) | undefined): void {
    this.onSnapshot = cb;
  }

  public openShelf(): void {
    this.view = 'shelf';
    this.activeDialogue = null;
    this.funnyReaction = null;
    this.emitSnapshot(true);
  }

  public loadEpisode(
    id: StoryEpisodeId,
    opts?: {
      openPlaying?: boolean;
      basketLocation?: 'roof' | 'table';
    }
  ): void {
    this.episode = getStoryEpisodeById(id);
    this.view = opts?.openPlaying === false ? 'shelf' : 'playing';
    this.beatIndex = 0;

    this.playerX = this.episode.startX;
    this.playerY = this.episode.groundY;
    this.playerVx = 0;
    this.playerVy = 0;
    this.facing = 1;
    this.grounded = true;
    this.coyoteTimer = COYOTE_TIME;
    this.jumpBufferTimer = 0;
    this.moveLeft = false;
    this.moveRight = false;
    this.jumpHeld = false;

    this.scaleX = 1;
    this.scaleY = 1;
    this.walkCycle = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;

    this.platforms = this.episode.platforms.map((p) => ({ ...p, dipY: 0, dipVel: 0 }));
    this.entities = this.episode.entities.map((e) => ({
      ...e,
      completed: false,
      meta: e.meta ? { ...e.meta } : undefined,
    }));
    this.fallingPears = [];
    this.particles = [];
    this.treeShakeMap = {};
    this.treeYieldedMap = {};

    this.carryingBoulder = false;
    this.vatSmashed = false;
    this.floodProgress = 0;
    this.basketLocation = opts?.basketLocation ?? 'roof';
    this.basketDroppedOnBridge = false;
    this.basketPickedUp = false;
    this.lotusBloomFactor = 0;
    this.pearsCollected = 0;
    this.cluesUnlocked = [];
    this.phrasesHeard = [];
    this.rescueChecksDone = [];
    this.activeDialogue = null;
    this.funnyReaction = null;
    this.toastVi = null;
    this.toastTimer = 0;
    this.hanziReveal = null;
    this.hanziRevealTimer = 0;
    this.pearChoiceStage = 'idle';
    this.smashAimActive = false;
    this.smashAimPos = 0.25;
    this.smashAimDir = 1;

    this.initCompanions();
    this.emitSnapshot(true);
  }

  private initCompanions(): void {
    const startX = this.playerX - 42;
    const startY = this.playerY;
    if (this.episode.id === 'ep1_baozi') {
      this.companions = [
        { id: 'c_panda', kind: 'panda', x: 340, y: 430, vx: 0, vy: 0, facing: -1, phaseOffset: 0 },
      ];
    } else if (this.episode.id === 'ep2_tadpoles') {
      this.companions = [
        { id: 'c_tad1', kind: 'tadpole', x: startX, y: startY - 12, vx: 0, vy: 0, facing: 1, phaseOffset: 0 },
        { id: 'c_tad2', kind: 'tadpole', x: startX - 24, y: startY - 22, vx: 0, vy: 0, facing: 1, phaseOffset: 1.7 },
        { id: 'c_tad3', kind: 'tadpole', x: startX - 46, y: startY - 8, vx: 0, vy: 0, facing: 1, phaseOffset: 3.1 },
      ];
    } else if (this.episode.id === 'ep3_kongrong') {
      this.companions = [
        { id: 'c_kr', kind: 'kongrong', x: startX, y: startY, vx: 0, vy: 0, facing: 1, phaseOffset: 0 },
      ];
    } else {
      this.companions = [
        { id: 'c_panda4', kind: 'panda', x: startX, y: startY, vx: 0, vy: 0, facing: 1, phaseOffset: 0 },
        { id: 'c_rabbit4', kind: 'rabbit', x: startX - 38, y: startY, vx: 0, vy: 0, facing: 1, phaseOffset: 1.3 },
      ];
    }
  }

  public setInput(input: { left?: boolean; right?: boolean; jumpHeld?: boolean }): void {
    if (typeof input.left === 'boolean') this.moveLeft = input.left;
    if (typeof input.right === 'boolean') this.moveRight = input.right;
    if (typeof input.jumpHeld === 'boolean') {
      if (input.jumpHeld && !this.jumpHeld) {
        this.pressJump();
      } else if (!input.jumpHeld && this.jumpHeld) {
        this.releaseJump();
      }
      this.jumpHeld = input.jumpHeld;
    }
  }

  public pressJump(): void {
    if (this.view !== 'playing' || this.activeDialogue) return;
    this.jumpBufferTimer = JUMP_BUFFER;
    this.jumpHeld = true;
  }

  public releaseJump(): void {
    this.jumpHeld = false;
    if (this.playerVy < -180) {
      this.playerVy *= 0.56;
    }
  }

  public setBasketLocation(loc: 'roof' | 'table'): void {
    this.basketLocation = loc;
    this.emitSnapshot(true);
  }

  public teleportTo(x: number, y?: number): void {
    this.playerX = Math.max(24, Math.min(this.episode.worldWidth - 24, x));
    if (typeof y === 'number') {
      this.playerY = y;
    } else {
      const groundAtX = this.platforms.find(
        (p) => p.kind === 'ground' && this.playerX >= p.x && this.playerX <= p.x + p.w
      );
      this.playerY = groundAtX ? groundAtX.y : this.episode.groundY;
    }
    this.playerVx = 0;
    this.playerVy = 0;
    this.grounded = true;
    this.emitSnapshot(true);
  }

  public jumpToBeat(beat: StoryBeatId): void {
    this.beatIndex = beat;
    this.activeDialogue = null;
    this.funnyReaction = null;

    if (this.episode.id === 'ep1_baozi') {
      if (beat >= 1) {
        this.markEntityCompleted('ep1_panda');
        const pandaEnt = this.entities.find((e) => e.id === 'ep1_panda');
        if (pandaEnt) pandaEnt.hidden = true;
      }
      if (beat >= 2) {
        this.markEntityCompleted('ep1_wang');
        this.basketDroppedOnBridge = true;
      }
      if (beat >= 3) {
        this.markEntityCompleted('ep1_flower_aunt');
        this.basketPickedUp = true;
      }
      const xMap = [290, 860, 1510, 2320];
      this.teleportTo(xMap[beat]);
    } else if (this.episode.id === 'ep2_tadpoles') {
      if (beat >= 1) this.markEntityCompleted('ep2_tadpole_leader');
      if (beat >= 2) {
        this.markEntityCompleted('ep2_goldfish');
        this.markEntityCompleted('ep2_turtle');
        this.unlockClue('clue_eyes');
        this.unlockClue('clue_belly');
        this.unlockClue('clue_legs');
      }
      if (beat >= 3) {
        this.markEntityCompleted('ep2_goose');
        this.unlockClue('clue_coat');
        this.lotusBloomFactor = 1;
      }
      const xMap = [200, 845, 1850, 2550];
      const yMap = [430, 430, 430, 344];
      this.teleportTo(xMap[beat], yMap[beat]);
    } else if (this.episode.id === 'ep3_kongrong') {
      if (beat >= 1) {
        this.pearsCollected = 4;
        this.markEntityCompleted('ep3_tree_1');
        this.markEntityCompleted('ep3_tree_2');
        this.markEntityCompleted('ep3_tree_3');
      }
      if (beat >= 2) this.markEntityCompleted('ep3_grandpa');
      if (beat >= 3) {
        this.markEntityCompleted('ep3_tea_table');
        this.pearChoiceStage = 'shared';
      }
      const xMap = [370, 1630, 2020, 2060];
      const yMap = [430, 368, 368, 368];
      this.teleportTo(xMap[beat], yMap[beat]);
    } else if (this.episode.id === 'ep4_simaguang') {
      if (beat >= 1) {
        this.markEntityCompleted('ep4_bush_1');
        this.markEntityCompleted('ep4_bush_2');
      }
      if (beat >= 2) {
        this.markEntityCompleted('ep4_vat_center');
      }
      if (beat >= 3) {
        this.vatSmashed = true;
        this.floodProgress = 1;
        this.carryingBoulder = false;
        const aming = this.entities.find((e) => e.id === 'ep4_aming_safe');
        if (aming) aming.hidden = false;
      }
      const xMap = [470, 1430, 2280, 1610];
      const yMap = [430, 430, 226, 430];
      this.teleportTo(xMap[beat], yMap[beat]);
    }
    this.emitSnapshot(true);
  }

  public advanceTime(ms: number): void {
    const dtTotal = Math.max(0, ms) / 1000;
    let remaining = dtTotal;
    while (remaining > 0.0001) {
      const step = Math.min(FIXED_DT, remaining);
      this.stepSimulation(step);
      remaining -= step;
    }
    this.emitSnapshot(true);
  }

  public tickFrame(dtSec: number): void {
    const clamped = Math.min(0.05, Math.max(0.001, dtSec));
    this.fpsEstimate = Math.round(1 / clamped);
    this.accumulator += clamped;
    while (this.accumulator >= FIXED_DT) {
      this.stepSimulation(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
    this.emitCooldown -= clamped;
    if (this.emitCooldown <= 0) {
      this.emitCooldown = 0.08;
      this.emitSnapshot(false);
    }
  }

  private stepSimulation(dt: number): void {
    this.timeSec += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastVi = null;
    }
    if (this.hanziRevealTimer > 0) {
      this.hanziRevealTimer -= dt;
      if (this.hanziRevealTimer <= 0) this.hanziReveal = null;
    }

    // Decay tree shake animations
    for (const key of Object.keys(this.treeShakeMap)) {
      if (this.treeShakeMap[key] > 0) {
        this.treeShakeMap[key] = Math.max(0, this.treeShakeMap[key] - dt * 3.2);
      }
    }

    // Update screen shake
    if (this.shakeTrauma > 0.001) {
      this.shakePhase += dt * 44;
      const mag = this.shakeTrauma * this.shakeTrauma * 14;
      this.shakeOffsetX = Math.sin(this.shakePhase * 1.17) * mag;
      this.shakeOffsetY = Math.cos(this.shakePhase * 1.43) * mag * 0.72;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    } else {
      this.shakeTrauma = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    if (this.vatSmashed && this.floodProgress < 1) {
      this.floodProgress = Math.min(1, this.floodProgress + dt * 1.4);
    }

    if (this.episode.id === 'ep2_tadpoles' && this.beatIndex >= 3 && this.lotusBloomFactor < 1) {
      this.lotusBloomFactor = Math.min(1, this.lotusBloomFactor + dt * 0.85);
    }

    // Smash aim oscillating bar
    if (this.smashAimActive && this.activeDialogue?.smashChallenge) {
      this.smashAimPos += this.smashAimDir * dt * 1.35;
      if (this.smashAimPos >= 1) {
        this.smashAimPos = 1;
        this.smashAimDir = -1;
      } else if (this.smashAimPos <= 0) {
        this.smashAimPos = 0;
        this.smashAimDir = 1;
      }
    }

    // Hitstop freeze for heavy tactile impact
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateParticles(dt * 0.25);
      return;
    }

    // Spring-back squash & stretch
    this.scaleX += (1 - this.scaleX) * Math.min(1, dt * 14);
    this.scaleY += (1 - this.scaleY) * Math.min(1, dt * 14);

    // Update spring dip on lily pads
    for (const p of this.platforms) {
      if (p.kind === 'lilypad') {
        const dipY = p.dipY ?? 0;
        const dipVel = p.dipVel ?? 0;
        const springF = -110 * dipY - 12 * dipVel;
        p.dipVel = dipVel + springF * dt;
        p.dipY = dipY + p.dipVel * dt;
      }
    }

    if (this.view === 'playing' && !this.activeDialogue) {
      this.stepPlayerPhysics(dt);
      this.stepAutoStoryTriggers();
    }

    this.stepFallingPears(dt);
    this.stepCompanions(dt);
    this.emitAmbientParticles(dt);
    this.updateParticles(dt);
  }

  private stepPlayerPhysics(dt: number): void {
    const dir = (this.moveRight ? 1 : 0) - (this.moveLeft ? 1 : 0);
    if (dir !== 0) {
      this.facing = dir > 0 ? 1 : -1;
      this.playerVx += dir * MOVE_ACCEL * dt;
      if (Math.abs(this.playerVx) > MAX_RUN_SPEED) {
        this.playerVx = dir * MAX_RUN_SPEED;
      }
    } else {
      const decel = MOVE_FRICTION * dt;
      if (Math.abs(this.playerVx) <= decel) {
        this.playerVx = 0;
      } else {
        this.playerVx -= Math.sign(this.playerVx) * decel;
      }
    }

    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVy = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.scaleX = 0.78;
      this.scaleY = 1.24;
      this.spawnBurst(this.playerX, this.playerY, 'dust', 5, '#E7D7C1');
      Story2dAudio.playJump();
    }

    const gravity = this.playerVy < 0 ? RISE_GRAVITY : FALL_GRAVITY;
    this.playerVy = Math.min(820, this.playerVy + gravity * dt);

    const prevY = this.playerY;
    this.playerX = Math.max(24, Math.min(this.episode.worldWidth - 24, this.playerX + this.playerVx * dt));
    this.playerY += this.playerVy * dt;

    const wasGrounded = this.grounded;
    this.grounded = false;

    if (this.playerVy >= 0) {
      for (const p of this.platforms) {
        const withinX = this.playerX + PLAYER_HALF_W * 0.72 >= p.x && this.playerX - PLAYER_HALF_W * 0.72 <= p.x + p.w;
        if (!withinX) continue;
        const surfY = p.y + (p.dipY ?? 0);
        if (prevY <= surfY + 10 && this.playerY >= surfY) {
          this.playerY = surfY;
          if (p.bouncy) {
            p.dipVel = 190;
            this.playerVy = p.bounceVelocity ?? LILY_BOUNCE_VELOCITY;
            this.grounded = false;
            this.coyoteTimer = 0;
            this.scaleX = 0.76;
            this.scaleY = 1.28;
            this.spawnBurst(this.playerX, surfY + 4, 'ripple', 6, '#BAE6FD');
            Story2dAudio.playLilyBounce();
          } else {
            this.playerVy = 0;
            this.grounded = true;
            if (!wasGrounded) {
              this.scaleX = 1.2;
              this.scaleY = 0.82;
              this.spawnBurst(this.playerX, surfY, 'dust', 4, '#E7D7C1');
            }
          }
          break;
        }
      }
    }

    // Water splash safety net (ZERO Game Over)
    if (this.playerY > this.episode.groundY + 52) {
      this.spawnBurst(this.playerX, this.episode.groundY + 14, 'waterflood', 12, '#7DD3FC');
      Story2dAudio.playWaterSplash();
      const nearestGround = this.platforms
        .filter((p) => p.kind === 'ground')
        .reduce((best, cur) => {
          const curCenter = cur.x + cur.w * 0.5;
          const bestCenter = best.x + best.w * 0.5;
          return Math.abs(curCenter - this.playerX) < Math.abs(bestCenter - this.playerX) ? cur : best;
        }, this.platforms[0]);
      const safeX = Math.max(nearestGround.x + 40, Math.min(nearestGround.x + nearestGround.w - 40, this.playerX));
      this.playerX = safeX;
      this.playerY = nearestGround.y;
      this.playerVx = 0;
      this.playerVy = 0;
      this.grounded = true;
      this.setToast('Ùm! Mát quá đi mất! Cùng lên bờ nhảy tiếp nhé!');
    }

    if (this.grounded && Math.abs(this.playerVx) > 20) {
      this.walkCycle += dt * Math.abs(this.playerVx) * 0.045;
    }

    // Episode 3: Jumping under a pear tree shakes a pear automatically
    if (this.episode.id === 'ep3_kongrong' && !this.grounded && this.playerVy < 0 && this.playerY < 370) {
      for (const e of this.entities) {
        if (e.kind === 'tree' && !e.completed && Math.abs(this.playerX - e.x) < 62) {
          this.shakePearTree(e);
        }
      }
    }
  }

  private stepAutoStoryTriggers(): void {
    // Ep1: Crossing the stone bridge triggers the comical basket slip once
    if (
      this.episode.id === 'ep1_baozi' &&
      this.beatIndex === 2 &&
      !this.basketDroppedOnBridge &&
      this.playerX >= 1220
    ) {
      this.basketDroppedOnBridge = true;
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.35);
      Story2dAudio.playFunnyBoing();
      this.spawnBurst(1260, 395, 'sparkle', 8, '#FCD34D');
      this.setToast('Á! Gấu Trúc vấp vũng nước làm giỏ bánh bay mất rồi! Hỏi Cô Hoa phía trước nhé!');
    }

    // Ep2: Stepping onto suspect pedestals triggers encounter
    if (this.episode.id === 'ep2_tadpoles' && this.beatIndex === 2 && this.cluesUnlocked.length >= 4) {
      for (const id of ['ep2_suspect_duck', 'ep2_suspect_turtle2', 'ep2_mother_frog']) {
        const ent = this.entities.find((item) => item.id === id);
        if (ent && !ent.completed && Math.abs(this.playerX - ent.x) < 42 && Math.abs(this.playerY - ent.y) < 34) {
          this.handleEntityInteract(ent);
          break;
        }
      }
    }

    // Ep4: Reaching the vat on beat 1 triggers A Minh falling into vat
    if (this.episode.id === 'ep4_simaguang' && this.beatIndex === 1 && this.playerX >= 1340) {
      const vat = this.entities.find((e) => e.id === 'ep4_vat_center');
      if (vat && !vat.completed) {
        this.handleEntityInteract(vat);
      }
    }
  }

  private stepFallingPears(dt: number): void {
    for (const pear of this.fallingPears) {
      if (pear.collected) continue;
      pear.vy += 880 * dt;
      pear.y += pear.vy * dt;
      const distPlayer = Math.hypot(pear.x - this.playerX, pear.y - (this.playerY - 28));
      if (distPlayer < 64 || pear.y >= this.episode.groundY - 10) {
        pear.collected = true;
        this.pearsCollected = Math.min(4, this.pearsCollected + 1);
        this.spawnBurst(pear.x, Math.min(pear.y, this.episode.groundY - 12), 'sparkle', 7, '#FBBF24');
        Story2dAudio.playRustlePear();
        if (this.pearsCollected >= 4 && this.beatIndex === 0) {
          this.beatIndex = 1;
          this.setToast('Đủ 4 quả lê vàng ươm rồi! Bước lên hiên gỗ chào Ông Nội nào!');
        }
      }
    }
  }

  private stepCompanions(dt: number): void {
    this.companions.forEach((c, idx) => {
      if (this.episode.id === 'ep1_baozi' && c.id === 'c_panda' && this.beatIndex === 0) {
        // Panda sits by gate until greeted
        return;
      }
      const targetOffset = (idx + 1) * (this.episode.id === 'ep2_tadpoles' ? 30 : 48);
      const targetX = this.playerX - this.facing * targetOffset;
      const targetY =
        c.kind === 'tadpole'
          ? this.playerY - 16 + Math.sin(this.timeSec * 5.2 + c.phaseOffset) * 7
          : this.playerY;
      const dx = targetX - c.x;
      c.vx = dx * 5.2;
      c.x += c.vx * dt;
      c.y += (targetY - c.y) * Math.min(1, dt * 8);
      if (Math.abs(dx) > 6) {
        c.facing = dx > 0 ? 1 : -1;
      }
    });
  }

  private emitAmbientParticles(dt: number): void {
    this.ambientTimer += dt;
    if (this.ambientTimer < 0.24) return;
    this.ambientTimer = 0;

    if (this.episode.id === 'ep1_baozi') {
      this.particles.push({
        x: 910 + (Math.random() - 0.5) * 28,
        y: 356,
        vx: (Math.random() - 0.5) * 14,
        vy: -36 - Math.random() * 18,
        life: 0,
        maxLife: 1.5,
        size: 7 + Math.random() * 6,
        color: 'rgba(255,255,255,0.65)',
        kind: 'steam',
      });
    } else if (this.episode.id === 'ep2_tadpoles') {
      this.particles.push({
        x: this.playerX + (Math.random() - 0.5) * 520,
        y: 120,
        vx: -18 - Math.random() * 12,
        vy: 36 + Math.random() * 16,
        life: 0,
        maxLife: 3.4,
        size: 5 + Math.random() * 3,
        color: '#FBCFE8',
        kind: 'petal',
      });
    } else if (this.episode.id === 'ep3_kongrong') {
      this.particles.push({
        x: this.playerX + (Math.random() - 0.5) * 560,
        y: 90,
        vx: -26 + Math.random() * 18,
        vy: 42 + Math.random() * 20,
        life: 0,
        maxLife: 3.6,
        size: 7 + Math.random() * 4,
        color: Math.random() > 0.4 ? '#F59E0B' : '#FBBF24',
        kind: 'leaf',
      });
    } else if (this.episode.id === 'ep4_simaguang') {
      this.particles.push({
        x: this.playerX + (Math.random() - 0.5) * 540,
        y: 100,
        vx: -14 + Math.random() * 10,
        vy: 34 + Math.random() * 14,
        life: 0,
        maxLife: 3.0,
        size: 6 + Math.random() * 3,
        color: '#86EFAC',
        kind: 'leaf',
      });
    }
  }

  private updateParticles(dt: number): void {
    const alive: StoryParticle[] = [];
    for (const pt of this.particles) {
      pt.life += dt;
      if (pt.life >= pt.maxLife) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'shard' || pt.kind === 'waterflood') {
        pt.vy += 420 * dt;
      }
      if (typeof pt.rotation === 'number' && typeof pt.rotSpeed === 'number') {
        pt.rotation += pt.rotSpeed * dt;
      }
      alive.push(pt);
    }
    this.particles = alive.slice(-110);
  }

  private spawnBurst(
    x: number,
    y: number,
    kind: StoryParticle['kind'],
    count: number,
    color: string
  ): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + Math.random() * 0.45;
      const speed = kind === 'shard' || kind === 'waterflood' ? 140 + Math.random() * 180 : 45 + Math.random() * 75;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (kind === 'shard' || kind === 'waterflood' ? 120 : 25),
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        size: kind === 'shard' ? 8 + Math.random() * 5 : 5 + Math.random() * 4,
        color,
        kind,
        rotation: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * 9,
      });
    }
  }

  public getNearbyInteractiveEntity(): InteractiveEntity | null {
    let best: InteractiveEntity | null = null;
    let bestDist = Infinity;
    for (const e of this.entities) {
      if (e.hidden) continue;
      if (typeof e.activeFromBeat === 'number' && this.beatIndex < e.activeFromBeat) continue;
      // Skip already completed one-shot collectibles or trees
      if (e.completed && (e.kind === 'tree' || e.kind === 'bush' || e.kind === 'boulder')) continue;
      if (e.id === 'ep1_panda' && e.completed) continue;
      if (e.id === 'ep1_wang' && e.completed) continue;
      if (e.id === 'ep1_spot_roof' && this.basketPickedUp) continue;
      if (e.id === 'ep1_spot_table' && this.basketPickedUp) continue;
      if (e.id === 'ep2_tadpole_leader' && e.completed) continue;
      if (e.id === 'ep2_goldfish' && e.completed) continue;
      if (e.id === 'ep2_turtle' && e.completed) continue;
      if (e.id === 'ep2_goose' && e.completed) continue;
      if (e.id === 'ep3_grandpa' && e.completed) continue;
      if (e.id === 'ep4_vat_center' && this.vatSmashed) continue;
      if (e.id === 'ep4_gate_left' && (this.beatIndex < 2 || this.vatSmashed)) continue;

      const dx = Math.abs(this.playerX - e.x);
      const dy = Math.abs(this.playerY - e.y);
      const reachX = e.kind === 'tree' ? 78 : 88;
      const reachY = 85;
      if (dx <= reachX && dy <= reachY && dx < bestDist) {
        best = e;
        bestDist = dx;
      }
    }
    return best;
  }

  public triggerInteract(): void {
    if (this.view !== 'playing') return;
    if (this.activeDialogue) {
      if (this.activeDialogue.smashChallenge) {
        this.triggerVatSmash();
        return;
      }
      if (!this.activeDialogue.options && !this.activeDialogue.coinChallenge && !this.activeDialogue.pearSharingChallenge) {
        this.continueDialogue();
      }
      return;
    }

    const nearby = this.getNearbyInteractiveEntity();
    if (!nearby) return;
    this.handleEntityInteract(nearby);
  }

  private handleEntityInteract(ent: InteractiveEntity): void {
    // EPISODE 1 INTERACTIONS
    if (this.episode.id === 'ep1_baozi') {
      if (ent.id === 'ep1_panda') {
        this.openDialogue('ep1_panda_hungry');
        return;
      }
      if (ent.id === 'ep1_wang') {
        this.openDialogue('ep1_wang_order');
        return;
      }
      if (ent.id === 'ep1_flower_aunt') {
        this.markPhraseHeard('我的篮子在哪儿？');
        this.openDialogue(this.basketLocation === 'roof' ? 'ep1_hua_roof' : 'ep1_hua_table');
        return;
      }
      if (ent.id === 'ep1_spot_roof' || ent.id === 'ep1_spot_table') {
        const isTrueSpot =
          (ent.id === 'ep1_spot_roof' && this.basketLocation === 'roof') ||
          (ent.id === 'ep1_spot_table' && this.basketLocation === 'table');
        if (isTrueSpot) {
          this.basketPickedUp = true;
          this.beatIndex = 3;
          this.markPhraseHeard('在屋顶上面 / 在桌子下面');
          this.openDialogue('ep1_found_basket');
        } else {
          Story2dAudio.playFunnyBoing();
          this.openDialogue('ep1_wrong_spot');
        }
        return;
      }
      if (ent.id === 'ep1_mother_qin') {
        this.openDialogue('ep1_mother_qin_end');
        return;
      }
    }

    // EPISODE 2 INTERACTIONS
    if (this.episode.id === 'ep2_tadpoles') {
      if (ent.id === 'ep2_tadpole_leader') {
        this.openDialogue('ep2_start_tadpoles');
        return;
      }
      if (ent.id === 'ep2_goldfish') {
        this.openDialogue('ep2_goldfish_ask');
        return;
      }
      if (ent.id === 'ep2_turtle') {
        this.markPhraseHeard('我不是你们的妈妈。');
        this.unlockClue('clue_belly');
        this.unlockClue('clue_legs');
        this.markEntityCompleted('ep2_turtle');
        if (this.beatIndex < 2) {
          this.beatIndex = 2;
        }
        this.openDialogue('ep2_turtle_ask');
        return;
      }
      if (ent.id === 'ep2_goose') {
        this.unlockClue('clue_coat');
        this.markEntityCompleted('ep2_goose');
        this.openDialogue('ep2_goose_clue');
        return;
      }
      if (ent.id === 'ep2_suspect_duck') {
        this.markEntityCompleted('ep2_suspect_duck');
        Story2dAudio.playFunnyBoing();
        this.openDialogue('ep2_wrong_duck');
        return;
      }
      if (ent.id === 'ep2_suspect_turtle2') {
        this.markEntityCompleted('ep2_suspect_turtle2');
        Story2dAudio.playFunnyBoing();
        this.openDialogue('ep2_wrong_crab');
        return;
      }
      if (ent.id === 'ep2_mother_frog') {
        this.beatIndex = 3;
        this.lotusBloomFactor = 1;
        this.openDialogue('ep2_reunion_frog');
        return;
      }
    }

    // EPISODE 3 INTERACTIONS
    if (this.episode.id === 'ep3_kongrong') {
      if (ent.kind === 'tree') {
        this.shakePearTree(ent);
        return;
      }
      if (ent.id === 'ep3_grandpa') {
        this.openDialogue('ep3_grandpa_greet');
        return;
      }
      if (ent.id === 'ep3_tea_table') {
        this.pearChoiceStage = 'picking';
        this.openDialogue('ep3_table_share');
        return;
      }
    }

    // EPISODE 4 INTERACTIONS
    if (this.episode.id === 'ep4_simaguang') {
      if (ent.id === 'ep4_bush_1' || ent.id === 'ep4_bush_2') {
        this.markEntityCompleted(ent.id);
        this.markPhraseHeard('你在哪儿？我在这里！');
        this.spawnBurst(ent.x, ent.y - 26, 'leaf', 8, '#4ADE80');
        const bothDone =
          this.entities.find((e) => e.id === 'ep4_bush_1')?.completed &&
          this.entities.find((e) => e.id === 'ep4_bush_2')?.completed;
        if (bothDone) {
          this.beatIndex = 1;
        }
        this.openDialogue('ep4_bush_found');
        return;
      }
      if (ent.id === 'ep4_vat_center') {
        if (!ent.completed) {
          ent.completed = true;
          this.shakeTrauma = 0.45;
          Story2dAudio.playWaterSplash();
          this.spawnBurst(ent.x, ent.y - 96, 'waterflood', 10, '#60A5FA');
          this.openDialogue('ep4_aming_slip');
          return;
        }
        if (this.carryingBoulder) {
          this.smashAimActive = true;
          this.openDialogue('ep4_smash_aim');
          return;
        }
        if (!this.rescueChecksDone.includes('pull')) {
          this.rescueChecksDone.push('pull');
        }
        this.markPhraseHeard('太高了，够不着！');
        this.openDialogue('ep4_try_pull');
        return;
      }
      if (ent.id === 'ep4_gate_left') {
        if (!this.rescueChecksDone.includes('gate')) {
          this.rescueChecksDone.push('gate');
        }
        this.openDialogue('ep4_try_gate');
        return;
      }
      if (ent.id === 'ep4_boulder_top') {
        this.carryingBoulder = true;
        this.markEntityCompleted('ep4_boulder_top');
        Story2dAudio.playGoodChoice();
        this.spawnBurst(ent.x, ent.y - 24, 'sparkle', 8, '#FBBF24');
        this.openDialogue('ep4_grab_boulder');
        return;
      }
      if (ent.id === 'ep4_aming_safe') {
        this.openDialogue('ep4_ending_safe');
        return;
      }
    }
  }

  private shakePearTree(tree: InteractiveEntity): void {
    if (tree.completed) return;
    this.treeShakeMap[tree.id] = 1;
    const count = Number(tree.meta?.pearCount ?? 1);
    const sizes: Array<'big' | 'medium' | 'small'> =
      tree.id === 'ep3_tree_1'
        ? ['big']
        : tree.id === 'ep3_tree_2'
        ? ['medium', 'medium']
        : ['small'];
    for (let i = 0; i < count; i += 1) {
      this.fallingPears.push({
        id: `${tree.id}_pear_${i}`,
        x: tree.x + (i === 0 ? -18 : 22),
        y: tree.y - 118,
        vy: -70,
        size: sizes[i] ?? 'medium',
        collected: false,
      });
    }
    this.markEntityCompleted(tree.id);
    this.spawnBurst(tree.x, tree.y - 108, 'leaf', 8, '#F59E0B');
    Story2dAudio.playRustlePear();
  }

  public chooseDialogueOption(optionId: string): void {
    const dlg = this.activeDialogue;
    if (!dlg || !dlg.options) return;
    const opt = dlg.options.find((o) => o.id === optionId);
    if (!opt) return;

    if (!opt.isCorrect) {
      this.funnyReaction = {
        speaker: opt.funnyReplySpeaker ?? dlg.speakerName,
        hanzi: opt.funnyReplyHanzi ?? '哈哈，好像不是这个意思呢！',
        pinyin: opt.funnyReplyPinyin ?? 'Hā ha, hǎo xiàng bú shì zhè ge yì si ne!',
        vi: opt.funnyReplyVi ?? 'Haha, thử chọn câu nói phù hợp hơn nhé!',
      };
      Story2dAudio.playFunnyBoing();
      Story2dAudio.speakLine(this.funnyReaction.hanzi, false);
      this.emitSnapshot(true);
      return;
    }

    this.funnyReaction = null;
    this.markPhraseHeard(opt.hanzi);
    Story2dAudio.playGoodChoice();
    Story2dAudio.speakLine(opt.hanzi, false);

    // State transitions per dialogue node
    if (dlg.id === 'ep1_panda_hungry') {
      this.markEntityCompleted('ep1_panda');
      const pandaEnt = this.entities.find((e) => e.id === 'ep1_panda');
      if (pandaEnt) pandaEnt.hidden = true;
      this.beatIndex = 1;
      this.activeDialogue = null;
      this.setToast('Gấu Trúc mừng rơn chạy theo sau! Cùng đi tới tiệm Bác Vương nào!');
    } else if (dlg.id === 'ep1_wang_order') {
      this.openDialogue('ep1_wang_price');
      return;
    } else if (dlg.id === 'ep1_mother_qin_end') {
      this.markEntityCompleted('ep1_mother_qin');
      this.completeEpisode();
      return;
    } else if (dlg.id === 'ep2_start_tadpoles') {
      this.markEntityCompleted('ep2_tadpole_leader');
      this.beatIndex = 1;
      this.activeDialogue = null;
      this.setToast('Nhảy qua lá sen nhún mềm hỏi thăm Bác Cá Vàng nhé!');
    } else if (dlg.id === 'ep2_goldfish_ask') {
      this.markEntityCompleted('ep2_goldfish');
      this.unlockClue('clue_eyes');
      this.openDialogue('ep2_goldfish_clue');
      return;
    } else if (dlg.id === 'ep2_reunion_frog') {
      this.markEntityCompleted('ep2_mother_frog');
      this.completeEpisode();
      return;
    } else if (dlg.id === 'ep3_grandpa_greet') {
      this.markEntityCompleted('ep3_grandpa');
      this.beatIndex = 2;
      this.activeDialogue = null;
      this.setToast('Vào bàn tròn gia đình cùng chia 4 quả lê thu nhé!');
    } else if (dlg.id === 'ep3_grandpa_ask_why') {
      this.beatIndex = 3;
      this.openDialogue('ep3_family_ending');
      return;
    } else if (dlg.id === 'ep4_aming_slip') {
      this.beatIndex = 2;
      this.activeDialogue = null;
      this.setToast('Giữ bình tĩnh! Thử kiểm tra xung quanh hoặc leo non bộ tìm hòn đá lớn!');
    } else if (dlg.id === 'ep4_ending_safe') {
      this.completeEpisode();
      return;
    } else {
      this.activeDialogue = null;
    }

    this.emitSnapshot(true);
  }

  public submitCoinChoice(amount: number): void {
    const dlg = this.activeDialogue;
    if (!dlg?.coinChallenge) return;
    if (amount !== dlg.coinChallenge.targetAmount) {
      this.funnyReaction = {
        speaker: 'Bác Vương',
        hanzi:
          amount < dlg.coinChallenge.targetAmount
            ? '哎呀，还不够五块钱哦！'
            : '哈哈，太多啦！只要五块钱就够了！',
        pinyin:
          amount < dlg.coinChallenge.targetAmount
            ? 'Āi ya, hái bú gòu wǔ kuài qián o!'
            : 'Hā ha, tài duō la! Zhǐ yào wǔ kuài qián jiù gòu le!',
        vi:
          amount < dlg.coinChallenge.targetAmount
            ? 'Ồ, vẫn chưa đủ năm đồng cháu ạ!'
            : 'Haha nhiều quá rồi! Chỉ cần đúng năm đồng thôi nha!',
      };
      Story2dAudio.playFunnyBoing();
      this.emitSnapshot(true);
      return;
    }

    this.funnyReaction = null;
    this.markPhraseHeard('五块钱。');
    Story2dAudio.playCoinChime();
    this.markEntityCompleted('ep1_wang');
    this.beatIndex = 2;
    this.activeDialogue = null;
    this.setToast('Keng! Đã mua 2 bánh bao nóng! Bây giờ đi qua cầu đá cong bên phải nhé!');
    this.emitSnapshot(true);
  }

  public pickPearShare(choice: 'big' | 'small'): void {
    if (this.episode.id !== 'ep3_kongrong') return;
    if (choice === 'big') {
      this.pearChoiceStage = 'empathy_prompt';
      this.markPhraseHeard('这个很大。');
      this.funnyReaction = {
        speaker: 'Em Út & Ông Nội',
        hanzi: '弟弟：那个很大，好甜呀…… 爷爷：怎么分才会一家人真开心呢？',
        pinyin: 'Dì di: Nà ge hěn dà, hǎo tián ya... Yé ye: Zěn me fēn cái huì yì jiā rén zhēn kāi xīn ne?',
        vi: 'Em Út khẽ nhìn quả to thèm thuồng… Ông Nội dịu dàng gợi ý: Cháu thử nghĩ xem chia thế nào để cả nhà cùng vui nhé!',
      };
      Story2dAudio.playFunnyBoing();
      this.emitSnapshot(true);
      return;
    }

    this.funnyReaction = null;
    this.pearChoiceStage = 'shared';
    this.markPhraseHeard('我吃小的。');
    this.markPhraseHeard('大的给爷爷和哥哥。');
    this.markEntityCompleted('ep3_tea_table');
    this.hitstopTimer = 0.045;
    this.spawnBurst(2080, 320, 'heart', 8, '#F59E0B');
    Story2dAudio.playGoodChoice();
    this.openDialogue('ep3_grandpa_ask_why');
  }

  public retryPearShare(): void {
    this.funnyReaction = null;
    this.pearChoiceStage = 'picking';
    this.emitSnapshot(true);
  }

  public triggerCalmObserve(): void {
    if (this.episode.id !== 'ep4_simaguang' || this.beatIndex !== 2 || this.vatSmashed) return;
    this.rescueChecksDone = Array.from(new Set([...this.rescueChecksDone, 'observe']));
    this.markPhraseHeard('别怕，我来帮你！');
    this.markPhraseHeard('快找大石头！');
    Story2dAudio.playDialoguePop();
    this.setToast('Gấu Trúc reo: "别怕，我来帮你！快找大石头！" — Leo 3 bậc đá bên phải ngay!');
    this.emitSnapshot(true);
  }

  public triggerVatSmash(): void {
    if (this.episode.id !== 'ep4_simaguang' || this.vatSmashed) return;
    this.vatSmashed = true;
    this.carryingBoulder = false;
    this.smashAimActive = false;
    this.activeDialogue = null;
    this.funnyReaction = null;
    this.beatIndex = 3;
    this.hitstopTimer = 0.075;
    this.shakeTrauma = 0.92;
    this.floodProgress = 0.08;
    const vat = this.entities.find((e) => e.id === 'ep4_vat_center');
    const aming = this.entities.find((e) => e.id === 'ep4_aming_safe');
    if (aming) aming.hidden = false;
    const vx = vat?.x ?? 1500;
    const vy = vat?.y ?? 430;
    this.spawnBurst(vx, vy - 56, 'shard', 14, '#B45309');
    this.spawnBurst(vx, vy - 42, 'waterflood', 18, '#38BDF8');
    this.hanziReveal = this.episode.hanziHighlight;
    this.hanziRevealTimer = 4.0;
    Story2dAudio.playVatSmash();
    this.setToast('Rắc! Chum nước vỡ mở lối, dòng nước trào ra! Chạy tới hỏi thăm bạn A Minh!');
    this.emitSnapshot(true);
  }

  public continueDialogue(): void {
    const dlg = this.activeDialogue;
    if (!dlg) return;
    this.activeDialogue = null;
    this.funnyReaction = null;

    if (dlg.id === 'ep1_found_basket') {
      this.hanziReveal = dlg.hanziHighlight ?? this.episode.hanziHighlight;
      this.hanziRevealTimer = 4.2;
      this.setToast('Tìm thấy giỏ bánh nguyên vẹn rồi! Mang về sân đình bên phải cho Mẹ Tần nhé!');
    } else if (dlg.id === 'ep2_goose_clue') {
      this.hanziReveal = dlg.hanziHighlight ?? this.episode.hanziHighlight;
      this.hanziRevealTimer = 4.5;
      this.setToast('Đủ 4 manh mối rồi! Nhảy lên đúng đài sen của Mẹ Ếch mặc áo xanh nhé!');
    } else if (dlg.id === 'ep3_family_ending') {
      this.completeEpisode();
      return;
    } else if (dlg.id === 'ep4_grab_boulder') {
      this.setToast('Đã vác 大石头! Nhảy xuống sân đứng cạnh chum nước rồi bấm Đập Chum!');
    }

    this.emitSnapshot(true);
  }

  public dismissHanziReveal(): void {
    this.hanziReveal = null;
    this.hanziRevealTimer = 0;
    this.emitSnapshot(true);
  }

  private openDialogue(dialogueId: string): void {
    const node = this.episode.dialogues[dialogueId];
    if (!node) return;
    this.activeDialogue = node;
    this.funnyReaction = null;
    if (node.hanziHighlight) {
      this.hanziReveal = node.hanziHighlight;
      this.hanziRevealTimer = 4.5;
    }
    this.markPhraseHeard(node.hanzi);
    Story2dAudio.playDialoguePop();
    Story2dAudio.speakLine(node.hanzi, false);
    this.emitSnapshot(true);
  }

  private completeEpisode(): void {
    this.activeDialogue = null;
    this.funnyReaction = null;
    this.view = 'completed';
    if (!this.completedEpisodes.includes(this.episode.id)) {
      this.completedEpisodes = [...this.completedEpisodes, this.episode.id];
      saveCompletedEpisodes(this.completedEpisodes);
    }
    this.episode.phrases.forEach((p) => this.markPhraseHeard(p.hanzi));
    Story2dAudio.playEpisodeWin();
    this.emitSnapshot(true);
  }

  private unlockClue(id: string): void {
    if (!this.cluesUnlocked.includes(id)) {
      this.cluesUnlocked = [...this.cluesUnlocked, id];
    }
  }

  private markPhraseHeard(hanzi: string): void {
    if (hanzi && !this.phrasesHeard.includes(hanzi)) {
      this.phrasesHeard = [...this.phrasesHeard, hanzi];
    }
  }

  private markEntityCompleted(id: string): void {
    const found = this.entities.find((e) => e.id === id);
    if (found) found.completed = true;
  }

  private setToast(msg: string): void {
    this.toastVi = msg;
    this.toastTimer = 4.2;
  }

  public getSnapshot(): Story2dSnapshot {
    const nearby = this.getNearbyInteractiveEntity();
    let actionLabelVi = 'Nói chuyện';
    if (nearby) {
      if (nearby.kind === 'tree') actionLabelVi = 'Rung cây lê';
      else if (nearby.kind === 'spot') actionLabelVi = 'Kiểm tra chỗ này';
      else if (nearby.kind === 'bush') actionLabelVi = 'Gõ bụi trúc';
      else if (nearby.kind === 'boulder') actionLabelVi = 'Vác đá lớn';
      else if (nearby.id === 'ep4_vat_center' && this.carryingBoulder) actionLabelVi = 'Đập chum cứu bạn';
      else if (nearby.id === 'ep4_vat_center') actionLabelVi = 'Kiểm tra chum';
      else if (nearby.kind === 'gate') actionLabelVi = 'Gọi cổng ngoài';
      else if (nearby.kind === 'pedestal') actionLabelVi = 'Nhận diện mẹ';
    }

    return {
      view: this.view,
      episodeId: this.episode.id,
      beatIndex: this.beatIndex,
      objectiveVi: this.episode.beats[this.beatIndex]?.objectiveVi ?? '',
      playerX: Math.round(this.playerX),
      playerY: Math.round(this.playerY),
      facing: this.facing,
      grounded: this.grounded,
      carryingBoulder: this.carryingBoulder,
      pearsCollected: this.pearsCollected,
      cluesUnlocked: this.cluesUnlocked,
      vatSmashed: this.vatSmashed,
      basketLocation: this.basketLocation,
      activeDialogue: this.activeDialogue,
      funnyReaction: this.funnyReaction,
      nearbyPrompt: nearby
        ? {
            entityId: nearby.id,
            labelVi: nearby.labelVi,
            actionLabelVi,
          }
        : null,
      toastVi: this.toastVi,
      hanziReveal: this.hanziReveal,
      pearChoiceStage: this.pearChoiceStage,
      smashAimActive: this.smashAimActive,
      smashAimPos: Number(this.smashAimPos.toFixed(2)),
      completedEpisodes: this.completedEpisodes,
      phrasesHeard: this.phrasesHeard,
      rescueChecksDone: this.rescueChecksDone,
      fpsEstimate: this.fpsEstimate,
    };
  }

  public getRenderState(): Story2dRenderState {
    const nearby = this.getNearbyInteractiveEntity();
    return {
      episode: this.episode,
      view: this.view,
      beatIndex: this.beatIndex,
      timeSec: this.timeSec,
      playerX: this.playerX,
      playerY: this.playerY,
      playerVx: this.playerVx,
      playerVy: this.playerVy,
      facing: this.facing,
      grounded: this.grounded,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      walkCycle: this.walkCycle,
      carryingBoulder: this.carryingBoulder,
      basketPickedUp: this.basketPickedUp,
      basketLocation: this.basketLocation,
      basketDroppedOnBridge: this.basketDroppedOnBridge,
      vatSmashed: this.vatSmashed,
      floodProgress: this.floodProgress,
      shakeOffsetX: this.shakeOffsetX,
      shakeOffsetY: this.shakeOffsetY,
      lotusBloomFactor: this.lotusBloomFactor,
      isDialogueOpen: Boolean(this.activeDialogue),
      treeShakeMap: { ...this.treeShakeMap },
      treeYieldedMap: { ...this.treeYieldedMap },
      smashAimActive: this.smashAimActive,
      smashAimPos: this.smashAimPos,
      platforms: this.platforms,
      entities: this.entities,
      companions: this.companions.filter((c) => !(c.id === 'c_panda' && this.beatIndex === 0)),
      fallingPears: this.fallingPears,
      particles: this.particles,
      nearbyEntityId: nearby?.id ?? null,
    };
  }

  private emitSnapshot(force: boolean): void {
    if (!this.onSnapshot) return;
    if (force) {
      this.onSnapshot(this.getSnapshot());
    } else {
      this.onSnapshot(this.getSnapshot());
    }
  }
}
