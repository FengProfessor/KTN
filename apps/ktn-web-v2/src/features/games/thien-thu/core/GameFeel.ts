export class ScreenShake {
  private trauma = 0;
  private phase = 0;

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, Math.max(0, this.trauma + amount));
  }

  update(dt: number): [number, number, number] {
    if (this.trauma <= 0.001) {
      this.trauma = 0;
      return [0, 0, 0];
    }
    this.phase += dt * 42;
    const mag = this.trauma * this.trauma * 0.28;
    const dx = Math.sin(this.phase * 1.13) * mag;
    const dy = Math.cos(this.phase * 1.47) * mag * 0.65;
    const dz = Math.sin(this.phase * 0.89 + 1.2) * mag * 0.4;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    return [dx, dy, dz];
  }

  reset(): void {
    this.trauma = 0;
  }
}

export class TimeScaleController {
  private hitstopRemaining = 0;
  private slowMoRemaining = 0;
  private slowMoScale = 1;

  triggerHitstop(durationSec = 0.12): void {
    this.hitstopRemaining = Math.max(this.hitstopRemaining, durationSec);
  }

  triggerSlowMo(durationSec = 3.0, scale = 0.28): void {
    this.slowMoRemaining = Math.max(this.slowMoRemaining, durationSec);
    this.slowMoScale = Math.min(1, Math.max(0.1, scale));
  }

  clearSlowMo(): void {
    this.slowMoRemaining = 0;
    this.slowMoScale = 1;
  }

  step(rawDt: number): { worldDt: number; isHitstop: boolean; isSlowMo: boolean } {
    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - rawDt);
      return { worldDt: 0, isHitstop: true, isSlowMo: this.slowMoRemaining > 0 };
    }
    if (this.slowMoRemaining > 0) {
      this.slowMoRemaining = Math.max(0, this.slowMoRemaining - rawDt);
      return {
        worldDt: rawDt * this.slowMoScale,
        isHitstop: false,
        isSlowMo: true,
      };
    }
    return { worldDt: rawDt, isHitstop: false, isSlowMo: false };
  }

  getSlowMoRemaining(): number {
    return this.slowMoRemaining;
  }

  reset(): void {
    this.hitstopRemaining = 0;
    this.slowMoRemaining = 0;
    this.slowMoScale = 1;
  }
}
