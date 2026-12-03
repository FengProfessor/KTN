import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import scriptsData from '../data/video-scripts.json';
import capturesData from '../data/captures.json';
import audioManifestData from '../data/audio-manifest.json';
import { FrameChrome } from '../components/FrameChrome';
import { TitleCard } from '../components/TitleCard';
import { BrowserStage } from '../components/BrowserStage';
import { PushDevicesScene } from '../components/PushDevicesScene';
import { WorkflowScene } from '../components/WorkflowScene';
import { PricingMatrixScene } from '../components/PricingMatrixScene';
import { ScenarioDialogueScene } from '../components/ScenarioDialogueScene';
import { OutroCard } from '../components/OutroCard';
import type {
  AudioVideoManifest,
  BrandConfig,
  CapturedScreen,
  VideoScene,
  VideoScriptDef,
} from '../types';

export interface KtnTutorialVideoProps {
  videoId: string;
}

export const KtnTutorialVideo: React.FC<KtnTutorialVideoProps> = ({ videoId }) => {
  const globalFrame = useCurrentFrame();
  const brand = scriptsData.brand as BrandConfig;
  const video = (scriptsData.videos as VideoScriptDef[]).find((v) => v.id === videoId);
  const audioVideo = (audioManifestData.videos as Record<string, AudioVideoManifest>)[videoId];
  const captures = capturesData.screens as Record<string, CapturedScreen>;

  if (!video || !audioVideo) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: '#18181B',
          color: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 32,
        }}
      >
        Missing script or audio manifest for videoId: {videoId}
      </AbsoluteFill>
    );
  }

  const renderSceneContent = (scene: VideoScene, sceneIdx: number) => {
    const sceneManifest = audioVideo.scenes[sceneIdx];
    switch (scene.kind) {
      case 'title':
        return <TitleCard video={video} scene={scene} brand={brand} />;
      case 'browser_demo':
        return (
          <BrowserStage
            scene={scene}
            sceneManifest={sceneManifest}
            capture={scene.screenKey ? captures[scene.screenKey] : undefined}
          />
        );
      case 'push_devices':
        return (
          <PushDevicesScene
            scene={scene}
            sceneManifest={sceneManifest}
            mobileCapture={scene.screenKey ? captures[scene.screenKey] : undefined}
          />
        );
      case 'workflow':
        return <WorkflowScene scene={scene} sceneManifest={sceneManifest} />;
      case 'pricing_matrix':
        return <PricingMatrixScene scene={scene} />;
      case 'scenario':
        return <ScenarioDialogueScene scene={scene} sceneManifest={sceneManifest} />;
      case 'outro':
        return <OutroCard scene={scene} brand={brand} />;
      default:
        return null;
    }
  };

  return (
    <AbsoluteFill>
      {video.scenes.map((scene, idx) => {
        const sceneManifest = audioVideo.scenes[idx];
        if (!sceneManifest) return null;
        return (
          <Sequence
            key={scene.id}
            from={sceneManifest.startFrame}
            durationInFrames={sceneManifest.durationFrames}
            name={scene.chapter}
          >
            <FrameChrome
              videoTitle={video.title}
              chapter={scene.chapter}
              sceneIndex={idx}
              totalScenes={video.scenes.length}
              globalFrame={globalFrame}
              totalVideoFrames={audioVideo.totalFrames}
              sceneManifest={sceneManifest}
              showSpeakerBadge={scene.kind === 'scenario'}
            >
              {renderSceneContent(scene, idx)}
            </FrameChrome>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
