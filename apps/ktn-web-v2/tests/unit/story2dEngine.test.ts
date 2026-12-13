import { describe, expect, it } from 'vitest';
import {
  EP2_FROG_CLUES,
  STORY_2D_EPISODES,
  assertZeroDragonCompliance,
} from '@/features/games/story-2d/data/story2dEpisodes';
import { Story2dEngine } from '@/features/games/story-2d/core/Story2dEngine';

describe('Story 2D Side-Scrolling Anthology', () => {
  it('enforces strict zero-dragon compliance and complete 4-episode structure', () => {
    expect(() => assertZeroDragonCompliance(STORY_2D_EPISODES, 'episodes')).not.toThrow();
    expect(() => assertZeroDragonCompliance(EP2_FROG_CLUES, 'clues')).not.toThrow();

    expect(STORY_2D_EPISODES).toHaveLength(4);
    for (const ep of STORY_2D_EPISODES) {
      expect(ep.beats).toHaveLength(4);
      expect(ep.phrases).toHaveLength(8);
      expect(ep.hanziHighlight.char.length).toBeGreaterThan(0);
    }
    expect(EP2_FROG_CLUES).toHaveLength(4);
  });

  it('provides coyote time, jump buffer, bouncy lily pads, and zero-game-over water recovery', () => {
    const engine = new Story2dEngine({
      initialEpisodeId: 'ep2_tadpoles',
      startOnShelf: false,
    });

    // Walk slightly off bank -> coyote time allows jumping right away
    engine.teleportTo(366, 430);
    engine.advanceTime(40);
    engine.pressJump();
    engine.advanceTime(60);
    expect(engine.getSnapshot().grounded).toBe(false);
    expect(engine.getSnapshot().playerY).toBeLessThan(430);

    // Falling onto bouncy lily pad rebounds upward without staying grounded
    engine.teleportTo(460, 350);
    engine.advanceTime(350);
    expect(engine.getSnapshot().playerY).toBeLessThan(392);

    // Falling into deep pond safely recovers onto nearest bank (never game over)
    engine.teleportTo(520, 495);
    engine.advanceTime(50);
    const snap = engine.getSnapshot();
    expect(snap.view).toBe('playing');
    expect(snap.grounded).toBe(true);
    expect(snap.toastVi).toContain('Mát quá');
  });

  it('plays through Episode 1 Baozi Street including funny wrong replies and roof/table clue', () => {
    const engine = new Story2dEngine({
      initialEpisodeId: 'ep1_baozi',
      startOnShelf: false,
    });
    engine.setBasketLocation('table');

    // Beat 0: Greet hungry Panda (test funny wrong choice first)
    engine.teleportTo(330);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep1_panda_hungry');
    engine.chooseDialogueOption('opt_ep1_panda_tea');
    expect(engine.getSnapshot().funnyReaction?.hanzi).toContain('喝茶不饱');

    engine.chooseDialogueOption('opt_ep1_panda_ok');
    expect(engine.getSnapshot().beatIndex).toBe(1);

    // Beat 1: Buy 2 baozi from Uncle Wang & test coin choice
    engine.teleportTo(900);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep1_wang_apple');
    expect(engine.getSnapshot().funnyReaction?.hanzi).toContain('只卖包子');
    engine.chooseDialogueOption('opt_ep1_wang_baozi');
    expect(engine.getSnapshot().activeDialogue?.coinChallenge?.targetAmount).toBe(5);
    engine.submitCoinChoice(2);
    expect(engine.getSnapshot().funnyReaction?.hanzi).toContain('不够');
    engine.submitCoinChoice(5);
    expect(engine.getSnapshot().beatIndex).toBe(2);

    // Beat 2: Cross bridge slip + check Aunt Hua + check wrong roof then right table
    engine.teleportTo(1250);
    engine.advanceTime(32);
    expect(engine.getSnapshot().toastVi).toContain('giỏ bánh');

    engine.teleportTo(1545);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep1_hua_table');
    engine.triggerInteract();

    // Check roof (wrong spot for 'table' run)
    engine.teleportTo(1855, 292);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep1_wrong_spot');
    engine.triggerInteract();

    // Check table (true spot) -> reveals 包!
    engine.teleportTo(2064, 430);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.hanziHighlight?.char).toBe('包');
    engine.triggerInteract();
    expect(engine.getSnapshot().beatIndex).toBe(3);

    // Beat 3: Mother Tần dinner
    engine.teleportTo(2360, 430);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep1_end_polite');
    expect(engine.getSnapshot().view).toBe('completed');
    expect(engine.getSnapshot().completedEpisodes).toContain('ep1_baozi');
  });

  it('plays through Episode 2 Lotus Pond with 4 Clue Notebook entries and non-punishing duck joke', () => {
    const engine = new Story2dEngine({
      initialEpisodeId: 'ep2_tadpoles',
      startOnShelf: false,
    });

    engine.teleportTo(240, 430);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep2_start_ok');
    expect(engine.getSnapshot().beatIndex).toBe(1);

    // Goldfish -> clue 1
    engine.teleportTo(885, 430);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep2_fish_ok');
    engine.triggerInteract();
    expect(engine.getSnapshot().cluesUnlocked).toContain('clue_eyes');

    // Turtle -> clues 2 & 3
    engine.teleportTo(1375, 430);
    engine.triggerInteract();
    engine.triggerInteract();
    expect(engine.getSnapshot().cluesUnlocked).toContain('clue_belly');
    expect(engine.getSnapshot().cluesUnlocked).toContain('clue_legs');

    // Goose -> clue 4 + 目+衣 highlight
    engine.teleportTo(1895, 430);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.hanziHighlight?.char).toBe('目 + 衣');
    engine.triggerInteract();
    expect(engine.getSnapshot().cluesUnlocked).toHaveLength(4);

    // Duck funny mistake
    engine.teleportTo(2212, 370);
    engine.advanceTime(32);
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep2_wrong_duck');
    engine.triggerInteract();

    // Mother Frog reunion
    engine.teleportTo(2595, 344);
    engine.advanceTime(32);
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep2_reunion_frog');
    engine.chooseDialogueOption('opt_ep2_reunion_ok');
    expect(engine.getSnapshot().view).toBe('completed');
  });

  it('plays through Episode 3 Kong Rong Pear orchard harvest and empathy sharing choices', () => {
    const engine = new Story2dEngine({
      initialEpisodeId: 'ep3_kongrong',
      startOnShelf: false,
    });

    for (const tx of [420, 740, 1080]) {
      engine.teleportTo(tx, 430);
      engine.triggerInteract();
    }
    engine.advanceTime(1200);
    expect(engine.getSnapshot().pearsCollected).toBe(4);
    expect(engine.getSnapshot().beatIndex).toBe(1);

    // Greet Grandpa
    engine.teleportTo(1675, 368);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep3_greet_ok');
    expect(engine.getSnapshot().beatIndex).toBe(2);

    // Table sharing: try Branch A (big pear) first, then switch to Branch B (small pear)
    engine.teleportTo(2075, 368);
    engine.triggerInteract();
    engine.pickPearShare('big');
    expect(engine.getSnapshot().pearChoiceStage).toBe('empathy_prompt');
    engine.retryPearShare();
    engine.pickPearShare('small');
    expect(engine.getSnapshot().activeDialogue?.hanziHighlight?.char).toBe('好');
    engine.chooseDialogueOption('opt_ep3_why_ok');
    engine.triggerInteract();
    expect(engine.getSnapshot().view).toBe('completed');
  });

  it('plays through Episode 4 Sima Guang hide-and-seek, 3 rescue checks, boulder pickup, and vat smash', () => {
    const engine = new Story2dEngine({
      initialEpisodeId: 'ep4_simaguang',
      startOnShelf: false,
    });

    // Beat 0: Find both friends in bushes
    engine.teleportTo(520, 430);
    engine.triggerInteract();
    engine.triggerInteract();
    engine.teleportTo(840, 430);
    engine.triggerInteract();
    engine.triggerInteract();
    expect(engine.getSnapshot().beatIndex).toBe(1);

    // Beat 1 -> 2: A Minh falls into vat
    engine.teleportTo(1420, 430);
    engine.advanceTime(32);
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep4_aming_slip');
    engine.chooseDialogueOption('opt_ep4_calm');
    expect(engine.getSnapshot().beatIndex).toBe(2);

    // Test 3 rescue methods: pull, gate, calm observe
    engine.teleportTo(1495, 430);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep4_try_pull');
    engine.triggerInteract();

    engine.teleportTo(125, 430);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.id).toBe('ep4_try_gate');
    engine.triggerInteract();

    engine.triggerCalmObserve();
    expect(engine.getSnapshot().rescueChecksDone).toEqual(
      expect.arrayContaining(['pull', 'gate', 'observe'])
    );

    // Grab boulder on rockery tier 3
    engine.teleportTo(2315, 226);
    engine.triggerInteract();
    expect(engine.getSnapshot().carryingBoulder).toBe(true);
    engine.triggerInteract();

    // Smash vat!
    engine.teleportTo(1495, 430);
    engine.triggerInteract();
    expect(engine.getSnapshot().activeDialogue?.smashChallenge).toBe(true);
    engine.triggerVatSmash();
    expect(engine.getSnapshot().vatSmashed).toBe(true);
    expect(engine.getSnapshot().beatIndex).toBe(3);

    // Talk to safe A Minh -> complete
    engine.teleportTo(1655, 430);
    engine.triggerInteract();
    engine.chooseDialogueOption('opt_ep4_safe_ok');
    expect(engine.getSnapshot().view).toBe('completed');
  });
});
