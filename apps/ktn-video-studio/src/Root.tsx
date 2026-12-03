import React from 'react';
import { Composition } from 'remotion';
import './styles/theme';
import scriptsData from './data/video-scripts.json';
import audioManifestData from './data/audio-manifest.json';
import promoAudioManifest from './data/promo-audio-manifest.json';
import { KtnTutorialVideo } from './compositions/KtnTutorialVideo';
import { StudentPromoVideo } from './compositions/StudentPromoVideo';
import type { AudioVideoManifest, VideoScriptDef } from './types';

const FPS = audioManifestData.fps || 30;

export const RemotionRoot: React.FC = () => {
  const videos = scriptsData.videos as VideoScriptDef[];
  const audioVideos = audioManifestData.videos as Record<string, AudioVideoManifest>;
  const promoDesktopFrames = Math.max(
    150,
    (promoAudioManifest as any).variants?.desktop?.totalFrames || promoAudioManifest.totalFrames || 1693
  );
  const promoMobileFrames = Math.max(
    150,
    (promoAudioManifest as any).variants?.mobile?.totalFrames || promoAudioManifest.totalFrames || 1693
  );

  return (
    <>
      {videos.map((v) => {
        const audio = audioVideos[v.id];
        const durationInFrames = Math.max(90, audio?.totalFrames || 900);
        return (
          <Composition
            key={v.compositionId}
            id={v.compositionId}
            component={KtnTutorialVideo as unknown as React.ComponentType<Record<string, unknown>>}
            durationInFrames={durationInFrames}
            fps={FPS}
            width={1920}
            height={1080}
            defaultProps={{ videoId: v.id }}
          />
        );
      })}

      <Composition
        id="KtnStudentIntroDesktop"
        component={StudentPromoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={promoDesktopFrames}
        fps={promoAudioManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ variant: 'desktop' }}
      />

      <Composition
        id="KtnStudentIntroMobile"
        component={StudentPromoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={promoMobileFrames}
        fps={promoAudioManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ variant: 'mobile' }}
      />
    </>
  );
};
