import type { AppLanguage } from '@/i18n';
import { formatResetCountdown } from './periods';
import type {
  BotProfile,
  DifficultyTier,
  LeaderboardPeriod,
  RankTierId,
} from './types';

const TIER_NAME_EN: Record<DifficultyTier, string> = {
  1: 'Beginner',
  2: 'Proficient',
  3: 'Mastery',
  4: 'Expert',
  5: 'Grandmaster',
};

const TIER_SUBTITLE_EN: Record<DifficultyTier, string> = {
  1: 'Pinyin + Hints · 5×5 Grid (4-way)',
  2: 'With Pinyin · 6×6 Grid (4-way)',
  3: 'Hidden Pinyin · 7×7 Grid · 8-way',
  4: 'Hanzi + Meaning · Ice ❄️ · High decoy',
  5: '8×8 Grid · 3 Lives ❤️ · Ice ❄️ + Bomb 💣 · ×3.0 pts',
};

const RANK_TIER_EN: Record<RankTierId, string> = {
  dong_sinh: 'Apprentice',
  tu_tai: 'Scholar',
  cu_nhan: 'Graduate',
  cong_si: 'Fellow',
  tien_si: 'Doctor',
  bang_nhan: 'Laureate',
  trang_nguyen: 'Grand Champion',
};

const BOT_META_EN: Record<
  DifficultyTier,
  { name: string; title: string; tagline: string }
> = {
  1: {
    name: 'Little Apprentice',
    title: 'Apprentice · Beginner',
    tagline: 'Gentle pace, friendly for learners starting with Pinyin.',
  },
  2: {
    name: 'Junior Scholar',
    title: 'Scholar · Proficient',
    tagline: 'Steady rhythm, starts chaining 2–3 Pinyin word combos.',
  },
  3: {
    name: 'Bright Graduate',
    title: 'Graduate · Mastery',
    tagline: 'Fast 8-way diagonal solver with strong combo streaks.',
  },
  4: {
    name: 'Master Minh',
    title: 'Doctor · Expert',
    tagline: 'Solves Pinyin from picture silhouettes without text hints.',
  },
  5: {
    name: 'Grand Champion',
    title: 'Champion · Supreme',
    tagline: 'Full 90-second match pressure with relentless combos.',
  },
};

export function getLocalizedTierName(
  tier: DifficultyTier,
  lang: AppLanguage,
  fallbackVi?: string
): string {
  if (lang === 'en') return TIER_NAME_EN[tier] || TIER_NAME_EN[1];
  return fallbackVi || TIER_NAME_EN[tier];
}

export function getLocalizedTierSubtitle(
  tier: DifficultyTier,
  lang: AppLanguage,
  fallbackVi?: string
): string {
  if (lang === 'en') return TIER_SUBTITLE_EN[tier] || TIER_SUBTITLE_EN[1];
  return fallbackVi || TIER_SUBTITLE_EN[tier];
}

export function getLocalizedRankTierName(
  tierId: RankTierId | string | undefined,
  lang: AppLanguage,
  fallbackVi?: string
): string {
  if (lang === 'en' && tierId && tierId in RANK_TIER_EN) {
    return RANK_TIER_EN[tierId as RankTierId];
  }
  return fallbackVi || (tierId ? RANK_TIER_EN[tierId as RankTierId] : '') || '';
}

export function getLocalizedBotMeta(
  bot: BotProfile,
  lang: AppLanguage
): { name: string; title: string; tagline: string } {
  if (lang === 'en') {
    return BOT_META_EN[bot.tier] || BOT_META_EN[1];
  }
  return {
    name: bot.name
      .replace(/\s*\(AI\)\s*/gi, '')
      .replace(/Tiến Sĩ Hán/gi, 'Tiến Sĩ Minh')
      .trim(),
    title: bot.titleVi,
    tagline: bot.taglineVi,
  };
}

export function getLocalizedPeriodLabel(
  period: LeaderboardPeriod,
  lang: AppLanguage,
  fallbackShortVi: string
): string {
  if (lang !== 'en') return fallbackShortVi;
  switch (period) {
    case 'day':
      return 'Day';
    case 'week':
      return 'Week';
    case 'month':
      return 'Month';
    case 'quarter':
      return 'Quarter';
    case 'year':
      return 'Year';
    default:
      return fallbackShortVi;
  }
}

export function getLocalizedWindowLabels(
  labelVi: string,
  subLabelVi: string,
  lang: AppLanguage
): { label: string; subLabel: string } {
  if (lang !== 'en') {
    return { label: labelVi, subLabel: subLabelVi };
  }
  const label = labelVi
    .replace(/^BXH\s*Ngày$/i, 'Daily Ranking')
    .replace(/^BXH\s*Tuần$/i, 'Weekly Ranking')
    .replace(/^BXH\s*Tháng$/i, 'Monthly Ranking')
    .replace(/^BXH\s*Quý$/i, 'Quarterly Ranking')
    .replace(/^BXH\s*Năm$/i, 'Annual Ranking')
    .replace(/^BXH\s*/i, 'Ranking ');
  const subLabel = subLabelVi
    .replace(/^Tháng\s+/i, 'Month ')
    .replace(/^Quý\s+/i, 'Q')
    .replace(/^Năm\s+/i, 'Year ');
  return { label, subLabel };
}

export function formatLocalizedResetCountdown(
  ms: number,
  lang: AppLanguage
): string {
  if (lang !== 'en') return formatResetCountdown(ms);
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `Resets in ${days}d ${hours}h`;
  if (hours > 0) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${Math.max(1, mins)}m`;
}

export function getLocalizedCohortName(
  cohortNameVi: string,
  lang: AppLanguage
): string {
  if (lang !== 'en') return cohortNameVi;
  return cohortNameVi
    .replace(/Bảng\s*Khoa\s*Bảng/gi, 'Hall of Fame Division')
    .replace(/Bảng\s*Đấu/gi, 'Division')
    .replace(/\bNhóm\b/gi, 'Group')
    .replace(/\bTuần\b/gi, 'Week');
}

export function formatArenaNote(note: string, lang: AppLanguage): string {
  if (lang !== 'en') {
    return note
      .replace(/\bAP\b/g, 'điểm BXH')
      .replace(/\bMMR\b/g, 'điểm hạng')
      .replace(/Bot AI/g, 'Bạn thi đấu máy')
      .replace(/chịu phạt 1\.25×/g, 'trừ thêm 25% điểm');
  }
  return note
    .replace(/Thắng trận 1v1/gi, '1v1 Victory')
    .replace(/Thua sát nút/gi, 'Close match relief')
    .replace(/Thua trận 1v1/gi, '1v1 Defeat')
    .replace(/Hòa trận 1v1/gi, '1v1 Draw')
    .replace(/Thoát trận sớm|Bỏ trận/gi, 'Early forfeit')
    .replace(/Đấu với Bot AI|Bot AI/gi, 'Practice Partner')
    .replace(/chịu phạt 1\.25×/gi, '25% extra deduction')
    .replace(/giảm 25% mức trừ/gi, '25% reduced deduction')
    .replace(/Hệ số cấp độ/gi, 'Tier multiplier')
    .replace(/Độ chính xác/gi, 'Accuracy')
    .replace(/\bAP\b/g, 'Leaderboard Pts')
    .replace(/\bMMR\b/g, 'Rank Rating');
}
