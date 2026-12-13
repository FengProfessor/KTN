import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { KTN_COLORS, KTN_FONTS } from '../../styles/theme';

const FingerPointer: React.FC<{ x: number; y: number; clicking?: boolean; visible?: boolean }> = ({
  x,
  y,
  clicking = false,
  visible = true,
}) => {
  if (!visible) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: `translate(-12px, -6px) scale(${clicking ? 0.86 : 1})`,
        pointerEvents: 'none',
        zIndex: 60,
        filter: 'drop-shadow(0 5px 10px rgba(0,0,0,0.34))',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: -10,
          top: -10,
          width: 44,
          height: 44,
          borderRadius: 999,
          background: clicking
            ? 'radial-gradient(circle, rgba(245,158,11,0.75) 0%, rgba(153,27,27,0.35) 55%, transparent 72%)'
            : 'radial-gradient(circle, rgba(245,158,11,0.52) 0%, transparent 72%)',
        }}
      />
      <svg width="36" height="36" viewBox="0 0 28 28" fill="none">
        <path
          d="M11 3.5C11 2.4 11.9 1.5 13 1.5C14.1 1.5 15 2.4 15 3.5V12.2L16.4 11.4C17.2 10.9 18.2 11.1 18.8 11.7L20.3 13.1C21.2 14 21.6 15.2 21.4 16.5L20.7 21.4C20.4 23.5 18.6 25 16.5 25H11.5C9.6 25 7.9 23.8 7.3 22L5.5 16.6C5.1 15.5 5.8 14.3 6.9 14C7.9 13.8 8.9 14.3 9.3 15.2L10.3 17.3H11V3.5Z"
          fill="#FFFFFF"
          stroke="#991B1B"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

