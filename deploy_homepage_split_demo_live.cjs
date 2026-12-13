#!/usr/bin/env node
/**
 * Sync split Homepage Demo (Khoa Web & Lop Zoom) from local index.html into prepared_section_html.json,
 * upload versioned ktn-homepage.{html,css,js} to izTeach S3/CloudFront CDN,
 * and surgically update live izTeach `homepage` & `home` custom pages without touching vendor-setting.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert/strict');

try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
} catch (_) {}

const VENDOR_ID = process.env.IZTEACH_VENDOR_ID || '3529cd2b-7af6-4fda-887c-392a79393d6a';
const CLIENT_ID = process.env.IZTEACH_CLIENT_ID || 'fa3421bc-ba67-4fa7-b935-b2a8fb6ce1a9';
const CLOUDFRONT_ORIGIN = (process.env.IZTEACH_CLOUDFRONT_ORIGIN || 'https://d21acfi38wn3iy.cloudfront.net').replace(/\/+$/, '');
const IZTEACH_API_BASE = (process.env.IZTEACH_API_BASE || 'https://xx7swzlhyl.execute-api.ap-southeast-1.amazonaws.com/prod').replace(/\/+$/, '');
const IZTEACH_AUTH_API_BASE = (process.env.IZTEACH_AUTH_API_BASE || 'https://gcnj5paf1j.execute-api.ap-southeast-1.amazonaws.com/prod').replace(/\/+$/, '');
const IZTEACH_PAGE_API_BASE = (process.env.IZTEACH_PAGE_API_BASE || 'https://k90adfn1jk.execute-api.ap-southeast-1.amazonaws.com/prod').replace(/\/+$/, '');

const TARGET_PAGES = [
  { url: 'homepage', title: 'homepage', pageId: '67873d317397fe7aae1fdd9a' },
  { url: 'home', title: 'Học Viện Khổng Tử Nhí', pageId: '6ae58420d40cd0000263dbd4' },
];

function stripBetween(str, startMarker, endMarker) {
  const re = new RegExp(`\\n?${escapeRegExp(startMarker)}[\\s\\S]*?${escapeRegExp(endMarker)}\\n?`, 'g');
  return str.replace(re, '\n');
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSplitDemoBlocks(indexHtml) {
  const cssMatch = indexHtml.match(/<style id="ktn-home-demo-styles">([\s\S]*?)<\/style>/);
  assert(cssMatch, 'Cannot find #ktn-home-demo-styles in index.html');
  const cssCode = cssMatch[1].trim();

  const bandMatch = indexHtml.match(/<section id="ktn-home-demo-band"[\s\S]*?<\/section>/);
  assert(bandMatch, 'Cannot find #ktn-home-demo-band in index.html');
  const bandHtml = bandMatch[0].trim();

  const courseBtnMatch = indexHtml.match(/<button type="button" data-ktn-open-home-demo-course[\s\S]*?<\/button>/);
  assert(courseBtnMatch, 'Cannot find [data-ktn-open-home-demo-course] in index.html');
  const courseBtnHtml = courseBtnMatch[0].trim();

  const libBtnMatch = indexHtml.match(/<button type="button" data-ktn-open-home-demo-library[\s\S]*?<\/button>/);
  assert(libBtnMatch, 'Cannot find [data-ktn-open-home-demo-library] in index.html');
  const libBtnHtml = libBtnMatch[0].trim();

  const modalStart = indexHtml.indexOf('<div id="ktn-modal-home-demo"');
  const runtimeTagStart = indexHtml.indexOf('<script id="ktn-home-demo-runtime">');
  assert(modalStart !== -1 && runtimeTagStart !== -1 && modalStart < runtimeTagStart, 'Cannot locate #ktn-modal-home-demo in index.html');
  const modalHtml = indexHtml.slice(modalStart, runtimeTagStart).trim();
  assert(modalHtml.endsWith('</div>'), 'Extracted #ktn-modal-home-demo does not end cleanly with </div>');

  const jsMatch = indexHtml.match(/<script id="ktn-home-demo-runtime">([\s\S]*?)<\/script>/);
  assert(jsMatch, 'Cannot find #ktn-home-demo-runtime in index.html');
  const runtimeJs = jsMatch[1].trim();

  return { cssCode, bandHtml, courseBtnHtml, libBtnHtml, modalHtml, runtimeJs };
}

function patchPreparedAssets(prep, blocks) {
  let html = prep.html;
  let css = prep.css;
  let js = prep.js;

  // Remove any previous injected markers for idempotency
  css = stripBetween(css, '/* KTN_HOME_DEMO_CSS_START */', '/* KTN_HOME_DEMO_CSS_END */').trimEnd();
  html = stripBetween(html, '/* KTN_HOME_DEMO_CSS_START */', '/* KTN_HOME_DEMO_CSS_END */');
  html = stripBetween(html, '<!-- KTN_HOME_DEMO_BAND_START -->', '<!-- KTN_HOME_DEMO_BAND_END -->');
  html = stripBetween(html, '<!-- KTN_HOME_DEMO_COURSE_BTN_START -->', '<!-- KTN_HOME_DEMO_COURSE_BTN_END -->');
  html = stripBetween(html, '<!-- KTN_HOME_DEMO_LIB_BTN_START -->', '<!-- KTN_HOME_DEMO_LIB_BTN_END -->');
  html = stripBetween(html, '<!-- KTN_HOME_DEMO_MODAL_START -->', '<!-- KTN_HOME_DEMO_MODAL_END -->');
  js = stripBetween(js, '/* KTN_HOME_DEMO_JS_START */', '/* KTN_HOME_DEMO_JS_END */').trimEnd();

  const wrappedCss = `/* KTN_HOME_DEMO_CSS_START */\n${blocks.cssCode}\n/* KTN_HOME_DEMO_CSS_END */`;
  const wrappedBand = `<!-- KTN_HOME_DEMO_BAND_START -->\n    ${blocks.bandHtml}\n<!-- KTN_HOME_DEMO_BAND_END -->`;
  const wrappedCourseBtn = `<!-- KTN_HOME_DEMO_COURSE_BTN_START -->\n                ${blocks.courseBtnHtml}\n<!-- KTN_HOME_DEMO_COURSE_BTN_END -->`;
  const wrappedLibBtn = `<!-- KTN_HOME_DEMO_LIB_BTN_START -->\n    ${blocks.libBtnHtml}\n<!-- KTN_HOME_DEMO_LIB_BTN_END -->`;
  const wrappedModal = `<!-- KTN_HOME_DEMO_MODAL_START -->\n    ${blocks.modalHtml}\n<!-- KTN_HOME_DEMO_MODAL_END -->`;
  const wrappedJs = `/* KTN_HOME_DEMO_JS_START */\n${blocks.runtimeJs}\n/* KTN_HOME_DEMO_JS_END */`;

  // 1. Append CSS to prep.css and inline <style id="ktn-inline-sync-css">
  css = `${css}\n\n${wrappedCss}\n`;
  const inlineStyleEndIdx = html.indexOf('</style>');
  assert(inlineStyleEndIdx !== -1 && inlineStyleEndIdx < 200000, 'Cannot find </style> for inline sync CSS in prep.html');
  html = html.slice(0, inlineStyleEndIdx) + `\n${wrappedCss}\n    ` + html.slice(inlineStyleEndIdx);

  // 2. Insert Band right after Hero Carousel (immediately before section 4 Spotlight)
  const spotlightMarker = '    <!-- 4. Dãy Video Reels Học Viên Thực Tế';
  const spotlightHits = html.split(spotlightMarker).length - 1;
  assert.equal(spotlightHits, 1, `Expected 1 Spotlight marker in prep.html, found ${spotlightHits}`);
  html = html.replace(spotlightMarker, `${wrappedBand}\n\n${spotlightMarker}`);

  // 3. Insert #khoa-hoc Zoom demo button right below heading subtitle
  const khoaHocSubRe = /(Cam kết chuẩn đầu ra YCT &amp; HSK<\/span>\s*<\/p>)/g;
  const khoaHocMatches = html.match(khoaHocSubRe) || [];
  assert.equal(khoaHocMatches.length, 1, `Expected 1 Khoa Hoc subtitle match in prep.html, found ${khoaHocMatches.length}`);
  html = html.replace(khoaHocSubRe, `$1\n${wrappedCourseBtn}`);

  // 4. Insert #video-bai-giang Web demo button right below .vl-sub-intro
  const vlSubRe = /(<p class="vl-sub-intro">[\s\S]*?<\/p>)/g;
  const vlSubMatches = html.match(vlSubRe) || [];
  assert.equal(vlSubMatches.length, 1, `Expected 1 .vl-sub-intro match in prep.html, found ${vlSubMatches.length}`);
  html = html.replace(vlSubRe, `$1\n${wrappedLibBtn}`);

  // 5. Insert #ktn-modal-home-demo right before final root closing </div>
  const trimmedHtml = html.trimEnd();
  assert(trimmedHtml.endsWith('</div>'), 'Expected prep.html to end with root closing </div>');
  const lastDivIdx = trimmedHtml.lastIndexOf('</div>');
  html = trimmedHtml.slice(0, lastDivIdx) + `\n${wrappedModal}\n</div>`;

  // 6. Append runtime JS to prep.js & validate JS syntax
  js = `${js}\n\n${wrappedJs}\n`;
  new Function(js);

  // Sanity assertions
  assert(html.includes('id="ktn-home-demo-band"'), 'Patched html missing #ktn-home-demo-band');
  assert(html.includes('data-ktn-open-home-demo-course'), 'Patched html missing [data-ktn-open-home-demo-course]');
  assert(html.includes('data-ktn-open-home-demo-library'), 'Patched html missing [data-ktn-open-home-demo-library]');
  assert(html.includes('id="ktn-modal-home-demo"'), 'Patched html missing #ktn-modal-home-demo');
  assert(!html.includes('id="bang-vang"'), 'Forbidden #bang-vang detected in patched html!');

  return { html, css, js };
}

