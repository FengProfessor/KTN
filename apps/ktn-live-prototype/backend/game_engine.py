"""Interactive Radical Fusion Game Arena & Heart Leaderboard Engine for KTN 9:16 Live."""

from __future__ import annotations

import asyncio
import re
from typing import Any, Literal
from uuid import uuid4

from .models import LiveEvent, normalize_input_text
from .state import utc_iso

ChoiceKey = Literal["A", "B", "C", "D"]
CHOICE_KEYS: tuple[ChoiceKey, ...] = ("A", "B", "C", "D")

# Matches standalone A/B/C/D answers such as "A", "đáp án b", "chọn C cô ơi", "D!"
_CHOICE_PATTERN = re.compile(
    r"(?:^|[\s,.:;!?()\[\]-])(?:đáp\s*án|chon|chọn|câu|dap\s*an)?\s*([abcdABCD])(?=$|[\s,.:;!?()\[\]-])"
)
_BARE_CHOICE_PATTERN = re.compile(r"^\s*([abcdABCD])\s*[!.)]*\s*$")


RADICAL_PUZZLES: list[dict[str, Any]] = [
    {
        "id": "rad_hao",
        "left_radical_id": "nv",
        "left_radical": "女",
        "left_label": "Người mẹ",
        "right_radical_id": "zi",
        "right_radical": "子",
        "right_label": "Em bé",
        "answer_key": "A",
        "options": [
            {"key": "A", "hanzi": "好", "pinyin": "hǎo", "meaning": "Tốt đẹp · Yêu thương"},
            {"key": "B", "hanzi": "安", "pinyin": "ān", "meaning": "Bình an"},
            {"key": "C", "hanzi": "明", "pinyin": "míng", "meaning": "Sáng sủa"},
            {"key": "D", "hanzi": "字", "pinyin": "zì", "meaning": "Chữ viết"},
        ],
        "result_hanzi": "好",
        "result_pinyin": "hǎo",
        "result_meaning": "Tốt đẹp, yêu thương, khỏe",
        "mechanism_story": "Người mẹ (女) ôm em bé (子) trong vòng tay — hình ảnh tốt đẹp nhất thế gian!",
        "audience": "parent",
    },
    {
        "id": "rad_ming",
        "left_radical_id": "ri",
        "left_radical": "日",
        "left_label": "Mặt trời",
        "right_radical_id": "yue",
        "right_radical": "月",
        "right_label": "Mặt trăng",
        "answer_key": "B",
        "options": [
            {"key": "A", "hanzi": "炎", "pinyin": "yán", "meaning": "Nóng rực"},
            {"key": "B", "hanzi": "明", "pinyin": "míng", "meaning": "Sáng rực · Thông minh"},
            {"key": "C", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "D", "hanzi": "林", "pinyin": "lín", "meaning": "Rừng cây"},
        ],
        "result_hanzi": "明",
        "result_pinyin": "míng",
        "result_meaning": "Sáng rực, thông minh",
        "mechanism_story": "Mặt trời (日) và mặt trăng (月) cùng tỏa sáng khiến bầu trời sáng rực rỡ.",
        "audience": "both",
    },
    {
        "id": "rad_xiu",
        "left_radical_id": "ren",
        "left_radical": "亻",
        "left_label": "Người",
        "right_radical_id": "mu_wood",
        "right_radical": "木",
        "right_label": "Cái cây",
        "answer_key": "C",
        "options": [
            {"key": "A", "hanzi": "信", "pinyin": "xìn", "meaning": "Tin tưởng"},
            {"key": "B", "hanzi": "从", "pinyin": "cóng", "meaning": "Đi theo"},
            {"key": "C", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "D", "hanzi": "男", "pinyin": "nán", "meaning": "Nam giới"},
        ],
        "result_hanzi": "休",
        "result_pinyin": "xiū",
        "result_meaning": "Nghỉ ngơi",
        "mechanism_story": "Người đi đường (亻) dừng lại tựa lưng bên gốc cây mát (木) để nghỉ ngơi.",
        "audience": "both",
    },
    {
        "id": "rad_an",
        "left_radical_id": "mian",
        "left_radical": "宀",
        "left_label": "Mái nhà",
        "right_radical_id": "nv",
        "right_radical": "女",
        "right_label": "Người mẹ",
        "answer_key": "A",
        "options": [
            {"key": "A", "hanzi": "安", "pinyin": "ān", "meaning": "Bình an · Yên ổn"},
            {"key": "B", "hanzi": "字", "pinyin": "zì", "meaning": "Chữ viết"},
            {"key": "C", "hanzi": "好", "pinyin": "hǎo", "meaning": "Tốt đẹp"},
            {"key": "D", "hanzi": "问", "pinyin": "wèn", "meaning": "Hỏi thăm"},
        ],
        "result_hanzi": "安",
        "result_pinyin": "ān",
        "result_meaning": "Bình an, yên ổn",
        "mechanism_story": "Có mẹ (女) chăm lo dưới mái nhà ấm áp (宀), cả nhà luôn thấy bình an.",
        "audience": "parent",
    },
    {
        "id": "rad_lei",
        "left_radical_id": "shui",
        "left_radical": "氵",
        "left_label": "Nước",
        "right_radical_id": "mu_eye",
        "right_radical": "目",
        "right_label": "Con mắt",
        "answer_key": "D",
        "options": [
            {"key": "A", "hanzi": "明", "pinyin": "míng", "meaning": "Sáng rực"},
            {"key": "B", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "C", "hanzi": "林", "pinyin": "lín", "meaning": "Rừng cây"},
            {"key": "D", "hanzi": "泪", "pinyin": "lèi", "meaning": "Nước mắt"},
        ],
        "result_hanzi": "泪",
        "result_pinyin": "lèi",
        "result_meaning": "Nước mắt",
        "mechanism_story": "Giọt nước (氵) lăn dài từ khóe mắt (目) chính là nước mắt!",
        "audience": "both",
    },
    {
        "id": "rad_wen",
        "left_radical_id": "men",
        "left_radical": "门",
        "left_label": "Cánh cửa",
        "right_radical_id": "kou",
        "right_radical": "口",
        "right_label": "Cái miệng",
        "answer_key": "D",
        "options": [
            {"key": "A", "hanzi": "泪", "pinyin": "lèi", "meaning": "Nước mắt"},
            {"key": "B", "hanzi": "明", "pinyin": "míng", "meaning": "Sáng sủa"},
            {"key": "C", "hanzi": "信", "pinyin": "xìn", "meaning": "Tin tưởng"},
            {"key": "D", "hanzi": "问", "pinyin": "wèn", "meaning": "Hỏi thăm · Hỏi giá"},
        ],
        "result_hanzi": "问",
        "result_pinyin": "wèn",
        "result_meaning": "Hỏi thăm, hỏi giá",
        "mechanism_story": "Ghép chiếc miệng (口) vào khung cửa (门) gọi hỏi xem ai đang ở trong nhà.",
        "audience": "adult",
    },
    {
        "id": "rad_zi",
        "left_radical_id": "mian",
        "left_radical": "宀",
        "left_label": "Mái nhà",
        "right_radical_id": "zi",
        "right_radical": "子",
        "right_label": "Em bé",
        "answer_key": "B",
        "options": [
            {"key": "A", "hanzi": "安", "pinyin": "ān", "meaning": "Bình an"},
            {"key": "B", "hanzi": "字", "pinyin": "zì", "meaning": "Chữ viết"},
            {"key": "C", "hanzi": "好", "pinyin": "hǎo", "meaning": "Tốt đẹp"},
            {"key": "D", "hanzi": "男", "pinyin": "nán", "meaning": "Nam giới"},
        ],
        "result_hanzi": "字",
        "result_pinyin": "zì",
        "result_meaning": "Chữ viết",
        "mechanism_story": "Em bé (子) ngồi học viết nắn nót dưới mái nhà (宀) tạo ra chữ viết.",
        "audience": "parent",
    },
    {
        "id": "rad_lin",
        "left_radical_id": "mu_wood",
        "left_radical": "木",
        "left_label": "Cái cây",
        "right_radical_id": "mu_wood",
        "right_radical": "木",
        "right_label": "Cái cây",
        "answer_key": "C",
        "options": [
            {"key": "A", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "B", "hanzi": "炎", "pinyin": "yán", "meaning": "Nóng rực"},
            {"key": "C", "hanzi": "林", "pinyin": "lín", "meaning": "Rừng cây"},
            {"key": "D", "hanzi": "从", "pinyin": "cóng", "meaning": "Đi theo"},
        ],
        "result_hanzi": "林",
        "result_pinyin": "lín",
        "result_meaning": "Rừng cây",
        "mechanism_story": "Hai cái cây (木 + 木) đứng cạnh nhau thành khu rừng rậm rạp!",
        "audience": "parent",
    },
    {
        "id": "rad_nan",
        "left_radical_id": "tian",
        "left_radical": "田",
        "left_label": "Ruộng đồng",
        "right_radical_id": "li",
        "right_radical": "力",
        "right_label": "Sức lực",
        "answer_key": "C",
        "options": [
            {"key": "A", "hanzi": "安", "pinyin": "ān", "meaning": "Bình an"},
            {"key": "B", "hanzi": "字", "pinyin": "zì", "meaning": "Chữ viết"},
            {"key": "C", "hanzi": "男", "pinyin": "nán", "meaning": "Con trai · Nam giới"},
            {"key": "D", "hanzi": "好", "pinyin": "hǎo", "meaning": "Tốt đẹp"},
        ],
        "result_hanzi": "男",
        "result_pinyin": "nán",
        "result_meaning": "Con trai, nam giới",
        "mechanism_story": "Người góp sức mạnh (力) cày cấy trên ruộng đồng (田) xưa là con trai.",
        "audience": "parent",
    },
    {
        "id": "rad_yan",
        "left_radical_id": "huo",
        "left_radical": "火",
        "left_label": "Ngọn lửa",
        "right_radical_id": "huo",
        "right_radical": "火",
        "right_label": "Ngọn lửa",
        "answer_key": "B",
        "options": [
            {"key": "A", "hanzi": "林", "pinyin": "lín", "meaning": "Rừng cây"},
            {"key": "B", "hanzi": "炎", "pinyin": "yán", "meaning": "Nóng rực · Rực lửa"},
            {"key": "C", "hanzi": "明", "pinyin": "míng", "meaning": "Sáng rực"},
            {"key": "D", "hanzi": "泪", "pinyin": "lèi", "meaning": "Nước mắt"},
        ],
        "result_hanzi": "炎",
        "result_pinyin": "yán",
        "result_meaning": "Nóng rực, rực lửa",
        "mechanism_story": "Hai ngọn lửa (火 + 火) cháy bùng cạnh nhau tạo nên sức nóng rực rỡ!",
        "audience": "both",
    },
    {
        "id": "rad_cong",
        "left_radical_id": "ren",
        "left_radical": "人",
        "left_label": "Người",
        "right_radical_id": "ren",
        "right_radical": "人",
        "right_label": "Người",
        "answer_key": "A",
        "options": [
            {"key": "A", "hanzi": "从", "pinyin": "cóng", "meaning": "Đi theo · Từ"},
            {"key": "B", "hanzi": "林", "pinyin": "lín", "meaning": "Rừng cây"},
            {"key": "C", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "D", "hanzi": "信", "pinyin": "xìn", "meaning": "Tin tưởng"},
        ],
        "result_hanzi": "从",
        "result_pinyin": "cóng",
        "result_meaning": "Đi theo, từ",
        "mechanism_story": "Một người (人) bước trước, một người (人) nối bước đi theo sau.",
        "audience": "both",
    },
    {
        "id": "rad_xin",
        "left_radical_id": "ren",
        "left_radical": "亻",
        "left_label": "Người",
        "right_radical_id": "yan",
        "right_radical": "言",
        "right_label": "Lời nói",
        "answer_key": "A",
        "options": [
            {"key": "A", "hanzi": "信", "pinyin": "xìn", "meaning": "Tin tưởng · Chữ Tín"},
            {"key": "B", "hanzi": "问", "pinyin": "wèn", "meaning": "Hỏi thăm"},
            {"key": "C", "hanzi": "休", "pinyin": "xiū", "meaning": "Nghỉ ngơi"},
            {"key": "D", "hanzi": "泪", "pinyin": "lèi", "meaning": "Nước mắt"},
        ],
        "result_hanzi": "信",
        "result_pinyin": "xìn",
        "result_meaning": "Tin tưởng, chữ Tín",
        "mechanism_story": "Con người (亻) giữ đúng lời nói (言) của mình tạo nên chữ Tín.",
        "audience": "adult",
    },
]