/** Desktop Download & Installer Progress card shown right inside browser stage */
export const DesktopDownloadProgressCard: React.FC<{ durationFrames: number; lang?: 'vi' | 'en' }> = ({
  durationFrames,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Pop download pill around t=2.6s (frame 78) after real modal button click
  const dlStart = Math.min(82, Math.floor(durationFrames * 0.42));
  if (frame < dlStart) return null;

  const dlEnter = spring({
    frame: frame - dlStart,
    fps,
    config: { damping: 16, stiffness: 200 },
  });
  const dlPct = Math.min(100, Math.round(interpolate(frame, [dlStart + 4, dlStart + 32], [12, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })));

  const installStart = dlStart + 36;
  const showSetupCard = frame >= installStart;
  const setupEnter = spring({
    frame: Math.max(0, frame - installStart),
    fps,
    config: { damping: 15, stiffness: 185 },
  });
  const installPct = Math.min(100, Math.round(interpolate(frame, [installStart + 6, Math.max(installStart + 46, durationFrames - 24)], [8, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })));
  const isReady = installPct >= 100;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30 }}>
      {/* Top-Right Browser Download Toast */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 18,
          width: 332,
          borderRadius: 16,
          backgroundColor: '#FFFFFF',
          border: '2px solid #E5E7EB',
          boxShadow: '0 16px 36px rgba(24,24,27,0.18)',
          padding: '12px 14px',
          fontFamily: KTN_FONTS.sans,
          opacity: dlEnter,
          transform: `translateY(${interpolate(dlEnter, [0, 1], [-18, 0])}px)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Img
            src={staticFile('brand/ktn-app-icon.png')}
            style={{ width: 34, height: 34, borderRadius: 9, border: '1px solid #E5E7EB' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: KTN_COLORS.ink }}>
              {isEn ? 'Little Confucius Installer' : 'Bộ cài đặt Khổng Tử Nhí'}
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: dlPct >= 100 ? '#047857' : '#B45309' }}>
              {dlPct >= 100
                ? (isEn ? 'Downloaded · Opening setup' : 'Tải xong · Đang mở cài đặt')
                : (isEn ? `Downloading... ${dlPct}%` : `Đang tải về... ${dlPct}%`)}
            </div>
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: dlPct >= 100 ? '#ECFDF5' : '#FEF3C7',
              color: dlPct >= 100 ? '#065F46' : '#92400E',
            }}
          >
            {dlPct >= 100 ? (isEn ? 'Done' : 'Xong') : `${dlPct}%`}
          </span>
        </div>
        <div
          style={{
            marginTop: 9,
            height: 6,
            borderRadius: 999,
            backgroundColor: '#F3F4F6',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${dlPct}%`,
              borderRadius: 999,
              background: dlPct >= 100 ? '#10B981' : 'linear-gradient(90deg, #991B1B, #F59E0B)',
            }}
          />
        </div>
      </div>

      {/* Clean Installer Waiting & Done Card at Bottom-Right */}
      {showSetupCard && (
        <div
          style={{
            position: 'absolute',
            bottom: 22,
            right: 22,
            width: 390,
            borderRadius: 20,
            backgroundColor: '#FFFDF9',
            border: `2.5px solid ${isReady ? '#34D399' : '#F59E0B'}`,
            boxShadow: '0 22px 50px rgba(24,24,27,0.22)',
            padding: '16px 18px',
            fontFamily: KTN_FONTS.sans,
            opacity: setupEnter,
            transform: `scale(${interpolate(setupEnter, [0, 1], [0.92, 1])}) translateY(${interpolate(setupEnter, [0, 1], [18, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Img
              src={staticFile('brand/ktn-app-icon.png')}
              style={{
                width: 48,
                height: 48,
                borderRadius: 13,
                boxShadow: '0 6px 14px rgba(153,27,27,0.18)',
              }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: KTN_COLORS.ink }}>
                {isReady
                  ? (isEn ? 'Little Confucius Ready!' : 'Đã cài xong Khổng Tử Nhí!')
                  : (isEn ? 'Installing on your computer...' : 'Đang cài đặt vào máy tính...')}
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: KTN_COLORS.inkSoft, marginTop: 2 }}>
                {isReady
                  ? (isEn ? 'Runs quietly for daily class alerts' : 'Tự chạy nền nhắc lịch học mỗi ngày')
                  : (isEn ? 'Pinning shortcut to your desktop' : 'Chờ một lát để ghim sẵn ngoài màn hình')}
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: 12,
              height: 9,
              borderRadius: 999,
              backgroundColor: '#EFECE6',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${installPct}%`,
                borderRadius: 999,
                background: isReady
                  ? 'linear-gradient(90deg, #059669, #10B981)'
                  : 'linear-gradient(90deg, #991B1B, #D97706)',
              }}
            />
          </div>

          <div
            style={{
              marginTop: 8,
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              fontWeight: 700,
              color: isReady ? '#065F46' : KTN_COLORS.muted,
            }}
          >
            <span>{isReady ? (isEn ? '✓ Ready to use' : '✓ Sẵn sàng sử dụng') : (isEn ? 'Setting up...' : 'Đang thiết lập...')}</span>
            <span>{installPct}%</span>
          </div>
        </div>
      )}
    </div>
  );
};