async function resolveAdminToken() {
  const email = String(process.env.IZTEACH_ADMIN_EMAIL || 'hocvienkhongtunhi123@gmail.com').trim();
  const password = String(process.env.IZTEACH_ADMIN_PASSWORD || '').trim();
  if (!password) {
    throw new Error('Missing IZTEACH_ADMIN_PASSWORD in environment or .env');
  }
  const res = await fetch(`${IZTEACH_AUTH_API_BASE}/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: Buffer.from(password).toString('base64'),
      vendorId: VENDOR_ID,
    }),
  });
  const data = await res.json().catch(() => null);
  const token = data?.accessToken || data?.token || '';
  if (!res.ok || !token) {
    throw new Error(`izTeach /signin failed (HTTP ${res.status})`);
  }
  return token;
}

async function getSignedUrl(token, s3Key, mimeType) {
  const endpoint = `${IZTEACH_API_BASE}/resource/signed-url?key=${encodeURIComponent(s3Key)}&contentType=${encodeURIComponent(mimeType)}`;
  const res = await fetch(endpoint, { headers: { Authorization: token } });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Signed URL failed for ${s3Key}: HTTP ${res.status} ${errText}`);
  }
  const data = await res.json();
  const url = typeof data === 'string' ? data : data.url || data.signedUrl || data.data?.url || data.data;
  if (!url || typeof url !== 'string') {
    throw new Error(`Empty signed URL for ${s3Key}`);
  }
  return url;
}

