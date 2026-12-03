import { useEffect, useState } from "react";
import { LeadDrawer } from "./components/LeadDrawer";
import { LiveStage9x16 } from "./components/LiveStage9x16";
import { OperatorConsole } from "./components/OperatorConsole";
import { RadicalGameStage } from "./components/RadicalGameStage";
import { useGameSession } from "./hooks/useGameSession";
import { useLiveSession } from "./hooks/useLiveSession";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return true;
    }
    return window.matchMedia("(min-width: 1024px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

function readInitialUrlFlags(): { initialView: "teach" | "game"; obsMode: boolean } {
  if (typeof window === "undefined") {
    return { initialView: "teach", obsMode: false };
  }
  const params = new URLSearchParams(window.location.search);
  const obsMode = params.get("obs") === "1" || params.get("obs") === "true";
  const initialView = params.get("mode") === "game" || obsMode ? "game" : "teach";
  return { initialView, obsMode };
}

export function App() {
  const [{ initialView, obsMode }] = useState(readInitialUrlFlags);
  const [stageView, setStageView] = useState<"teach" | "game">(initialView);

  const {
    config,
    metrics,
    moderationQueue,
    recentEvents,
    aiReplies,
    activeCard,
    health,
    wsConnected,
    muted,
    mouthLevel,
    isSpeaking,
    pendingModIds,
    updateMode,
    simulateEvent,
    decideModeration,
    submitLeadPreview,
    toggleMute,
  } = useLiveSession();

  const { gameState, floatingHearts, triggerGameAction } = useGameSession(
    stageView === "game" || obsMode
  );

  const [leadDrawerOpen, setLeadDrawerOpen] = useState(false);
  const [mobileOperatorOpen, setMobileOperatorOpen] = useState(false);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!obsMode || typeof document === "undefined") {
      return;
    }
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, [obsMode]);

  if (obsMode) {
    return (
      <div className="min-h-[100dvh] w-full bg-transparent flex items-center justify-center p-0 m-0">
        <RadicalGameStage
          gameState={gameState}
          floatingHearts={floatingHearts}
          recentEvents={recentEvents}
          obsMode={true}
        />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-ktn-paper text-ktn-ink flex flex-col lg:flex-row items-center justify-center gap-4 lg:gap-6 p-1 sm:p-2 lg:px-6 lg:py-4 max-w-[1340px] mx-auto">
      {stageView === "game" ? (
        <RadicalGameStage
          gameState={gameState}
          floatingHearts={floatingHearts}
          recentEvents={recentEvents}
          obsMode={false}
          onOpenLeadDrawer={() => setLeadDrawerOpen(true)}
          onOpenOperator={() => setMobileOperatorOpen(true)}
        />
      ) : (
        <LiveStage9x16
          config={config}
          metrics={metrics}
          recentEvents={recentEvents}
          aiReplies={aiReplies}
          activeCard={activeCard}
          muted={muted}
          mouthLevel={mouthLevel}
          isSpeaking={isSpeaking}
          onLike={() => void simulateEvent({ type: "like", user: "Khách xem live" })}
          onGift={() =>
            void simulateEvent({
              type: "gift",
              user: "Khách xem live",
              gift_name: "Hoa hồng",
              gift_count: 1,
            })
          }
          onToggleMute={toggleMute}
          onOpenLeadDrawer={() => setLeadDrawerOpen(true)}
          onOpenOperator={() => setMobileOperatorOpen(true)}
        />
      )}

      {leadDrawerOpen && (
        <LeadDrawer
          isOpen={leadDrawerOpen}
          audienceMode={config.audience_mode}
          onClose={() => setLeadDrawerOpen(false)}
          onSubmitLead={submitLeadPreview}
        />
      )}

      {(isDesktop || mobileOperatorOpen) && (
        <OperatorConsole
          mobileOpen={mobileOperatorOpen}
          onCloseMobile={() => setMobileOperatorOpen(false)}
          config={config}
          metrics={metrics}
          moderationQueue={moderationQueue}
          recentEvents={recentEvents}
          health={health}
          wsConnected={wsConnected}
          pendingModIds={pendingModIds}
          stageView={stageView}
          onChangeStageView={setStageView}
          gameState={gameState}
          onGameAction={triggerGameAction}
          onUpdateMode={updateMode}
          onSimulate={simulateEvent}
          onDecideModeration={decideModeration}
        />
      )}
    </div>
  );
}

export default App;
