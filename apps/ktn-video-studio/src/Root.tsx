import React from 'react';
import { Composition } from 'remotion';
import './styles/theme';
import scriptsData from './data/video-scripts.json';
import audioManifestData from './data/audio-manifest.json';
import promoAudioManifest from './data/promo-audio-manifest.json';
import homepageDemoAudioManifest from './data/homepage-demo-audio-manifest.json';
import promoAudioEnManifest from './data/promo-audio-en-manifest.json';
import homepageDemoAudioEnManifest from './data/homepage-demo-audio-en-manifest.json';
import { KtnTutorialVideo } from './compositions/KtnTutorialVideo';
import { StudentPromoVideo } from './compositions/StudentPromoVideo';
import { HomepageDemoVideo } from './compositions/HomepageDemoVideo';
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
  const promoEnDesktopFrames = Math.max(
    150,
    (promoAudioEnManifest as any).variants?.desktop?.totalFrames || promoAudioEnManifest.totalFrames || 2885
  );
  const promoEnMobileFrames = Math.max(
    150,
    (promoAudioEnManifest as any).variants?.mobile?.totalFrames || promoAudioEnManifest.totalFrames || 2991
  );
  const webFrames = Math.max(150, homepageDemoAudioManifest.tracks?.web?.totalFrames || 3000);
  const zoomFrames = Math.max(150, homepageDemoAudioManifest.tracks?.zoom?.totalFrames || 3600);
  const webEnFrames = Math.max(150, homepageDemoAudioEnManifest.tracks?.web?.totalFrames || 4223);
  const zoomEnFrames = Math.max(150, homepageDemoAudioEnManifest.tracks?.zoom?.totalFrames || 4981);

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

      <Composition
        id="KtnDemoKhoaWebDesktop"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={webFrames}
        fps={homepageDemoAudioManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ track: 'web', variant: 'desktop' }}
      />

      <Composition
        id="KtnDemoKhoaWebMobile"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={webFrames}
        fps={homepageDemoAudioManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ track: 'web', variant: 'mobile' }}
      />

      <Composition
        id="KtnDemoLopZoomDesktop"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={zoomFrames}
        fps={homepageDemoAudioManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ track: 'zoom', variant: 'desktop' }}
      />

      <Composition
        id="KtnDemoLopZoomMobile"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={zoomFrames}
        fps={homepageDemoAudioManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ track: 'zoom', variant: 'mobile' }}
      />

      <Composition
        id="KtnStudentIntroDesktopEn"
        component={StudentPromoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={promoEnDesktopFrames}
        fps={promoAudioEnManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ variant: 'desktop', lang: 'en' }}
      />

      <Composition
        id="KtnStudentIntroMobileEn"
        component={StudentPromoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={promoEnMobileFrames}
        fps={promoAudioEnManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ variant: 'mobile', lang: 'en' }}
      />

      <Composition
        id="KtnDemoKhoaWebDesktopEn"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={webEnFrames}
        fps={homepageDemoAudioEnManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ track: 'web', variant: 'desktop', lang: 'en' }}
      />

      <Composition
        id="KtnDemoKhoaWebMobileEn"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={webEnFrames}
        fps={homepageDemoAudioEnManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ track: 'web', variant: 'mobile', lang: 'en' }}
      />

      <Composition
        id="KtnDemoLopZoomDesktopEn"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={zoomEnFrames}
        fps={homepageDemoAudioEnManifest.fps || 30}
        width={1920}
        height={1080}
        defaultProps={{ track: 'zoom', variant: 'desktop', lang: 'en' }}
      />

      <Composition
        id="KtnDemoLopZoomMobileEn"
        component={HomepageDemoVideo as unknown as React.ComponentType<Record<string, unknown>>}
        durationInFrames={zoomEnFrames}
        fps={homepageDemoAudioEnManifest.fps || 30}
        width={1080}
        height={1920}
        defaultProps={{ track: 'zoom', variant: 'mobile', lang: 'en' }}
      />
    </>
  );
};
