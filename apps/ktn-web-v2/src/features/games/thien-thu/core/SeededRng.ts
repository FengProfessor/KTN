/**
 * Bộ sinh số ngẫu nhiên có seed (Mulberry32) giúp tái lập chuẩn xác địa hình và kiểm thử.
 */
export class SeededRng {
  private state: number;

  constructor(seed = 202612) {
    this.state = seed >>> 0 || 202612;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length) % items.length];
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }
}

export function resolveSeedFromLocation(): number {
  if (typeof window === 'undefined') return 202612;
  try {
    const raw = new URLSearchParams(window.location.search).get('seed');
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
    }
  } catch {
    // ignore URL errors
  }
  return 202612;
}
