const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { KtnNotificationPoller, resolveTargetUrl } = require('../src/notificationPoller.cjs');

function createTempStateFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ktn-desktop-test-'));
  return {
    dir,
    file: path.join(dir, 'seen-notifications.json')
  };
}

function createMockFetch(responder) {
  return async (url, options) => {
    const out = await responder(url, options);
    return {
      ok: out.status >= 200 && out.status < 300,
      status: out.status,
      json: async () => out.body
    };
  };
}

async function runTests() {
  const results = [];

  // Test 1: First poll seeds existing IDs without spamming old notifications
  {
    const tmp = createTempStateFile();
    const emitted = [];
    const unreadUpdates = [];
    const poller = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      stateFilePath: tmp.file,
      fetchImpl: createMockFetch(() => ({
        status: 200,
        body: {
          ok: true,
          unreadCount: 2,
          notifications: [
            { id: 'N-OLD-1', title: 'Old 1', body: 'B1', read: false, createdAt: '2026-11-22T01:00:00Z' },
            { id: 'N-OLD-2', title: 'Old 2', body: 'B2', read: false, createdAt: '2026-11-22T01:05:00Z' }
          ]
        }
      })),
      onNotify: (item) => emitted.push(item),
      onUnreadCountChange: (c) => unreadUpdates.push(c)
    });
    poller.setCredentials({ email: 'hs@khongtunhi.com', token: 'jwt-1' });
    const res1 = await poller.pollNow();
    assert.strictEqual(res1.seeded, true);
    assert.strictEqual(emitted.length, 0);
    assert.strictEqual(unreadUpdates[unreadUpdates.length - 1], 2);
    assert.strictEqual(fs.existsSync(tmp.file), true);
    fs.rmSync(tmp.dir, { recursive: true, force: true });
    results.push('[PASS] T1: First poll seeds seen IDs without spamming old notifications');
  }

  // Test 2 & 3: New unread notification fires onNotify with resolved actionUrl, deduplicates across polls & restarts
  {
    const tmp = createTempStateFile();
    const emitted = [];
    let serverList = [
      { id: 'N-1', title: 'Cũ', body: 'Cũ', read: false, createdAt: '2026-11-22T01:00:00Z' }
    ];
    const mockFetch = createMockFetch(() => ({
      status: 200,
      body: { ok: true, unreadCount: serverList.length, notifications: serverList }
    }));

    const p1 = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      stateFilePath: tmp.file,
      fetchImpl: mockFetch,
      onNotify: (item) => emitted.push(item)
    });
    p1.setCredentials({ email: 'hs@khongtunhi.com', token: 'jwt-1' });
    await p1.pollNow();
    assert.strictEqual(emitted.length, 0);

    serverList = [
      ...serverList,
      {
        id: 'N-NEW-2',
        type: 'chat_group_message',
        title: 'Lớp LOMINI23-N01',
        body: 'Cô giáo gửi bài mới',
        actionUrl: '/custom-page/so-lien-lac-test#/chat?room=class%3ALOMINI23-N01',
        read: false,
        createdAt: '2026-11-22T02:00:00Z'
      }
    ];
    const r2 = await p1.pollNow();
    assert.strictEqual(r2.notified, 1);
    assert.strictEqual(emitted.length, 1);
    assert.strictEqual(emitted[0].title, 'Lớp LOMINI23-N01');
    assert.strictEqual(emitted[0].body, 'Cô giáo gửi bài mới');
    assert.strictEqual(
      emitted[0].actionUrl,
      'https://khongtunhi.com/custom-page/so-lien-lac-test#/chat?room=class%3ALOMINI23-N01'
    );

    // Repeat same poll -> 0 new notifications
    const r3 = await p1.pollNow();
    assert.strictEqual(r3.notified, 0);
    assert.strictEqual(emitted.length, 1);

    // Restart new Poller instance reading same state file -> still 0 duplicates, catches newer item
    const emitted2 = [];
    const p2 = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      stateFilePath: tmp.file,
      fetchImpl: mockFetch,
      onNotify: (item) => emitted2.push(item)
    });
    p2.setCredentials({ email: 'hs@khongtunhi.com', token: 'jwt-1' });
    await p2.pollNow();
    assert.strictEqual(emitted2.length, 0);

    serverList = [
      ...serverList,
      {
        id: 'N-NEW-3',
        title: '',
        body: '9.5/10',
        actionUrl: '/classrooms?class=LOMINI23-N01',
        read: false,
        createdAt: '2026-11-22T03:00:00Z'
      }
    ];
    await p2.pollNow();
    assert.strictEqual(emitted2.length, 1);
    assert.strictEqual(emitted2[0].id, 'N-NEW-3');
    assert.strictEqual(emitted2[0].title, 'Thông báo mới');

    fs.rmSync(tmp.dir, { recursive: true, force: true });
    results.push('[PASS] T2 & T3: New unread notification fires once and persists dedup across restarts');
  }

  // Test 4: Logout clears credentials and resets unread count to 0
  {
    const unreadUpdates = [];
    let fetchCount = 0;
    const poller = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      fetchImpl: createMockFetch(() => {
        fetchCount += 1;
        return { status: 200, body: { ok: true, unreadCount: 3, notifications: [] } };
      }),
      onUnreadCountChange: (c) => unreadUpdates.push(c)
    });
    poller.setCredentials({ email: 'hs@khongtunhi.com', token: 'jwt-1' });
    await poller.pollNow();
    assert.strictEqual(fetchCount, 1);
    assert.strictEqual(unreadUpdates[unreadUpdates.length - 1], 3);

    poller.setCredentials({ email: '', token: '', cookieHeader: '' });
    assert.strictEqual(unreadUpdates[unreadUpdates.length - 1], 0);
    const afterLogout = await poller.pollNow();
    assert.strictEqual(afterLogout.skipped, true);
    assert.strictEqual(fetchCount, 1);
    results.push('[PASS] T4: Logout stops polling and resets unread count to 0');
  }

  // Test 5: HTTP 401 handled gracefully without throwing
  {
    const unreadUpdates = [];
    const poller = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      fetchImpl: createMockFetch(() => ({ status: 401, body: { ok: false } })),
      onUnreadCountChange: (c) => unreadUpdates.push(c)
    });
    poller.setCredentials({ email: 'hs@khongtunhi.com', token: 'expired' });
    const out = await poller.pollNow();
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.unauthorized, true);
    assert.strictEqual(unreadUpdates[unreadUpdates.length - 1], 0);
    results.push('[PASS] T5: HTTP 401 handled safely without crashing');
  }

  // Test 6: resolveTargetUrl normalizes hash, relative route, and khongtunhi.com URLs
  {
    assert.strictEqual(
      resolveTargetUrl('#/chat?room=class:YCT2-04'),
      'https://khongtunhi.com/custom-page/so-lien-lac-test#/chat?room=class:YCT2-04'
    );
    assert.strictEqual(
      resolveTargetUrl('/classrooms?class=YCT2-04'),
      'https://khongtunhi.com/custom-page/so-lien-lac-test#/classrooms?class=YCT2-04'
    );
    assert.strictEqual(
      resolveTargetUrl('https://khongtunhi.com/custom-page/so-lien-lac-test#/notifications'),
      'https://khongtunhi.com/custom-page/so-lien-lac-test#/notifications'
    );
    assert.strictEqual(resolveTargetUrl('https://zoom.us/j/12345'), 'https://zoom.us/j/12345');
    results.push('[PASS] T6: resolveTargetUrl resolves hash, relative, and absolute URLs');
  }

  // Test 7: Consecutive 401/403 responses trigger AUTH_BACKOFF and fresh setCredentials clears it
  {
    let fetchCount = 0;
    let returnStatus = 401;
    const poller = new KtnNotificationPoller({
      apiBase: 'https://khongtunhi.com',
      fetchImpl: createMockFetch(() => {
        fetchCount += 1;
        if (returnStatus === 200) {
          return { status: 200, body: { ok: true, unreadCount: 1, notifications: [] } };
        }
        return { status: returnStatus, body: { ok: false } };
      })
    });
    poller.setCredentials({ email: 'hs@khongtunhi.com', token: 'expired-1' });
    const first401 = await poller.pollNow();
    assert.strictEqual(first401.unauthorized, true);
    assert.strictEqual(first401.backedOff, false);
    const second401 = await poller.pollNow();
    assert.strictEqual(second401.unauthorized, true);
    assert.strictEqual(second401.backedOff, true);
    assert.strictEqual(fetchCount, 2);

    const skippedPoll = await poller.pollNow();
    assert.strictEqual(skippedPoll.skipped, true);
    assert.strictEqual(skippedPoll.reason, 'AUTH_BACKOFF');
    assert.strictEqual(fetchCount, 2);

    returnStatus = 200;
    poller.setCredentials({ email: 'hs@khongtunhi.com', token: 'fresh-jwt' });
    const recovered = await poller.pollNow();
    assert.strictEqual(recovered.ok, true);
    assert.strictEqual(fetchCount, 3);
    results.push('[PASS] T7: Consecutive 401/403 triggers 10m AUTH_BACKOFF and fresh credentials reset it');
  }

  console.log(results.join('\n'));
  console.log(`\nKTN-DESKTOP POLLER TESTS: ${results.length}/${results.length} PASSED`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
