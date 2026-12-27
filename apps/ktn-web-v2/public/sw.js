// Khổng Tử Nhí — Unified Service Worker (Apple APNs, Google FCM, Windows/macOS Desktop PWA & Web Push)
const KTN_SW_CACHE_PREFIX = 'ktn-pwa-v4';
const KTN_SW_ICON_192 = '/icons/icon-192.png';
const KTN_SW_BADGE_96 = '/icons/badge-96-mono.png';
const CDN_LOGO = 'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/logo.png';
const VAPID_PUBLIC_KEY = 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM';
const RECENT_PUSH_EVENT_IDS = new Map();

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function hasMatchingApplicationServerKey(sub, expectedKeyBytes) {
  try {
    const rawKey = sub && sub.options && sub.options.applicationServerKey;
    if (!rawKey) return true;
    const actual = new Uint8Array(rawKey);
    if (actual.length !== expectedKeyBytes.length) return false;
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== expectedKeyBytes[i]) return false;
    }
    return true;
  } catch {
    return true;
  }
}

function hashPushEndpoint(endpoint) {
  const raw = String(endpoint || '').trim();
  if (!raw) return Promise.resolve('');
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then((digest) =>
        Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
          .slice(0, 20)
      ).catch(() => '');
    }
  } catch {}
  return Promise.resolve('');
}

function syncSubscriptionToBackend(sub, previousEndpoint) {
  if (!sub || typeof sub.toJSON !== 'function') return Promise.resolve({ ok: false });
  const subJson = sub.toJSON();
  if (!subJson || !subJson.endpoint || !subJson.keys || !subJson.keys.p256dh || !subJson.keys.auth) {
    return Promise.resolve({ ok: false });
  }
  return fetch('/api/ktn/push/subscribe', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: {
        endpoint: subJson.endpoint,
        expirationTime: subJson.expirationTime || null,
        keys: {
          p256dh: subJson.keys.p256dh,
          auth: subJson.keys.auth
        }
      },
      ...(previousEndpoint ? { previousEndpoint } : {})
    })
  })
    .then((res) => {
      if (res && res.ok) return { ok: true, status: res.status };
      const errStatus = res ? res.status : 0;
      if (self.clients && typeof self.clients.matchAll === 'function') {
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          (clients || []).forEach((client) => {
            client.postMessage({
              type: 'KTN_PUSH_SYNC_FAILED',
              status: errStatus,
              subscription: subJson,
              previousEndpoint: previousEndpoint || undefined
            });
          });
          return { ok: false, status: errStatus };
        }).catch(() => ({ ok: false, status: errStatus }));
      }
      return { ok: false, status: errStatus };
    })
    .catch(() => {
      if (self.clients && typeof self.clients.matchAll === 'function') {
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          (clients || []).forEach((client) => {
            client.postMessage({
              type: 'KTN_PUSH_SYNC_FAILED',
              status: 0,
              subscription: subJson,
              previousEndpoint: previousEndpoint || undefined
            });
          });
          return { ok: false, status: 0 };
        }).catch(() => ({ ok: false, status: 0 }));
      }
      return { ok: false, status: 0 };
    });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('fetch', () => {});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.resolve()
      .then(() => {
        if (typeof caches === 'undefined' || !caches.keys) return;
        return caches.keys().then((keys) =>
          Promise.all(
            keys
              .filter(
                (k) =>
                  k &&
                  k !== KTN_SW_CACHE_PREFIX &&
                  /^ktn-/i.test(k) &&
                  !/^ktn-flashcards-/i.test(k)
              )
              .map((k) => caches.delete(k).catch(() => false))
          )
        );
      })
      .then(() => self.clients.claim())
      .then(() => {
        if (!self.registration || !self.registration.pushManager) return;
        const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        return self.registration.pushManager.getSubscription().then((sub) => {
          if (!sub) return;
          let previousEndpoint = '';
          let subPromise = Promise.resolve(sub);
          if (!hasMatchingApplicationServerKey(sub, expectedKey)) {
            previousEndpoint = sub.endpoint || '';
            subPromise = sub.unsubscribe().catch(() => false).then(() =>
              self.registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: expectedKey
              })
            );
          }
          return subPromise.then((activeSub) => {
            if (!activeSub) return;
            return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
              const postMsgPromise = Promise.resolve().then(() => {
                if (windowClients && windowClients.length > 0) {
                  windowClients.forEach((client) => {
                    client.postMessage({
                      type: 'KTN_PUSH_SUBSCRIPTION_CHANGED',
                      subscription: activeSub.toJSON(),
                      previousEndpoint: previousEndpoint || undefined
                    });
                  });
                }
              });
              return Promise.all([postMsgPromise, syncSubscriptionToBackend(activeSub, previousEndpoint)]);
            });
          });
        }).catch(() => null);
      })
  );
});

