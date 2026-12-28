// ============================================================================
// KTN PRIVATE SYSTEM HEALTH & 7-ROLE WATCHDOG DASHBOARD (EDGE HTML)
// Zero-jargon UI, mobile-first (320px/390px/1366px), owner-only, 1-tap Telegram.
// ============================================================================

export function renderWatchdogDashboardHtml({
  unlocked = false,
  needsPersonalPasscode = false,
  nonce = '',
} = {}) {
  const cleanNonce = String(nonce || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const nonceAttr = cleanNonce ? ` nonce="${cleanNonce}"` : '';

  const styles = `
    :root {
      --bg: #FDFBF7;
      --surface: #FFFFFF;
      --surface-soft: #F7F3EC;
      --ink: #1F2937;
      --muted: #57534E;
      --line: #E7E5E4;
      --crimson: #8B0000;
      --crimson-soft: #FEF2F2;
      --green: #047857;
      --green-soft: #ECFDF5;
      --amber: #D97706;
      --amber-soft: #FFFBEB;
      --red: #DC2626;
      --red-soft: #FEF2F2;
      --shadow: 0 2px 10px rgba(31, 41, 55, 0.05);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      max-width: 100%;
      overflow-x: clip;
      min-height: 100dvh;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    button, a, input { font-family: inherit; }
    .wd-wrap {
      max-width: 1120px;
      margin: 0 auto;
      padding: 16px 14px 48px;
    }
    @media (min-width: 640px) {
      .wd-wrap { padding: 24px 24px 56px; }
    }
    .wd-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      box-shadow: var(--shadow);
      padding: 16px;
    }
    .wd-login-shell {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .wd-login-card {
      width: 100%;
      max-width: 420px;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 16px;
      box-shadow: var(--shadow);
      padding: 24px 20px;
    }
    .wd-brand-dot {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 700;
      color: var(--crimson);
      margin-bottom: 8px;
    }
    .wd-h1 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 700;
      color: var(--ink);
      line-height: 1.3;
    }
    .wd-muted {
      color: var(--muted);
      font-size: 13.5px;
      margin: 0;
    }
    .wd-input {
      width: 100%;
      min-height: 44px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #D6D3D1;
      background: #FFFFFF;
      color: var(--ink);
      font-size: 16px;
      outline: none;
    }
    .wd-input:focus {
      border-color: var(--crimson);
      box-shadow: 0 0 0 3px rgba(139, 0, 0, 0.1);
    }
    .wd-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 44px;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid transparent;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      transition: transform 0.1s ease, background-color 0.15s ease, border-color 0.15s ease;
      touch-action: manipulation;
      background: var(--surface);
      color: var(--ink);
      border-color: #D6D3D1;
    }
    .wd-btn:active:not(:disabled) { transform: scale(0.98); }
    .wd-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .wd-btn-primary {
      background: var(--crimson);
      color: #FFFFFF;
      border-color: var(--crimson);
    }
    .wd-btn-primary:hover:not(:disabled) { background: #730000; }
    .wd-btn-green {
      background: var(--green);
      color: #FFFFFF;
      border-color: var(--green);
    }
    .wd-btn-green:hover:not(:disabled) { background: #047857; }
    .wd-btn-soft {
      background: var(--surface-soft);
      border-color: var(--line);
      color: var(--ink);
    }
    .wd-btn-danger-soft {
      background: var(--red-soft);
      border-color: #FECACA;
      color: #991B1B;
    }
    .wd-header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .wd-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .wd-health-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px 16px;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: var(--surface);
      margin-bottom: 16px;
    }
    .wd-health-banner.is-ok { background: var(--green-soft); border-color: #A7F3D0; }
    .wd-health-banner.is-warn { background: var(--amber-soft); border-color: #FDE68A; }
    .wd-health-banner.is-err { background: var(--red-soft); border-color: #FECACA; }
    .wd-section-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--ink);
      margin: 0 0 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wd-role-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }
    @media (min-width: 640px) {
      .wd-role-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (min-width: 1024px) {
      .wd-role-grid { grid-template-columns: repeat(7, minmax(0, 1fr)); }
    }
    .wd-role-tile {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      min-height: 78px;
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--line);
      background: var(--surface);
      cursor: pointer;
      text-align: left;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .wd-role-tile:hover { border-color: #A8A29E; }
    .wd-role-tile.is-selected {
      border-color: var(--crimson);
      box-shadow: 0 0 0 2px rgba(139, 0, 0, 0.16);
    }
    .wd-role-tile.has-error { border-color: #FCA5A5; background: #FFFDFD; }
    .wd-role-name { font-size: 13px; font-weight: 700; color: var(--ink); }
    .wd-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .wd-pill-green { background: var(--green-soft); color: #065F46; }
    .wd-pill-amber { background: var(--amber-soft); color: #92400E; }
    .wd-pill-red { background: var(--red-soft); color: #991B1B; }
    .wd-pill-neutral { background: var(--surface-soft); color: var(--muted); }
    .wd-dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; }
    .wd-dot-green { background: var(--green); }
    .wd-dot-amber { background: var(--amber); }
    .wd-dot-red { background: var(--red); }
    .wd-infra-grid {
      display: grid;
      grid-template-columns: repeat(1, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    @media (min-width: 640px) {
      .wd-infra-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (min-width: 1024px) {
      .wd-infra-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .wd-infra-card {
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--line);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .wd-meter-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin-bottom: 18px;
    }
    @media (min-width: 640px) {
      .wd-meter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .wd-meter-card {
      padding: 13px 14px;
      border-radius: 12px;
      border: 1px solid var(--line);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .wd-meter-card.is-warn { border-color: #FCD34D; background: #FFFDF7; }
    .wd-meter-card.is-danger { border-color: #FCA5A5; background: #FFF8F8; }
    .wd-meter-nums {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 4px 10px;
      font-size: 13px;
    }
    .wd-meter-bar {
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: #E7E5E4;
      overflow: hidden;
    }
    .wd-meter-fill {
      height: 100%;
      border-radius: 999px;
      background: var(--green);
      transition: width 0.25s ease;
    }
    .wd-meter-fill.is-warn { background: var(--amber); }
    .wd-meter-fill.is-danger { background: var(--red); }
    .wd-limits-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 12px;
      margin-top: 20px;
    }
    @media (min-width: 768px) {
      .wd-limits-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .wd-limit-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px;
    }
    .wd-limit-title {
      margin: 0 0 10px;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--ink);
    }
    .wd-limit-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .wd-limit-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 13px;
      border-top: 1px dashed var(--line);
      padding-top: 7px;
    }
    .wd-limit-item:first-child { border-top: 0; padding-top: 0; }
    .wd-limit-val { font-weight: 600; color: var(--crimson); }
    .wd-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .wd-tab {
      min-height: 40px;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: var(--surface);
      color: var(--muted);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .wd-tab.is-active {
      background: var(--ink);
      color: #FFFFFF;
      border-color: var(--ink);
    }
    .wd-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .wd-err-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 16px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .wd-err-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .wd-err-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .wd-err-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--ink);
      word-break: break-word;
    }
    .wd-err-reason {
      margin: 0;
      font-size: 14px;
      color: #374151;
      word-break: break-word;
    }
    .wd-err-meta {
      font-size: 12.5px;
      color: var(--muted);
      display: flex;
      flex-wrap: wrap;
      gap: 6px 14px;
      background: var(--surface-soft);
      padding: 8px 10px;
      border-radius: 8px;
    }
    .wd-settings-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
      margin-bottom: 18px;
    }
    @media (min-width: 768px) {
      .wd-settings-grid { grid-template-columns: 1.25fr 1fr; }
    }
    .wd-inline-form {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 10px;
    }
    @media (min-width: 520px) {
      .wd-inline-form.is-row {
        flex-direction: row;
        align-items: stretch;
      }
      .wd-inline-form.is-row .wd-input { flex: 1; min-width: 0; }
    }
    .wd-alert-msg {
      margin-top: 8px;
      padding: 9px 12px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 500;
    }
    .wd-alert-msg.ok { background: var(--green-soft); color: #065F46; }
    .wd-alert-msg.err { background: var(--red-soft); color: #991B1B; }
    .wd-prompt-preview {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #FAFAF9;
      border: 1px solid #E7E5E4;
      max-width: 100%;
    }
    .wd-prompt-preview-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      flex-wrap: wrap;
    }
    .wd-prompt-pre {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-wrap: anywhere;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.5;
      color: #374151;
    }
    .hidden { display: none !important; }
  `;

  if (!unlocked) {
    return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <title>Bảng Sức Khỏe Web · Khổng Tử Nhí</title>
  <style${nonceAttr}>${styles}</style>
</head>
<body>
  <main class="wd-login-shell">
    <section class="wd-login-card" data-testid="watchdog-login-card">
      <div class="wd-brand-dot">🛡️ Khổng Tử Nhí · Giám sát hệ thống riêng tư</div>
      <h1 class="wd-h1">Mở Bảng Sức Khỏe Web</h1>
      <p class="wd-muted">Trang này chỉ dành riêng cho bạn theo dõi lỗi toàn bộ các vai trò. Hãy nhập mã mở khóa (lần đầu có thể dùng mật khẩu Quản lý cấp cao).</p>
      <form id="wd-login-form" class="wd-inline-form">
        <input id="wd-passcode" type="password" autocomplete="current-password" required placeholder="Nhập mã mở khóa..." class="wd-input" data-testid="watchdog-passcode-input">
        <button type="submit" id="wd-login-btn" class="wd-btn wd-btn-primary" data-testid="watchdog-login-submit">Mở bảng theo dõi</button>
      </form>
      <div id="wd-login-msg" class="wd-alert-msg hidden" role="alert"></div>
    </section>
  </main>
  <script${nonceAttr}>
    (function () {
      try {
        var _wdUrl = new URL(window.location.href);
        if (_wdUrl.searchParams.has('t')) {
          _wdUrl.searchParams.delete('t');
          window.history.replaceState(null, '', _wdUrl.pathname + (_wdUrl.search || '') + (_wdUrl.hash || ''));
        }
      } catch (e) {}
      var form = document.getElementById('wd-login-form');
      var inp = document.getElementById('wd-passcode');
      var btn = document.getElementById('wd-login-btn');
      var msg = document.getElementById('wd-login-msg');
      if (!form) return;
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var val = (inp && inp.value || '').trim();
        if (!val) return;
        btn.disabled = true;
        btn.textContent = 'Đang kiểm tra...';
        msg.classList.add('hidden');
        try {
          var res = await fetch('/api/ktn/watchdog/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ passcode: val })
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok || !data.ok) {
            msg.textContent = data.message || 'Mã mở khóa chưa đúng, vui lòng kiểm tra lại.';
            msg.className = 'wd-alert-msg err';
            return;
          }
          window.location.href = '/suc-khoe-web';
        } catch (err) {
          msg.textContent = 'Không kết nối được máy chủ, thử lại sau vài giây.';
          msg.className = 'wd-alert-msg err';
        } finally {
          btn.disabled = false;
          btn.textContent = 'Mở bảng theo dõi';
        }
      });
    })();
  </script>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <title>Bảng Sức Khỏe Web · Khổng Tử Nhí</title>
  <style${nonceAttr}>${styles}</style>
</head>
<body data-needs-passcode="${needsPersonalPasscode ? '1' : '0'}">
  <div class="wd-wrap" data-testid="watchdog-dashboard-root">
    <header class="wd-header">
      <div>
        <div class="wd-brand-dot">🛡️ Bảng Sức Khỏe Web · Riêng tư</div>
        <h1 class="wd-h1">Theo dõi lỗi toàn bộ vai trò</h1>
        <p class="wd-muted" id="wd-last-patrol">Đang tải dữ liệu kiểm tra...</p>
      </div>
      <div class="wd-actions-row">
        <button type="button" id="wd-patrol-btn" class="wd-btn wd-btn-primary" data-testid="watchdog-patrol-btn">🔍 Quét kiểm tra ngay</button>
        <button type="button" id="wd-toggle-settings-btn" class="wd-btn wd-btn-soft" data-testid="watchdog-settings-toggle">⚙️ Telegram &amp; Mã khóa</button>
        <button type="button" id="wd-logout-btn" class="wd-btn" data-testid="watchdog-logout-btn">Đăng xuất</button>
      </div>
    </header>

    <div id="wd-global-toast" class="wd-alert-msg hidden" role="status"></div>

    <section id="wd-health-banner" class="wd-health-banner" data-testid="watchdog-health-banner">
      <div style="display:flex;align-items:center;gap:10px;">
        <span id="wd-health-dot" class="wd-dot wd-dot-green"></span>
        <div>
          <strong id="wd-health-headline" style="font-size:15px;">Đang kiểm tra trạng thái...</strong>
          <div id="wd-health-subline" class="wd-muted" style="font-size:12.5px;"></div>
        </div>
      </div>
      <button type="button" id="wd-telegram-status-pill" class="wd-pill wd-pill-neutral" style="border:0;cursor:pointer;" data-testid="watchdog-telegram-status-pill">Chưa gắn Telegram · Bấm để gắn sau</button>
    </section>

    <section id="wd-settings-box" class="wd-settings-grid hidden" data-testid="watchdog-settings-box">
      <div class="wd-card">
        <h2 class="wd-h1" style="font-size:16px;">📲 Kết nối Telegram 1 chạm</h2>
        <p class="wd-muted" id="wd-tg-desc">Dán mã Bot nhận từ @BotFather ở Telegram, bấm Lưu rồi bấm nút Mở Telegram để tự khóa thông báo về đúng tài khoản của bạn.</p>
        <div id="wd-tg-paired-box" class="hidden" style="margin-top:10px;">
          <div class="wd-pill wd-pill-green" id="wd-tg-paired-label">Đã khóa nhận thông báo</div>
          <div class="wd-actions-row" style="margin-top:10px;">
            <button type="button" id="wd-tg-test-btn" class="wd-btn wd-btn-green" data-testid="watchdog-tg-test-btn">🔔 Bắn tin thử về Telegram</button>
            <button type="button" id="wd-tg-unpair-btn" class="wd-btn wd-btn-danger-soft" data-testid="watchdog-tg-unpair-btn">Ngắt kết nối</button>
          </div>
        </div>
        <form id="wd-tg-token-form" class="wd-inline-form is-row" style="margin-top:12px;">
          <input id="wd-tg-token-input" type="password" placeholder="Dán mã Bot nhận từ @BotFather..." class="wd-input" data-testid="watchdog-tg-token-input">
          <button type="submit" id="wd-tg-save-btn" class="wd-btn wd-btn-primary" data-testid="watchdog-tg-save-btn">Lưu &amp; Tạo nút kết nối</button>
        </form>
        <div id="wd-tg-start-wrap" class="hidden" style="margin-top:12px;">
          <a id="wd-tg-start-link" href="#" target="_blank" rel="noopener noreferrer" class="wd-btn wd-btn-green" style="width:100%;" data-testid="watchdog-tg-start-link">📲 Mở Telegram bấm Start để khóa vào máy tôi</a>
          <p class="wd-muted" style="font-size:12px;margin-top:6px;">Sau khi bạn bấm <strong>Start</strong> trong Telegram, màn hình này sẽ tự đổi sang trạng thái Đã khóa.</p>
        </div>
        <div id="wd-tg-msg" class="wd-alert-msg hidden"></div>
      </div>

      <div class="wd-card">
        <h2 class="wd-h1" style="font-size:16px;">🔐 Mã khóa riêng của tôi</h2>
        <p class="wd-muted">Đặt một mã riêng khác với mật khẩu chung của học viện để chỉ mình bạn mở được bảng này (kể cả khi mở trên máy khác).</p>
        <form id="wd-passcode-set-form" class="wd-inline-form">
          <input id="wd-new-passcode-input" type="password" minlength="6" required placeholder="Nhập mã khóa riêng mới (từ 6 ký tự)..." class="wd-input" data-testid="watchdog-new-passcode-input">
          <button type="submit" id="wd-new-passcode-btn" class="wd-btn wd-btn-soft" data-testid="watchdog-new-passcode-btn">Lưu mã khóa riêng</button>
        </form>
        <div id="wd-passcode-msg" class="wd-alert-msg hidden"></div>
      </div>
    </section>

    <section aria-label="Bảng đèn 7 vai trò">
      <div class="wd-section-title">
        <span>Bảng đèn 7 vai trò</span>
        <button type="button" id="wd-clear-role-btn" class="wd-btn wd-btn-soft hidden" style="min-height:34px;padding:4px 10px;font-size:12px;">Xem tất cả vai trò</button>
      </div>
      <div id="wd-role-grid" class="wd-role-grid" data-testid="watchdog-role-grid"></div>
    </section>

    <section aria-label="4 đèn hạ tầng cốt lõi">
      <div class="wd-section-title"><span>4 đèn hạ tầng cốt lõi</span></div>
      <div id="wd-infra-grid" class="wd-infra-grid" data-testid="watchdog-infra-grid"></div>
    </section>

    <section aria-label="Hạn mức gói miễn phí và tải hôm nay">
      <div class="wd-section-title">
        <span>📊 Hạn mức gói miễn phí &amp; Tải hôm nay</span>
        <span class="wd-muted" style="font-size:12px;">Tự báo về Telegram khi chạm ngưỡng 80%</span>
      </div>
      <div id="wd-meter-grid" class="wd-meter-grid" data-testid="watchdog-meter-grid"></div>
    </section>

    <section aria-label="Sửa web từ xa bằng Google Antigravity và phát hành 1 chạm">
      <div class="wd-section-title">
        <span>☁️ Sửa web từ xa bằng Google Antigravity &amp; Phát hành 1 chạm</span>
        <span id="wd-autofix-status-pill" class="wd-pill wd-pill-neutral">Đang kiểm tra kết nối</span>
      </div>
      <div class="wd-card" style="margin-bottom:18px;">
        <form id="wd-autofix-form" class="wd-inline-form is-row" style="margin-top:0;">
          <input id="wd-autofix-input" type="text" minlength="4" maxlength="500" placeholder="Mô tả việc muốn sửa để tạo đề bài chuẩn cho AI..." class="wd-input" data-testid="watchdog-autofix-input">
          <button type="submit" id="wd-autofix-submit-btn" class="wd-btn wd-btn-soft" data-testid="watchdog-autofix-submit">📋 Chép đề bài cho AI</button>
          <a id="wd-antigravity-open-link" href="https://antigravity.google.com" target="_blank" rel="noopener noreferrer" class="wd-btn wd-btn-primary" data-testid="watchdog-antigravity-link">☁️ Mở Antigravity Cloud</a>
        </form>
        <div id="wd-prompt-preview-wrap" class="wd-prompt-preview hidden">
          <div class="wd-prompt-preview-head">
            <strong style="font-size:12.5px;">Đề bài chuẩn đã tạo (chạm để chép nếu máy chưa tự lưu):</strong>
            <button type="button" id="wd-prompt-preview-copy" class="wd-btn wd-btn-soft" style="min-height:34px;padding:4px 10px;font-size:12px;">📋 Chép lại</button>
          </div>
          <pre id="wd-prompt-preview-text" class="wd-prompt-pre"></pre>
        </div>
        <form id="wd-deploy-check-form" class="wd-inline-form is-row" style="margin-top:10px;">
          <input id="wd-deploy-branch-input" type="text" maxlength="120" placeholder="Nhánh cần phát hành (để trống = tự tìm bản mới nhất)..." class="wd-input" data-testid="watchdog-deploy-branch-input">
          <button type="submit" id="wd-prepare-deploy-btn" class="wd-btn wd-btn-green" data-testid="watchdog-prepare-deploy-btn">🚀 Kiểm tra bản mới &amp; Duyệt lên web thật</button>
        </form>
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;">
          <span id="wd-google-account-label" class="wd-muted" style="font-size:12.5px;">Đang kiểm tra trạng thái phát hành...</span>
          <button type="button" id="wd-autodeploy-toggle-btn" class="wd-btn wd-btn-soft" style="min-height:34px;padding:5px 12px;font-size:12.5px;">🟢 Tự phát hành khi kiểm tra xanh: BẬT</button>
        </div>
        <p class="wd-muted" style="font-size:12px;margin-top:8px;">Mở Antigravity Cloud trên điện thoại bằng Gmail gói Google AI Pro của bạn để sửa lỗi (tắt máy ở nhà vẫn chạy), lưu lên kho mã rồi bấm nút xanh bên trên để đẩy ra web thật.</p>
        <div id="wd-autofix-jobs" class="wd-list" style="margin-top:12px;" data-testid="watchdog-autofix-jobs"></div>
      </div>
    </section>

    <section aria-label="Danh sách lỗi đã gộp">
      <div class="wd-tabs" role="tablist">
        <button type="button" class="wd-tab is-active" data-tab="open" data-testid="watchdog-tab-open">Đang cần xử lý (<span id="wd-count-open">0</span>)</button>
        <button type="button" class="wd-tab" data-tab="warning" data-testid="watchdog-tab-warning">Lỗi nhẹ / Mạng (<span id="wd-count-warning">0</span>)</button>
        <button type="button" class="wd-tab" data-tab="resolved" data-testid="watchdog-tab-resolved">Đã xong / Tạm ẩn (<span id="wd-count-resolved">0</span>)</button>
      </div>
      <div id="wd-error-list" class="wd-list" data-testid="watchdog-error-list"></div>
    </section>

    <section aria-label="Giới hạn thao tác và quy tắc tự dọn">
      <div class="wd-section-title" style="margin-top:20px;">
        <span>📏 Giới hạn thao tác &amp; Quy tắc tự dọn đang áp trên web</span>
      </div>
      <div id="wd-limits-grid" class="wd-limits-grid" data-testid="watchdog-limits-grid"></div>
    </section>
  </div>

  <script${nonceAttr}>
    (function () {
      try {
        var _wdUrl = new URL(window.location.href);
        if (_wdUrl.searchParams.has('t')) {
          _wdUrl.searchParams.delete('t');
          window.history.replaceState(null, '', _wdUrl.pathname + (_wdUrl.search || '') + (_wdUrl.hash || ''));
        }
      } catch (e) {}
      var state = {
        overview: null,
        selectedRole: 'all',
        selectedTab: 'open',
        _tabUserChosen: false,
        settingsOpen: window.location.search.indexOf('setup=telegram') !== -1,
        pairPollTimer: null
      };

      function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (typeof text === 'string') node.textContent = text;
        return node;
      }

      function formatTime(iso) {
        if (!iso) return 'Chưa có';
        try {
          var d = new Date(iso);
          if (isNaN(d.getTime())) return 'Vừa xong';
          return d.toLocaleString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit'
          });
        } catch (e) {
          return 'Vừa xong';
        }
      }

      function showToast(text, isErr) {
        var box = document.getElementById('wd-global-toast');
        if (!box) return;
        box.textContent = text;
        box.className = 'wd-alert-msg ' + (isErr ? 'err' : 'ok');
        clearTimeout(box._t);
        box._t = setTimeout(function () {
          box.classList.add('hidden');
        }, 4500);
      }

      async function apiJson(url, opts) {
        var res = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
        if (res.status === 401) {
          window.location.reload();
          throw new Error('Phiên mở khóa đã hết hạn.');
        }
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || data.ok === false) {
          throw new Error(data.message || 'Thao tác chưa hoàn tất.');
        }
        return data;
      }

      function copyText(text) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard.writeText(text).catch(function () {
            fallbackCopy(text);
          });
        }
        fallbackCopy(text);
        return Promise.resolve();
      }

      function fallbackCopy(text) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
      }

      function stopPairingPoll() {
        if (state.pairPollTimer) {
          clearInterval(state.pairPollTimer);
          state.pairPollTimer = null;
        }
      }

      function startPairingPoll() {
        stopPairingPoll();
        state.pairPollTimer = setInterval(function () {
          loadOverview(true);
        }, 4000);
      }

      function renderOverview() {
        var ov = state.overview;
        if (!ov) return;

        var tg = ov.telegram || {};
        var settingsBox = document.getElementById('wd-settings-box');
        if (settingsBox) {
          settingsBox.classList.toggle('hidden', !state.settingsOpen);
        }

        document.getElementById('wd-last-patrol').textContent =
          'Kiểm tra tự động gần nhất: ' + (ov.lastPatrolAt ? formatTime(ov.lastPatrolAt) : 'Chưa chạy');

        var openActionCount = Number(ov.counts?.openCriticalAndError || 0);
        var warningCount = Number(ov.counts?.openWarning || 0);
        var banner = document.getElementById('wd-health-banner');
        var dot = document.getElementById('wd-health-dot');
        var headline = document.getElementById('wd-health-headline');
        var subline = document.getElementById('wd-health-subline');
        if (openActionCount > 0) {
          banner.className = 'wd-health-banner is-err';
          dot.className = 'wd-dot wd-dot-red';
          headline.textContent = 'Đang có ' + openActionCount + ' vấn đề cần bạn xem';
          subline.textContent = warningCount > 0 ? ('Kèm ' + warningCount + ' lỗi nhẹ do mạng/thiết bị.') : 'Đã tự nhóm các lỗi giống nhau để bạn xử lý nhanh.';
        } else if (warningCount > 0) {
          banner.className = 'wd-health-banner is-warn';
          dot.className = 'wd-dot wd-dot-amber';
          headline.textContent = 'Các chức năng chính đang ổn';
          subline.textContent = 'Có ' + warningCount + ' cảnh báo nhẹ (rớt mạng tạm thời), đã gom vào mục Lỗi nhẹ.';
        } else {
          banner.className = 'wd-health-banner is-ok';
          dot.className = 'wd-dot wd-dot-green';
          headline.textContent = 'Toàn bộ hệ thống đang chạy êm';
          subline.textContent = 'Cả 7 nhóm người dùng đều đang hoạt động ổn định, không có sự cố tồn đọng.';
        }

        var tgPill = document.getElementById('wd-telegram-status-pill');
        var tgPairedBox = document.getElementById('wd-tg-paired-box');
        var tgPairedLabel = document.getElementById('wd-tg-paired-label');
        var tgStartWrap = document.getElementById('wd-tg-start-wrap');
        var tgStartLink = document.getElementById('wd-tg-start-link');
        if (tg.paired) {
          stopPairingPoll();
          tgPill.className = 'wd-pill wd-pill-green';
          tgPill.textContent = '📲 Đã nối Telegram: ' + (tg.ownerLabel || 'Máy của bạn');
          tgPairedBox.classList.remove('hidden');
          tgPairedLabel.textContent = 'Đang bắn lỗi về Telegram: ' + (tg.ownerLabel || 'Máy của bạn');
          tgStartWrap.classList.add('hidden');
        } else {
          tgPill.className = tg.botUsername ? 'wd-pill wd-pill-amber' : 'wd-pill wd-pill-neutral';
          tgPill.textContent = tg.botUsername ? ('Chờ bấm Start trên @' + tg.botUsername) : 'Chưa gắn Telegram · Bấm để gắn sau';
          tgPairedBox.classList.add('hidden');
          if (tg.startLink) {
            tgStartWrap.classList.remove('hidden');
            tgStartLink.href = tg.startLink;
            tgStartLink.textContent = '📲 Mở Telegram (@' + (tg.botUsername || 'Bot') + ') bấm Start để khóa vào máy tôi';
          }
        }

        // Render 7 Role tiles
        var roleGrid = document.getElementById('wd-role-grid');
        roleGrid.innerHTML = '';
        var roles = Array.isArray(ov.roleLights) ? ov.roleLights : [];
        for (var i = 0; i < roles.length; i++) {
          (function (r) {
            var btn = el('button', 'wd-role-tile');
            btn.type = 'button';
            btn.setAttribute('data-role', r.key);
            btn.setAttribute('data-testid', 'watchdog-role-' + r.key);
            if (state.selectedRole === r.key) btn.classList.add('is-selected');
            if (r.actionableCount > 0) btn.classList.add('has-error');

            var top = el('div', 'wd-role-name', r.label);
            var pill = el('span', 'wd-pill ' + (r.actionableCount > 0 ? 'wd-pill-red' : r.warningCount > 0 ? 'wd-pill-amber' : 'wd-pill-green'));
            var d = el('span', 'wd-dot ' + (r.actionableCount > 0 ? 'wd-dot-red' : r.warningCount > 0 ? 'wd-dot-amber' : 'wd-dot-green'));
            var statusLabel = r.actionableCount > 0 ? (r.actionableCount + ' lỗi') : (r.warningCount > 0 ? (r.warningCount + ' nhẹ') : 'Êm');
            pill.appendChild(d);
            pill.appendChild(document.createTextNode(statusLabel));
            btn.appendChild(top);
            btn.appendChild(pill);
            btn.addEventListener('click', function () {
              state.selectedRole = state.selectedRole === r.key ? 'all' : r.key;
              state._tabUserChosen = false;
              if (state.selectedRole !== 'all') {
                if (r.actionableCount === 0 && r.warningCount > 0) {
                  state.selectedTab = 'warning';
                } else if (r.actionableCount > 0) {
                  state.selectedTab = 'open';
                }
              }
              renderOverview();
            });
            roleGrid.appendChild(btn);
          })(roles[i]);
        }
        document.getElementById('wd-clear-role-btn').classList.toggle('hidden', state.selectedRole === 'all');

        // Render 4 Infrastructure tiles
        var infraGrid = document.getElementById('wd-infra-grid');
        infraGrid.innerHTML = '';
        var infra = Array.isArray(ov.infraLights) ? ov.infraLights : [];
        for (var j = 0; j < infra.length; j++) {
          var item = infra[j];
          var card = el('div', 'wd-infra-card');
          var row = el('div', 'wd-err-top');
          row.appendChild(el('strong', '', item.label));
          var pillCls = item.status === 'down' ? 'wd-pill-red' : item.status === 'degraded' ? 'wd-pill-amber' : 'wd-pill-green';
          var stText = item.status === 'down' ? 'Đang trục trặc' : item.status === 'degraded' ? 'Chậm / Chờ kiểm' : 'Ổn định';
          row.appendChild(el('span', 'wd-pill ' + pillCls, stText));
          card.appendChild(row);
          card.appendChild(el('div', 'wd-muted', item.summary || 'Hoạt động bình thường.'));
          infraGrid.appendChild(card);
        }

        // Render Free Tier Quota Meters
        var meterGrid = document.getElementById('wd-meter-grid');
        if (meterGrid) {
          meterGrid.innerHTML = '';
          var meters = Array.isArray(ov.quotaMeters) ? ov.quotaMeters : [];
          for (var mIdx = 0; mIdx < meters.length; mIdx++) {
            var m = meters[mIdx];
            var mCard = el('div', 'wd-meter-card' + (m.status === 'danger' ? ' is-danger' : m.status === 'warn' ? ' is-warn' : ''));
            var mTop = el('div', 'wd-err-top');
            mTop.appendChild(el('strong', '', m.label));
            var pctCls = m.status === 'danger' ? 'wd-pill-red' : m.status === 'warn' ? 'wd-pill-amber' : 'wd-pill-green';
            mTop.appendChild(el('span', 'wd-pill ' + pctCls, String(m.percent || 0) + '%'));
            mCard.appendChild(mTop);

            var nums = el('div', 'wd-meter-nums');
            nums.appendChild(el('strong', '', m.usedLabel || '0'));
            nums.appendChild(el('span', 'wd-muted', 'Trần: ' + (m.limitLabel || '')));
            mCard.appendChild(nums);

            var bar = el('div', 'wd-meter-bar');
            var fill = el('div', 'wd-meter-fill' + (m.status === 'danger' ? ' is-danger' : m.status === 'warn' ? ' is-warn' : ''));
            var visualWidth = Math.max(Number(m.percent || 0), Number(m.used || 0) > 0 ? 2 : 0);
            fill.style.width = Math.min(100, visualWidth) + '%';
            bar.appendChild(fill);
            mCard.appendChild(bar);

            if (m.detail) {
              mCard.appendChild(el('div', 'wd-muted', m.detail));
            }
            meterGrid.appendChild(mCard);
          }
        }

        // Render System Limits & Retention Reference Cards
        var limitsGrid = document.getElementById('wd-limits-grid');
        if (limitsGrid) {
          limitsGrid.innerHTML = '';
          var limitGroups = Array.isArray(ov.systemLimits) ? ov.systemLimits : [];
          for (var lIdx = 0; lIdx < limitGroups.length; lIdx++) {
            var lg = limitGroups[lIdx];
            var lCard = el('div', 'wd-limit-card');
            lCard.appendChild(el('h3', 'wd-limit-title', lg.title || ''));
            var ul = el('ul', 'wd-limit-list');
            var lItems = Array.isArray(lg.items) ? lg.items : [];
            for (var li = 0; li < lItems.length; li++) {
              var rowItem = el('li', 'wd-limit-item');
              rowItem.appendChild(el('span', 'wd-muted', lItems[li].label || ''));
              rowItem.appendChild(el('span', 'wd-limit-val', lItems[li].limit || ''));
              ul.appendChild(rowItem);
            }
            lCard.appendChild(ul);
            limitsGrid.appendChild(lCard);
          }
        }

        // Render Remote Antigravity & 1-Tap Release Jobs
        var afState = ov.autofix || {};
        var afPill = document.getElementById('wd-autofix-status-pill');
        var afGoogleLbl = document.getElementById('wd-google-account-label');
        var afJobsRoot = document.getElementById('wd-autofix-jobs');
        var agLinkEl = document.getElementById('wd-antigravity-open-link');
        if (agLinkEl && afState.cloudUrl) {
          agLinkEl.href = afState.cloudUrl;
        }
        if (afPill) {
          afPill.className = 'wd-pill ' + (afState.configured ? 'wd-pill-green' : 'wd-pill-neutral');
          afPill.textContent = afState.configured ? '🟢 Phát hành 1 chạm sẵn sàng' : 'Chưa gắn khóa phát hành';
        }
        var afAutoBtn = document.getElementById('wd-autodeploy-toggle-btn');
        if (afAutoBtn) {
          var isAutoOn = afState.autoDeployOnMainCi !== false;
          afAutoBtn.textContent = isAutoOn
            ? '🟢 Tự phát hành khi kiểm tra xanh: BẬT'
            : '⏸️ Tự phát hành khi kiểm tra xanh: TẮT';
        }
        if (afGoogleLbl) {
          var metaInfo = [];
          if (afState.googleEmail) metaInfo.push('☁️ Gmail Antigravity Pro: ' + afState.googleEmail);
          if (afState.lastDeployedSha) metaInfo.push('Bản đang chạy gần nhất: ' + afState.lastDeployedSha);
          afGoogleLbl.textContent = metaInfo.length > 0
            ? metaInfo.join('  •  ')
            : '☁️ Dùng trực tiếp gói Google AI Pro trên Antigravity Cloud';
        }
        var hasInFlightAutofix = false;
        if (afJobsRoot) {
          afJobsRoot.innerHTML = '';
          var jobs = Array.isArray(afState.jobs) ? afState.jobs : [];
          for (var jIdx = 0; jIdx < jobs.length; jIdx++) {
            (function (job) {
              if (job.status === 'running' || job.status === 'approved_for_deploy') hasInFlightAutofix = true;
              var jc = el('div', 'wd-infra-card');
              var jTop = el('div', 'wd-err-top');
              jTop.appendChild(el('strong', '', job.plainSummary || 'Bản cập nhật từ xa'));
              var stMap = {
                running: { cls: 'wd-pill-amber', text: '⏳ Đang kiểm tra bản mới' },
                awaiting_approval: { cls: 'wd-pill-amber', text: '🟡 Chờ bạn duyệt lên web thật' },
                approved_for_deploy: { cls: 'wd-pill-amber', text: '🚀 Đang kiểm tra an toàn & phát hành' },
                deployed: { cls: 'wd-pill-green', text: '✅ Đã lên web thật' },
                failed: { cls: 'wd-pill-red', text: '⚠️ Chưa đạt kiểm thử' },
                no_change: { cls: 'wd-pill-neutral', text: 'Không có thay đổi mới' },
                cancelled: { cls: 'wd-pill-neutral', text: 'Đã bỏ qua' },
                deploy_failed: { cls: 'wd-pill-red', text: '⚠️ Lỗi khi đưa lên web thật' }
              };
              var st = stMap[job.status] || { cls: 'wd-pill-neutral', text: job.status || 'Đang xử lý' };
              jTop.appendChild(el('span', 'wd-pill ' + st.cls, st.text));
              jc.appendChild(jTop);
              if (job.summaryVi) jc.appendChild(el('div', 'wd-muted', 'Nội dung: ' + job.summaryVi));
              if (job.errorReason) jc.appendChild(el('div', 'wd-muted', job.errorReason));
              jc.appendChild(el('div', 'wd-muted', 'Cập nhật: ' + formatTime(job.updatedAt || job.createdAt)));
              if (job.status === 'awaiting_approval') {
                var jActs = el('div', 'wd-actions-row');
                jActs.style.marginTop = '6px';
                var appBtn = el('button', 'wd-btn wd-btn-green', '🚀 Duyệt đưa lên web thật');
                appBtn.type = 'button';
                appBtn.addEventListener('click', function () {
                  runAutofixCall({ action: 'approve', jobId: job.jobId }, appBtn);
                });
                var disBtn = el('button', 'wd-btn wd-btn-danger-soft', '❌ Bỏ qua');
                disBtn.type = 'button';
                disBtn.addEventListener('click', function () {
                  runAutofixCall({ action: 'discard', jobId: job.jobId }, disBtn);
                });
                jActs.appendChild(appBtn);
                jActs.appendChild(disBtn);
                jc.appendChild(jActs);
              }
              afJobsRoot.appendChild(jc);
            })(jobs[jIdx]);
          }
        }
        if (hasInFlightAutofix && !state._afPollTimer) {
          state._afPollTimer = setInterval(function () { loadOverview(true); }, 15000);
        } else if (!hasInFlightAutofix && state._afPollTimer) {
          clearInterval(state._afPollTimer);
          state._afPollTimer = null;
        }

        // Group filtering & counts
        var allGroups = Array.isArray(ov.groups) ? ov.groups : [];
        var roleFiltered = state.selectedRole === 'all'
          ? allGroups
          : allGroups.filter(function (g) { return g.roleBucket === state.selectedRole; });

        var openList = [];
        var warnList = [];
        var doneList = [];
        for (var k = 0; k < roleFiltered.length; k++) {
          var grp = roleFiltered[k];
          if (grp.status === 'resolved' || grp.status === 'muted') {
            doneList.push(grp);
          } else if (grp.severity === 'warning') {
            warnList.push(grp);
          } else {
            openList.push(grp);
          }
        }
        document.getElementById('wd-count-open').textContent = String(openList.length);
        document.getElementById('wd-count-warning').textContent = String(warnList.length);
        document.getElementById('wd-count-resolved').textContent = String(doneList.length);

        if (!state._tabUserChosen) {
          if (state.selectedTab === 'open' && openList.length === 0 && warnList.length > 0) {
            state.selectedTab = 'warning';
          } else if (state.selectedTab === 'warning' && warnList.length === 0 && openList.length > 0) {
            state.selectedTab = 'open';
          }
        }

        var tabButtons = document.querySelectorAll('.wd-tab');
        for (var t = 0; t < tabButtons.length; t++) {
          tabButtons[t].classList.toggle('is-active', tabButtons[t].getAttribute('data-tab') === state.selectedTab);
        }

        var visible = state.selectedTab === 'open' ? openList : state.selectedTab === 'warning' ? warnList : doneList;
        var listRoot = document.getElementById('wd-error-list');
        listRoot.innerHTML = '';
        if (visible.length === 0) {
          var empty = el('div', 'wd-card');
          empty.appendChild(el('p', 'wd-muted', 'Mục này đang trống — chưa ghi nhận sự cố nào phù hợp bộ lọc.'));
          listRoot.appendChild(empty);
          return;
        }

        for (var idx = 0; idx < visible.length; idx++) {
          listRoot.appendChild(renderErrorGroupCard(visible[idx]));
        }
      }

      function renderErrorGroupCard(g) {
        var card = el('article', 'wd-err-card');
        card.setAttribute('data-fingerprint', g.fingerprint);
        card.setAttribute('data-testid', 'watchdog-error-card');

        var top = el('div', 'wd-err-top');
        var badges = el('div', 'wd-err-badges');
        var sevCls = g.severity === 'critical' ? 'wd-pill-red' : g.severity === 'error' ? 'wd-pill-amber' : 'wd-pill-neutral';
        var sevTxt = g.severity === 'critical' ? 'Nghiêm trọng' : g.severity === 'error' ? 'Cần sửa' : 'Lỗi nhẹ';
        badges.appendChild(el('span', 'wd-pill ' + sevCls, sevTxt));
        badges.appendChild(el('span', 'wd-pill wd-pill-neutral', g.roleLabel || 'Hệ thống'));
        if (g.status === 'muted') badges.appendChild(el('span', 'wd-pill wd-pill-amber', 'Đang tạm ẩn'));
        if (g.status === 'resolved') badges.appendChild(el('span', 'wd-pill wd-pill-green', 'Đã xong'));
        top.appendChild(badges);

        var countText = 'Xảy ra ' + Number(g.count || 1) + ' lần';
        if (Number(g.affectedUsersCount || 0) > 0) {
          countText += ' · ' + g.affectedUsersCount + ' người gặp';
        }
        top.appendChild(el('span', 'wd-muted', countText));
        card.appendChild(top);

        card.appendChild(el('h3', 'wd-err-title', g.plainTitle || 'Phát sinh sự cố cần kiểm tra'));
        card.appendChild(el('p', 'wd-err-reason', g.plainReason || 'Người dùng thao tác gặp trục trặc tạm thời.'));

        var metaParts = [];
        metaParts.push('Ai gặp: ' + (g.lastActorLabel || 'Khách chưa đăng nhập'));
        metaParts.push('Màn hình: ' + (g.plainScreen || 'Trang web'));
        if (g.deviceLabel) metaParts.push('Thiết bị: ' + g.deviceLabel);
        metaParts.push('Gần nhất: ' + formatTime(g.lastSeenAt));
        card.appendChild(el('div', 'wd-err-meta', metaParts.join('  •  ')));

        var actions = el('div', 'wd-actions-row');
        if (g.repairKind && g.status !== 'resolved') {
          var repairBtn = el('button', 'wd-btn wd-btn-primary', '🔧 ' + (g.repairLabel || 'Tự chạy sửa lại'));
          repairBtn.type = 'button';
          repairBtn.setAttribute('data-testid', 'watchdog-repair-btn');
          repairBtn.addEventListener('click', function () {
            runGroupAction('repair', g.fingerprint, repairBtn);
          });
          actions.appendChild(repairBtn);
        }

        var copyBtn = el('button', 'wd-btn wd-btn-soft', '📋 Chép gửi AI sửa');
        copyBtn.type = 'button';
        copyBtn.setAttribute('data-testid', 'watchdog-copy-ai-btn');
        copyBtn.addEventListener('click', function () {
          copyText(g.aiPrompt || g.plainTitle).then(function () {
            var oldTxt = copyBtn.textContent;
            copyBtn.textContent = '✓ Đã chép';
            showToast('Đã chép sẵn mô tả lỗi chi tiết để bạn dán thẳng cho AI sửa.', false);
            setTimeout(function () { copyBtn.textContent = oldTxt; }, 2000);
          });
        });
        actions.appendChild(copyBtn);

        if (g.status !== 'resolved') {
          var agCardBtn = el('a', 'wd-btn wd-btn-soft', '☁️ Mở Antigravity');
          agCardBtn.href = (state.overview && state.overview.autofix && state.overview.autofix.cloudUrl) || 'https://antigravity.google.com';
          agCardBtn.target = '_blank';
          agCardBtn.rel = 'noopener noreferrer';
          agCardBtn.setAttribute('data-testid', 'watchdog-antigravity-btn');
          actions.appendChild(agCardBtn);

          var prepBtn = el('button', 'wd-btn wd-btn-primary', '🚀 Phát hành bản sửa');
          prepBtn.type = 'button';
          prepBtn.setAttribute('data-testid', 'watchdog-prepare-deploy-card-btn');
          prepBtn.addEventListener('click', function () {
            runAutofixCall({ action: 'prepare_deploy', fingerprint: g.fingerprint }, prepBtn).then(function () {
              var jr = document.getElementById('wd-autofix-jobs');
              if (jr && typeof jr.scrollIntoView === 'function') jr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
          });
          actions.appendChild(prepBtn);

          var doneBtn = el('button', 'wd-btn wd-btn-green', '✅ Đã xong');
          doneBtn.type = 'button';
          doneBtn.setAttribute('data-testid', 'watchdog-resolve-btn');
          doneBtn.addEventListener('click', function () {
            runGroupAction('resolve', g.fingerprint, doneBtn);
          });
          actions.appendChild(doneBtn);

          if (g.status !== 'muted') {
            var muteBtn = el('button', 'wd-btn', '🔕 Tạm ẩn 24h');
            muteBtn.type = 'button';
            muteBtn.setAttribute('data-testid', 'watchdog-mute-btn');
            muteBtn.addEventListener('click', function () {
              runGroupAction('mute', g.fingerprint, muteBtn);
            });
            actions.appendChild(muteBtn);
          }
        } else {
          var reopenBtn = el('button', 'wd-btn', 'Mở lại theo dõi');
          reopenBtn.type = 'button';
          reopenBtn.addEventListener('click', function () {
            runGroupAction('reopen', g.fingerprint, reopenBtn);
          });
          actions.appendChild(reopenBtn);
        }

        card.appendChild(actions);
        return card;
      }

      async function runGroupAction(action, fingerprint, btn) {
        if (btn) btn.disabled = true;
        try {
          var res = await apiJson('/api/ktn/watchdog/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: action, fingerprint: fingerprint })
          });
          showToast(res.message || 'Đã cập nhật trạng thái xử lý.', false);
          await loadOverview(false);
        } catch (err) {
          showToast(err.message || 'Không thể xử lý thao tác này.', true);
        } finally {
          if (btn) btn.disabled = false;
        }
      }

      async function loadOverview(silent) {
        if (silent && typeof document !== 'undefined' && document.hidden) return;
        if (state._overviewInFlight) return;
        state._overviewInFlight = true;
        try {
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var tId = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
          try {
            var data = await apiJson('/api/ktn/watchdog/overview', {
              cache: 'no-store',
              signal: ctrl ? ctrl.signal : undefined
            });
            state.overview = data;
            renderOverview();
          } finally {
            if (tId) clearTimeout(tId);
          }
        } catch (err) {
          if (!silent) showToast(err.message || 'Không tải được dữ liệu kiểm tra.', true);
        } finally {
          state._overviewInFlight = false;
        }
      }

      function toggleSettingsBox() {
        state.settingsOpen = !state.settingsOpen;
        renderOverview();
        if (state.settingsOpen) {
          var box = document.getElementById('wd-settings-box');
          if (box && typeof box.scrollIntoView === 'function') {
            box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      }

      document.getElementById('wd-toggle-settings-btn').addEventListener('click', toggleSettingsBox);
      document.getElementById('wd-telegram-status-pill').addEventListener('click', toggleSettingsBox);

      document.getElementById('wd-clear-role-btn').addEventListener('click', function () {
        state.selectedRole = 'all';
        renderOverview();
      });

      var tabEls = document.querySelectorAll('.wd-tab');
      for (var t = 0; t < tabEls.length; t++) {
        (function (tabEl) {
          tabEl.addEventListener('click', function () {
            state._tabUserChosen = true;
            state.selectedTab = tabEl.getAttribute('data-tab') || 'open';
            renderOverview();
          });
        })(tabEls[t]);
      }

      document.getElementById('wd-patrol-btn').addEventListener('click', async function () {
        var btn = this;
        btn.disabled = true;
        btn.textContent = 'Đang quét kiểm tra...';
        try {
          var res = await apiJson('/api/ktn/watchdog/patrol', { method: 'POST' });
          showToast(res.message || 'Đã quét xong toàn bộ trang công khai và dữ liệu vận hành.', false);
          await loadOverview(false);
        } catch (err) {
          showToast(err.message || 'Chưa hoàn tất lượt kiểm tra.', true);
        } finally {
          btn.disabled = false;
          btn.textContent = '🔍 Quét kiểm tra ngay';
        }
      });

      document.getElementById('wd-logout-btn').addEventListener('click', async function () {
        try {
          await fetch('/api/ktn/watchdog/logout', { method: 'POST', credentials: 'same-origin' });
        } catch (e) {}
        window.location.href = '/suc-khoe-web';
      });

      document.getElementById('wd-tg-token-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var inp = document.getElementById('wd-tg-token-input');
        var btn = document.getElementById('wd-tg-save-btn');
        var msg = document.getElementById('wd-tg-msg');
        var tokenVal = (inp.value || '').trim();
        if (!tokenVal) return;
        btn.disabled = true;
        btn.textContent = 'Đang kết nối Bot...';
        msg.classList.add('hidden');
        try {
          var res = await apiJson('/api/ktn/watchdog/telegram/configure', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ botToken: tokenVal })
          });
          inp.value = '';
          msg.textContent = res.message || 'Đã tạo xong nút kết nối! Hãy bấm nút xanh bên trên và nhấn Start trong Telegram.';
          msg.className = 'wd-alert-msg ok';
          await loadOverview(false);
          startPairingPoll();
        } catch (err) {
          msg.textContent = err.message || 'Mã Bot chưa đúng hoặc không nối được Telegram.';
          msg.className = 'wd-alert-msg err';
        } finally {
          btn.disabled = false;
          btn.textContent = 'Lưu & Tạo nút kết nối';
        }
      });

      document.getElementById('wd-tg-test-btn').addEventListener('click', async function () {
        var btn = this;
        btn.disabled = true;
        try {
          var res = await apiJson('/api/ktn/watchdog/telegram/test', { method: 'POST' });
          showToast(res.message || 'Đã gửi tin thử về Telegram của bạn!', false);
        } catch (err) {
          showToast(err.message || 'Chưa gửi được tin thử.', true);
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById('wd-tg-unpair-btn').addEventListener('click', async function () {
        var btn = this;
        btn.disabled = true;
        try {
          await apiJson('/api/ktn/watchdog/telegram/unpair', { method: 'POST' });
          showToast('Đã ngắt kết nối Telegram khỏi máy hiện tại.', false);
          await loadOverview(false);
        } catch (err) {
          showToast(err.message || 'Chưa ngắt kết nối được.', true);
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById('wd-passcode-set-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var inp = document.getElementById('wd-new-passcode-input');
        var btn = document.getElementById('wd-new-passcode-btn');
        var msg = document.getElementById('wd-passcode-msg');
        var val = (inp.value || '').trim();
        if (val.length < 6) return;
        btn.disabled = true;
        msg.classList.add('hidden');
        try {
          var res = await apiJson('/api/ktn/watchdog/passcode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newPasscode: val })
          });
          inp.value = '';
          document.body.setAttribute('data-needs-passcode', '0');
          msg.textContent = res.message || 'Đã lưu mã khóa riêng thành công.';
          msg.className = 'wd-alert-msg ok';
          await loadOverview(true);
        } catch (err) {
          msg.textContent = err.message || 'Chưa lưu được mã khóa riêng.';
          msg.className = 'wd-alert-msg err';
        } finally {
          btn.disabled = false;
        }
      });

      async function runAutofixCall(payload, btn) {
        if (btn) btn.disabled = true;
        try {
          var res = await apiJson('/api/ktn/watchdog/autofix', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          showToast(res.message || 'Đã cập nhật thao tác phát hành.', false);
          await loadOverview(false);
          return res;
        } catch (err) {
          showToast(err.message || 'Chưa thực hiện được thao tác này.', true);
          return null;
        } finally {
          if (btn) btn.disabled = false;
        }
      }

      document.getElementById('wd-autofix-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var inp = document.getElementById('wd-autofix-input');
        var btn = document.getElementById('wd-autofix-submit-btn');
        var textVal = (inp.value || '').trim();
        if (textVal.length < 4) {
          showToast('Hãy mô tả ngắn gọn việc cần làm (từ 4 ký tự).', true);
          return;
        }
        btn.disabled = true;
        try {
          var res = await apiJson('/api/ktn/watchdog/autofix', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'build_prompt', instruction: textVal })
          });
          if (res && res.prompt) {
            await copyText(res.prompt);
            var wrap = document.getElementById('wd-prompt-preview-wrap');
            var pre = document.getElementById('wd-prompt-preview-text');
            if (wrap && pre) {
              pre.textContent = res.prompt;
              wrap.classList.remove('hidden');
            }
            showToast('Đã chép đề bài chuẩn! Bấm Mở Antigravity Cloud rồi dán vào là AI làm ngay.', false);
          }
        } catch (err) {
          showToast(err.message || 'Chưa tạo được đề bài cho AI.', true);
        } finally {
          btn.disabled = false;
        }
      });

      var previewCopyBtn = document.getElementById('wd-prompt-preview-copy');
      if (previewCopyBtn) {
        previewCopyBtn.addEventListener('click', function () {
          var pre = document.getElementById('wd-prompt-preview-text');
          if (pre && pre.textContent) {
            copyText(pre.textContent).then(function () {
              showToast('Đã chép lại đề bài chuẩn.', false);
            });
          }
        });
      }

      var autoToggleBtn = document.getElementById('wd-autodeploy-toggle-btn');
      if (autoToggleBtn) {
        autoToggleBtn.addEventListener('click', async function () {
          var curAuto = !(state.overview && state.overview.autofix && state.overview.autofix.autoDeployOnMainCi === false);
          await runAutofixCall({ action: 'set_auto_deploy', enabled: !curAuto }, autoToggleBtn);
        });
      }

      document.getElementById('wd-deploy-check-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var inp = document.getElementById('wd-deploy-branch-input');
        var btn = document.getElementById('wd-prepare-deploy-btn');
        var branchVal = (inp && inp.value || '').trim();
        await runAutofixCall({ action: 'prepare_deploy', branch: branchVal }, btn);
      });

      loadOverview(false);
    })();
  </script>
</body>
</html>`;
}
