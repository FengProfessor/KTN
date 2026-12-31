// Trang tư vấn giữ cùng origin với website và API. Toàn bộ nội dung chat đi qua textContent.
function browser(staffMode, full, initialLang) {
  const root = document.querySelector('#content');
  const status = document.querySelector('#status');
  const isEn = !staffMode && String(initialLang || '').toLowerCase() === 'en';
  const activeLang = isEn ? 'en' : 'vi';
  const dollars = new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN', { style: 'currency', currency: 'VND' });
  const dates = new Intl.DateTimeFormat(isEn ? 'en-US' : 'vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
  const fmt = value => value ? dates.format(new Date(value)) : '—';
  const channels = { web: 'Web', messenger: 'Messenger', zalo_oa: 'Zalo' };
  const states = isEn
    ? { bot: 'Assistant active', waiting: 'Waiting for advisor', open: 'Advisor connected', closed: 'Closed' }
    : { bot: 'Trợ lý đang hỗ trợ', waiting: 'Chờ nhận', open: 'Đang tư vấn', closed: 'Đã đóng' };
  const outcomes = isEn
    ? { registered: 'Enrolled', declined: 'Declined', no_response: 'No response', other: 'Other' }
    : { registered:'Đã đăng ký', declined:'Từ chối', no_response:'Không phản hồi', other:'Khác' };
  const senders = isEn
    ? { customer: 'You', advisor: 'Advisor', manager: 'Manager', bot: 'KTN Assistant', system: 'KTN', external: 'Fanpage' }
    : { customer: 'Khách', advisor: 'Tư vấn viên', manager: 'Quản lý', bot: 'Trợ lý', system: 'KTN', external: 'Fanpage' };
  const langSwitchEl = document.getElementById('ktn-consult-lang-switch');
  if (langSwitchEl) {
    langSwitchEl.addEventListener('click', () => {
      const targetLang = isEn ? 'vi' : 'en';
      try { localStorage.setItem('ktn_app_lang', targetLang); } catch {}
      try { document.cookie = 'ktn_lang=' + targetLang + ';path=/;max-age=31536000;SameSite=Lax'; } catch {}
    });
  }
  const api = '/api/ktn/consultations/';
  let token = '';
  let actor;
  let advisors = [];
  let activeId = '';
  let filter = '';
  let requestId = '';
  let checkoutOrder = '';
  let lastThreadData = null;
  let rendering = false;
  const topSafeSessGet = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
  const topSafeSessSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };
  const topSafeSessRemove = k => { try { sessionStorage.removeItem(k); } catch {} };
  const nonce = new URLSearchParams(location.hash.slice(1));
  if (nonce.get('checkout')) topSafeSessSet('ktn_consult_checkout', nonce.get('checkout'));
  else if (topSafeSessGet('ktn_consult_checkout')) nonce.set('checkout', topSafeSessGet('ktn_consult_checkout'));
  const consultOnly = full && Boolean(nonce.get('checkout'));
  if (consultOnly) history.replaceState(null, '', location.pathname + location.search);
  let generation = 0;

  function node(tag, text = '', attrs = {}) {
    const element = document.createElement(tag);
    element.textContent = text;
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  function notify(text = '') {
    status.textContent = text;
  }

  async function call(path, method = 'GET', data) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (data) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + path, { method, headers, body: data ? JSON.stringify(data) : undefined, cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 401 && staffMode) {
        topSafeSessRemove('ktn_consult_staff');
      }
      throw Object.assign(new Error(result.message || (isEn ? 'Could not load data.' : 'Không tải được dữ liệu.')), { status: response.status });
    }
    return result;
  }

  function button(text, fn, attributes = {}) {
    const item = node('button', text, { type: 'button', ...attributes });
    item.addEventListener('click', async () => {
      item.disabled = true;
      notify();
      try { await fn(); } catch (error) { notify(error.message); } finally { item.disabled = false; }
    });
    return item;
  }

  function input(name, type, placeholder, attrs = {}) {
    return node('input', '', { name, type, placeholder, 'aria-label': placeholder, ...attrs });
  }

  function options(values, label, name) {
    const select = node('select', '', { 'aria-label': label, name: name || label });
    for (const [key, text] of values) select.append(node('option', text, { value: key }));
    return select;
  }

  function form(submit, fields, fn) {
    const element = node('form');
    const action = node('button', submit, { type: 'submit' });
    element.append(...fields, action);
    element.addEventListener('submit', async event => {
      event.preventDefault();
      action.disabled = true;
      notify();
      try { await fn(Object.fromEntries(new FormData(element).entries()), element); }
      catch (error) { notify(error.message); }
      finally { action.disabled = false; }
    });
    return element;
  }

  function showMessages(target, messages, channel = 'web') {
    target.replaceChildren(...messages.map(message => {
      const item = node('article', '', { class: 'message ' + message.sender });
      if (message.id) item.id = 'message-' + message.id;
      const senderLabel = message.sender === 'external' ? (channel === 'zalo_oa' ? 'Zalo OA' : 'Fanpage') : senders[message.sender];
      item.append(node('small', [senderLabel, message.actor_email, fmt(message.created_at),
        message.delivery && message.delivery !== 'sent' ? (message.delivery_note || (isEn ? 'Sending' : 'Đang gửi')) : ''].filter(Boolean).join(' · ')),
      node('p', message.body));
      // Hiển thị mã QR chuyển khoản inline ngay trong khung chat.
      const qr = message.sender !== 'customer' && /(https:\/\/img\.vietqr\.io\/[^\s)]+)/.exec(message.body || '');
      if (qr) {
        const qrCard = node('div', '', { class: 'qr-card' });
        qrCard.append(node('img', '', { src: qr[1], alt: isEn ? 'Bank transfer QR code' : 'Mã QR chuyển khoản', class: 'qr-inline', loading: 'lazy' }));
        item.append(qrCard, link(isEn ? 'Open bank transfer QR code' : 'Xem mã QR chuyển khoản', qr[1]));
      }
      const checkoutMatch = /(?:https?:\/\/[^\s]+)?(\/(?:en\/)?tu-van#checkout=[^\s]+)/.exec(message.body || '');
      if (checkoutMatch) {
        try {
          const parsed = new URL(checkoutMatch[0], location.origin);
          if (parsed.origin === location.origin && (parsed.pathname === '/tu-van' || parsed.pathname === '/en/tu-van')) {
            item.append(link(isEn ? 'Open course enrollment page' : 'Mở trang đăng ký khóa học', (isEn ? '/en/tu-van' : '/tu-van') + parsed.hash));
          }
        } catch { /* Bỏ qua URL không hợp lệ. */ }
      }
      return item;
    }));
  }

  function link(text, path) {
    return node('a', text, { href: path });
  }

  function paymentBox(container, result) {
    const payment = result.payment;
    if (!payment) return;
    const qr = new URL(payment.qrUrl);
    if (qr.origin !== 'https://img.vietqr.io') return;
    const paid = result.paymentStatus === 'paid';
    const reported = result.paymentSubStatus === 'customer_reported';
    container.replaceChildren(node('h2', (isEn ? 'Enrollment #' : 'Đăng ký #') + result.id),
      node('p', paid ? (result.accessStatus === 'approved' ? (isEn ? 'Course unlocked. Check your email or sign in now.' : 'Đã mở khóa. Đăng nhập vào học ngay hoặc kiểm tra email.') : (isEn ? 'Payment received. Unlocking your course shortly.' : 'Đã nhận tiền. KTN đang mở khóa.')) :
        result.paymentStatus === 'refunded' ? (isEn ? 'Refunded.' : 'Đã hoàn tiền.') : result.paymentStatus === 'cancelled' ? (isEn ? 'Cancelled.' : 'Đã hủy.') : (isEn ? 'Waiting for bank transfer' : 'Chờ chuyển khoản')));
    if (!paid && !['refunded','cancelled'].includes(result.paymentStatus)) {
      container.append(node('img', '', { src: qr.href, alt: isEn ? 'Bank transfer QR code' : 'Mã QR chuyển khoản', width: '230', height: '260' }),
        node('p', payment.bankName + ' · ' + payment.accountNo + ' · ' + payment.accountName),
        node('p', dollars.format(result.amount) + (isEn ? ' · Transfer memo: ' : ' · Nội dung CK: ') + payment.transferContent),
        node('small', isEn
          ? 'After transferring, click below so our team can verify your bank statement and activate your course within 5–15 minutes (business hours).'
          : 'Sau khi chuyển khoản, bấm nút bên dưới để Quản lý đối chiếu sao kê và kích hoạt khóa học trong 5–15 phút (giờ làm việc).'));
      const confirmBtn = button(
        reported
          ? (isEn ? 'Transfer reported — Pending verification' : 'Đã báo chuyển khoản — Đang chờ duyệt')
          : (isEn ? 'I have transferred — Notify manager' : 'Tôi đã chuyển khoản — Báo Quản lý duyệt'),
        async () => {
          const confirmed = await call('web/confirm-transfer', 'POST', { orderId: result.id });
          paymentBox(container, { ...result, ...confirmed, paymentSubStatus: 'customer_reported' });
        },
        { class: 'chip', ...(reported ? { disabled: '' } : {}) }
      );
      if (reported) confirmBtn.disabled = true;
      container.append(confirmBtn);
    }
    if (result.accessStatus === 'approved') container.append(link(isEn ? 'Sign in to study' : 'Đăng nhập học', isEn ? '/hoc?lang=en' : '/hoc'));
  }

  async function checkout(container, onCatalogLoaded) {
    const catalogData = await call('web/catalog?lang=' + activeLang);
    const { courses, checkoutEnabled } = catalogData;
    if (onCatalogLoaded) onCatalogLoaded(catalogData);
    const picker = options([['', isEn ? 'Select a video course' : 'Chọn khóa video'], ...courses.map(course => [course.id, [course.title, dollars.format(course.price), course.duration].filter(Boolean).join(' · ')])],
      isEn ? 'Course' : 'Khóa học', 'courseId');
    picker.required = true;
    picker.value = courses.some(course => course.id === nonce.get('course')) ? nonce.get('course') : '';
    const durationPicker = options([['1m', isEn ? '1 month · 360,000 VND' : '1 tháng · 360.000 đ'], ['3m', isEn ? '3 months · 1,080,000 VND' : '3 tháng · 1.080.000 đ']],
      isEn ? 'Duration' : 'Thời hạn', 'durationPreset');
    const syncDurationPicker = () => {
      const selected = courses.find(c => c.id === picker.value);
      if (!selected || selected.isBundle) {
        durationPicker.hidden = Boolean(selected?.isBundle);
        return;
      }
      durationPicker.hidden = false;
      const m1 = Number(selected.monthlyPrice || selected.price || 360000);
      const m3 = Number(selected.combo3MonthsPrice || (m1 * 3));
      durationPicker.options[0].textContent = (isEn ? '1 month · ' : '1 tháng · ') + dollars.format(m1);
      durationPicker.options[1].textContent = (isEn ? '3 months · ' : '3 tháng · ') + dollars.format(m3);
    };
    picker.addEventListener('change', syncDurationPicker);
    syncDurationPicker();
    const payment = node('section');
    const fields = [picker, durationPicker, input('name','text',isEn ? 'Student full name' : 'Họ tên học viên',{ required:'', maxlength:120 }),
      input('email','email',isEn ? 'Email for student account' : 'Email tài khoản học',{ required:'', maxlength:254 }),
      input('phone','tel',isEn ? 'Parent phone number' : 'Số điện thoại phụ huynh',{ required:'', maxlength:30 }),
      node('small', isEn ? 'KTN uses these details to create your account and verify your bank transfer.' : 'KTN dùng thông tin này để tạo tài khoản học và đối chiếu chuyển khoản.')];
    const safeStorageGet = (storeObj, k) => { try { return storeObj.getItem(k) || ''; } catch { return ''; } };
    const safeStorageSet = (storeObj, k, v) => { try { storeObj.setItem(k, v); } catch {} };
    let previous = '';
    const orderStorage = 'ktn_consult_order:' + (token.split('.')[1] || '');
    const refreshPayment = async () => {
      const result = await call('web/status?id=' + checkoutOrder);
      paymentBox(payment, result);
    };
    const buy = form(isEn ? 'Generate bank transfer QR' : 'Tạo mã QR chuyển khoản', fields, async data => {
      const selected = courses.find(c => c.id === picker.value);
      const payload = {
        ...data,
        durationPreset: selected?.isBundle ? 'unlimited' : (data.durationPreset || '1m'),
        requestId
      };
      const key = JSON.stringify(payload);
      if (key !== previous) requestId = crypto.randomUUID();
      previous = key;
      const result = await call('web/order', 'POST', { ...payload, requestId });
      checkoutOrder = result.id;
      safeStorageSet(sessionStorage, orderStorage, result.id);
      paymentBox(payment, result);
    });
    checkoutOrder = safeStorageGet(sessionStorage, orderStorage) || (Array.isArray(lastThreadData?.orders) && lastThreadData.orders[0]?.id ? lastThreadData.orders[0].id : '');
    if (checkoutOrder || (nonce.get('course') && picker.value)) container.hidden = false;
    const details = node('details', '', consultOnly ? { open:'' } : {});
    details.append(node('summary', isEn ? 'Enroll in a video course' : 'Đăng ký khóa video'), buy);
    container.append(payment);
    if (checkoutEnabled && courses.length) {
      if (!consultOnly) {
        const collapseBtn = button(isEn ? 'Hide enrollment form' : 'Thu gọn bảng đăng ký', () => { container.hidden = true; }, { class: 'chip', type: 'button' });
        container.prepend(collapseBtn, details);
      } else {
        container.prepend(details);
      }
    } else if (consultOnly && !checkoutOrder) container.append(node('p', isEn ? 'Online checkout is temporarily paused. Please contact a KTN advisor.' : 'Thanh toán trực tuyến đang tạm ngưng. Liên hệ tư vấn viên KTN.'));
    if (checkoutOrder) await refreshPayment();
    setInterval(() => {
      if (checkoutOrder && !document.hidden) void refreshPayment().catch(() => {});
    }, 6500);
  }

  const safeLocalGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const safeLocalSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const safeLocalRemove = k => { try { localStorage.removeItem(k); } catch {} };
  const safeSessGet = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
  const safeSessSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };
  const safeSessRemove = k => { try { sessionStorage.removeItem(k); } catch {} };

  async function customer() {
    token = (consultOnly ? nonce.get('checkout') : safeLocalGet('ktn_consult_web')) || '';
    const chat = node('section', '', { class: 'panel' });
    const registration = node('section', '', { class: 'panel registration-panel' });
    const chatToolbar = node('div', '', { class: 'chat-toolbar' });
    const stateBadge = node('p', '', { class: 'status-badge' });
    const verifiedCard = node('div', '', { class: 'verified-card', hidden: '' });
    const ticketBanner = node('div', '', { class: 'ticket-banner', hidden: '' });
    const messages = node('div', '', { class: 'messages', 'aria-live': 'polite' });
    const quickBar = node('div', '', { class: 'quick-replies', role: 'group', 'aria-label': isEn ? 'Quick consultation & support menu' : 'Menu tư vấn & hỗ trợ nhanh' });
    const waitingFallback = node('div', '', { class: 'waiting-fallback', hidden: '' });
    const ticketCategoryLabels = isEn
      ? {
          tuyen_sinh: 'Admissions',
          nghi_hoc: 'Leave',
          hoc_bu: 'Make-up class',
          bao_luu: 'Hold',
          hoc_phi: 'Tuition',
          khieu_nai: 'Feedback',
          ky_thuat: 'Tech support',
          khac: 'Other'
        }
      : {
          tuyen_sinh: 'Tuyển sinh',
          nghi_hoc: 'Nghỉ học',
          hoc_bu: 'Học bù',
          bao_luu: 'Bảo lưu',
          hoc_phi: 'Học phí',
          khieu_nai: 'Khiếu nại',
          ky_thuat: 'Kỹ thuật',
          khac: 'Khác'
        };
    const webStates = isEn
      ? {
          bot: 'KTN Assistant online',
          waiting: 'Connecting to a live advisor...',
          open: 'KTN Advisor assisting live',
          closed: 'Consultation ended'
        }
      : {
          bot: 'Trợ lý KTN trực tuyến',
          waiting: 'Đang kết nối tư vấn viên trực tuyến...',
          open: 'Tư vấn viên KTN đang hỗ trợ trực tiếp',
          closed: 'Phiên tư vấn đã kết thúc'
        };
    let quickSignature = '';
    let sendQuickHandler = null;
    let activeBotFlow = null;
    let lastRecommendedCourseId = '';
    lastThreadData = null;
    let currentStatus = 'bot';
    const buildFlowRootButtons = flow => {
      const rb = flow?.root_buttons;
      if (!rb) return null;
      const items = [
        [rb.kids, 'FLOW_KIDS'],
        ...(isEn ? [] : [[rb.giasu || 'Gia sư 1:1 (Lớp 1→12)', 'FLOW_GIASU']]),
        [rb.adult, 'FLOW_ADULT'],
        [rb.support || (isEn ? 'Student Support (Schedule · Leave · Tuition)' : 'Hỗ trợ học viên (Lịch · Nghỉ · Bù · Học phí)'), 'FLOW_SUPPORT'],
        [rb.trial, 'FLOW_TRIAL'],
        [rb.handoff, 'MENU_HANDOFF']
      ].filter(([label]) => Boolean(label));
      return items.length ? items.map(([label, cmd]) => ({ id: cmd, label, payload: cmd })) : null;
    };
    const syncQuickBar = data => {
      lastRecommendedCourseId = String(data?.leadMeta?.recommended_course_id || lastRecommendedCourseId || '');
      if (data?.status && data.status !== 'bot') {
        quickBar.hidden = true;
        if (quickSignature !== 'hidden') {
          quickSignature = 'hidden';
          quickBar.replaceChildren();
        }
        return;
      }
      quickBar.hidden = false;
      const useFlowRoot = Boolean(
        activeBotFlow &&
        !data?.leadMeta?.flow_step &&
        !data?.leadMeta?.menu_state &&
        !data?.leadMeta?.recommended_course_id
      );
      const effectiveReplies = useFlowRoot ? (buildFlowRootButtons(activeBotFlow) || data?.quickReplies) : data?.quickReplies;
      if (!Array.isArray(effectiveReplies)) return;
      if (!effectiveReplies.length) {
        quickBar.hidden = true;
        if (quickSignature !== 'empty') {
          quickSignature = 'empty';
          quickBar.replaceChildren();
        }
        return;
      }
      const sig = JSON.stringify(effectiveReplies);
      if (sig === quickSignature) return;
      quickSignature = sig;
      quickBar.replaceChildren(...effectiveReplies.map(item => {
        const label = item.label || item.title || '';
        const cmd = item.action || item.id || item.payload || 'MENU_ROOT';
        const next = cmd === 'MENU_FAQ' ? 'MENU_FAQ' : cmd === 'MENU_ROOT' ? 'MENU_ROOT' : null;
        return button(label, () => sendQuickHandler && sendQuickHandler(label, cmd, next), { class: 'chip', 'data-menu': cmd });
      }));
    };
    let snapshot = '';
    const begin = async () => {
      let sourceTag = '';
      let initialFlowStep = '';
      let attribution = null;
      try {
        const sp = new URLSearchParams(window.location.search || '');
        const nguon = sp.get('nguon') || '';
        const flowParam = (sp.get('flow') || '').toLowerCase().trim();
        const capParam = (sp.get('cap') || '').toLowerCase().trim();
        const bai = sp.get('bai') || '';
        const ref = sp.get('ref') || '';
        const rawAttr = localStorage.getItem('ktn_attr_v1');
        if (rawAttr) {
          try { attribution = JSON.parse(rawAttr); } catch {}
        }
        const slugFromAttr = (attribution && (attribution.last_touch?.blog_slug || attribution.first_touch?.blog_slug)) || '';
        if (bai) {
          sourceTag = (nguon ? `${nguon}:${bai}` : `blog:${bai}`).slice(0, 140);
        } else if (ref) {
          sourceTag = `ref:${ref}`.slice(0, 140);
        } else if (slugFromAttr) {
          sourceTag = `blog:${slugFromAttr}`.slice(0, 140);
        } else if (nguon) {
          sourceTag = nguon.slice(0, 140);
        } else if (sp.get('utm_source')) {
          sourceTag = `${sp.get('utm_source')}${sp.get('utm_campaign') ? ':' + sp.get('utm_campaign') : ''}`.slice(0, 140);
        }
        if (nguon.toLowerCase() === 'gia-su' || flowParam === 'giasu' || flowParam === 'gia-su') {
          if (capParam === 'cap1' || capParam === 'tieu-hoc') initialFlowStep = 'FLOW_GIASU_CAP1';
          else if (capParam === 'cap2' || capParam === 'thcs') initialFlowStep = 'FLOW_GIASU_CAP2';
          else if (capParam === 'cap3' || capParam === 'thpt') initialFlowStep = 'FLOW_GIASU_CAP3';
          else initialFlowStep = 'FLOW_GIASU';
        }
      } catch {}
      const result = await call('web/start', 'POST', {
        sourceTag,
        attribution,
        lang: activeLang,
        ...(initialFlowStep ? { initialFlowStep } : {})
      });
      token = result.token;
      safeLocalSet('ktn_consult_web', token);
    };
    let leadDetailsRef = null;
    let phoneInputRef = null;
    let newChatBtnRef = null;
    const refresh = async () => {
      const data = await call('web/thread?lang=' + activeLang);
      lastThreadData = data;
      const convPart = token.split('.')[1] || '';
      if (convPart && Array.isArray(data.orders) && data.orders.length > 0 && data.orders[0].id) {
        if (!safeSessGet('ktn_consult_order:' + convPart)) {
          safeSessSet('ktn_consult_order:' + convPart, data.orders[0].id);
        }
        if (!consultOnly) registration.hidden = false;
      }
      currentStatus = data.status || 'bot';
      stateBadge.textContent = webStates[data.status] || states[data.status] || '';
      if (newChatBtnRef) {
        newChatBtnRef.textContent = data.status === 'closed'
          ? (isEn ? '+ Start new chat' : '+ Bắt đầu hội thoại mới')
          : (isEn ? '+ New chat' : '+ Hội thoại mới');
      }
      if (data.verifiedCustomer) {
        const vc = data.verifiedCustomer;
        const firstClass = Array.isArray(vc.classes) && vc.classes[0] ? vc.classes[0] : null;
        const classInfo = firstClass
          ? [firstClass.code, firstClass.scheduleText].filter(Boolean).join(' · ')
          : '';
        verifiedCard.textContent = [(isEn ? 'Verified: ' : 'Đã xác minh: ') + (vc.name || (isEn ? 'KTN Student' : 'Học viên KTN')), vc.studentCode, classInfo]
          .filter(Boolean)
          .join(' · ');
        verifiedCard.hidden = false;
      } else {
        verifiedCard.hidden = true;
        verifiedCard.textContent = '';
      }
      if (data.activeTicket && data.activeTicket.ticketCode) {
        const catText = ticketCategoryLabels[data.activeTicket.category] || data.activeTicket.category || (isEn ? 'Support' : 'Hỗ trợ');
        ticketBanner.textContent = (isEn ? 'Ticket ' : 'Phiếu ') + data.activeTicket.ticketCode + ' · ' + catText;
        ticketBanner.hidden = false;
      } else {
        ticketBanner.hidden = true;
        ticketBanner.textContent = '';
      }
      syncQuickBar(data);
      const hasHumanReply = Array.isArray(data.messages) && data.messages.some(m => m.sender === 'advisor' || m.sender === 'manager');
      const queuedMs = data.queuedAt ? Date.parse(data.queuedAt) : NaN;
      waitingFallback.hidden = !(data.status === 'waiting' && !hasHumanReply && Number.isFinite(queuedMs) && (Date.now() - queuedMs > 60000));
      const next = JSON.stringify(data.messages);
      if (next !== snapshot) {
        snapshot = next;
        showMessages(messages, data.messages, 'web');
        if (!data.messages.length) {
          messages.append(
            node(
              'p',
              activeBotFlow?.welcome_message ||
                (isEn
                  ? 'Hello! I am the Little Kongzi Academy (KTN) Advisor & Support Assistant. Would you like help choosing a Chinese course or support with schedules, leave, or tuition?'
                  : 'Chào anh/chị! Em là Trợ lý Tư vấn & Hỗ trợ KTN. Anh/chị cần tìm khóa học hay hỗ trợ lịch học, nghỉ học, học bù, học phí ạ?')
            )
          );
        }
        messages.scrollTop = messages.scrollHeight;
      }
      return data;
    };
    if (!consultOnly) {
      root.replaceChildren(chat);
      const leadDetails = node('details', '', { class: 'lead-capture', hidden: '' });
      const phoneInput = input('phone', 'tel', isEn ? 'Phone number (e.g., 0901234567)' : 'Số điện thoại (VD: 0901234567)', { required: '', maxlength: 30 });
      leadDetailsRef = leadDetails;
      phoneInputRef = phoneInput;
      registration.hidden = !nonce.get('course') && !safeSessGet('ktn_consult_order:' + (token.split('.')[1] || ''));
      const fallbackLeadBtn = button(isEn ? 'Leave phone if busy' : 'Để lại SĐT nếu bận', () => {
        leadDetails.hidden = false;
        leadDetails.open = true;
        phoneInput.focus();
      }, { class: 'chip', type: 'button' });
      waitingFallback.append(node('small', isEn ? 'Our advisors are briefly busy — you can keep waiting here or ' : 'Tư vấn viên đang bận một chút — anh/chị có thể tiếp tục chờ trên web hoặc '), fallbackLeadBtn);
      const leadForm = form(isEn ? 'Submit contact request' : 'Gửi thông tin liên hệ', [
        input('name', 'text', isEn ? 'Parent / student full name' : 'Họ tên phụ huynh / học viên', { maxlength: 120 }),
        phoneInput,
        options(isEn
          ? [
              ['Preschool (Ages 5–6)', 'Preschool (Ages 5–6)'],
              ['Primary (Ages 7–11)', 'Primary (Ages 7–11)'],
              ['Teens (Ages 12–18)', 'Teens (Ages 12–18)'],
              ['Working Adult 1:1', 'Working Adult 1:1']
            ]
          : [
              ['Mầm non (5–6 tuổi)', 'Mầm non (5–6 tuổi)'],
              ['Tiểu học (7–11 tuổi)', 'Tiểu học (7–11 tuổi)'],
              ['Thiếu niên (12–18 tuổi)', 'Thiếu niên (12–18 tuổi)'],
              ['Người đi làm 1:1', 'Người đi làm 1:1']
            ], isEn ? 'Learner group' : 'Đối tượng học', 'targetGroup'),
        input('goal', 'text', isEn ? 'Learning goal (speaking, HSK/YCT, business...)' : 'Mục tiêu học (giao tiếp, HSK/YCT, công việc...)', { maxlength: 200 }),
        input('timeslot', 'text', isEn ? 'Preferred time to contact / trial' : 'Khung giờ tiện liên hệ / học thử', { maxlength: 100 })
      ], async (data, element) => {
        const cleanedPhone = String(data.phone || '').trim().replace(/[ .-]/g, '');
        if (!/^(0|\+84)[35789]\d{8}$/.test(cleanedPhone)) {
          throw new Error(isEn ? 'Enter a valid Vietnamese phone number (10 digits starting with 03, 05, 07, 08, 09 or +84).' : 'Nhập số điện thoại Việt Nam hợp lệ (10 số bắt đầu bằng 03, 05, 07, 08, 09 hoặc +84).');
        }
        const summary = [
          (isEn ? 'Track: ' : 'Nhu cầu: ') + (data.targetGroup || (isEn ? 'Course consultation' : 'Tư vấn khóa học')),
          data.name && (isEn ? 'Name: ' : 'Họ tên: ') + data.name,
          (isEn ? 'Phone: ' : 'SĐT: ') + cleanedPhone,
          data.goal && (isEn ? 'Goal: ' : 'Mục tiêu: ') + data.goal,
          data.timeslot && (isEn ? 'Timeslot: ' : 'Khung giờ: ') + data.timeslot
        ].filter(Boolean).join(' · ');
        await call('web/message', 'POST', {
          body: summary,
          requestId: crypto.randomUUID(),
          menuCommand: 'MENU_NEED_PHONE',
          lang: activeLang,
          lead: { name: data.name || '', phone: cleanedPhone, targetGroup: data.targetGroup || '', goal: data.goal || '', timeslot: data.timeslot || '' }
        });
        element.reset();
        leadDetails.open = false;
        leadDetails.hidden = true;
        await refresh();
      });
      leadDetails.append(node('summary', isEn ? 'Leave learning inquiry & phone number' : 'Để lại nhu cầu & số điện thoại'), leadForm);
      const verifyDetails = node('details', '', { class: 'support-capture', hidden: '' });
      const verifyPhoneInput = input('phone', 'tel', isEn ? 'Student / parent phone (e.g., 0912345678)' : 'SĐT học viên / phụ huynh (VD: 0912345678)', { required: '', maxlength: 30 });
      const verifyForm = form(isEn ? 'Verify now' : 'Xác minh ngay', [verifyPhoneInput], async (data, element) => {
        const cleanedPhone = String(data.phone || '').trim().replace(/[ .-]/g, '');
        if (!/^(0|\+84)[35789]\d{8}$/.test(cleanedPhone)) {
          throw new Error(isEn ? 'Enter a valid Vietnamese mobile number (10 digits starting with 03, 05, 07, 08, 09 or +84).' : 'Nhập SĐT di động Việt Nam hợp lệ (10 số bắt đầu bằng 03, 05, 07, 08, 09 hoặc +84).');
        }
        const res = await call('web/verify-phone', 'POST', { phone: cleanedPhone });
        if (res?.verified && res?.customer) {
          notify((isEn ? 'Verified profile: ' : 'Đã xác minh hồ sơ: ') + (res.customer.name || (isEn ? 'KTN Student' : 'Học viên KTN')) + '.');
          element.reset();
          verifyDetails.open = false;
          verifyDetails.hidden = true;
          await refresh();
        } else {
          notify(isEn ? 'No student record matched this phone number. You can submit a support request below.' : (res?.message || 'Chưa tìm thấy hồ sơ gắn với số điện thoại này. Bạn có thể tạo phiếu hỗ trợ bên dưới.'));
        }
      });
      verifyDetails.append(node('summary', isEn ? 'Verify student / parent phone number' : 'Xác minh SĐT học viên / phụ huynh'), verifyForm);

      const ticketDetails = node('details', '', { class: 'support-capture', hidden: '' });
      const ticketCategorySelect = options(isEn
        ? [
            ['nghi_hoc', 'Leave request'],
            ['hoc_bu', 'Make-up class'],
            ['bao_luu', 'Course hold'],
            ['hoc_phi', 'Tuition'],
            ['ky_thuat', 'Technical issue'],
            ['khieu_nai', 'Feedback'],
            ['khac', 'Other']
          ]
        : [
            ['nghi_hoc', 'Nghỉ học'],
            ['hoc_bu', 'Học bù'],
            ['bao_luu', 'Bảo lưu'],
            ['hoc_phi', 'Học phí'],
            ['ky_thuat', 'Kỹ thuật'],
            ['khieu_nai', 'Khiếu nại'],
            ['khac', 'Khác']
          ], isEn ? 'Support category' : 'Nhóm yêu cầu hỗ trợ', 'category');
      const ticketSummaryInput = node('textarea', '', {
        name: 'summary',
        rows: 2,
        required: '',
        maxlength: 1000,
        'aria-label': isEn ? 'Support request details' : 'Nội dung yêu cầu hỗ trợ',
        placeholder: isEn ? 'Example: Request leave for Friday evening and arrange a make-up session...' : 'Ví dụ: Xin nghỉ học tối thứ 6 và nhờ xếp lịch học bù...'
      });
      const ticketClassInput = input('classCode', 'text', isEn ? 'Class code (optional)' : 'Mã lớp (không bắt buộc)', { maxlength: 60 });
      const ticketDateInput = input('preferredDate', 'date', isEn ? 'Preferred date (optional)' : 'Ngày mong muốn (không bắt buộc)');
      const ticketForm = form(isEn ? 'Submit support request' : 'Tạo phiếu hỗ trợ', [
        ticketCategorySelect,
        ticketSummaryInput,
        ticketClassInput,
        ticketDateInput
      ], async (data, element) => {
        const summaryText = String(data.summary || '').trim();
        if (!summaryText) throw new Error(isEn ? 'Please enter your support request details.' : 'Vui lòng nhập nội dung yêu cầu hỗ trợ.');
        const res = await call('web/ticket', 'POST', {
          category: data.category || 'khac',
          summary: summaryText,
          ...(String(data.classCode || '').trim() ? { classCode: String(data.classCode).trim() } : {}),
          ...(String(data.preferredDate || '').trim() ? { preferredDate: String(data.preferredDate).trim() } : {})
        });
        notify(isEn
          ? 'Support request ' + (res?.ticket?.ticketCode || '') + ' created. A KTN advisor will follow up soon.'
          : 'Đã tạo phiếu hỗ trợ ' + (res?.ticket?.ticketCode || '') + '. Tư vấn viên KTN sẽ xử lý sớm nhất.');
        element.reset();
        ticketDetails.open = false;
        ticketDetails.hidden = true;
        await refresh();
      });
      ticketDetails.append(node('summary', isEn ? 'Submit support request (Leave · Make-up · Hold · Tuition)' : 'Gửi yêu cầu hỗ trợ (Nghỉ · Học bù · Bảo lưu · Học phí)'), ticketForm);

      const startNewConversation = async () => {
        const oldConvId = token.split('.')[1] || '';
        safeLocalRemove('ktn_consult_web');
        if (oldConvId) safeSessRemove('ktn_consult_order:' + oldConvId);
        token = '';
        snapshot = '';
        quickSignature = '';
        lastRecommendedCourseId = '';
        lastThreadData = null;
        currentStatus = 'bot';
        waitingFallback.hidden = true;
        leadDetails.open = false;
        leadDetails.hidden = true;
        verifyDetails.open = false;
        verifyDetails.hidden = true;
        ticketDetails.open = false;
        ticketDetails.hidden = true;
        verifiedCard.hidden = true;
        verifiedCard.textContent = '';
        ticketBanner.hidden = true;
        ticketBanner.textContent = '';
        registration.hidden = true;
        notify('');
        await begin();
        await refresh();
      };
      const newChatBtn = button(isEn ? '+ New chat' : '+ Hội thoại mới', startNewConversation, {
        class: 'chip chip-new',
        'data-action': 'new-conversation'
      });
      newChatBtnRef = newChatBtn;
      chatToolbar.append(stateBadge, newChatBtn);
      const refreshAfterSend = async () => {
        const d = await refresh();
        if (d?.status === 'bot' && d.messages?.[d.messages.length - 1]?.sender === 'customer') {
          setTimeout(() => { void refresh().catch(() => {}); }, 450);
          setTimeout(() => { void refresh().catch(() => {}); }, 1000);
        }
      };
      const sendQuick = async (label, menuCommand, nextMenu) => {
        if (menuCommand === 'OPEN_VERIFY_FORM') {
          verifyDetails.hidden = false;
          verifyDetails.open = true;
          ticketDetails.hidden = true;
          verifyPhoneInput.focus();
          return;
        }
        if (menuCommand === 'OPEN_TICKET_FORM') {
          ticketDetails.hidden = false;
          ticketDetails.open = true;
          verifyDetails.hidden = true;
          ticketSummaryInput.focus();
          return;
        }
        if (menuCommand === 'OPEN_ORDER_FORM') {
          registration.hidden = false;
          const coursePicker = registration.querySelector('select[name="courseId"]');
          if (lastRecommendedCourseId && coursePicker && [...coursePicker.options].some(o => o.value === lastRecommendedCourseId)) {
            coursePicker.value = lastRecommendedCourseId;
          }
          const orderDetails = registration.querySelector('details');
          if (orderDetails) {
            orderDetails.open = true;
            orderDetails.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
        if (nextMenu && !activeBotFlow) renderQuickMenu(nextMenu);
        if (menuCommand === 'MENU_NEED_PHONE') {
          leadDetails.hidden = false;
          leadDetails.open = true;
          phoneInput.focus();
        }
        await call('web/message', 'POST', { body: label, requestId: crypto.randomUUID(), menuCommand, lang: activeLang });
        await refreshAfterSend();
      };
      sendQuickHandler = sendQuick;
      const menuItems = isEn
        ? {
            MENU_ROOT: [
              ['Choose a course', 'MENU_FAQ', 'MENU_FAQ'],
              ['Tuition & plans', 'MENU_FAQ', 'MENU_FAQ'],
              ['Bank transfer guide', 'MENU_PAYMENT', null],
              ['Leave inquiry & phone', 'MENU_NEED_PHONE', null],
              ['Talk to an advisor', 'MENU_HANDOFF', null]
            ],
            MENU_FAQ: [
              ['Kids roadmap (ages 5–18)', 'MENU_FAQ', null],
              ['Working adults 1:1', 'MENU_FAQ', null],
              ['Study format & devices', 'MENU_FAQ', null],
              ['HSK / YCT exams', 'MENU_FAQ', null],
              ['← Main menu', 'MENU_ROOT', 'MENU_ROOT']
            ]
          }
        : {
            MENU_ROOT: [
              ['Chọn khóa học', 'MENU_FAQ', 'MENU_FAQ'],
              ['Học phí & Ưu đãi', 'MENU_FAQ', 'MENU_FAQ'],
              ['Hướng dẫn chuyển khoản', 'MENU_PAYMENT', null],
              ['Để lại nhu cầu & SĐT', 'MENU_NEED_PHONE', null],
              ['Gặp tư vấn viên', 'MENU_HANDOFF', null]
            ],
            MENU_FAQ: [
              ['Lộ trình trẻ em (5–18 tuổi)', 'MENU_FAQ', null],
              ['Tiếng Trung người đi làm 1:1', 'MENU_FAQ', null],
              ['Hình thức học & thiết bị', 'MENU_FAQ', null],
              ['Lịch thi HSK / YCT', 'MENU_FAQ', null],
              ['← Menu chính', 'MENU_ROOT', 'MENU_ROOT']
            ]
          };
      function renderQuickMenu(mode) {
        const entries = menuItems[mode] || menuItems.MENU_ROOT;
        quickSignature = mode;
        quickBar.hidden = false;
        quickBar.replaceChildren(...entries.map(([label, cmd, next]) =>
          button(label, () => sendQuick(label, cmd, next), { class: 'chip', 'data-menu': cmd })));
      }
      renderQuickMenu('MENU_ROOT');
      if (!token) await begin();
      try { await refresh(); } catch (error) {
        if (![401,404].includes(error.status)) throw error;
        await begin();
        await refresh();
      }
      let messageId = '';
      let lastBody = '';
      const bodyArea = node('textarea', '', {
        name: 'body',
        rows: 1,
        'aria-label': isEn ? 'Consultation message' : 'Nội dung tư vấn',
        placeholder: isEn ? 'Type your question or choose a quick option above...' : 'Nhắn câu hỏi hoặc chọn nút phía trên...',
        maxlength: 4000,
        required: ''
      });
      const composer = form(isEn ? 'Send' : 'Gửi', [bodyArea], async (data, element) => {
        if (lastBody !== data.body || !messageId) messageId = crypto.randomUUID();
        lastBody = data.body;
        await call('web/message','POST',{ body:data.body, requestId:messageId, lang: activeLang });
        element.reset();
        messageId = '';
        await refreshAfterSend();
      });
      composer.className = 'composer-row';
      bodyArea.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          composer.requestSubmit();
        }
      });
      chat.append(chatToolbar, verifiedCard, ticketBanner, messages, quickBar, waitingFallback, verifyDetails, ticketDetails, leadDetails, composer);
      const schedulePoll = () => setTimeout(async () => {
        if (!document.hidden) { try { await refresh(); } catch {} }
        schedulePoll();
      }, currentStatus === 'waiting' || currentStatus === 'open' ? 2000 : 4500);
      schedulePoll();
      root.append(registration);
    } else {
      root.replaceChildren(registration);
    }
    if (consultOnly) {
      const exit = button(isEn ? 'Start consultation chat' : 'Bắt đầu tư vấn trên web',async () => {
        topSafeSessRemove('ktn_consult_checkout');
        location.reload();
      });
      root.append(exit);
    }
    if (full) await checkout(registration, cat => {
      if (cat?.botFlow) {
        activeBotFlow = cat.botFlow;
        if (lastThreadData) {
          syncQuickBar(lastThreadData);
          if (!lastThreadData.messages?.length) {
            showMessages(messages, [], 'web');
            messages.append(node('p', activeBotFlow.welcome_message || (isEn ? 'Which course are you looking for?' : 'Bạn muốn tìm khóa học nào cho con?')));
          }
        }
      }
    });
  }

  function staffLogin() {
    root.replaceChildren(form('Đăng nhập', [input('email','email','Email tư vấn viên',{ required:'', autocomplete:'username' }),
      input('password','password','Mật khẩu',{ required:'', autocomplete:'current-password' })], async credentials => {
      const result = await call('staff/login','POST',credentials);
      token = result.token;
      actor = result.actor;
      topSafeSessSet('ktn_consult_staff', token);
      await staffWorkspace();
    }), link('Quản lý đăng nhập KTN', '/?login=1'));
  }

  async function staffWorkspace() {
    if (actor.admin) ({ advisors } = await call('staff/advisors'));
    const toolbar = node('nav');
    const pane = node('section');
    root.replaceChildren(toolbar, pane);
    toolbar.append(node('span', actor.name || actor.email), button('Hộp thư', async () => inbox(pane)),
      ...actor.admin ? [button('Báo cáo', async () => dashboard(pane)), button('Cài đặt tư vấn', async () => settings(pane))] : []);
    toolbar.append(button('Đăng xuất', async () => {
      topSafeSessRemove('ktn_consult_staff');
      location.reload();
    }));
    await inbox(pane);
  }

  function managerOwner() {
    return options([['','Mọi người'], ['unassigned','Chưa giao'], ...advisors.map(advisor => [advisor.email, advisor.name])], 'Tư vấn viên','owner');
  }

  function channelSelect() {
    return options([['','Mọi kênh'], ...Object.entries(channels)], 'Kênh','channel');
  }

  async function inbox(pane, focusId = '') {
    const version = ++generation;
    const filters = node('div','',{ class:'controls' });
    const grid = node('div','',{ class:'workspace' });
    const list = node('section','',{ class:'panel list' });
    const detail = node('section','',{ class:'panel thread' });
    const state = options([['','Mọi trạng thái'], ['waiting','Chưa nhận'], ['unanswered','Chờ trả lời'], ['overdue','Quá hẹn'],
      ['closed','Đã đóng'], ['open','Đang tư vấn'],
      ...(full ? [['paid_pending','Đã trả tiền, chờ mở khóa'], ['bot','Trợ lý đang hỗ trợ']] : [])], 'Trạng thái');
    state.value = filter;
    const channel = channelSelect();
    const owner = actor.admin ? managerOwner() : null;
    let offset = 0;
    let listSignature = '';
    activeId = focusId;
    pane.replaceChildren(filters, grid);
    grid.append(list, detail);
    filters.append(state, ...(full ? [channel] : []), ...(owner ? [owner] : []));
    const load = async () => {
      const params = new URLSearchParams({ status: state.value, channel: channel.value, owner: owner?.value || '', offset: String(offset) });
      const result = await call('staff/inbox?' + params);
      if (generation !== version) return;
      const next = JSON.stringify([result, activeId, offset]);
      if (next === listSignature) return;
      listSignature = next;
      list.replaceChildren(node('h2','Hội thoại'));
      if (!result.conversations.length) list.append(node('p','Chưa có hội thoại.'));
      for (const conversation of result.conversations) {
        const row = node('div','',{ class:'list-row' });
        const label = channels[conversation.channel] + ' · ' + conversation.id.slice(0,8);
        const caption = [states[conversation.status], conversation.owner_email,
          conversation.follow_up_at && 'Hẹn ' + fmt(conversation.follow_up_at)].filter(Boolean).join(' · ');
        if (!actor.admin && !conversation.owner_email) row.append(node('span',label), button('Nhận ca', async () => {
          await call('staff/thread/' + conversation.id + '/claim','POST',{});
          await select(conversation.id);
          await load();
        }));
        else row.append(button(label, async () => select(conversation.id), { 'aria-pressed': String(activeId === conversation.id) }));
        row.append(node('small',caption));
        list.append(row);
      }
      if (offset) list.append(button('Trang trước', async () => { offset -= 50; await load(); }));
      if (result.hasMore) list.append(button('Trang sau', async () => { offset += 50; await load(); }));
    };
    const select = async id => {
      activeId = id;
      if (window.matchMedia('(max-width: 690px)').matches) detail.scrollIntoView({ block:'start' });
      await showThread(detail, id, version);
      await load();
    };
    for (const field of [state,channel,owner].filter(Boolean)) field.addEventListener('change', () => {
      filter = state.value;
      offset = 0;
      void load().catch(error => notify(error.message));
    });
    filters.append(button('Làm mới', async () => {
      await load();
      if (activeId) await showThread(detail, activeId, version);
    }));
    detail.append(node('p','Chọn một cuộc tư vấn.'));
    await load();
    if (focusId) await select(focusId);
    const timer = setInterval(() => {
      if (generation !== version) { clearInterval(timer); return; }
      if (document.hidden) return;
      void load().then(() => {
        if (activeId && !rendering && !detail.contains(document.activeElement) && ![...detail.querySelectorAll('textarea')].some(item => item.value)) {
          return showThread(detail, activeId, version, false);
        }
      }).catch(() => {});
    }, 7000);
  }

  async function showThread(target, id, version, force = true, offset = 0) {
    rendering = true;
    const base = 'staff/thread/' + id;
    try {
      const result = await call(base + '?offset=' + offset);
      if (generation !== version || activeId !== id) return;
      const next = JSON.stringify(result);
      if (!force && (target.dataset.snapshot === next || target.dataset.offset !== '0')) return;
      target.dataset.snapshot = next;
      target.dataset.offset = String(offset);
      const c = result.conversation;
      const who = advisors.find(advisor => advisor.email === c.owner_email)?.name || c.owner_email || 'Chưa giao';
      const changed = async (action, data) => {
        await call(base + '/' + action, 'POST',data);
        if (generation !== version || activeId !== id) return;
        await showThread(target,id,version);
      };
      const header = node('div','',{ class:'controls' });
      header.append(node('h2',channels[c.channel] + ' · ' + id.slice(0,8)), node('small',states[c.status] + ' · ' + who));
      if (actor.admin && c.status !== 'closed') {
        const picker = options([['','Để hàng chờ'], ...advisors.filter(advisor => advisor.active).map(advisor => [advisor.email,advisor.name])], 'Giao cho','email');
        picker.value = c.owner_email || '';
        header.append(form('Giao ca',[picker],data => changed('assign',data)));
      }
      const messages = node('div','',{ class:'messages' });
      showMessages(messages,result.messages,c.channel);
      target.replaceChildren(header);
      if (result.hasEarlier) target.append(button('Tin cũ hơn', async () => showThread(target,id,version,true,offset+50)));
      if (offset) target.append(button('Tin mới hơn', async () => showThread(target,id,version,true,offset-50)));
      target.append(messages);
      if (!offset) messages.scrollTop = messages.scrollHeight;
      if (c.status === 'closed') target.append(button('Mở lại',async () => changed('reopen',{})));
      else {
        if (c.status !== 'bot') {
          let replyId = '';
          let last = '';
          target.append(form('Gửi trả lời',[node('textarea','',{ name:'body', 'aria-label':'Tin trả lời', placeholder:'Trả lời khách', maxlength:1900, required:'' })], data => {
            if (last !== data.body || !replyId) replyId = crypto.randomUUID();
            last = data.body;
            return changed('reply',{ ...data, request_id:replyId });
          }));
        }
        const tools = node('details');
        const at = input('at','datetime-local','Lịch hẹn giờ Việt Nam');
        if (c.follow_up_at) at.value = new Date(Date.parse(c.follow_up_at) + 7 * 3600000).toISOString().slice(0,16);
        const outcome = options([['','Chọn kết quả'],...Object.entries(outcomes)], 'Kết quả','outcome');
        outcome.required = true;
        tools.append(node('summary','Ghi chú, hẹn lại và đóng ca'),
          form('Lưu ghi chú',[node('textarea','',{ name:'body', 'aria-label':'Ghi chú nội bộ', placeholder:'Ghi chú nội bộ', required:'', maxlength:1900 })],data => changed('note',data)),
          form('Lưu lịch hẹn',[at],data => changed('follow_up',{ at:data.at ? data.at + ':00+07:00' : null })),
          form('Đóng ca',[outcome],data => changed('close',data)));
        target.append(tools);
        if (full) target.append(button('Tạo link đăng ký', async () => {
          const result = await call(base + '/checkout_link','POST',{});
          const box = input('url','url','Link đăng ký',{ readonly:'', value:result.url });
          target.append(box);
          box.select();
          notify('Sao chép link để gửi cho khách.');
        }));
      }
      const history = node('details');
      const names = { assigned:'Phân công',note:'Ghi chú',follow_up:'Lịch hẹn',close:'Đóng ca',reopen:'Mở lại',order:'Tạo đơn',review:'Duyệt chất lượng',queued:'Vào hàng chờ',payment_retry:'Thử lại thanh toán' };
      history.append(node('summary','Lịch sử xử lý'));
      for (const event of result.events) {
        const info = event.detail || {};
        const data = info.body || (info.at ? fmt(info.at) : '') || info.order_id || info.outcome ||
          (event.kind === 'assigned' ? (info.from || 'Hàng chờ') + ' → ' + (info.to || 'Hàng chờ') : '') || info.decision || '';
        history.append(node('p',[fmt(event.created_at),event.actor_email,names[event.kind] || event.kind,data].filter(Boolean).join(' · ')));
      }
      target.append(history);
      if (result.orders.length) target.append(node('h3','Đơn hàng'));
      for (const item of result.orders) {
        const order = item.ktn_orders;
        const block = node('article','',{ class:'record' });
        const paid = order.payment_status === 'paid';
        if (actor.admin) {
          block.append(link(item.order_id,'/custom-page/so-lien-lac-test#/admin/orders?orderId=' + item.order_id));
        } else {
          block.append(node('strong',item.order_id));
        }
        block.append(node('p',order.course_name + ' · ' + dollars.format(order.amount) + ' · ' +
          (paid ? (order.approval_status === 'approved' ? 'Đã mở khóa' : 'Đã nhận tiền, chờ mở khóa') : 'Chưa xác nhận tiền')));
        const transactionLabels = { mismatch:'Lệch số tiền', duplicate:'Nhận thêm giao dịch, cần kiểm tra',
          accepted:'Đã nhận tiền', done:'Đã mở khóa và gửi email', needs_review:'Cần kiểm tra' };
        for (const payment of order.ktn_consultation_payments || []) {
          block.append(node('small',[dollars.format(payment.amount),transactionLabels[payment.status],payment.error].filter(Boolean).join(' · ')));
          if (actor.admin && paid && payment.status === 'needs_review') block.append(button('Thử lại mở khóa',async () =>
            changed('retry_payment',{ order_id:item.order_id, transaction_id:payment.transaction_id })));
        }
        target.append(block);
      }
      if (result.flags.length) target.append(node('h3','Kiểm tra chất lượng'));
      for (const flag of result.flags) {
        const block = node('article','',{ class:'record' });
        const labels = { price:'Học phí',promotion:'Ưu đãi',fit:'Nhu cầu' };
        const decisions = { pending:'Chờ duyệt',confirmed:'Đã xác nhận',dismissed:'Đã bỏ cờ' };
        block.append(node('strong',labels[flag.category] + ' · ' + decisions[flag.status]), node('blockquote',flag.excerpt),
          node('p',flag.reason), node('small',[flag.reviewed_by,flag.review_note].filter(Boolean).join(' · ')));
        if (flag.status === 'pending') {
          const note = input('note','text','Góp ý cho tư vấn viên',{ maxlength:2000 });
          block.append(note, ...[['confirmed','Xác nhận'],['dismissed','Bỏ cờ']].map(([status,label]) =>
            button(label,async () => changed('review',{ message_id:flag.message_id,status,note:note.value }))));
        }
        target.append(block);
      }
    } finally {
      rendering = false;
    }
  }

  async function dashboard(pane) {
    const version = ++generation;
    const from = input('from','date','Từ ngày');
    const to = input('to','date','Đến ngày');
    const owner = managerOwner();
    const channel = channelSelect();
    const results = node('section');
    const search = form('Xem báo cáo',[from,to,owner,...(full ? [channel] : [])],render);
    pane.replaceChildren(search,results);
    function group(label, collection, labelFor, idFor) {
      const block = node('details','',{ class:'panel' });
      block.append(node('summary',label));
      for (const item of collection) block.append(button(labelFor(item),async () => inbox(pane,idFor(item))));
      return block;
    }
    function cell(value) {
      const text = String(value ?? '');
      return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replace(/"/g,'""') + '"';
    }
    async function render(params = {}) {
      const data = await call('staff/report?' + new URLSearchParams(params));
      if (generation !== version) return;
      from.value = data.start;
      to.value = data.end;
      const needReply = data.conversations.filter(item => ['waiting','open'].includes(item.status) && item.reply_pending);
      const closed = data.conversations.filter(item => item.status === 'closed');
      const matchLabel = item => channels[item.channel] + ' · ' + item.id.slice(0,8);
      results.replaceChildren(node('p','Bình quân phản hồi đầu tiên của người thật: ' + (data.responseMinutes === null ? '—' : data.responseMinutes + ' phút')),
        group('Cuộc tư vấn mới (' + data.conversations.length + ')',data.conversations,matchLabel,item => item.id),
        group('Đang chờ trả lời (' + needReply.length + ')',needReply,matchLabel,item => item.id),
        group('Đã đóng (' + closed.length + ')',closed,
          item => matchLabel(item) + (outcomes[item.outcome] ? ' · ' + outcomes[item.outcome] : ''),item => item.id),
        group('Cuộc giao cho nhân viên (' + data.assigned.length + ')',data.assigned,
          item => item.consultation_id.slice(0,8) + ' · ' + item.owner_email,item => item.consultation_id),
        group('Cuộc quá hẹn (' + data.overdue.length + ')',data.overdue,
          item => item.id.slice(0,8) + ' · ' + fmt(item.follow_up_at),item => item.id),
        ...(full ? [
          group('Lỗi đã xác nhận (' + data.flags.length + ')',data.flags,
            item => item.consultation_id.slice(0,8),item => item.consultation_id),
          group('Đơn đã trả tiền (' + data.paid.length + ') · ' + dollars.format(data.revenue),data.paid,
            item => item.order_id + ' · ' + dollars.format(item.amount),item => item.consultation_id)
        ] : []),
        button('Xuất Excel',async () => {
          const table = [['Loại','Mã hội thoại','Nhân viên','Kênh','Thời điểm','Chi tiết',...(full ? ['Học phí'] : [])],
            ...data.conversations.map(item => ['Tư vấn',item.id,item.owner_email,item.channel,item.created_at,
              [states[item.status],outcomes[item.outcome]].filter(Boolean).join(' · '),'']),
            ...data.assigned.map(item => ['Giao ca',item.consultation_id,item.owner_email,item.channel,item.assigned_at,'','']),
            ...data.overdue.map(item => ['Quá hẹn',item.id,item.owner_email,item.channel,item.follow_up_at,'','']),
            ...data.flags.map(item => ['Lỗi xác nhận',item.consultation_id,item.ktn_consultation_messages?.actor_email,item.ktn_consultations?.channel,item.reviewed_at,item.category,'']),
            ...data.paid.map(item => ['Thanh toán',item.consultation_id,item.owner_email,item.channel,item.paid_at,item.order_id,item.amount])];
          const blob = new Blob(['\uFEFF',table.map(row => row.slice(0,full ? 7 : 6).map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
          const path = URL.createObjectURL(blob);
          const download = link('CSV',path);
          download.download = 'ktn-tu-van-' + data.start + '.csv';
          download.click();
          setTimeout(() => URL.revokeObjectURL(path),1000);
        }));
    }
    await render();
  }

  async function settings(pane) {
    const version = ++generation;
    const { config } = await call('staff/guidance');
    if (generation !== version) return;
    const courses = input('course_ids','text','Mã khóa:thời hạn, phân cách bằng dấu phẩy',{
      value:config.course_ids.map(id => id + ':' + (config.duration_presets?.[id] || '')).join(', ')
    });
    const policy = node('textarea',config.policy,{ name:'policy', 'aria-label':'Chính sách được duyệt', rows:7, placeholder:'Chính sách đã duyệt, thời hạn học và điều kiện chuyển người thật' });
    const examples = node('textarea',JSON.stringify(config.examples,null,2),{ name:'examples', 'aria-label':'Danh sách câu hỏi mẫu', rows:12 });
    const enabled = node('label',' Bật trả lời tự động');
    const box = input('bot_enabled','checkbox','Bật trả lời tự động');
    box.checked = config.bot_enabled;
    enabled.prepend(box);
    const checkout = node('label',' Mở thanh toán VietQR');
    const checkoutToggle = input('checkout_enabled','checkbox','Mở thanh toán VietQR');
    checkoutToggle.checked = config.checkout_enabled;
    checkout.prepend(checkoutToggle);
    const name = input('name','text','Tên tư vấn viên',{ required:'' });
    const email = input('email','email','Email đăng nhập',{ required:'' });
    const current = node('section');
    const members = async () => {
      ({ advisors } = await call('staff/advisors'));
      current.replaceChildren(...advisors.map(advisor => {
        const line = node('div','',{class:'controls'});
        line.append(node('span',advisor.name + ' · ' + advisor.email),button(advisor.active ? 'Ngừng quyền' : 'Bật lại',async () => {
          await call('staff/advisors','PUT',{ ...advisor, active:!advisor.active });
          await members();
        }));
        return line;
      }));
    };
    pane.replaceChildren(node('h2','Cài đặt tư vấn'),
      node('p','Dùng hội thoại cũ đã ẩn danh để rút các cặp câu hỏi và cách trả lời. Kiểm tra giá, chính sách và xóa thông tin nhận dạng trước khi lưu.'),
      button('Nạp mẫu để rà soát', async () => {
        let existing;
        try { existing = JSON.parse(examples.value); } catch { throw new Error('Nội dung mẫu hiện tại chưa đúng định dạng.'); }
        if (!Array.isArray(existing)) throw new Error('Ví dụ phải là danh sách.');
        const draft = await call('staff/guidance/draft');
        const questions = new Set(existing.map(item => item?.question));
        const additions = draft.examples.filter(item => !questions.has(item.question)).slice(0, Math.max(0, draft.maxExamples - existing.length));
        examples.value = JSON.stringify([...existing, ...additions], null, 2);
        if (!policy.value.trim()) policy.value = draft.policy;
        notify(additions.length ? 'Đã thêm ' + additions.length + ' mẫu vào bản nháp. Rà lại trước khi lưu.' : 'Kho ví dụ đã đủ hoặc đã có các mẫu này.');
      }),
      node('p','Mỗi mục có question, answer và hints tùy chọn để tìm theo cách phụ huynh hay hỏi.'),
      ...(full ? [node('p','Thời hạn khóa: 1w, 2w, 1m, 2m, 3m hoặc unlimited. Nhập theo dạng mã-khóa:1m.')] : []),
      form('Lưu dữ liệu',[...(full ? [courses] : []),policy,examples,...(full ? [enabled,checkout] : [])],async data => {
        let parsed;
        try { parsed = JSON.parse(data.examples); } catch { throw new Error('Danh sách mẫu chưa đúng định dạng.'); }
        if (!Array.isArray(parsed)) throw new Error('Ví dụ phải là danh sách.');
        const pairs = (data.course_ids || '').split(',').map(value => value.trim()).filter(Boolean).map(value => value.split(':').map(part => part.trim()));
        if (pairs.some(pair => pair.length !== 2)) throw new Error('Nhập khóa theo dạng mã-khóa:thời-hạn.');
        await call('staff/guidance','PUT',{ policy:data.policy, examples:parsed, course_ids:pairs.map(([id]) => id),
          duration_presets:Object.fromEntries(pairs),
          bot_enabled: full ? box.checked : Boolean(config.bot_enabled),
          checkout_enabled: full ? checkoutToggle.checked : Boolean(config.checkout_enabled) });
        notify('Đã lưu dữ liệu tư vấn.');
      }),
      node('h2','Tư vấn viên'), current,form('Cấp quyền',[name,email],async (data,element) => {
        await call('staff/advisors','PUT',data);
        element.reset();
        await members();
      }));
    await members();
  }

  async function initialize() {
    if (!staffMode) return customer();
    token = topSafeSessGet('ktn_consult_staff') || '';
    if (!token) {
      for (const storage of [localStorage, sessionStorage]) {
        try {
          const data = JSON.parse(storage.getItem('ktn_sll_persistent_auth_v2') || '{}');
          if (data.token) { token = data.token; break; }
        } catch { /* Thử nguồn phiên còn lại. */ }
      }
    }
    try {
      ({ actor } = await call('staff/profile'));
    } catch (error) {
      if (![401,403].includes(error.status)) throw error;
      token = '';
      staffLogin();
      return;
    }
    await staffWorkspace();
  }

  void initialize().catch(error => notify(error.message));
}

const styles = `
:root{font-family:'Be Vietnam Pro',system-ui,-apple-system,sans-serif;color:#1c1917;background:#faf7f2;line-height:1.5}
*{box-sizing:border-box}body{margin:0;overflow-x:hidden}header{background:#7f1d1d;color:white}header>div,main{max-width:1160px;margin:auto;padding:16px}header .consult-head{display:flex;align-items:center;justify-content:space-between;gap:12px}header .lang-switch{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:5px 11px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:.82rem;font-weight:700;white-space:nowrap;flex-shrink:0}header .lang-switch:hover{background:rgba(255,255,255,.22)}
header a{color:inherit;font-weight:650;text-decoration:none}h1{margin:6px 0;font-size:clamp(1.4rem,4vw,2rem)}h2{font-size:1.13rem;margin:0 0 8px}
h3{font-size:1rem;margin:18px 0 7px}a{color:#7f1d1d}button,input,textarea,select{font:inherit;border-radius:8px;padding:8px 11px}
button{background:#7f1d1d;color:#fff;border:0;cursor:pointer;min-height:40px}button:disabled{opacity:.5}button[aria-pressed=true]{background:#450a0a}
input,textarea,select{border:1px solid #b9a69f;background:white;color:#261b16;max-width:100%;min-width:0}textarea{width:100%;min-height:76px;resize:vertical}
small{color:#6a5750;display:block;overflow-wrap:anywhere}nav,.controls,form{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}
form textarea{flex-basis:100%}.panel{border:1px solid #e7dad1;border-radius:12px;background:#fff;padding:13px;margin-bottom:12px;min-width:0}
.workspace{display:grid;grid-template-columns:minmax(228px,32%) minmax(0,1fr);gap:12px}.list-row,.record{border-bottom:1px solid #eee3dc;padding:7px 0}
.messages{max-height:52vh;overflow:auto;min-height:80px;margin:8px 0}.message{padding:7px 9px;background:#f7f0e9;border-radius:8px;margin:6px 0;overflow-wrap:anywhere}
.status-badge{display:inline-block;padding:2px 9px;border-radius:999px;background:#f7f0e9;color:#781f25;font-size:.82rem;font-weight:600;margin:0}
.chat-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px}
.chip-new{min-height:36px;padding:4px 10px;font-size:.82rem}
.verified-card{background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;border-radius:10px;padding:7px 10px;font-size:.86rem;margin:0 0 8px}
.ticket-banner{background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:6px 10px;font-size:.86rem;font-weight:600;margin:0 0 8px}
.quick-replies{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.quick-replies[hidden],.lead-capture[hidden],.support-capture[hidden],.verified-card[hidden],.ticket-banner[hidden],.registration-panel[hidden],.waiting-fallback[hidden]{display:none!important}.chip{background:#f7f0e9;color:#781f25;border:1px solid #d9c5b8;border-radius:999px;padding:6px 12px;min-height:36px;font-size:.9rem}.chip:hover{background:#efe2d7}
.lead-capture,.support-capture,.waiting-fallback{background:#fbf7f0;border:1px solid #e7dad1;border-radius:10px;padding:8px 10px;margin:8px 0}.waiting-fallback{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.composer-row{display:flex;align-items:center;gap:8px;margin:6px 0 0;flex-wrap:nowrap}.composer-row textarea{flex:1;min-height:40px;height:40px;max-height:110px;padding:8px 10px;resize:vertical}.composer-row button{flex-shrink:0;min-height:40px;white-space:nowrap}
.qr-card{margin:8px 0 4px;padding:6px;background:#fff;border:1px solid #e7dad1;border-radius:10px;display:inline-block}.qr-inline{width:176px;max-width:100%;height:auto;display:block;border-radius:6px}
.message.customer{background:#edf3ee}.message p{margin:3px 0;white-space:pre-wrap}.message small{font-size:.78rem}.list-row button{max-width:100%;margin:0 4px 3px 0}
details{margin:8px 0}summary{cursor:pointer;font-weight:650;color:#781f25}details button{margin:4px 5px 4px 0}
blockquote{margin:4px 0;border-left:3px solid #d0a4a5;padding-left:10px}img{max-width:100%;height:auto}#status{color:#8b2424;margin:0 0 8px}
@media(max-width:690px){.workspace{grid-template-columns:minmax(0,1fr)}.list{max-height:43vh;overflow:auto}header>div,main{padding:10px 12px}nav{gap:6px}.panel{padding:10px;margin-bottom:8px}.messages{max-height:min(42vh,260px);margin:6px 0}.quick-replies{gap:5px;margin:6px 0}.chip{padding:5px 10px;font-size:.82rem;min-height:36px}}
@media(max-height:640px){header>div,main{padding:8px 10px}h1{margin:2px 0;font-size:1.25rem}.panel{padding:9px;margin-bottom:8px}.chat-toolbar{margin:0 0 6px}.messages{max-height:min(36vh,195px);min-height:64px;margin:5px 0}.quick-replies{gap:5px;margin:5px 0}.chip{padding:4px 9px;font-size:.8rem;min-height:36px}.composer-row{margin:4px 0 0}}
body.embed{background:#fff;height:100%}body.embed header{display:none}body.embed main{max-width:none;padding:8px 10px;min-height:100vh;display:flex;flex-direction:column}body.embed #content{flex:1;display:flex;flex-direction:column;gap:8px}body.embed .panel:first-child{flex:1;display:flex;flex-direction:column;margin-bottom:0}body.embed .messages{flex:1;max-height:none}
`;

export function consultationPage(staff, full, embed = false, initialLang = 'vi', buildHeadExtraHtml = null) {
  const nonce = crypto.randomUUID().replace(/-/g,'');
  const isEn = !staff && String(initialLang || '').toLowerCase() === 'en';
  const title = staff ? 'Hộp thư tư vấn' : (isEn ? 'Consultation & Support' : 'Tư vấn & Hỗ trợ');
  const brandLabel = isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí';
  const brandHref = isEn ? '/en' : '/';
  const langSwitchHtml = !staff && !embed
    ? `<a id="ktn-consult-lang-switch" class="lang-switch" href="${isEn ? '/tu-van' : '/en/tu-van'}" hreflang="${isEn ? 'vi-VN' : 'en'}">${isEn ? 'Tiếng Việt' : 'English'}</a>`
    : '';
  const bodyAttr = embed ? ' class="embed"' : '';
  const headExtraHtml = !staff && typeof buildHeadExtraHtml === 'function' ? String(buildHeadExtraHtml(nonce) || '') : '';
  const cspHeader = headExtraHtml
    ? `default-src 'none'; script-src 'nonce-${nonce}' https://www.googletagmanager.com https://connect.facebook.net https://www.clarity.ms https://static.cloudflareinsights.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com; style-src 'nonce-${nonce}'; connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com https://www.facebook.com https://www.clarity.ms https://cloudflareinsights.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://stats.g.doubleclick.net https://www.google.com https://www.google.com.vn https://pagead2.googlesyndication.com; img-src https://img.vietqr.io https://www.google-analytics.com https://www.googletagmanager.com https://www.facebook.com https://c.clarity.ms https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://stats.g.doubleclick.net https://www.google.com https://www.google.com.vn https://pagead2.googlesyndication.com; frame-src https://www.googletagmanager.com https://bid.g.doubleclick.net https://td.doubleclick.net; base-uri 'none'; frame-ancestors 'self'; form-action 'self'`
    : `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src https://img.vietqr.io; base-uri 'none'; frame-ancestors 'self'; form-action 'self'`;
  return new Response(`<!doctype html><html lang="${isEn ? 'en' : 'vi'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex"><title>${title} · KTN</title><style nonce="${nonce}">${styles}</style>${headExtraHtml ? '\n  ' + headExtraHtml : ''}</head><body${bodyAttr}>
  <header><div class="consult-head"><div><a href="${brandHref}">${brandLabel}</a><h1>${title}</h1></div>${langSwitchHtml}</div></header>
  <main><p id="status" role="status"></p><div id="content"></div></main>
  <script nonce="${nonce}">(function(){var _wdSent=false;function _wdSend(m,s){if(_wdSent)return;var msg=String(m||'');if(!msg||/ResizeObserver|AbortError|extension:/i.test(msg))return;_wdSent=true;try{fetch('/api/ktn/watchdog/ingest',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'client_error',role:${Boolean(staff) ? "'advisor'" : "'guest'"},screenPath:location.pathname,rawMessage:msg.slice(0,300),stack:String(s||'').slice(0,500)})}).catch(function(){});}catch(e){}}window.addEventListener('error',function(ev){if(ev&&ev.message)_wdSend(ev.message,ev.error&&ev.error.stack);});window.addEventListener('unhandledrejection',function(ev){var r=ev&&ev.reason;_wdSend(r&&r.message?r.message:String(r||''),r&&r.stack);});const __name=fn=>fn;(${browser.toString()})(${Boolean(staff)},${Boolean(full)},${JSON.stringify(isEn ? 'en' : 'vi')});})();</script></body></html>`, { headers: {
    'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store', 'Referrer-Policy':'strict-origin-when-cross-origin',
    'Content-Security-Policy': cspHeader
  } });
}

export function consultationPublicWidgetScript() {
  return `(function(){
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__ktnPublicChatWidgetLoaded) return;
  window.__ktnPublicChatWidgetLoaded = true;

  var DISALLOWED_PREFIXES = ['/custom-page/so-lien-lac', '/so-lien-lac', '/sll-', '/flashcards', '/en/flashcards', '/tu-van', '/en/tu-van', '/api/'];
  function isAllowedPath(pathname) {
    var p = String(pathname || '/').toLowerCase();
    for (var i = 0; i < DISALLOWED_PREFIXES.length; i++) {
      if (p.indexOf(DISALLOWED_PREFIXES[i]) === 0) return false;
    }
    return true;
  }

  function getWidgetLang() {
    try {
      if (window.KTN_I18N && typeof window.KTN_I18N.getLang === 'function') {
        return window.KTN_I18N.getLang() === 'en' ? 'en' : 'vi';
      }
    } catch (e) {}
    try {
      var p = String(window.location.pathname || '/').toLowerCase();
      if (p === '/en' || p.indexOf('/en/') === 0) return 'en';
      var qLang = new URLSearchParams(window.location.search || '').get('lang');
      if (qLang && qLang.toLowerCase() === 'en') return 'en';
    } catch (e) {}
    return 'vi';
  }

  function mountWidget() {
    if (!document.body || document.getElementById('ktn-public-chat-host')) return;

    var host = document.createElement('div');
    host.id = 'ktn-public-chat-host';
    host.setAttribute('data-ktn-public-chat', '1');
    host.style.display = isAllowedPath(window.location.pathname) ? '' : 'none';

    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent =
      ':host{all:initial;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
      '.ktn-chat-wrap{position:fixed;right:96px;bottom:max(24px,env(safe-area-inset-bottom,24px));z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none}' +
      '.ktn-chat-fab{pointer-events:auto;display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:0 18px;border:0;border-radius:999px;background:linear-gradient(135deg,#991B1B,#7F1D1D);color:#fff;font:600 14px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;cursor:pointer;box-shadow:0 10px 28px rgba(127,29,29,.32);transition:transform .16s ease,box-shadow .16s ease}' +
      '.ktn-chat-fab:hover{transform:translateY(-1px);box-shadow:0 14px 32px rgba(127,29,29,.4)}' +
      '.ktn-chat-panel{pointer-events:auto;display:none;flex-direction:column;width:390px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 96px));height:min(600px,calc(100dvh - 96px));background:#fff;border:1px solid #e7dad1;border-radius:18px;overflow:hidden;box-shadow:0 20px 48px rgba(28,25,23,.22)}' +
      '.ktn-chat-panel.open{display:flex}' +
      '.ktn-chat-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;background:linear-gradient(135deg,#991B1B,#7F1D1D);color:#fff}' +
      '.ktn-chat-title{font:700 13.5px/1.25 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.ktn-chat-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}' +
      '.ktn-chat-expand{color:#fef2f2;text-decoration:none;font:600 12px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:5px 8px;border-radius:8px;background:rgba(255,255,255,.14)}' +
      '.ktn-chat-expand:hover{background:rgba(255,255,255,.24)}' +
      '.ktn-chat-close{border:0;background:rgba(255,255,255,.16);color:#fff;width:28px;height:28px;border-radius:8px;font-size:15px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
      '.ktn-chat-close:hover{background:rgba(255,255,255,.28)}' +
      '.ktn-chat-body{flex:1 1 auto;min-height:0;background:#fbf7f0}' +
      '.ktn-chat-iframe{width:100%;height:100%;border:0;display:block;background:#fff}' +
      '@media(max-width:640px){.ktn-chat-wrap{left:8px;right:8px;bottom:max(10px,env(safe-area-inset-bottom,10px));align-items:flex-end}.ktn-chat-wrap.is-giasu{display:none!important}.ktn-chat-fab{margin-right:48px;min-height:42px;padding:0 14px;font-size:13px}.ktn-chat-panel{width:100%;max-width:none;height:min(80vh,620px);height:min(82dvh,620px)}}';

    function isGiaSuPath(pathname) {
      var p = String(pathname || '/').toLowerCase();
      return p.indexOf('/gia-su') === 0 || p.indexOf('/giao-vien/gia-su') === 0;
    }

    function buildConsultHref(embedMode) {
      var lang = getWidgetLang();
      var giasu = isGiaSuPath(window.location.pathname);
      var baseConsult = (lang === 'en' && !giasu) ? '/en/tu-van' : '/tu-van';
      var qs = [];
      if (embedMode) qs.push('embed=1');
      if (giasu) {
        qs.push('nguon=gia-su');
        try {
          var sp = new URLSearchParams(window.location.search || '');
          var cap = sp.get('cap');
          if (cap) qs.push('cap=' + encodeURIComponent(cap));
        } catch (e) {}
      }
      return baseConsult + (qs.length ? '?' + qs.join('&') : '');
    }

    var wrap = document.createElement('div');
    wrap.className = 'ktn-chat-wrap' + (isGiaSuPath(window.location.pathname) ? ' is-giasu' : '');

    var panel = document.createElement('section');
    panel.className = 'ktn-chat-panel';

    var head = document.createElement('div');
    head.className = 'ktn-chat-head';
    var title = document.createElement('p');
    title.className = 'ktn-chat-title';

    var actions = document.createElement('div');
    actions.className = 'ktn-chat-actions';

    var expand = document.createElement('a');
    expand.className = 'ktn-chat-expand';
    expand.target = '_blank';
    expand.rel = 'noopener noreferrer';

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ktn-chat-close';
    closeBtn.textContent = '✕';

    var body = document.createElement('div');
    body.className = 'ktn-chat-body';

    var fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'ktn-chat-fab';
    fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span data-ktn-fab-text="1">Tư vấn & Hỗ trợ</span>';

    var isOpen = false;
    var iframeMounted = false;
    var frameEl = null;

    function applyWidgetLang() {
      var lang = getWidgetLang();
      var en = lang === 'en' && !isGiaSuPath(window.location.pathname);
      panel.setAttribute('aria-label', en ? 'Little Kongzi Academy · Consultation & Support' : 'Tư vấn & Hỗ trợ Khổng Tử Nhí');
      title.textContent = en ? 'Little Kongzi Academy · Consultation' : 'Khổng Tử Nhí · Tư vấn & Hỗ trợ';
      expand.textContent = en ? 'Expand ↗' : 'Mở rộng ↗';
      expand.href = buildConsultHref(false);
      closeBtn.setAttribute('aria-label', en ? 'Close chat window' : 'Đóng hộp chat');
      var fabSpan = fab.querySelector('[data-ktn-fab-text]');
      if (fabSpan) fabSpan.textContent = en ? 'Consultation & Support' : 'Tư vấn & Hỗ trợ';
      if (iframeMounted && frameEl) {
        var desired = buildConsultHref(true);
        if (frameEl.getAttribute('data-consult-src') !== desired) {
          frameEl.setAttribute('data-consult-src', desired);
          frameEl.src = desired;
          frameEl.title = en ? 'Little Kongzi Academy · Consultation & Support' : 'Tư vấn & Hỗ trợ Khổng Tử Nhí';
        }
      }
    }

    function setOpen(next) {
      isOpen = Boolean(next);
      panel.classList.toggle('open', isOpen);
      fab.style.display = isOpen ? 'none' : 'inline-flex';
      fab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (isOpen && !iframeMounted) {
        iframeMounted = true;
        frameEl = document.createElement('iframe');
        frameEl.className = 'ktn-chat-iframe';
        var initialSrc = buildConsultHref(true);
        frameEl.setAttribute('data-consult-src', initialSrc);
        frameEl.src = initialSrc;
        frameEl.title = getWidgetLang() === 'en' ? 'Little Kongzi Academy · Consultation & Support' : 'Tư vấn & Hỗ trợ Khổng Tử Nhí';
        frameEl.setAttribute('allow', 'clipboard-write');
        body.appendChild(frameEl);
      }
    }

    applyWidgetLang();

    fab.addEventListener('click', function(){ setOpen(true); });
    closeBtn.addEventListener('click', function(){ setOpen(false); });

    actions.appendChild(expand);
    actions.appendChild(closeBtn);
    head.appendChild(title);
    head.appendChild(actions);
    panel.appendChild(head);
    panel.appendChild(body);
    wrap.appendChild(panel);
    wrap.appendChild(fab);
    shadow.appendChild(style);
    shadow.appendChild(wrap);
    document.body.appendChild(host);

    function syncMountedClass(visible) {
      if (document.documentElement && document.documentElement.classList) {
        document.documentElement.classList.toggle('ktn-public-chat-mounted', Boolean(visible));
      }
    }

    function hasOpenHostModal() {
      if (document.body && document.body.classList && document.body.classList.contains('ktn-hd-modal-open')) return true;
      var homeDemo = document.getElementById('ktn-modal-home-demo');
      if (homeDemo && homeDemo.classList && homeDemo.classList.contains('is-open')) return true;
      if (document.querySelector('.ktn-modal-backdrop.is-open')) return true;
      var vmodals = document.querySelectorAll('.vmodal-backdrop');
      for (var i = 0; i < vmodals.length; i++) {
        var vm = vmodals[i];
        var cs = window.getComputedStyle ? window.getComputedStyle(vm) : null;
        if ((!cs || (cs.display !== 'none' && cs.visibility !== 'hidden')) && vm.offsetParent !== null) {
          return true;
        }
      }
      var bodyStyle = (document.body && document.body.getAttribute('style')) || '';
      if (/overflow\s*:\s*hidden/i.test(bodyStyle) && document.querySelector('[aria-modal="true"], [role="dialog"]')) {
        return true;
      }
      return false;
    }

    var lastPath = window.location.pathname;
    function syncHostDisplay() {
      var curPath = window.location.pathname;
      var pathChanged = curPath !== lastPath;
      if (pathChanged) lastPath = curPath;
      var allowed = isAllowedPath(curPath);
      var modalBlocked = allowed && !isOpen && hasOpenHostModal();
      var showHost = allowed && !modalBlocked;
      host.style.display = showHost ? '' : 'none';
      wrap.classList.toggle('is-giasu', isGiaSuPath(curPath));
      syncMountedClass(allowed && !isGiaSuPath(curPath));
      if (pathChanged) {
        applyWidgetLang();
        if (!allowed && isOpen) setOpen(false);
      }
    }

    function syncVisibility() {
      syncHostDisplay();
    }

    var modalSyncTimer = null;
    function scheduleModalSync() {
      if (modalSyncTimer) return;
      modalSyncTimer = window.setTimeout(function() {
        modalSyncTimer = null;
        syncHostDisplay();
      }, 60);
    }

    syncHostDisplay();

    if (typeof MutationObserver === 'function' && document.body) {
      try {
        var modalObserver = new MutationObserver(scheduleModalSync);
        modalObserver.observe(document.body, {
          attributes: true,
          attributeFilter: ['class', 'style', 'aria-modal'],
          subtree: false
        });
      } catch (e) {}
    }

    window.addEventListener('ktn-lang-change', applyWidgetLang);
    window.addEventListener('storage', function(e){
      if (!e || e.key === 'ktn_app_lang') applyWidgetLang();
    });
    window.addEventListener('popstate', syncVisibility);
    window.addEventListener('hashchange', syncVisibility);
    window.setInterval(syncVisibility, 1000);
  }

  function scheduleMount() {
    window.setTimeout(mountWidget, 350);
  }

  if (document.readyState === 'complete') {
    scheduleMount();
  } else {
    window.addEventListener('load', scheduleMount, { once: true });
  }
})();
`;
}