/** Desktop Notification Permission Allow prompt + sample push banner */
export const DesktopNotifPromptCard: React.FC<{ durationFrames: number; lang?: 'vi' | 'en' }> = ({
  durationFrames,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const promptStart = 58;
  const grantFrame = 102;
  const endFade = durationFrames - 82;
  if (frame < promptStart || frame >= endFade) return null;

  const enter = spring({
    frame: frame - promptStart,
    fps,
    config: { damping: 15, stiffness: 200 },
  });
  const isGranted = frame >= grantFrame;
  const clickingAllow = frame >= grantFrame - 6 && frame <= grantFrame + 3;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30, fontFamily: KTN_FONTS.sans }}>
      {!isGranted ? (
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: 22,
            width: 356,
            borderRadius: 16,
            backgroundColor: '#FFFFFF',
            border: '2px solid #F59E0B',
            boxShadow: '0 20px 44px rgba(24,24,27,0.22)',
            padding: '15px 16px',
            opacity: enter,
            transform: `translateY(${interpolate(enter, [0, 1], [-14, 0])}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Img
              src={staticFile('brand/ktn-app-icon.png')}
              style={{ width: 32, height: 32, borderRadius: 8 }}
            />
            <div style={{ fontSize: 14, fontWeight: 800, color: KTN_COLORS.ink }}>
              {isEn ? 'Little Confucius wants to send notifications' : 'Khổng Tử Nhí muốn gửi thông báo'}
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: KTN_COLORS.muted, marginTop: 6 }}>
            {isEn
              ? 'Get class reminders, new homework alerts & teacher feedback.'
              : 'Nhắc trước giờ học, báo bài tập mới và lời khen từ cô giáo.'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: 9,
                border: '1px solid #D1D5DB',
                fontSize: 12,
                fontWeight: 700,
                color: '#4B5563',
              }}
            >
              {isEn ? 'Block' : 'Chặn'}
            </span>
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 9,
                backgroundColor: '#991B1B',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 800,
                boxShadow: '0 0 0 3px rgba(245,158,11,0.55)',
              }}
            >
              {isEn ? 'Allow' : 'Cho phép'}
            </span>
          </div>
          <FingerPointer x={300} y={96} clicking={clickingAllow} visible={frame >= grantFrame - 20} />
        </div>
      ) : (
        <div
          style={{
            position: 'absolute',
            top: 20,
            right: 22,
            width: 390,
            borderRadius: 18,
            backgroundColor: '#18181B',
            border: '2px solid #F59E0B',
            boxShadow: '0 22px 48px rgba(0,0,0,0.32)',
            padding: '13px 16px',
            color: '#FFFFFF',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Img
                src={staticFile('brand/ktn-app-icon.png')}
                style={{ width: 22, height: 22, borderRadius: 6 }}
              />
              <span style={{ fontSize: 12, fontWeight: 800, color: '#FDE047' }}>
                {isEn ? 'ALERTS ON · LITTLE CONFUCIUS' : 'ĐÃ BẬT THÔNG BÁO · KHỔNG TỬ NHÍ'}
              </span>
            </div>
            <span style={{ fontSize: 11, color: '#A1A1AA' }}>{isEn ? 'Now' : 'Bây giờ'}</span>
          </div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {isEn ? 'Class YCT2-04 starts soon (19:30)' : 'Sắp đến giờ học lớp YCT2-04 (19:30)'}
          </div>
          <div style={{ fontSize: 12.5, color: '#D4D4D8', marginTop: 2 }}>
            {isEn
              ? 'Ms. My Linh is ready in class — click to join now!'
              : 'Cô Mỹ Linh đã sẵn sàng trong phòng học — bấm để vào ngay!'}
          </div>
        </div>
      )}
    </div>
  );
};

/** Dual Split-Screen Mobile Simulator: Left Android Chrome | Right iPhone Safari */
export const MobileSplitInstallStage: React.FC<{ durationFrames: number; lang?: 'vi' | 'en' }> = ({
  durationFrames,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';
  const mobileHomeShot = isEn ? 'promo-clips-en/mobile/install_mobile_home.png' : 'promo-clips/mobile/install_mobile_home.png';

  const stageEnter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 170 },
  });

  // 3 synchronized phases over ~10-12s split screen
  const p = frame / Math.max(1, durationFrames);
  const inMenuPhase = p >= 0.28 && p < 0.68;
  const inHomePhase = p >= 0.68;

  // Sheet / dropdown entrance
  const menuSpring = spring({
    frame: Math.max(0, frame - Math.round(durationFrames * 0.28)),
    fps,
    config: { damping: 16, stiffness: 200 },
  });
  const confirmSpring = spring({
    frame: Math.max(0, frame - Math.round(durationFrames * 0.48)),
    fps,
    config: { damping: 16, stiffness: 200 },
  });
  const homeSpring = spring({
    frame: Math.max(0, frame - Math.round(durationFrames * 0.68)),
    fps,
    config: { damping: 13, stiffness: 190 },
  });

  // Left Android pointer path: taps ⋮ (396, 56) -> "Cài đặt ứng dụng" (260, 200) -> "Cài đặt" (320, 528) -> Home Icon (112, 230)
  const aPtrX = inHomePhase
    ? interpolate(p, [0.68, 0.86], [230, 114], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : p >= 0.48
      ? interpolate(p, [0.48, 0.60], [260, 326], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : inMenuPhase
        ? interpolate(p, [0.28, 0.42], [404, 275], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(p, [0.05, 0.22], [230, 404], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const aPtrY = inHomePhase
    ? interpolate(p, [0.68, 0.86], [520, 232], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : p >= 0.48
      ? interpolate(p, [0.48, 0.60], [222, 540], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : inMenuPhase
        ? interpolate(p, [0.28, 0.42], [58, 222], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(p, [0.05, 0.22], [400, 58], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Right iPhone pointer path: taps Chia sẻ ↑ (224, 886) -> "Thêm vào Màn hình chính" (224, 676) -> "Thêm" (384, 344) -> Home Icon (114, 232)
  const iPtrX = inHomePhase
    ? interpolate(p, [0.68, 0.86], [230, 114], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : p >= 0.48
      ? interpolate(p, [0.48, 0.60], [224, 384], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : inMenuPhase
        ? interpolate(p, [0.28, 0.42], [224, 224], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(p, [0.05, 0.22], [230, 224], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const iPtrY = inHomePhase
    ? interpolate(p, [0.68, 0.86], [520, 232], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : p >= 0.48
      ? interpolate(p, [0.48, 0.60], [705, 360], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : inMenuPhase
        ? interpolate(p, [0.28, 0.42], [888, 705], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(p, [0.05, 0.22], [460, 888], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const tappingNow =
    (p >= 0.22 && p <= 0.28) ||
    (p >= 0.42 && p <= 0.48) ||
    (p >= 0.61 && p <= 0.67) ||
    (p >= 0.88 && p <= 0.96);

  return (
    <div
      style={{
        position: 'absolute',
        top: 530,
        left: 36,
        right: 36,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        gap: 28,
        opacity: stageEnter,
        transform: `translateY(${interpolate(stageEnter, [0, 1], [34, 0])}px)`,
        fontFamily: KTN_FONTS.sans,
      }}
    >
      {/* LEFT PHONE: ANDROID (CHROME) */}
      <div style={{ width: 472, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            padding: '8px 20px',
            borderRadius: 999,
            backgroundColor: '#ECFDF5',
            border: '2px solid #6EE7B7',
            color: '#065F46',
            fontSize: 22,
            fontWeight: 800,
            boxShadow: '0 6px 16px rgba(6,95,70,0.1)',
          }}
        >
          🤖 {isEn ? 'Android Phone · Chrome' : 'Điện thoại Android · Chrome'}
        </div>

        <div
          style={{
            width: 468,
            height: 980,
            borderRadius: 42,
            padding: '24px 10px 14px',
            backgroundColor: '#18181B',
            boxShadow: '0 26px 60px rgba(24,24,27,0.24)',
            position: 'relative',
          }}
        >
          {/* Android camera dot */}
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 12,
              height: 12,
              borderRadius: 999,
              backgroundColor: '#3F3F46',
            }}
          />

          {/* Screen Interior */}
          <div
            style={{
              width: 448,
              height: 942,
              borderRadius: 32,
              overflow: 'hidden',
              backgroundColor: '#FFFDF9',
              position: 'relative',
            }}
          >
            {!inHomePhase ? (
              <>
                {/* Android Chrome Top Bar */}
                <div
                  style={{
                    height: 62,
                    backgroundColor: '#FFFFFF',
                    borderBottom: '1px solid #E5E7EB',
                    padding: '0 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      height: 38,
                      borderRadius: 999,
                      backgroundColor: '#F3F4F6',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '0 14px',
                      fontSize: 16,
                      fontWeight: 600,
                      color: '#374151',
                    }}
                  >
                    🔒 khongtunhi.com
                  </div>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      marginLeft: 8,
                      borderRadius: 999,
                      backgroundColor: p >= 0.16 && p < 0.34 ? '#FEF3C7' : 'transparent',
                      border: p >= 0.16 && p < 0.34 ? '2.5px solid #D97706' : '2.5px solid transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 24,
                      fontWeight: 900,
                      color: '#111827',
                    }}
                  >
                    ⋮
                  </div>
                </div>

                {/* Real KTN Mobile Screen */}
                <Img
                  src={staticFile(mobileHomeShot)}
                  style={{ width: '100%', height: 880, objectFit: 'cover', objectPosition: 'top' }}
                />

                {/* Chrome Overflow Menu */}
                {inMenuPhase && p < 0.48 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 64,
                      right: 12,
                      width: 300,
                      borderRadius: 16,
                      backgroundColor: '#FFFFFF',
                      border: '1.5px solid #D1D5DB',
                      boxShadow: '0 20px 44px rgba(0,0,0,0.26)',
                      padding: '8px 0',
                      opacity: menuSpring,
                      transform: `scale(${interpolate(menuSpring, [0, 1], [0.9, 1])})`,
                      transformOrigin: 'top right',
                    }}
                  >
                    {(isEn ? ['New tab', 'Find in page'] : ['Thẻ mới', 'Tìm trong trang']).map((t) => (
                      <div key={t} style={{ padding: '12px 18px', fontSize: 17, color: '#4B5563', fontWeight: 600 }}>
                        {t}
                      </div>
                    ))}
                    <div
                      style={{
                        margin: '4px 10px',
                        padding: '13px 14px',
                        borderRadius: 12,
                        backgroundColor: '#FEF2F2',
                        border: '2px solid #991B1B',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 18,
                        fontWeight: 800,
                        color: '#991B1B',
                      }}
                    >
                      <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 28, height: 28, borderRadius: 7 }} />
                      <span>{isEn ? 'Install app' : 'Cài đặt ứng dụng'}</span>
                    </div>
                    <div style={{ padding: '12px 18px', fontSize: 17, color: '#4B5563', fontWeight: 600 }}>
                      {isEn ? 'Desktop site' : 'Trang web cho máy tính'}
                    </div>
                  </div>
                )}

                {/* Android Confirm Install Dialog */}
                {p >= 0.48 && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: 'rgba(24,24,27,0.48)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 24,
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        borderRadius: 22,
                        backgroundColor: '#FFFFFF',
                        padding: 20,
                        boxShadow: '0 22px 48px rgba(0,0,0,0.32)',
                        transform: `scale(${interpolate(confirmSpring, [0, 1], [0.9, 1])})`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 46, height: 46, borderRadius: 12 }} />
                        <div>
                          <div style={{ fontSize: 19, fontWeight: 800, color: '#111827' }}>{isEn ? 'Install app' : 'Cài đặt ứng dụng'}</div>
                          <div style={{ fontSize: 15, color: '#6B7280' }}>{isEn ? 'Little Confucius Academy' : 'Khổng Tử Nhí · Học viện'}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
                        <span style={{ padding: '9px 16px', fontSize: 16, fontWeight: 700, color: '#6B7280' }}>{isEn ? 'Cancel' : 'Hủy'}</span>
                        <span
                          style={{
                            padding: '9px 22px',
                            borderRadius: 999,
                            backgroundColor: '#991B1B',
                            color: '#FFFFFF',
                            fontSize: 16,
                            fontWeight: 800,
                            boxShadow: '0 0 0 3px rgba(245,158,11,0.55)',
                          }}
                        >
                          {isEn ? 'Install' : 'Cài đặt'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Android Home Screen with KTN App Icon */
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'linear-gradient(160deg, #FEF3C7 0%, #FDE68A 48%, #FECACA 100%)',
                  padding: '54px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#78350F', marginBottom: 24, textAlign: 'center' }}>
                    {isEn ? 'Android Home Screen' : 'Màn hình chính Android'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 22 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        transform: `scale(${interpolate(homeSpring, [0, 0.7, 1], [0.5, 1.12, 1])})`,
                      }}
                    >
                      <div
                        style={{
                          padding: 4,
                          borderRadius: 22,
                          border: '3px solid #991B1B',
                          backgroundColor: '#FFFFFF',
                          boxShadow: '0 14px 28px rgba(153,27,27,0.28)',
                        }}
                      >
                        <Img
                          src={staticFile('brand/ktn-app-icon.png')}
                          style={{ width: 76, height: 76, borderRadius: 18 }}
                        />
                      </div>
                      <span style={{ fontSize: 15, fontWeight: 800, color: '#18181B', textAlign: 'center' }}>
                        {isEn ? 'Little Confucius' : 'Khổng Tử Nhí'}
                      </span>
                    </div>
                    {(isEn ? ['Photos', 'Camera'] : ['Thư viện', 'Máy ảnh']).map((app) => (
                      <div key={app} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, opacity: 0.45 }}>
                        <div style={{ width: 84, height: 84, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.75)' }} />
                        <span style={{ fontSize: 14, fontWeight: 600, color: '#57534E' }}>{app}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 18,
                    backgroundColor: '#065F46',
                    color: '#FFFFFF',
                    textAlign: 'center',
                    fontSize: 17,
                    fontWeight: 800,
                    boxShadow: '0 12px 24px rgba(6,95,70,0.25)',
                  }}
                >
                  {isEn ? '✓ Added to Home Screen · Tap to open!' : '✓ Đã đưa ra màn hình · Bấm để mở!'}
                </div>
              </div>
            )}

            <FingerPointer x={aPtrX} y={aPtrY} clicking={tappingNow} />
          </div>
        </div>
      </div>

      {/* RIGHT PHONE: IPHONE (SAFARI) */}
      <div style={{ width: 472, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            padding: '8px 20px',
            borderRadius: 999,
            backgroundColor: '#F4F4F5',
            border: '2px solid #D4D4D8',
            color: '#18181B',
            fontSize: 22,
            fontWeight: 800,
            boxShadow: '0 6px 16px rgba(24,24,27,0.08)',
          }}
        >
          🍎 {isEn ? 'iPhone · Safari' : 'Điện thoại iPhone · Safari'}
        </div>

        <div
          style={{
            width: 468,
            height: 980,
            borderRadius: 42,
            padding: '24px 10px 14px',
            backgroundColor: '#18181B',
            boxShadow: '0 26px 60px rgba(24,24,27,0.24)',
            position: 'relative',
          }}
        >
          {/* iPhone Dynamic pill inside top bezel */}
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 72,
              height: 8,
              borderRadius: 999,
              backgroundColor: '#3F3F46',
            }}
          />

          <div
            style={{
              width: 448,
              height: 942,
              borderRadius: 32,
              overflow: 'hidden',
              backgroundColor: '#FFFDF9',
              position: 'relative',
            }}
          >
            {!inHomePhase ? (
              <>
                <Img
                  src={staticFile(mobileHomeShot)}
                  style={{ width: '100%', height: 856, objectFit: 'cover', objectPosition: 'top' }}
                />

                {/* Authentic iPhone Safari Bottom Toolbar with Share (↑) button highlighted */}
                <div
                  style={{
                    height: 86,
                    backgroundColor: '#F9FAFB',
                    borderTop: '1px solid #E5E7EB',
                    padding: '10px 26px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: 24, color: '#9CA3AF' }}>‹</span>
                  <span style={{ fontSize: 24, color: '#D1D5DB' }}>›</span>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      backgroundColor: p >= 0.16 && p < 0.34 ? '#FEF3C7' : '#EFF6FF',
                      border: p >= 0.16 && p < 0.34 ? '2.5px solid #D97706' : '2px solid #93C5FD',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#2563EB',
                      fontSize: 24,
                      fontWeight: 900,
                    }}
                  >
                    ↑
                  </div>
                  <span style={{ fontSize: 21, color: '#6B7280' }}>📖</span>
                  <span style={{ fontSize: 21, color: '#6B7280' }}>▢</span>
                </div>

                {/* iOS Share Sheet Slide-Up */}
                {inMenuPhase && p < 0.48 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      borderTopLeftRadius: 24,
                      borderTopRightRadius: 24,
                      backgroundColor: '#F3F4F6',
                      padding: '16px 16px 28px',
                      boxShadow: '0 -18px 44px rgba(0,0,0,0.28)',
                      transform: `translateY(${interpolate(menuSpring, [0, 1], [320, 0])}px)`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                      <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 42, height: 42, borderRadius: 10 }} />
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: '#111827' }}>{isEn ? 'Little Confucius' : 'Khổng Tử Nhí'}</div>
                        <div style={{ fontSize: 13.5, color: '#6B7280' }}>khongtunhi.com</div>
                      </div>
                    </div>

                    <div
                      style={{
                        borderRadius: 16,
                        backgroundColor: '#FFFFFF',
                        overflow: 'hidden',
                        border: '1px solid #E5E7EB',
                      }}
                    >
                      <div style={{ padding: '13px 16px', fontSize: 16, color: '#4B5563', borderBottom: '1px solid #F3F4F6' }}>
                        {isEn ? 'Copy' : 'Sao chép liên kết'}
                      </div>
                      <div
                        style={{
                          padding: '15px 16px',
                          backgroundColor: '#FEF2F2',
                          border: '2px solid #991B1B',
                          borderRadius: 12,
                          margin: 6,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 17,
                          fontWeight: 800,
                          color: '#991B1B',
                        }}
                      >
                        <span>{isEn ? 'Add to Home Screen' : 'Thêm vào Màn hình chính'}</span>
                        <span style={{ fontSize: 22 }}>⊞</span>
                      </div>
                      <div style={{ padding: '13px 16px', fontSize: 16, color: '#4B5563' }}>
                        {isEn ? 'Add Bookmark' : 'Thêm dấu trang'}
                      </div>
                    </div>
                  </div>
                )}

                {/* iOS "Add to Home Screen -> Thêm" Confirmation */}
                {p >= 0.48 && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: 'rgba(24,24,27,0.48)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 18,
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        borderRadius: 22,
                        backgroundColor: '#F9FAFB',
                        overflow: 'hidden',
                        boxShadow: '0 22px 48px rgba(0,0,0,0.32)',
                        transform: `scale(${interpolate(confirmSpring, [0, 1], [0.92, 1])})`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '14px 16px',
                          backgroundColor: '#FFFFFF',
                          borderBottom: '1px solid #E5E7EB',
                        }}
                      >
                        <span style={{ fontSize: 15, fontWeight: 700, color: '#2563EB' }}>{isEn ? 'Cancel' : 'Hủy'}</span>
                        <span style={{ fontSize: 16, fontWeight: 800, color: '#111827' }}>{isEn ? 'Add to Home' : 'Thêm vào Màn hình'}</span>
                        <span
                          style={{
                            padding: '5px 12px',
                            borderRadius: 999,
                            backgroundColor: '#991B1B',
                            color: '#FFFFFF',
                            fontSize: 15,
                            fontWeight: 800,
                            boxShadow: '0 0 0 3px rgba(245,158,11,0.55)',
                          }}
                        >
                          {isEn ? 'Add' : 'Thêm'}
                        </span>
                      </div>
                      <div style={{ padding: 18, display: 'flex', alignItems: 'center', gap: 14 }}>
                        <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 56, height: 56, borderRadius: 14 }} />
                        <div>
                          <div style={{ fontSize: 18, fontWeight: 800, color: '#111827' }}>{isEn ? 'Little Confucius' : 'Khổng Tử Nhí'}</div>
                          <div style={{ fontSize: 14, color: '#6B7280' }}>khongtunhi.com</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* iPhone Home Screen with KTN App Icon */
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'linear-gradient(160deg, #FFE4E6 0%, #FEF3C7 55%, #E0E7FF 100%)',
                  padding: '54px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#78350F', marginBottom: 24, textAlign: 'center' }}>
                    {isEn ? 'iPhone Home Screen' : 'Màn hình chính iPhone'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 22 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        transform: `scale(${interpolate(homeSpring, [0, 0.7, 1], [0.5, 1.12, 1])})`,
                      }}
                    >
                      <div
                        style={{
                          padding: 4,
                          borderRadius: 22,
                          border: '3px solid #991B1B',
                          backgroundColor: '#FFFFFF',
                          boxShadow: '0 14px 28px rgba(153,27,27,0.28)',
                        }}
                      >
                        <Img
                          src={staticFile('brand/ktn-app-icon.png')}
                          style={{ width: 76, height: 76, borderRadius: 18 }}
                        />
                      </div>
                      <span style={{ fontSize: 15, fontWeight: 800, color: '#18181B', textAlign: 'center' }}>
                        {isEn ? 'Little Confucius' : 'Khổng Tử Nhí'}
                      </span>
                    </div>
                    {(isEn ? ['Notes', 'Photos'] : ['Ghi chú', 'Ảnh']).map((app) => (
                      <div key={app} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, opacity: 0.45 }}>
                        <div style={{ width: 84, height: 84, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.75)' }} />
                        <span style={{ fontSize: 14, fontWeight: 600, color: '#57534E' }}>{app}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 18,
                    backgroundColor: '#065F46',
                    color: '#FFFFFF',
                    textAlign: 'center',
                    fontSize: 17,
                    fontWeight: 800,
                    boxShadow: '0 12px 24px rgba(6,95,70,0.25)',
                  }}
                >
                  {isEn ? '✓ Added to Home Screen · Tap to open!' : '✓ Đã đưa ra màn hình · Bấm để mở!'}
                </div>
              </div>
            )}

            <FingerPointer x={iPtrX} y={iPtrY} clicking={tappingNow} />
          </div>
        </div>
      </div>
    </div>
  );
};

/** Mobile Notification Permission & Sample Alert inside single Mobile bezel */
export const MobileNotifOverlayCard: React.FC<{ durationFrames: number; lang?: 'vi' | 'en' }> = ({
  durationFrames,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const promptStart = 70;
  const grantFrame = 114;
  const endFade = durationFrames - 82;
  if (frame < promptStart || frame >= endFade) return null;

  const enter = spring({
    frame: frame - promptStart,
    fps,
    config: { damping: 15, stiffness: 200 },
  });
  const isGranted = frame >= grantFrame;
  const clickingAllow = frame >= grantFrame - 6 && frame <= grantFrame + 3;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 25, fontFamily: KTN_FONTS.sans }}>
      {!isGranted ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(24,24,27,0.42)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            style={{
              width: '100%',
              borderRadius: 22,
              backgroundColor: '#FFFFFF',
              border: '2px solid #F59E0B',
              boxShadow: '0 22px 48px rgba(0,0,0,0.28)',
              padding: '18px 18px',
              opacity: enter,
              transform: `scale(${interpolate(enter, [0, 1], [0.9, 1])})`,
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 38, height: 38, borderRadius: 10 }} />
              <div style={{ fontSize: 17, fontWeight: 800, color: '#111827' }}>
                {isEn ? 'Little Confucius wants to send notifications' : 'Khổng Tử Nhí muốn gửi thông báo'}
              </div>
            </div>
            <div style={{ fontSize: 14.5, color: '#4B5563', marginTop: 8, lineHeight: 1.4 }}>
              {isEn
                ? 'Receive 10-min class reminders, new homework alerts & teacher praise.'
                : 'Nhận nhắc giờ học trước 10 phút, báo bài tập mới và lời khen từ cô giáo.'}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <span
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '10px 12px',
                  borderRadius: 12,
                  backgroundColor: '#F3F4F6',
                  fontSize: 15,
                  fontWeight: 700,
                  color: '#4B5563',
                }}
              >
                {isEn ? "Don't Allow" : 'Không cho'}
              </span>
              <span
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '10px 12px',
                  borderRadius: 12,
                  backgroundColor: '#991B1B',
                  fontSize: 15,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  boxShadow: '0 0 0 3px rgba(245,158,11,0.6)',
                }}
              >
                {isEn ? 'Allow' : 'Cho phép'}
              </span>
            </div>
            <FingerPointer x={320} y={136} clicking={clickingAllow} visible={frame >= grantFrame - 20} />
          </div>
        </div>
      ) : (
        <div
          style={{
            position: 'absolute',
            top: 16,
            left: 14,
            right: 14,
            borderRadius: 18,
            backgroundColor: '#18181B',
            border: '2px solid #F59E0B',
            boxShadow: '0 18px 40px rgba(0,0,0,0.34)',
            padding: '13px 15px',
            color: '#FFFFFF',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Img src={staticFile('brand/ktn-app-icon.png')} style={{ width: 22, height: 22, borderRadius: 6 }} />
              <span style={{ fontSize: 12, fontWeight: 800, color: '#FDE047' }}>
                {isEn ? 'ALERTS ON' : 'ĐÃ BẬT THÔNG BÁO'}
              </span>
            </div>
            <span style={{ fontSize: 11, color: '#A1A1AA' }}>{isEn ? 'Now' : 'Bây giờ'}</span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            {isEn ? 'Class YCT2-04 starts soon (19:30)' : 'Sắp đến giờ học lớp YCT2-04 (19:30)'}
          </div>
          <div style={{ fontSize: 13, color: '#D4D4D8', marginTop: 2 }}>
            {isEn ? 'Ms. My Linh is in class — tap to join now!' : 'Cô Mỹ Linh đã vào lớp — chạm để học ngay!'}
          </div>
        </div>
      )}
    </div>
  );
};