// 1. Nhận Web Push từ Apple APNs / Google FCM ngay cả khi đã đóng hẳn ứng dụng / khóa màn hình
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: 'Thông báo mới',
      body: event.data ? event.data.text() : 'Chạm để xem chi tiết.'
    };
  }
  const notif = payload.notification || payload;
  const eventId = String(notif.eventId || notif.id || notif.tag || ('ktn-push-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)));
  if (RECENT_PUSH_EVENT_IDS.size > 150) {
    const cutoff = Date.now() - 300000;
    for (const [eid, ts] of RECENT_PUSH_EVENT_IDS.entries()) {
      if (ts < cutoff || RECENT_PUSH_EVENT_IDS.size > 150) RECENT_PUSH_EVENT_IDS.delete(eid);
    }
  }
  RECENT_PUSH_EVENT_IDS.set(eventId, Date.now());
  const title = notif.title || 'Thông báo mới';
  const targetUrl =
    notif.action_url ||
    notif.actionUrl ||
    (notif.data && (notif.data.url || notif.data.action_url || notif.data.actionUrl)) ||
    '/custom-page/so-lien-lac-test#/notifications';
  const eventType = String(notif.eventType || notif.type || (notif.data && notif.data.type) || 'notification');
  const options = {
    body: notif.body || 'Chạm để xem chi tiết.',
    icon: notif.icon || KTN_SW_ICON_192 || CDN_LOGO,
    badge: notif.badge || KTN_SW_BADGE_96,
    tag: eventId,
    renotify: true,
    requireInteraction: false,
    timestamp: Number(notif.timestamp) || Date.now(),
    data: {
      url: targetUrl,
      action_url: targetUrl,
      actionUrl: targetUrl,
      id: eventId,
      eventId: eventId,
      eventType: eventType,
      type: eventType,
      roomId: notif.roomId || (notif.data && notif.data.roomId) || '',
      classCode: notif.classCode || (notif.data && notif.data.classCode) || '',
      homeworkId: notif.homeworkId || (notif.data && notif.data.homeworkId) || '',
      courseId: notif.courseId || (notif.data && notif.data.courseId) || '',
      lessonNum: notif.lessonNum || (notif.data && notif.data.lessonNum) || null,
      sessionNum: notif.sessionNum || (notif.data && notif.data.sessionNum) || null,
      questionId: notif.questionId || (notif.data && notif.data.questionId) || '',
      unitId: notif.unitId || (notif.data && notif.data.unitId) || '',
      consultationId: notif.consultationId || (notif.data && notif.data.consultationId) || '',
      channel: notif.channel || (notif.data && notif.data.channel) || '',
      recipientRole: notif.recipientRole || notif.recipient_role || (notif.data && (notif.data.recipientRole || notif.data.recipient_role || notif.data.role)) || '',
      messageId: notif.messageId || ''
    },
    vibrate: [200, 100, 200]
  };
  const showPromise = self.registration.showNotification(title, options).catch(() => {
    return self.registration.showNotification(title, {
      body: options.body,
      icon: options.icon,
      tag: eventId,
      data: options.data
    });
  });
  const subPromise = (self.registration && self.registration.pushManager && typeof self.registration.pushManager.getSubscription === 'function')
    ? self.registration.pushManager.getSubscription().catch(() => null)
    : Promise.resolve(null);
  event.waitUntil(
    showPromise.then(() =>
      subPromise.then((activeSub) =>
        hashPushEndpoint(activeSub && activeSub.endpoint).then((endpointHash) =>
          Promise.all([
            fetch('/api/ktn/push/ack', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                eventId,
                eventType,
                ...(endpointHash ? { endpointHash } : {}),
                displayedAt: new Date().toISOString()
              })
            }).catch(() => null),
            self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
              windowClients.forEach((client) => {
                client.postMessage({
                  type: 'KTN_PUSH_RECEIVED',
                  eventId,
                  eventType,
                  ...(endpointHash ? { endpointHash } : {}),
                  title,
                  body: options.body,
                  data: options.data
                });
              });
            }).catch(() => null)
          ])
        )
      )
    )
  );
});