async function putTextAsset(token, s3Key, content, contentType) {
  const buf = Buffer.from(content, 'utf8');
  const signedUrl = await getSignedUrl(token, s3Key, contentType);
  const putRes = await fetch(signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buf.length),
    },
    body: buf,
  });
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    throw new Error(`S3 PUT failed for ${s3Key}: HTTP ${putRes.status} ${errText}`);
  }
  const cdnUrl = `${CLOUDFRONT_ORIGIN}/${s3Key}`;
  const headRes = await fetch(cdnUrl, { method: 'HEAD', headers: { 'Cache-Control': 'no-cache' } });
  if (headRes.status !== 200) {
    throw new Error(`CloudFront verify failed for ${cdnUrl}: HTTP ${headRes.status}`);
  }
  return cdnUrl;
}

async function main() {
  const rootDir = __dirname;
  const backupsDir = path.join(rootDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const indexPath = path.join(rootDir, 'index.html');
  const prepPath = path.join(rootDir, 'prepared_section_html.json');

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const prepRaw = fs.readFileSync(prepPath, 'utf8');
  const prepBackupPath = path.join(backupsDir, `prepared_section_html.before-split-demo-${ts}.json`);
  fs.writeFileSync(prepBackupPath, prepRaw, 'utf8');
  console.log('[KTN-LIVE-DEPLOY] Backed up prepared_section_html.json ->', path.relative(rootDir, prepBackupPath));

  const prep = JSON.parse(prepRaw);
  const blocks = extractSplitDemoBlocks(indexHtml);
  const patched = patchPreparedAssets(prep, blocks);

  fs.writeFileSync(prepPath, JSON.stringify(patched, null, 2), 'utf8');
  console.log('[KTN-LIVE-DEPLOY] Patched prepared_section_html.json:', {
    htmlLen: patched.html.length,
    cssLen: patched.css.length,
    jsLen: patched.js.length,
  });

  const sha12 = crypto.createHash('sha256').update(patched.html + patched.css + patched.js).digest('hex').slice(0, 12);
  console.log('[KTN-LIVE-DEPLOY] Asset version hash:', sha12);

  const token = await resolveAdminToken();
  const basePrefix = `resource/documents/${VENDOR_ID}/sofl-remake/${sha12}-ktn-homepage`;

  const [cdnHtmlUrl, cdnCssUrl, cdnJsUrl] = await Promise.all([
    putTextAsset(token, `${basePrefix}.html`, patched.html, 'text/html; charset=utf-8'),
    putTextAsset(token, `${basePrefix}.css`, patched.css, 'text/css; charset=utf-8'),
    putTextAsset(token, `${basePrefix}.js`, patched.js, 'application/javascript; charset=utf-8'),
  ]);
  console.log('[KTN-LIVE-DEPLOY] CDN verified:', { cdnHtmlUrl, cdnCssUrl, cdnJsUrl });

  const apiHeaders = {
    Authorization: token,
    'ol-vendor-id': VENDOR_ID,
    'ol-client-id': CLIENT_ID,
    'Content-Type': 'application/json',
  };

  for (const target of TARGET_PAGES) {
    const getUrl = `${IZTEACH_PAGE_API_BASE}/custom-page-data?customPage=${target.pageId}&vendorId=${VENDOR_ID}`;
    const getRes = await fetch(getUrl, { headers: apiHeaders });
    assert(getRes.ok, `GET ${target.url} failed: HTTP ${getRes.status}`);
    const rawData = await getRes.json();
    const sections = Array.isArray(rawData) ? rawData : rawData.data;
    assert(Array.isArray(sections), `Invalid sections array for ${target.url}`);

    const snapPath = path.join(backupsDir, `izteach_${target.url}_${target.pageId}.before-split-demo-${ts}.json`);
    fs.writeFileSync(snapPath, JSON.stringify(rawData, null, 2), 'utf8');

    let updatedMountCount = 0;
    const nextSections = sections.map((sec) => {
      if (sec.element !== 'SectionHtml') return sec;
      const secHtml = String(sec.props?.html || '');
      const secJs = String(sec.props?.js || '');
      const secCss = String(sec.props?.css || '');
      if (!secHtml.includes('ktn-sofl-mount-point') && !secJs.includes('ktn-homepage')) {
        return sec;
      }
      updatedMountCount += 1;
      const replaceHash = (s) => s.replace(/[a-f0-9]{12}-ktn-homepage\.(html|css|js)/g, `${sha12}-ktn-homepage.$1`);
      return {
        ...sec,
        props: {
          ...sec.props,
          html: replaceHash(secHtml),
          js: replaceHash(secJs),
          css: replaceHash(secCss),
        },
      };
    });
    assert(updatedMountCount >= 1, `No KTN mount SectionHtml found on ${target.url}`);

    const putRes = await fetch(`${IZTEACH_PAGE_API_BASE}/custom-page-vendor-setting`, {
      method: 'PUT',
      headers: apiHeaders,
      body: JSON.stringify({
        vendorSettingId: VENDOR_ID,
        viewData: nextSections,
        isAddition: true,
        url: target.url,
        title: target.title,
        pageId: target.pageId,
      }),
    });
    const putText = await putRes.text().catch(() => '');
    assert(putRes.ok, `PUT ${target.url} failed: HTTP ${putRes.status} ${putText}`);

    // Readback verification
    const verifyRes = await fetch(getUrl, { headers: apiHeaders });
    assert(verifyRes.ok, `Readback GET ${target.url} failed: HTTP ${verifyRes.status}`);
    const verifyData = await verifyRes.json();
    const verifySecs = Array.isArray(verifyData) ? verifyData : verifyData.data;
    const mountSecs = verifySecs.filter((s) => s.element === 'SectionHtml' && String(s.props?.html || '').includes('ktn-sofl-mount-point'));
    assert.equal(mountSecs.length, updatedMountCount, `Mount section count mismatch on ${target.url}`);
    for (const ms of mountSecs) {
      assert(String(ms.props.html).includes(`${sha12}-ktn-homepage.css`), `Readback css missing hash ${sha12} in ${ms.id}`);
      assert(String(ms.props.js).includes(`${sha12}-ktn-homepage.html`), `Readback html missing hash ${sha12} in ${ms.id}`);
      assert(String(ms.props.js).includes(`${sha12}-ktn-homepage.js`), `Readback js missing hash ${sha12} in ${ms.id}`);
    }
    console.log(`[KTN-LIVE-DEPLOY] Verified LIVE izTeach '${target.url}' (${target.pageId}): updated ${updatedMountCount} mount section(s) -> ${sha12}-ktn-homepage.*`);
  }

  console.log(`[KTN-LIVE-DEPLOY] DONE! sha12=${sha12}`);
}

main().catch((err) => {
  console.error('[KTN-LIVE-DEPLOY] ERROR:', err);
  process.exit(1);
});