class RadicalGameEngine:
    """Thread/async-safe engine for live A/B/C/D radical quiz + heart leaderboard."""

    def __init__(self, heart_goal: int = 3000, min_user_hearts_for_reward: int = 100) -> None:
        self._lock = asyncio.Lock()
        self.active: bool = True
        self.phase: Literal["open", "revealed"] = "open"
        self.round_index: int = 0
        self.round_number: int = 1
        self.heart_goal: int = max(500, heart_goal)
        self.min_user_hearts_for_reward: int = max(1, min_user_hearts_for_reward)
        self.room_hearts: int = 0
        self.votes: dict[str, ChoiceKey] = {}
        self.vote_order: list[tuple[str, ChoiceKey]] = []
        self.user_stats: dict[str, dict[str, Any]] = {}
        self.last_heart_burst: dict[str, Any] | None = None
        self.recent_winners: list[dict[str, Any]] = []
        self._round_scored: bool = False

    @staticmethod
    def parse_choice(text: str | None) -> ChoiceKey | None:
        cleaned = normalize_input_text(text or "")
        if not cleaned:
            return None
        bare = _BARE_CHOICE_PATTERN.match(cleaned)
        if bare:
            return bare.group(1).upper()  # type: ignore[return-value]
        if len(cleaned) > 60:
            return None
        match = _CHOICE_PATTERN.search(cleaned)
        if match:
            return match.group(1).upper()  # type: ignore[return-value]
        return None

    def _ensure_user_locked(self, user: str) -> dict[str, Any]:
        entry = self.user_stats.get(user)
        if entry is None:
            entry = {
                "user": user,
                "hearts": 0,
                "correct_count": 0,
                "score": 0,
                "last_choice": None,
                "qualified_reward": False,
            }
            self.user_stats[user] = entry
        return entry

    def _refresh_qualifications_locked(self) -> None:
        unlocked = self.room_hearts >= self.heart_goal
        for entry in self.user_stats.values():
            entry["qualified_reward"] = bool(
                unlocked
                and entry["correct_count"] >= 1
                and entry["hearts"] >= self.min_user_hearts_for_reward
            )

    def _snapshot_locked(self) -> dict[str, Any]:
        puzzle = RADICAL_PUZZLES[self.round_index]
        vote_counts: dict[str, int] = {k: 0 for k in CHOICE_KEYS}
        for ch in self.votes.values():
            vote_counts[ch] = vote_counts.get(ch, 0) + 1
        total_votes = sum(vote_counts.values())
        vote_percents: dict[str, int] = {
            k: round((vote_counts[k] * 100) / total_votes) if total_votes > 0 else 0
            for k in CHOICE_KEYS
        }

        self._refresh_qualifications_locked()
        leaderboard_sorted = sorted(
            self.user_stats.values(),
            key=lambda u: (u["hearts"], u["correct_count"], u["score"], u["user"]),
            reverse=True,
        )[:5]

        progress_pct = min(
            100.0,
            round((self.room_hearts * 100.0) / max(1, self.heart_goal), 1),
        )

        # Refresh qualified_reward in recent_winners if hearts changed after reveal
        winners_view = []
        for w in self.recent_winners:
            u_stat = self.user_stats.get(w["user"])
            winners_view.append(
                {
                    "user": w["user"],
                    "hearts": u_stat["hearts"] if u_stat else w["hearts"],
                    "correct_count": u_stat["correct_count"] if u_stat else w["correct_count"],
                    "qualified_reward": bool(
                        u_stat["qualified_reward"] if u_stat else w["qualified_reward"]
                    ),
                }
            )

        return {
            "active": self.active,
            "phase": self.phase,
            "round_number": self.round_number,
            "round_index": self.round_index,
            "total_puzzles": len(RADICAL_PUZZLES),
            "puzzle": puzzle,
            "vote_counts": vote_counts,
            "vote_percents": vote_percents,
            "total_votes": total_votes,
            "room_hearts": self.room_hearts,
            "heart_goal": self.heart_goal,
            "heart_progress_pct": progress_pct,
            "min_user_hearts_for_reward": self.min_user_hearts_for_reward,
            "reward_unlocked": self.room_hearts >= self.heart_goal,
            "leaderboard": [dict(item) for item in leaderboard_sorted],
            "recent_winners": winners_view,
            "last_heart_burst": dict(self.last_heart_burst) if self.last_heart_burst else None,
        }

    async def get_snapshot(self) -> dict[str, Any]:
        async with self._lock:
            return self._snapshot_locked()

    async def on_clean_event(self, event: LiveEvent) -> bool:
        if event.safety_status != "clean":
            return False

        async with self._lock:
            if not self.active:
                return False

            if event.type == "like":
                count = max(1, event.gift_count or 1)
                self.room_hearts += count
                stat = self._ensure_user_locked(event.user)
                stat["hearts"] += count
                stat["score"] += count
                self.last_heart_burst = {
                    "id": f"hb_{uuid4().hex[:8]}",
                    "user": event.user,
                    "count": count,
                    "ts": utc_iso(),
                }
                return True

            if event.type == "comment" and self.phase == "open" and event.text:
                choice = self.parse_choice(event.text)
                if choice is None:
                    return False
                is_new_voter = event.user not in self.votes
                self.votes[event.user] = choice
                if is_new_voter:
                    self.vote_order.append((event.user, choice))
                else:
                    self.vote_order = [
                        (u, choice if u == event.user else c) for u, c in self.vote_order
                    ]
                stat = self._ensure_user_locked(event.user)
                stat["last_choice"] = choice
                return True

            return False

    async def reveal(self) -> dict[str, Any]:
        async with self._lock:
            puzzle = RADICAL_PUZZLES[self.round_index]
            answer = puzzle["answer_key"]
            self.phase = "revealed"

            if not self._round_scored:
                self._round_scored = True
                winners: list[dict[str, Any]] = []
                for user, _ in self.vote_order:
                    if self.votes.get(user) == answer:
                        stat = self._ensure_user_locked(user)
                        stat["correct_count"] += 1
                        stat["score"] += 100
                        winners.append({"user": user, "hearts": stat["hearts"], "correct_count": stat["correct_count"], "qualified_reward": False})
                self._refresh_qualifications_locked()
                for w in winners:
                    w["qualified_reward"] = self.user_stats[w["user"]]["qualified_reward"]
                self.recent_winners = winners[:8]

            return self._snapshot_locked()

    async def next_round(self) -> dict[str, Any]:
        async with self._lock:
            self.round_index = (self.round_index + 1) % len(RADICAL_PUZZLES)
            self.round_number += 1
            self.phase = "open"
            self.votes.clear()
            self.vote_order.clear()
            self.recent_winners.clear()
            self._round_scored = False
            for stat in self.user_stats.values():
                stat["last_choice"] = None
            return self._snapshot_locked()

    async def set_goal(
        self, heart_goal: int | None = None, min_user_hearts: int | None = None
    ) -> dict[str, Any]:
        async with self._lock:
            if heart_goal is not None:
                self.heart_goal = max(500, min(50000, int(heart_goal)))
            if min_user_hearts is not None:
                self.min_user_hearts_for_reward = max(1, min(10000, int(min_user_hearts)))
            return self._snapshot_locked()

    async def reset(self) -> dict[str, Any]:
        async with self._lock:
            self.phase = "open"
            self.round_index = 0
            self.round_number = 1
            self.room_hearts = 0
            self.votes.clear()
            self.vote_order.clear()
            self.user_stats.clear()
            self.last_heart_burst = None
            self.recent_winners.clear()
            self._round_scored = False
            return self._snapshot_locked()