// 2. Tự động gia hạn Push Subscription vĩnh viễn nếu Apple/Google xoay vòng token
self.addEventListener('pushsubscriptionchange', (event) => {
  const prevEndpoint = (event && event.oldSubscription && event.oldSubscription.endpoint) ? event.oldSubscription.endpoint : '';
  event.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    }).then((newSub) => {
      return Promise.all([
        syncSubscriptionToBackend(newSub, prevEndpoint),
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          clients.forEach((client) => {
            client.postMessage({
              type: 'KTN_PUSH_SUBSCRIPTION_CHANGED',
              subscription: newSub.toJSON(),
              previousEndpoint: prevEndpoint || undefined
            });
          });
        })
      ]);
    }).catch(() => {})
  );
});

// 3. Cho phép trang web kích hoạt thông báo qua Service Worker
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'KTN_SHOW_NOTIFICATION') {
    const rawId = String((data.data && (data.data.eventId || data.data.id)) || data.tag || '');
    if (rawId && RECENT_PUSH_EVENT_IDS.has(rawId)) {
      return;
    }
    const eventId = rawId || ('ktn-local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
    const title = data.title || 'Thông báo mới';
    const targetUrl = (data.data && (data.data.action_url || data.data.url)) || data.url || '/custom-page/so-lien-lac-test#/notifications';
    const options = {
      body: data.body || '',
      icon: data.icon || KTN_SW_ICON_192 || CDN_LOGO,
      badge: data.badge || KTN_SW_BADGE_96,
      tag: eventId,
      renotify: true,
      data: {
        url: targetUrl,
        action_url: targetUrl,
        id: eventId,
        eventId: eventId
      },
      vibrate: [180, 80, 180]
    };
    event.waitUntil(self.registration.showNotification(title, options).catch(() => {}));
  }
});

