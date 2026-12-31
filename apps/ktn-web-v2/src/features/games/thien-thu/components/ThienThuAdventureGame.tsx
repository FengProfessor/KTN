import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { recordSoloArenaSession, startSoloArenaSession } from '../../arena/arenaClient';
import type { DifficultyTier } from '../../arena/types';
import { ThienThuAudio } from '../core/ThienThuAudio';
import { getPilotStageById, THIEN_THU_PILOT_STAGES } from '../data/thienThuStageData';
import { ThienThuSceneController } from '../three/ThienThuSceneController';
import type { EngineStateSnapshot, StageSpec } from '../types/thienThu.types';
import { ScrollStoryIntro } from './ScrollStoryIntro';
import { StageSummaryAndParentModal } from './StageSummaryAndParentModal';
import { ThienThuArtifactMuseum } from './ThienThuArtifactMuseum';
import { ThienThuHud } from './ThienThuHud';

interface ThienThuAdventureGameProps {
  levelId?: string;
  difficultyTier?: DifficultyTier;
  onBack: () => void;
  onArenaComplete?: () => void;
}

export const ThienThuAdventureGame: React.FC<ThienThuAdventureGameProps> = ({
  levelId = 'hsk1',
  difficultyTier = 2,
  onBack,
  onArenaComplete,
}) => {
  const user = useAuthStore((s) => s.user);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ThienThuSceneController | null>(null);
  const reportedVictoryStageRef = useRef<string | null>(null);
  const arenaSessionIdRef = useRef<string | null>(null);
  const arenaRunKeyRef = useRef<string | null>(null);
  const arenaSessionTokenRef = useRef(0);
  const startTimeRef = useRef<number>(Date.now());

  const [stageId, setStageId] = useState<StageSpec['id']>('stage_1_1');
  const [snapshot, setSnapshot] = useState<EngineStateSnapshot | null>(null);
  const [isMuted, setIsMuted] = useState(() => ThienThuAudio.isMuted());
  const [museumOpen, setMuseumOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const activeStage = getPilotStageById(stageId);
  const stageIdx = THIEN_THU_PILOT_STAGES.findIndex((s) => s.id === stageId);
  const hasNextStage = stageIdx >= 0 && stageIdx < THIEN_THU_PILOT_STAGES.length - 1;

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const search = typeof window !== 'undefined' ? window.location.search : '';
    const preserveDrawing = search.includes('e2e=1') || search.includes('audit=1');

    let controller: ThienThuSceneController | null = null;
    try {
      controller = new ThienThuSceneController(
        host,
        'stage_1_1',
        {
          onSnapshot: (snap) => setSnapshot(snap),
          onStageSelectRequested: (nextId) => setStageId(nextId),
        },
        preserveDrawing
      );
      controllerRef.current = controller;
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'Thiết bị chưa bật tăng tốc đồ họa 3D.'
      );
    }

    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Khởi tạo phiên Arena khi màn chơi bắt đầu (ra khỏi scroll-intro)
  useEffect(() => {
    if (!snapshot || snapshot.phase === 'scroll-intro' || snapshot.phase === 'victory') return;
    const runKey = `${snapshot.stageId}:${snapshot.cycleCount}`;
    if (arenaRunKeyRef.current === runKey) return;
    arenaRunKeyRef.current = runKey;
    startTimeRef.current = Date.now();
    arenaSessionIdRef.current = null;
    const token = ++arenaSessionTokenRef.current;
    const effectiveDifficulty = snapshot.prestigeNoPinyin
      ? (Math.max(difficultyTier, 4) as DifficultyTier)
      : difficultyTier;
    startSoloArenaSession({
      mode: 'thien-thu',
      difficulty: effectiveDifficulty,
      levelId,
    }).then((sid) => {
      if (arenaSessionTokenRef.current === token) {
        arenaSessionIdRef.current = sid;
      }
    }).catch(() => null);
  }, [snapshot, difficultyTier, levelId]);

  // Ghi nhận điểm Arena công bằng khi hoàn thành ải (cổng >=50% chính xác)
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'victory') return;
    const victoryKey = `${snapshot.stageId}:${snapshot.cycleCount}`;
    if (reportedVictoryStageRef.current === victoryKey) return;
    reportedVictoryStageRef.current = victoryKey;

    if (snapshot.accuracy >= 50) {
      const elapsedMs = Math.max(1000, Date.now() - startTimeRef.current);
      recordSoloArenaSession({
        mode: 'thien-thu',
        difficulty: snapshot.prestigeNoPinyin ? Math.max(difficultyTier, 4) as DifficultyTier : difficultyTier,
        levelId,
        rawScore: snapshot.score,
        accuracy: snapshot.accuracy,
        bestCombo: snapshot.forgedHistory.length,
        durationMs: elapsedMs,
        sessionId: arenaSessionIdRef.current,
        user: {
          email: user?.email,
          name: user?.name,
          classCode: user?.classCode ?? undefined,
        },
      })
        .then(() => onArenaComplete?.())
        .catch(() => null);
    }
  }, [snapshot, difficultyTier, levelId, user?.email, user?.name, user?.classCode, onArenaComplete]);

  const handleSwitchStage = (nextId: StageSpec['id']) => {
    reportedVictoryStageRef.current = null;
    arenaRunKeyRef.current = null;
    arenaSessionIdRef.current = null;
    startTimeRef.current = Date.now();
    setStageId(nextId);
    controllerRef.current?.loadStage(nextId);
  };

  if (webglError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950 p-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-amber-400/50 bg-slate-900 p-6 text-center shadow-2xl">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h2 className="mt-3 font-display text-lg font-black">
            Chưa mở được cảnh 3D trên trình duyệt này
          </h2>
          <p className="mt-1.5 text-xs text-slate-300">{webglError}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại sảnh trò chơi</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="thien-thu-3d-stage"
      className="fixed inset-0 z-40 overflow-hidden bg-[#0B2A30] select-none"
    >
      {/* Vùng dựng cảnh Three.js toàn màn hình (Hậu kỳ Tilt-Shift GPU chạy bên trong WebGL) */}
      <div ref={canvasHostRef} className="h-full w-full" />

      {/* HUD 1 ngón cái tối giản 0% thuật ngữ */}
      {snapshot && (
        <ThienThuHud
          stage={activeStage}
          snapshot={snapshot}
          isMuted={isMuted}
          onToggleMute={() => {
            const next = ThienThuAudio.toggleMute();
            setIsMuted(next);
          }}
          onExit={() => {
            ThienThuAudio.stopSpeech();
            onBack();
          }}
          onSwitchStage={handleSwitchStage}
          onTogglePrestige={() =>
            controllerRef.current?.setPrestigeNoPinyin(!snapshot.prestigeNoPinyin)
          }
          onSwapCargo={(a, b) => controllerRef.current?.swapCargo(a, b)}
          onPrimaryAction={() => controllerRef.current?.triggerPrimaryAction()}
          onJoystickMove={(dx, dz) => controllerRef.current?.setJoystick(dx, dz)}
          onRetryLotus={() => controllerRef.current?.activateRetryLotus()}
          onOpenMuseum={() => {
            controllerRef.current?.setPaused(true);
            setMuseumOpen(true);
          }}
        />
      )}

      {/* Bảo Tàng Cổ Vật 3D mở nhanh từ trong ải */}
      {museumOpen && (
        <ThienThuArtifactMuseum
          onBack={() => {
            setMuseumOpen(false);
            controllerRef.current?.setPaused(false);
          }}
        />
      )}

      {/* Tranh cuộn mở màn */}
      {snapshot && snapshot.phase === 'scroll-intro' && (
        <ScrollStoryIntro
          key={activeStage.id}
          stage={activeStage}
          onStart={() => controllerRef.current?.startFromScrollIntro()}
        />
      )}

      {/* Màn Vinh Danh Bia Đá & Góc Phụ Huynh */}
      {snapshot && snapshot.phase === 'victory' && (
        <StageSummaryAndParentModal
          stage={activeStage}
          snapshot={snapshot}
          studentName={user?.name || 'Tiểu Thư Đồng'}
          hasNextStage={hasNextStage}
          onNextStage={() => {
            if (hasNextStage) {
              handleSwitchStage(THIEN_THU_PILOT_STAGES[stageIdx + 1].id);
            }
          }}
          onReplay={() => {
            reportedVictoryStageRef.current = null;
            arenaRunKeyRef.current = null;
            arenaSessionIdRef.current = null;
            startTimeRef.current = Date.now();
            controllerRef.current?.loadStage(activeStage.id, Date.now(), true);
          }}
          onExit={() => {
            ThienThuAudio.stopSpeech();
            onBack();
          }}
        />
      )}
    </div>
  );
};

export default ThienThuAdventureGame;