function resolveSwColdOpenUrl(data) {
  const raw = String((data && (data.url || data.action_url || data.actionUrl)) || '').trim();
  const type = String((data && (data.eventType || data.type)) || '').trim();
  const classCode = String((data && (data.classCode || data.class_code)) || '').replace(/^class:/i, '').trim().toUpperCase();
  const courseId = String((data && data.courseId) || '').trim();
  const roomId = String((data && data.roomId) || '').trim();
  const homeworkId = String((data && data.homeworkId) || '').trim();
  const questionId = String((data && data.questionId) || '').trim();
  const consultationId = String((data && data.consultationId) || '').trim();
  const channel = String((data && data.channel) || '').trim();
  const rawLesson = String((data && (data.lessonNum || data.lesson)) || '').trim();
  const rawSession = String((data && (data.sessionNum || data.session)) || '').trim();
  let working = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      const isInternal =
        host === 'khongtunhi.com' ||
        host === 'www.khongtunhi.com' ||
        host === 'localhost' ||
        host === '127.0.0.1';
      if (!isInternal) {
        const isBannedZalo = host === 'zalo.me' || host.endsWith('.zalo.me') || host === 'chat.zalo.me';
        if (parsed.protocol === 'https:' && !isBannedZalo) {
          return raw;
        }
        working = '';
      } else {
        working = (parsed.pathname || '') + (parsed.search || '') + (parsed.hash || '');
      }
    } catch {
      working = '';
    }
  }
  let route = working;
  const hashIdx = route.indexOf('#');
  if (hashIdx >= 0) {
    route = route.slice(hashIdx + 1);
  } else if (/^\/custom-page\/so-lien-lac(?:-test)?/i.test(route)) {
    route = route.replace(/^\/custom-page\/so-lien-lac(?:-test)?/i, '') || '/notifications';
  }
  if (!route.startsWith('/')) route = '/' + route;

  const qIdx = route.indexOf('?');
  const sp = new URLSearchParams(qIdx >= 0 ? route.slice(qIdx + 1) : '');
  const viewParam = sp.get('view') || '';
  const buildTeacherGradeRoute = () => {
    const cls = String(sp.get('class') || sp.get('classCode') || classCode || '').replace(/^class:/i, '').trim().toUpperCase();
    const sess = String(sp.get('session') || sp.get('sessionNum') || rawSession || '').trim();
    const hwId = sp.get('hwId') || homeworkId || '';
    const params = new URLSearchParams();
    if (cls) params.set('class', cls);
    if (sess && /^\d+$/.test(sess) && Number(sess) >= 1) params.set('session', sess);
    if (hwId) params.set('hwId', hwId);
    const qs = params.toString();
    return qs ? ('/teacher?' + qs) : '/teacher';
  };

  if (route.startsWith('/messages') || route.startsWith('/nhom-lop') || viewParam === 'groups') {
    let targetRoom = sp.get('room') || sp.get('roomId') || roomId || '';
    const qCls = (sp.get('class') || sp.get('classCode') || classCode || '').replace(/^class:/i, '').trim().toUpperCase();
    if (!targetRoom && qCls) {
      targetRoom = 'class:' + qCls;
    } else if (targetRoom && /^direct:student:/i.test(targetRoom)) {
      targetRoom = 'student:' + targetRoom.slice(15).trim();
    } else if (targetRoom && !/^(?:class:|course:|student:)/i.test(targetRoom)) {
      targetRoom = 'class:' + targetRoom.toUpperCase();
    } else if (targetRoom && /^class:/i.test(targetRoom)) {
      targetRoom = 'class:' + targetRoom.slice(6).trim().toUpperCase();
    }
    route = targetRoom ? ('/chat?room=' + encodeURIComponent(targetRoom)) : '/chat';
  } else if (viewParam === 'grade') {
    route = buildTeacherGradeRoute();
  } else if (viewParam === 'orders') {
    route = '/admin';
  } else if (/^\/khoa\/([^/?#]+)(?:\/bai\/(\d+))?/i.test(route)) {
    const km = route.match(/^\/khoa\/([^/?#]+)(?:\/bai\/(\d+))?/i);
    const kParams = new URLSearchParams();
    if (km && km[1]) {
      try { kParams.set('courseId', decodeURIComponent(km[1])); } catch { kParams.set('courseId', km[1]); }
    }
    if (km && km[2]) kParams.set('lesson', km[2]);
    const kTab = sp.get('tab') || (type === 'forum_answer' || type === 'forum_answer_posted' ? 'forum' : '');
    if (kTab) kParams.set('tab', kTab);
    const kQid = sp.get('questionId') || questionId;
    if (kQid) kParams.set('questionId', kQid);
    const kUnit = sp.get('unitId') || String((data && data.unitId) || '').trim();
    if (kUnit) kParams.set('unitId', kUnit);
    route = '/learning?' + kParams.toString();
  } else if (/^\/lop\/([^/?#]+)(?:\/buoi\/(\d+))?/i.test(route)) {
    const lm = route.match(/^\/lop\/([^/?#]+)(?:\/buoi\/(\d+))?/i);
    const lParams = new URLSearchParams();
    if (lm && lm[1]) {
      let decodedCls = lm[1];
      try { decodedCls = decodeURIComponent(lm[1]); } catch {}
      lParams.set('class', decodedCls.replace(/^class:/i, '').trim().toUpperCase());
    }
    if (lm && lm[2] && Number(lm[2]) >= 1) lParams.set('session', lm[2]);
    route = '/classrooms?' + lParams.toString();
  } else if (route === '/notifications' || route === '/' || route === '/dashboard') {
    if (
      type === 'consultation_turn' ||
      type === 'consultation_handoff' ||
      type === 'consultation_assigned' ||
      type === 'consultation_order'
    ) {
      const cParams = new URLSearchParams();
      if (consultationId) cParams.set('thread', consultationId);
      if (channel) cParams.set('channel', channel);
      const cqs = cParams.toString();
      route = cqs ? ('/admin/consultations?' + cqs) : '/admin/consultations';
    } else if (type === 'forum_question' || type === 'forum_question_created') {
      route = questionId ? ('/teacher/forum?questionId=' + encodeURIComponent(questionId)) : '/teacher/forum';
    } else if (type === 'forum_answer' || type === 'forum_answer_posted' || type === 'forum_answer_accepted') {
      const fParams = new URLSearchParams();
      if (courseId) fParams.set('courseId', courseId);
      if (rawLesson && /^\d+$/.test(rawLesson)) fParams.set('lesson', rawLesson);
      fParams.set('tab', 'forum');
      if (questionId) fParams.set('questionId', questionId);
      route = '/learning?' + fParams.toString();
    } else if (type === 'course_granted' || type === 'course_unlocked') {
      route = courseId ? ('/learning?courseId=' + encodeURIComponent(courseId)) : '/learning';
    } else if (type === 'order_pending' || type === 'course_request_pending') {
      route = '/admin';
    } else if (type === 'course_request_reviewed') {
      route = '/teacher/classes';
    } else if (type === 'teaching_completion_reminder') {
      route = classCode ? ('/teacher?class=' + encodeURIComponent(classCode)) : '/teacher';
    } else if (type === 'class_close_requested' || type === 'class_close_request') {
      const recipientRole = String(data.recipientRole || data.targetRole || data.role || '').trim().toLowerCase();
      const isRealSwClassCode =
        Boolean(classCode) &&
        classCode !== 'DẠY THỬ' &&
        classCode !== 'DAY THU' &&
        classCode !== 'TRIAL';
      if (recipientRole === 'admin' || recipientRole === 'senior' || recipientRole === 'ops') {
        route = isRealSwClassCode ? ('/admin/classes?closeRequest=' + encodeURIComponent(classCode)) : '/admin/classes';
      } else {
        route = isRealSwClassCode ? ('/teacher?class=' + encodeURIComponent(classCode)) : '/teacher';
      }
    } else if (
      type === 'teacher_substitute_assigned' ||
      type === 'teacher_trial_assigned' ||
      type === 'teacher_assignment_cancelled' ||
      type === 'co_teacher_added' ||
      type === 'co_teacher_reviewed' ||
      type === 'class_close_approved' ||
      type === 'class_close_rejected'
    ) {
      const isRealSwClassCode =
        Boolean(classCode) &&
        classCode !== 'DẠY THỬ' &&
        classCode !== 'DAY THU' &&
        classCode !== 'TRIAL' &&
        type !== 'teacher_trial_assigned';
      route = isRealSwClassCode ? ('/teacher?class=' + encodeURIComponent(classCode)) : '/teacher';
    } else if (type === 'teacher_substitute_requested') {
      route = '/admin/teachers';
    } else if (type === 'tuition_due_soon' || type === 'tuition_overdue') {
      route = '/?tuition=open';
    } else if (type === 'tuition_paid_confirmed') {
      route = classCode ? ('/classrooms?class=' + encodeURIComponent(classCode)) : '/?tuition=open';
    } else if (type === 'tuition_class_alert') {
      route = classCode
        ? ('/teacher/classes?class=' + encodeURIComponent(classCode) + '&tuition=1')
        : '/teacher/classes';
    } else if (
      type === 'tuition_admin_summary' ||
      type === 'tuition_transfer_claimed' ||
      type === 'tuition_teacher_report' ||
      type === 'tuition_approval_requested'
    ) {
      route = classCode
        ? ('/admin/classes?tuitionClass=' + encodeURIComponent(classCode))
        : '/admin/classes?tuition=attention';
    } else if (type === 'tuition_approval_reviewed') {
      route = classCode
        ? ('/admin/classes?tuitionClass=' + encodeURIComponent(classCode))
        : '/admin/classes';
    } else if (type === 'parent_meeting_reminder') {
      route = classCode
        ? ('/chat?room=' + encodeURIComponent('class:' + classCode))
        : '/chat';
    } else if (type === 'parent_meeting_teacher_reminder') {
      route = classCode
        ? ('/teacher/classes?class=' + encodeURIComponent(classCode) + '&meetings=1')
        : '/teacher/classes';
    } else if (type === 'parent_meeting_completed' || type === 'parent_meeting_admin_summary') {
      route = classCode
        ? ('/admin/classes?view=parent-meetings&class=' + encodeURIComponent(classCode))
        : '/admin/classes?view=parent-meetings';
    } else if (type === 'admin_daily_digest') {
      route = '/admin';
    } else if (type === 'blog_post_rejected') {
      route = '/writer';
    } else if (
      type === 'blog_post_submitted' ||
      type === 'blog_post_approved' ||
      type === 'blog_post_published'
    ) {
      route = '/admin/blog';
    } else if (type === 'class_created' || type === 'class_teacher_changed') {
      route = classCode ? ('/teacher/classes?class=' + encodeURIComponent(classCode)) : '/teacher/classes';
    } else if (
      type === 'schedule_changed' &&
      String((data && (data.recipientRole || data.recipient_role || data.role)) || '').trim().toLowerCase() === 'teacher'
    ) {
      const isRealSwClassCode =
        Boolean(classCode) &&
        classCode !== 'DẠY THỬ' &&
        classCode !== 'DAY THU' &&
        classCode !== 'TRIAL';
      route = isRealSwClassCode ? ('/teacher?class=' + encodeURIComponent(classCode)) : '/teacher';
    } else if (
      type === 'class_joined' ||
      type === 'class_reminder' ||
      type === 'class_schedule_reminder' ||
      type === 'schedule_changed' ||
      type === 'session_cancelled' ||
      type === 'homework_assigned' ||
      type === 'homework_reminder' ||
      type === 'attendance_alert'
    ) {
      const clsParams = new URLSearchParams();
      if (classCode) clsParams.set('class', classCode);
      if (rawSession && /^\d+$/.test(rawSession) && Number(rawSession) >= 1) clsParams.set('session', rawSession);
      const clsQs = clsParams.toString();
      route = clsQs ? ('/classrooms?' + clsQs) : '/classrooms';
    } else if (type === 'homework_submitted') {
      route = buildTeacherGradeRoute();
    } else if (type === 'homework_graded') {
      const effectiveCls = classCode || (/^CLASS_([A-Z0-9_-]+)/i.test(courseId) ? courseId.slice(6).toUpperCase() : '');
      if (effectiveCls) {
        const gParams = new URLSearchParams();
        gParams.set('class', effectiveCls);
        const derivedSess = rawSession || (rawLesson && /^\d+$/.test(rawLesson) ? String(Number(rawLesson) >= 100 ? Math.floor(Number(rawLesson) / 100) : Number(rawLesson)) : '');
        if (derivedSess && Number(derivedSess) >= 1) gParams.set('session', derivedSess);
        route = '/classrooms?' + gParams.toString();
      } else if (courseId) {
        const gParams = new URLSearchParams();
        gParams.set('courseId', courseId);
        if (rawLesson && /^\d+$/.test(rawLesson)) gParams.set('lesson', rawLesson);
        gParams.set('tab', 'homework');
        route = '/learning?' + gParams.toString();
      } else {
        route = '/notifications';
      }
    } else if (
      type === 'chat_group_message' ||
      type === 'chat_private_message' ||
      type === 'chat_course_message' ||
      type === 'chat_message' ||
      type === 'announcement_pinned' ||
      type === 'class_announcement'
    ) {
      const targetRoom = roomId || (classCode ? ('class:' + classCode) : (courseId ? ('course:' + courseId) : ''));
      route = targetRoom ? ('/chat?room=' + encodeURIComponent(targetRoom)) : '/chat';
    } else if (
      type.indexOf('arena_') === 0 ||
      type.indexOf('pvp_') === 0 ||
      type === 'word_crush_invite'
    ) {
      const rawArenaCode = String(data.roomCode || data.room_code || '').replace(/\D/g, '').slice(0, 4);
      route = rawArenaCode.length === 4 ? ('/games?tab=pvp&roomCode=' + rawArenaCode) : '/games?tab=pvp';
    } else {
      route = '/notifications';
    }
  }
  return '/custom-page/so-lien-lac-test#' + route;
}

// 4. Khi người dùng chạm vào thông báo ngoài Màn hình khóa iPhone / Android / Desktop
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = resolveSwColdOpenUrl(data);

  if (/^https?:\/\//i.test(targetUrl)) {
    event.waitUntil(
      self.clients && self.clients.openWindow
        ? Promise.resolve(self.clients.openWindow(targetUrl))
        : Promise.resolve()
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const portalClient =
        windowClients.find((c) => c && typeof c.url === 'string' && c.url.includes('/custom-page/so-lien-lac-test')) ||
        windowClients.find(
          (c) =>
            c &&
            typeof c.url === 'string' &&
            (c.url.includes('/custom-page/so-lien-lac') ||
              (self.location && self.location.origin && c.url.startsWith(self.location.origin + '/#')))
        );
      if (portalClient) {
        portalClient.postMessage({ type: 'KTN_NOTIFICATION_CLICKED', targetUrl, data });
        if ('focus' in portalClient) return portalClient.focus();
        return;
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
