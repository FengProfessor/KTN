const TUITION_CONFIG_ROOM_ID = 'CLASS_TUITION_CONFIG';
const DEFAULT_BANK_ID = 'MB';
const DEFAULT_BANK_NAME = 'MBBank';
const DEFAULT_ACCOUNT_NAME = 'HOC VIEN KHONG TU NHI';
const CENTER_HOTLINE = '0988 974 685';
const VI_NAME_COLLATOR =
  typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
    ? new Intl.Collator('vi')
    : null;

export function getHoChiMinhYmd(nowMs = Date.now()) {
  const safeMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  return new Date(safeMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export function normalizeYmd(raw) {
  const s = String(raw || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return '';
  }
  return s;
}

export function diffCalendarDays(fromYmd, toYmd) {
  const a = normalizeYmd(fromYmd);
  const b = normalizeYmd(toYmd);
  if (!a || !b) return null;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function normalizeTuitionStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'paid' || s === 'partial' || s === 'unpaid' || s === 'exempt') return s;
  return 'unpaid';
}

export function normalizeOverlayMode(raw) {
  return String(raw || '').trim().toLowerCase() === 'blocking_modal'
    ? 'blocking_modal'
    : 'gentle_banner';
}

export function normalizeClassCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

export function buildDefaultTuitionPlan(classCode = '') {
  return {
    classCode: normalizeClassCode(classCode),
    cycleLabel: '',
    defaultAmount: 0,
    dueDate: null,
    warnDaysBefore: 5,
    overlayMode: 'gentle_banner',
    strictLock: false,
    markedFullyPaid: false,
    markedFullyPaidAt: null,
    bankNote: '',
    students: {},
    updatedBy: '',
    updatedAt: null
  };
}

function sanitizeStudentRecordInput(raw = {}, email = '') {
  const cleanEmail = String(email || raw?.email || '').trim().toLowerCase();
  const status = normalizeTuitionStatus(raw?.status);
  const amountDue = raw?.amountDue !== undefined && raw?.amountDue !== null && raw?.amountDue !== ''
    ? Math.max(0, Math.round(Number(raw.amountDue) || 0))
    : undefined;
  const amountPaid = raw?.amountPaid !== undefined && raw?.amountPaid !== null && raw?.amountPaid !== ''
    ? Math.max(0, Math.round(Number(raw.amountPaid) || 0))
    : undefined;
  const dueDate = normalizeYmd(raw?.dueDate) || undefined;
  return {
    email: cleanEmail,
    status,
    ...(amountDue !== undefined ? { amountDue } : {}),
    ...(amountPaid !== undefined ? { amountPaid } : {}),
    ...(dueDate ? { dueDate } : {}),
    ...(raw?.paidAt ? { paidAt: String(raw.paidAt) } : {}),
    ...(raw?.paidMethod ? { paidMethod: String(raw.paidMethod).trim().slice(0, 60) } : {}),
    ...(raw?.note !== undefined ? { note: String(raw.note || '').trim().slice(0, 500) } : {}),
    ...(raw?.transferClaimedAt ? { transferClaimedAt: String(raw.transferClaimedAt) } : {}),
    ...(raw?.transferNote ? { transferNote: String(raw.transferNote).trim().slice(0, 400) } : {}),
    ...(raw?.teacherReportedAt ? { teacherReportedAt: String(raw.teacherReportedAt) } : {}),
    ...(raw?.teacherReportNote ? { teacherReportNote: String(raw.teacherReportNote).trim().slice(0, 400) } : {}),
    ...(raw?.proposedByRole ? { proposedByRole: String(raw.proposedByRole).trim().toLowerCase().slice(0, 40) } : {}),
    ...(raw?.lastRemindedAt ? { lastRemindedAt: String(raw.lastRemindedAt) } : {}),
    reminderCount: Math.max(0, Number(raw?.reminderCount || 0) || 0),
    ...(raw?.createdAt ? { createdAt: String(raw.createdAt) } : {}),
    ...(raw?.joinedAt ? { joinedAt: String(raw.joinedAt) } : {}),
    ...(raw?.updatedBy ? { updatedBy: String(raw.updatedBy).trim().slice(0, 200) } : {}),
    ...(raw?.updatedAt ? { updatedAt: String(raw.updatedAt) } : {})
  };
}

export function sanitizeTuitionPlan(raw = {}, fallbackClassCode = '') {
  const base = buildDefaultTuitionPlan(raw?.classCode || fallbackClassCode);
  const warnRaw = Number(raw?.warnDaysBefore);
  const warnDaysBefore = Number.isFinite(warnRaw)
    ? Math.min(30, Math.max(1, Math.round(warnRaw)))
    : base.warnDaysBefore;
  const studentsObj = {};
  if (raw?.students && typeof raw.students === 'object' && !Array.isArray(raw.students)) {
    for (const [k, v] of Object.entries(raw.students)) {
      const em = String(k || v?.email || '').trim().toLowerCase();
      if (!em) continue;
      studentsObj[em] = sanitizeStudentRecordInput(v, em);
    }
  }
  return {
    classCode: base.classCode,
    cycleLabel: String(raw?.cycleLabel || '').trim().slice(0, 120),
    defaultAmount: Math.max(0, Math.round(Number(raw?.defaultAmount || 0) || 0)),
    dueDate: normalizeYmd(raw?.dueDate) || null,
    warnDaysBefore,
    overlayMode: normalizeOverlayMode(raw?.overlayMode),
    strictLock: Boolean(raw?.strictLock),
    markedFullyPaid: Boolean(raw?.markedFullyPaid),
    markedFullyPaidAt: raw?.markedFullyPaid ? (raw?.markedFullyPaidAt ? String(raw.markedFullyPaidAt) : null) : null,
    ...(raw?.preMarkFullSnapshot && typeof raw.preMarkFullSnapshot === 'object' && !Array.isArray(raw.preMarkFullSnapshot)
      ? { preMarkFullSnapshot: raw.preMarkFullSnapshot }
      : {}),
    bankNote: String(raw?.bankNote || '').trim().slice(0, 500),
    students: studentsObj,
    updatedBy: String(raw?.updatedBy || '').trim().slice(0, 200),
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : null
  };
}

export function computeStudentTuitionStatus({ plan, studentRecord, todayYmd }) {
  const effectivePlan = plan || buildDefaultTuitionPlan('');
  const rec = studentRecord || {};
  const today = normalizeYmd(todayYmd) || getHoChiMinhYmd();
  const warnDays = Math.min(30, Math.max(1, Number(effectivePlan.warnDaysBefore) || 5));
  const rawStatus = rec.status ? normalizeTuitionStatus(rec.status) : 'unpaid';
  const amountDue = Math.max(0, Math.round(Number(rec.amountDue ?? effectivePlan.defaultAmount ?? 0) || 0));
  const rawPaid = Number(rec.amountPaid ?? (rawStatus === 'paid' ? amountDue : 0)) || 0;
  const amountPaid = Math.max(0, Math.round(rawPaid));
  const effectiveDueDate = normalizeYmd(rec.dueDate) || normalizeYmd(effectivePlan.dueDate) || null;
  const daysUntilDue = effectiveDueDate ? diffCalendarDays(today, effectiveDueDate) : null;

  if (rawStatus === 'exempt') {
    return {
      effectiveStatus: 'exempt',
      rawStatus: 'exempt',
      daysUntilDue,
      dueDate: effectiveDueDate,
      amountDue: 0,
      amountPaid: 0,
      remainingAmount: 0,
      needsReminder: false,
      showOverlay: false,
      urgency: 'none'
    };
  }

  const markedFullyPaidAtMs = effectivePlan.markedFullyPaidAt ? Date.parse(effectivePlan.markedFullyPaidAt) : NaN;
  const studentRecordTsRaw =
    rec.joinedAt ||
    rec.createdAt ||
    (rawStatus === 'unpaid' && amountPaid === 0 ? rec.updatedAt : null);
  const studentRecordTsMs = studentRecordTsRaw ? Date.parse(studentRecordTsRaw) : NaN;
  const joinedAfterMarkFull =
    effectivePlan.markedFullyPaid === true &&
    Number.isFinite(markedFullyPaidAtMs) &&
    Number.isFinite(studentRecordTsMs) &&
    studentRecordTsMs > markedFullyPaidAtMs;

  if ((effectivePlan.markedFullyPaid === true && !joinedAfterMarkFull) || rawStatus === 'paid') {
    const coveredByPlanMarkFull = effectivePlan.markedFullyPaid === true && rawStatus !== 'paid';
    return {
      effectiveStatus: 'paid',
      rawStatus: coveredByPlanMarkFull ? 'paid' : rawStatus,
      daysUntilDue,
      dueDate: effectiveDueDate,
      amountDue,
      amountPaid: coveredByPlanMarkFull ? amountPaid : Math.max(amountPaid, amountDue),
      remainingAmount: 0,
      needsReminder: false,
      showOverlay: false,
      urgency: 'none'
    };
  }

  const remainingAmount = Math.max(0, amountDue - amountPaid);

  if (!effectiveDueDate || daysUntilDue === null) {
    return {
      effectiveStatus: rawStatus === 'partial' ? 'partial' : 'unconfigured',
      rawStatus,
      daysUntilDue: null,
      dueDate: null,
      amountDue,
      amountPaid,
      remainingAmount,
      needsReminder: false,
      showOverlay: false,
      urgency: 'none'
    };
  }

  if (daysUntilDue < 0) {
    return {
      effectiveStatus: 'overdue',
      rawStatus,
      daysUntilDue,
      dueDate: effectiveDueDate,
      amountDue,
      amountPaid,
      remainingAmount,
      needsReminder: true,
      showOverlay: true,
      urgency: 'high'
    };
  }

  if (daysUntilDue === 0) {
    return {
      effectiveStatus: 'due_today',
      rawStatus,
      daysUntilDue: 0,
      dueDate: effectiveDueDate,
      amountDue,
      amountPaid,
      remainingAmount,
      needsReminder: true,
      showOverlay: true,
      urgency: 'high'
    };
  }

  if (daysUntilDue <= warnDays) {
    return {
      effectiveStatus: 'due_soon',
      rawStatus,
      daysUntilDue,
      dueDate: effectiveDueDate,
      amountDue,
      amountPaid,
      remainingAmount,
      needsReminder: true,
      showOverlay: effectivePlan.overlayMode === 'blocking_modal' && daysUntilDue <= 2,
      urgency: 'medium'
    };
  }

  return {
    effectiveStatus: rawStatus === 'partial' ? 'partial' : 'upcoming',
    rawStatus,
    daysUntilDue,
    dueDate: effectiveDueDate,
    amountDue,
    amountPaid,
    remainingAmount,
    needsReminder: false,
    showOverlay: false,
    urgency: 'low'
  };
}

export function buildTuitionTransferContent(classCode, studentCode = '') {
  const cleanCls = String(classCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cleanCode = String(studentCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const raw = ['KTN HP', cleanCls, cleanCode].filter(Boolean).join(' ');
  return raw.slice(0, 42);
}

export function buildTuitionVietQrInfo(deps, paymentConfig, amount, transferContent) {
  const bankId = String(paymentConfig?.bank_id || DEFAULT_BANK_ID).trim() || DEFAULT_BANK_ID;
  const bankName = String(paymentConfig?.bank_name || DEFAULT_BANK_NAME).trim() || DEFAULT_BANK_NAME;
  const accountNo = String(paymentConfig?.account_no || '').trim();
  const accountName = String(paymentConfig?.account_name || DEFAULT_ACCOUNT_NAME).trim() || DEFAULT_ACCOUNT_NAME;
  const safeAmount = Math.max(0, Math.round(Number(amount) || 0));
  const cleanContent = String(transferContent || 'KTN HOC PHI').trim();
  let qrUrl = '';
  if (accountNo) {
    if (typeof deps?.buildVietQrPaymentInfo === 'function') {
      const base = deps.buildVietQrPaymentInfo(
        { bank_id: bankId, bank_name: bankName, account_no: accountNo, account_name: accountName },
        cleanContent.replace(/^KTN\s+/i, ''),
        safeAmount
      );
      qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${encodeURIComponent(String(safeAmount))}&addInfo=${encodeURIComponent(cleanContent)}&accountName=${encodeURIComponent(accountName)}`;
      if (!qrUrl && base?.qrUrl) qrUrl = base.qrUrl;
    } else {
      qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${encodeURIComponent(String(safeAmount))}&addInfo=${encodeURIComponent(cleanContent)}&accountName=${encodeURIComponent(accountName)}`;
    }
  }
  return {
    bankId,
    bankName,
    accountNo,
    accountName,
    transferContent: cleanContent,
    qrUrl,
    hotline: CENTER_HOTLINE,
    hasBankAccount: Boolean(accountNo)
  };
}

export function computeClassTuitionRollup({
  classItem,
  plan,
  students = [],
  todayYmd = getHoChiMinhYmd(),
  includeStudents = true
}) {
  const classCode = normalizeClassCode(classItem?.id || classItem?.classCode || plan?.classCode || '');
  const effectivePlan = sanitizeTuitionPlan(plan || {}, classCode);
  const today = normalizeYmd(todayYmd) || getHoChiMinhYmd();

  const seenEmails = new Set();
  const studentRows = [];
  let totalStudents = 0;
  let paidCount = 0;
  let exemptCount = 0;
  let partialCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let upcomingCount = 0;
  let totalExpectedVnd = 0;
  let totalCollectedVnd = 0;
  let remainingVnd = 0;
  let nearestDueDate = null;
  let daysUntilNearestDue = null;
  let hasAnyStudentDueDate = false;

  for (const stu of Array.isArray(students) ? students : []) {
    const email = String(stu?.email || '').trim().toLowerCase();
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    totalStudents += 1;

    const stored = effectivePlan.students[email] || {};
    const rosterJoinedAt = stu?.joinedAt || stu?.joined_at || stu?.createdAt || stu?.created_at || undefined;
    const computed = computeStudentTuitionStatus({
      plan: effectivePlan,
      studentRecord: rosterJoinedAt && !stored.joinedAt && !stored.createdAt
        ? { ...stored, joinedAt: String(rosterJoinedAt) }
        : stored,
      todayYmd: today
    });

    if (computed.dueDate) {
      hasAnyStudentDueDate = true;
    }

    totalExpectedVnd += computed.amountDue;
    totalCollectedVnd += computed.amountPaid;
    remainingVnd += computed.remainingAmount;

    if (computed.effectiveStatus === 'paid') {
      paidCount += 1;
    } else if (computed.effectiveStatus === 'exempt') {
      exemptCount += 1;
    } else {
      if (computed.rawStatus === 'partial') {
        partialCount += 1;
      }
      if (computed.effectiveStatus === 'overdue') {
        overdueCount += 1;
      } else if (computed.effectiveStatus === 'due_today' || computed.effectiveStatus === 'due_soon') {
        dueSoonCount += 1;
      } else if (computed.effectiveStatus === 'upcoming' || computed.effectiveStatus === 'partial') {
        upcomingCount += 1;
      }
      if (computed.dueDate && computed.daysUntilDue !== null) {
        if (daysUntilNearestDue === null || computed.daysUntilDue < daysUntilNearestDue) {
          daysUntilNearestDue = computed.daysUntilDue;
          nearestDueDate = computed.dueDate;
        }
      }
    }

    if (includeStudents) {
      studentRows.push({
        email,
        code: String(stu?.code || '').trim(),
        name: String(stu?.name || stu?.email || '').trim(),
        parentName: String(stu?.parentName || stu?.parent_name || '').trim(),
        phone: String(stu?.phone || stu?.parent_phone || '').trim(),
        rawStatus: computed.rawStatus,
        effectiveStatus: computed.effectiveStatus,
        daysUntilDue: computed.daysUntilDue,
        dueDate: computed.dueDate,
        amountDue: computed.amountDue,
        amountPaid: computed.amountPaid,
        remainingAmount: computed.remainingAmount,
        needsReminder: computed.needsReminder,
        showOverlay: computed.showOverlay,
        urgency: computed.urgency,
        paidAt: stored.paidAt || null,
        paidMethod: stored.paidMethod || '',
        note: stored.note || '',
        transferClaimedAt: stored.transferClaimedAt || null,
        transferNote: stored.transferNote || '',
        teacherReportedAt: stored.teacherReportedAt || null,
        teacherReportNote: stored.teacherReportNote || '',
        proposedByRole: stored.proposedByRole || '',
        lastRemindedAt: stored.lastRemindedAt || null,
        reminderCount: Number(stored.reminderCount || 0) || 0,
        transferContent: buildTuitionTransferContent(classCode, stu?.code || '')
      });
    }
  }

  const unpaidCount = Math.max(0, totalStudents - paidCount - exemptCount);
  if (effectivePlan.markedFullyPaid && unpaidCount === 0) {
    remainingVnd = 0;
  }

  const hasAnyDueDate = Boolean(effectivePlan.dueDate) || hasAnyStudentDueDate;
  const hasPaidOrDue = totalExpectedVnd > 0 || paidCount > 0;

  let classStatus = 'unconfigured';
  if (effectivePlan.markedFullyPaid && unpaidCount === 0 && hasPaidOrDue) {
    classStatus = 'paid_full';
  } else if (overdueCount > 0) {
    classStatus = 'overdue';
  } else if (dueSoonCount > 0) {
    classStatus = 'due_soon';
  } else if (totalStudents > 0 && unpaidCount === 0 && hasAnyDueDate && hasPaidOrDue) {
    classStatus = 'paid_full';
  } else if (hasAnyDueDate && hasPaidOrDue) {
    classStatus = 'collecting';
    if (daysUntilNearestDue === null && effectivePlan.dueDate) {
      nearestDueDate = effectivePlan.dueDate;
      daysUntilNearestDue = diffCalendarDays(today, effectivePlan.dueDate);
    }
  }

  if (includeStudents && studentRows.length > 1) {
    const studentSortWeight = {
      overdue: 0,
      due_today: 1,
      due_soon: 2,
      partial: 3,
      upcoming: 4,
      unconfigured: 5,
      paid: 6,
      exempt: 7
    };
    studentRows.sort((a, b) => {
      const wa = studentSortWeight[a.effectiveStatus] ?? 9;
      const wb = studentSortWeight[b.effectiveStatus] ?? 9;
      if (wa !== wb) return wa - wb;
      return VI_NAME_COLLATOR
        ? VI_NAME_COLLATOR.compare(a.name, b.name)
        : a.name.localeCompare(b.name, 'vi');
    });
  }

  return {
    classCode,
    className: String(classItem?.name || classCode).trim(),
    teacherEmail: String(classItem?.teacher_email || classItem?.teacherEmail || '').trim().toLowerCase(),
    teacherName: String(classItem?.teacher_name || classItem?.teacherName || '').trim(),
    cycleLabel: effectivePlan.cycleLabel,
    dueDate: effectivePlan.dueDate,
    defaultAmount: effectivePlan.defaultAmount,
    warnDaysBefore: effectivePlan.warnDaysBefore,
    overlayMode: effectivePlan.overlayMode,
    strictLock: effectivePlan.strictLock,
    markedFullyPaid: effectivePlan.markedFullyPaid,
    bankNote: effectivePlan.bankNote,
    classStatus,
    totalStudents,
    paidCount,
    exemptCount,
    partialCount,
    overdueCount,
    dueSoonCount,
    upcomingCount,
    unpaidCount,
    totalExpectedVnd,
    totalCollectedVnd,
    remainingVnd,
    nearestDueDate,
    daysUntilNearestDue,
    updatedAt: effectivePlan.updatedAt,
    updatedBy: effectivePlan.updatedBy,
    ...(includeStudents ? {} : { studentsOmitted: true }),
    students: includeStudents ? studentRows : []
  };
}

const CLASS_STATUS_RANK = {
  overdue: 0,
  due_soon: 1,
  collecting: 2,
  paid_full: 3,
  unconfigured: 4
};

export function sortClassesByTuitionPriority(rollups = []) {
  return [...rollups].sort((a, b) => {
    const ra = CLASS_STATUS_RANK[a?.classStatus] ?? 9;
    const rb = CLASS_STATUS_RANK[b?.classStatus] ?? 9;
    if (ra !== rb) return ra - rb;
    const da = a?.daysUntilNearestDue;
    const db = b?.daysUntilNearestDue;
    if (typeof da === 'number' && typeof db === 'number' && da !== db) {
      return da - db;
    }
    if (typeof da === 'number' && db === null) return -1;
    if (da === null && typeof db === 'number') return 1;
    const attentionA = Number(a?.overdueCount || 0) + Number(a?.dueSoonCount || 0);
    const attentionB = Number(b?.overdueCount || 0) + Number(b?.dueSoonCount || 0);
    if (attentionA !== attentionB) return attentionB - attentionA;
    return String(a?.classCode || '').localeCompare(String(b?.classCode || ''));
  });
}

function chunkList(items = [], size = 50) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function isStudentAccountInactive(stuRow, stuLifeMap, normEmailFn) {
  const email = normEmailFn(stuRow?.email || '');
  if (!email) return true;
  if (/^hv_[0-9]+@gmail\.com$/i.test(email) || /@pending\.khongtunhi\.local$/i.test(email)) {
    return true;
  }
  const life = stuLifeMap instanceof Map ? stuLifeMap.get(email) : null;
  const rowStatus = String(stuRow?.account_status || stuRow?.status || '').trim().toLowerCase();
  const lifeStatus = String(life?.status || life?.accountStatus || life?.account_status || '').trim().toLowerCase();
  if (['deleted', 'archived', 'suspended', 'locked'].includes(rowStatus)) return true;
  if (['deleted', 'archived', 'suspended', 'locked'].includes(lifeStatus)) return true;
  if (life?.deleted === true || life?.archived === true || life?.suspended === true) return true;
  return false;
}

function isMissingTableRes(res) {
  if (!res || res.ok) return false;
  if (Number(res.status) === 404) return true;
  const errStr = typeof res.error === 'string' ? res.error : JSON.stringify(res.data || res.error || '');
  return /PGRST205|does not exist|relation .* does not exist|not found/i.test(errStr);
}

async function fetchAllPaginated(env, deps, basePath, pageSize = 1000, maxPages = 30) {
  const combined = [];
  let offset = 0;
  let lastRes = { ok: false, data: [] };
  const sep = basePath.includes('?') ? '&' : '?';
  for (let page = 0; page < maxPages; page++) {
    const res = await deps.supabaseRequest(env, `${basePath}${sep}limit=${pageSize}&offset=${offset}`).catch(() => ({ ok: false, data: [] }));
    if (page === 0) lastRes = res;
    if (!res?.ok || !Array.isArray(res.data)) {
      if (page === 0) return res || { ok: false, data: [] };
      break;
    }
    combined.push(...res.data);
    if (res.data.length < pageSize) break;
    offset += pageSize;
  }
  return { ...lastRes, ok: true, data: combined };
}

function sqlPlanRowToPlan(row, studentRecordsObj = {}, snapMeta = null) {
  return sanitizeTuitionPlan({
    classCode: row?.class_code,
    cycleLabel: row?.cycle_label || '',
    defaultAmount: Number(row?.default_amount || 0),
    dueDate: row?.due_date ? String(row.due_date).slice(0, 10) : null,
    warnDaysBefore: Number(row?.warn_days_before || 5),
    overlayMode: row?.overlay_mode || 'gentle_banner',
    strictLock: Boolean(row?.strict_lock),
    markedFullyPaid: Boolean(row?.marked_fully_paid),
    markedFullyPaidAt:
      row?.marked_fully_paid_at ||
      snapMeta?.markedFullyPaidAt ||
      (row?.marked_fully_paid ? (row?.updated_at || null) : null),
    bankNote: row?.bank_note || '',
    students: studentRecordsObj,
    updatedBy: row?.updated_by || '',
    updatedAt: row?.updated_at || null
  }, row?.class_code);
}

function sqlLedgerRowToStudentRec(row) {
  const email = String(row?.student_email || '').trim().toLowerCase();
  if (!email) return null;
  return sanitizeStudentRecordInput({
    email,
    status: row?.status || 'unpaid',
    amountDue: row?.amount_due,
    amountPaid: row?.amount_paid,
    dueDate: row?.due_date ? String(row.due_date).slice(0, 10) : undefined,
    paidAt: row?.paid_at || undefined,
    paidMethod: row?.paid_method || undefined,
    note: row?.note || '',
    transferClaimedAt: row?.transfer_claimed_at || undefined,
    transferNote: row?.transfer_note || undefined,
    teacherReportedAt: row?.teacher_reported_at || undefined,
    teacherReportNote: row?.teacher_report_note || undefined,
    lastRemindedAt: row?.last_reminded_at || undefined,
    reminderCount: Number(row?.reminder_count || 0),
    updatedBy: row?.updated_by || undefined,
    updatedAt: row?.updated_at || undefined
  }, email);
}

function buildSqlLedgerRow(classCode, stuEmail, rec, actor = {}, nowIso = new Date().toISOString()) {
  const sanitized = sanitizeStudentRecordInput(rec, stuEmail);
  return {
    class_code: normalizeClassCode(classCode),
    student_email: String(stuEmail || sanitized.email || '').trim().toLowerCase(),
    student_name: String(rec?.studentName || '').trim(),
    status: sanitized.status || 'unpaid',
    amount_due: Math.max(0, Math.round(Number(sanitized.amountDue ?? 0) || 0)),
    amount_paid: Math.max(0, Math.round(Number(sanitized.amountPaid ?? 0) || 0)),
    due_date: sanitized.dueDate || null,
    paid_at: sanitized.paidAt || null,
    paid_method: sanitized.paidMethod || '',
    note: sanitized.note || '',
    transfer_claimed_at: sanitized.transferClaimedAt || null,
    transfer_note: sanitized.transferNote || '',
    teacher_reported_at: sanitized.teacherReportedAt || null,
    teacher_report_note: sanitized.teacherReportNote || '',
    last_reminded_at: sanitized.lastRemindedAt || null,
    reminder_count: Math.max(0, Number(sanitized.reminderCount || 0) || 0),
    updated_by: String(actor?.email || sanitized.updatedBy || 'system'),
    updated_at: nowIso
  };
}

async function loadLegacyDlpTuitionPlans(env, deps, classCodes = null) {
  const map = new Map();
  if (Array.isArray(classCodes)) {
    const cleanCodes = Array.from(
      new Set(classCodes.map((c) => normalizeClassCode(c)).filter(Boolean))
    );
    if (cleanCodes.length === 0) return map;
    const batches = chunkList(cleanCodes, 50);
    const results = await Promise.all(
      batches.map((batch) => {
        const idsParam = batch.map((c) => encodeURIComponent(`TUITION_CFG_${c}`)).join(',');
        return deps.supabaseRequest(
          env,
          `ktn_dlp_alerts?room_id=eq.${TUITION_CONFIG_ROOM_ID}&id=in.(${idsParam})&order=created_at.desc&limit=${batch.length}`
        ).catch(() => ({ ok: false, data: [] }));
      })
    );
    for (const res of results) {
      if (res?.ok && Array.isArray(res.data)) {
        for (const row of res.data) {
          try {
            const parsed = JSON.parse(row.blocked_content || '{}');
            const cls = normalizeClassCode(parsed?.classCode || String(row.id || '').replace(/^TUITION_CFG_/, ''));
            if (cls && !map.has(cls)) {
              map.set(cls, sanitizeTuitionPlan(parsed, cls));
            }
          } catch {}
        }
      }
    }
    return map;
  }

  const res = await fetchAllPaginated(
    env,
    deps,
    `ktn_dlp_alerts?room_id=eq.${TUITION_CONFIG_ROOM_ID}&order=created_at.desc`
  );
  if (res?.ok && Array.isArray(res.data)) {
    for (const row of res.data) {
      try {
        const parsed = JSON.parse(row.blocked_content || '{}');
        const cls = normalizeClassCode(parsed?.classCode || String(row.id || '').replace(/^TUITION_CFG_/, ''));
        if (cls && !map.has(cls)) {
          map.set(cls, sanitizeTuitionPlan(parsed, cls));
        }
      } catch {}
    }
  }
  return map;
}

export async function loadAllClassTuitionPlans(env, deps, classCodes = null) {
  const cleanCodes = Array.isArray(classCodes)
    ? Array.from(new Set(classCodes.map((c) => normalizeClassCode(c)).filter(Boolean)))
    : null;
  if (cleanCodes && cleanCodes.length === 0) return new Map();

  let sqlPlansRes;
  let sqlLedgerRes;
  if (cleanCodes) {
    const batches = chunkList(cleanCodes, 50);
    const [pBatches, lBatches] = await Promise.all([
      Promise.all(
        batches.map((b) =>
          deps.supabaseRequest(
            env,
            `ktn_class_tuition_plans?class_code=in.(${b.map((c) => encodeURIComponent(c)).join(',')})&limit=1000`
          ).catch(() => ({ ok: false, status: 500, data: [] }))
        )
      ),
      Promise.all(
        batches.map((b) =>
          fetchAllPaginated(
            env,
            deps,
            `ktn_student_tuition_ledger?class_code=in.(${b.map((c) => encodeURIComponent(c)).join(',')})`
          )
        )
      )
    ]);
    const firstPlanFail = pBatches.find((r) => !r?.ok);
    const firstLedgerFail = lBatches.find((r) => !r?.ok);
    sqlPlansRes = firstPlanFail || { ok: true, data: pBatches.flatMap((r) => r.data || []) };
    sqlLedgerRes = firstLedgerFail || { ok: true, data: lBatches.flatMap((r) => r.data || []) };
  } else {
    [sqlPlansRes, sqlLedgerRes] = await Promise.all([
      fetchAllPaginated(env, deps, 'ktn_class_tuition_plans?order=updated_at.desc'),
      fetchAllPaginated(env, deps, 'ktn_student_tuition_ledger?order=updated_at.desc')
    ]);
  }

  const sqlMissing = isMissingTableRes(sqlPlansRes) || isMissingTableRes(sqlLedgerRes);
  if (!sqlMissing && sqlPlansRes?.ok && sqlLedgerRes?.ok) {
    const studentsByCls = new Map();
    for (const row of sqlLedgerRes.data || []) {
      const cls = normalizeClassCode(row?.class_code);
      const rec = sqlLedgerRowToStudentRec(row);
      if (!cls || !rec) continue;
      if (!studentsByCls.has(cls)) studentsByCls.set(cls, {});
      studentsByCls.get(cls)[rec.email] = rec;
    }
    const needSnapMetaCodes = (sqlPlansRes.data || [])
      .filter((row) => row?.marked_fully_paid && !row?.marked_fully_paid_at)
      .map((row) => normalizeClassCode(row?.class_code))
      .filter(Boolean);
    const snapMetaByCls = new Map();
    if (needSnapMetaCodes.length > 0) {
      const snapRes = await deps.supabaseRequest(
        env,
        'ktn_dlp_alerts?room_id=eq.TUITION_CLASS_PLAN_SNAPSHOT&select=id,blocked_content,created_at&limit=500'
      ).catch(() => null);
      if (snapRes?.ok && Array.isArray(snapRes.data)) {
        for (const sRow of snapRes.data) {
          const cls = normalizeClassCode(String(sRow?.id || '').replace(/^TUITION_MARK_FULL_SNAP_/, ''));
          if (!cls) continue;
          try {
            const parsed = JSON.parse(sRow.blocked_content || '{}');
            const mfpAt = parsed?.__meta?.markedFullyPaidAt || sRow.created_at || null;
            if (mfpAt) snapMetaByCls.set(cls, { markedFullyPaidAt: mfpAt });
          } catch {
            if (sRow.created_at) snapMetaByCls.set(cls, { markedFullyPaidAt: sRow.created_at });
          }
        }
      }
    }
    const map = new Map();
    for (const row of sqlPlansRes.data || []) {
      const cls = normalizeClassCode(row?.class_code);
      if (!cls) continue;
      map.set(cls, sqlPlanRowToPlan(row, studentsByCls.get(cls) || {}, snapMetaByCls.get(cls) || null));
    }
    // Hydrate proposedByRole from pending APPROVAL_QUEUE rows when SQL ledger does not store it
    const needProposalRoleClasses = new Set();
    for (const [cls, plan] of map.entries()) {
      for (const rec of Object.values(plan?.students || {})) {
        if (rec?.teacherReportedAt && !rec?.proposedByRole) {
          needProposalRoleClasses.add(cls);
          break;
        }
      }
    }
    if (needProposalRoleClasses.size > 0) {
      const propRes = await deps.supabaseRequest(
        env,
        'ktn_dlp_alerts?room_id=eq.APPROVAL_QUEUE&reason=eq.TUITION_PAID_PROPOSAL&resolved=eq.false&select=id,blocked_content&limit=200'
      ).catch(() => null);
      if (propRes?.ok && Array.isArray(propRes.data)) {
        for (const pRow of propRes.data) {
          try {
            const pp = JSON.parse(pRow.blocked_content || '{}');
            const cls = normalizeClassCode(pp?.classCode);
            const em = String(pp?.studentEmail || '').trim().toLowerCase();
            if (!cls || !em || !pp?.proposedByRole) continue;
            const targetRec = map.get(cls)?.students?.[em];
            if (targetRec && !targetRec.proposedByRole) {
              targetRec.proposedByRole = String(pp.proposedByRole).trim().toLowerCase();
            }
          } catch {}
        }
      }
    }
    // Include any orphan ledger rows whose class_code has no plan row yet
    for (const [cls, stuObj] of studentsByCls.entries()) {
      if (!map.has(cls)) {
        map.set(cls, sanitizeTuitionPlan({ classCode: cls, students: stuObj }, cls));
      }
    }
    // Backfill read from legacy ktn_dlp_alerts for classes not yet migrated into SQL
    const missingFromSql = cleanCodes ? cleanCodes.filter((c) => !map.has(c)) : null;
    if (!cleanCodes || (missingFromSql && missingFromSql.length > 0)) {
      const legacyMap = await loadLegacyDlpTuitionPlans(env, deps, missingFromSql);
      for (const [cls, legacyPlan] of legacyMap.entries()) {
        if (!map.has(cls)) {
          legacyPlan._fromLegacyDlp = true;
          map.set(cls, legacyPlan);
        }
      }
    }
    return map;
  }

  return loadLegacyDlpTuitionPlans(env, deps, classCodes);
}

async function saveLegacyDlpTuitionPlan(env, deps, cleanCls, payload, actor = {}, nowIso = new Date().toISOString()) {
  const cfgId = `TUITION_CFG_${cleanCls}`;
  let saveRes = await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      id: cfgId,
      room_id: TUITION_CONFIG_ROOM_ID,
      sender_email: String(actor?.email || 'admin@khongtunhi.com'),
      sender_name: String(actor?.name || actor?.email || 'Ban Quản Lý'),
      sender_role: String(actor?.role || 'admin'),
      blocked_content: JSON.stringify(payload),
      reason: 'CLASS_TUITION_PLAN',
      resolved: true,
      created_at: nowIso
    }
  });
  if (!saveRes || !saveRes.ok) {
    saveRes = await deps.supabaseRequest(env, `ktn_dlp_alerts?id=eq.${encodeURIComponent(cfgId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        room_id: TUITION_CONFIG_ROOM_ID,
        sender_email: String(actor?.email || 'admin@khongtunhi.com'),
        sender_name: String(actor?.name || actor?.email || 'Ban Quản Lý'),
        sender_role: String(actor?.role || 'admin'),
        blocked_content: JSON.stringify(payload),
        reason: 'CLASS_TUITION_PLAN',
        resolved: true,
        created_at: nowIso
      }
    });
  }
  return { ok: Boolean(saveRes?.ok), plan: payload };
}

function normEmailSafe(deps, raw) {
  return typeof deps?.normalizeEmail === 'function'
    ? deps.normalizeEmail(raw || '')
    : String(raw || '').trim().toLowerCase();
}

async function archivePaidEntriesBeforeCycleReset(
  env,
  deps,
  cleanCls,
  nextPlan,
  actor = {},
  nowIso = new Date().toISOString(),
  previousPlan = null
) {
  let paidEntries = [];
  const ledgerRes = await fetchAllPaginated(
    env,
    deps,
    `ktn_student_tuition_ledger?class_code=eq.${encodeURIComponent(cleanCls)}&select=*`
  );
  if (!isMissingTableRes(ledgerRes) && ledgerRes?.ok && Array.isArray(ledgerRes.data)) {
    paidEntries = ledgerRes.data
      .filter((r) => Number(r?.amount_paid || 0) > 0 || String(r?.status || '').toLowerCase() === 'paid')
      .map((r) => ({
        classCode: cleanCls,
        studentEmail: normEmailSafe(deps, r?.student_email || ''),
        studentName: String(r?.student_name || '').trim(),
        amountPaid: Math.max(0, Number(r?.amount_paid || 0)),
        amountDue: Math.max(0, Number(r?.amount_due || 0)),
        status: String(r?.status || 'paid'),
        paidAt: r?.paid_at || r?.updated_at || nowIso
      }))
      .filter((e) => e.studentEmail && (e.amountPaid > 0 || e.status === 'paid'));
  }

  if (paidEntries.length === 0) {
    let fallbackStudents = previousPlan?.students || null;
    if (!fallbackStudents) {
      const legacyMap = await loadLegacyDlpTuitionPlans(env, deps, [cleanCls]).catch(() => new Map());
      fallbackStudents = legacyMap.get(cleanCls)?.students || null;
    }
    if (fallbackStudents && typeof fallbackStudents === 'object') {
      paidEntries = Object.values(fallbackStudents)
        .filter((s) => Number(s?.amountPaid || 0) > 0 || String(s?.status || '').toLowerCase() === 'paid')
        .map((s) => ({
          classCode: cleanCls,
          studentEmail: normEmailSafe(deps, s?.email || ''),
          studentName: String(s?.studentName || s?.name || '').trim(),
          amountPaid: Math.max(0, Number(s?.amountPaid || 0)),
          amountDue: Math.max(0, Number(s?.amountDue || 0)),
          status: String(s?.status || 'paid'),
          paidAt: s?.paidAt || s?.updatedAt || nowIso
        }))
        .filter((e) => e.studentEmail && (e.amountPaid > 0 || e.status === 'paid'));
    }
  }

  if (paidEntries.length === 0) return false;

  const actorEmail = normEmailSafe(deps, actor?.email || 'admin@khongtunhi.com');
  await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      id: `TUITION_ARCHIVE_${cleanCls}_${Date.now()}`,
      room_id: 'TUITION_CYCLE_ARCHIVE',
      sender_email: actorEmail,
      sender_name: cleanCls,
      sender_role: 'admin',
      blocked_content: JSON.stringify({
        classCode: cleanCls,
        cycleLabel: nextPlan?.cycleLabel || '',
        archivedAt: nowIso,
        paidEntries
      }),
      reason: 'TUITION_CYCLE_ARCHIVE',
      resolved: true,
      created_at: nowIso
    }
  }).catch(() => null);
  return true;
}

export async function saveClassTuitionPlan(env, deps, classCode, nextPlan, actor = {}, options = {}) {
  const cleanCls = normalizeClassCode(classCode);
  const nowIso = new Date().toISOString();
  const payload = sanitizeTuitionPlan(
    {
      ...nextPlan,
      classCode: cleanCls,
      updatedBy: actor?.email || nextPlan?.updatedBy || 'admin@khongtunhi.com',
      updatedAt: nowIso
    },
    cleanCls
  );

  let archivedBeforeReset = false;
  if (options?.resetStudents) {
    archivedBeforeReset = await archivePaidEntriesBeforeCycleReset(
      env,
      deps,
      cleanCls,
      payload,
      actor,
      nowIso,
      options?.previousPlan || null
    ).catch(() => false);
  }

  const planRes = await deps.supabaseRequest(env, 'ktn_class_tuition_plans?on_conflict=class_code', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      class_code: cleanCls,
      cycle_label: payload.cycleLabel,
      default_amount: payload.defaultAmount,
      due_date: payload.dueDate || null,
      warn_days_before: payload.warnDaysBefore,
      overlay_mode: payload.overlayMode,
      strict_lock: payload.strictLock,
      marked_fully_paid: payload.markedFullyPaid,
      bank_note: payload.bankNote,
      updated_by: payload.updatedBy,
      updated_at: nowIso
    }
  }).catch(() => ({ ok: false, status: 500 }));

  if (!isMissingTableRes(planRes) && planRes?.ok) {
    if (options?.resetStudents) {
      if (!archivedBeforeReset) {
        await archivePaidEntriesBeforeCycleReset(
          env,
          deps,
          cleanCls,
          payload,
          actor,
          nowIso,
          options?.previousPlan || null
        ).catch(() => false);
      }
      await deps.supabaseRequest(
        env,
        `ktn_student_tuition_ledger?class_code=eq.${encodeURIComponent(cleanCls)}`,
        { method: 'DELETE', prefer: 'return=minimal' }
      ).catch(() => null);
    }
    const ledgerRows = Object.entries(payload.students || {}).map(([em, rec]) =>
      buildSqlLedgerRow(cleanCls, em, rec, actor, nowIso)
    );
    if (ledgerRows.length > 0) {
      for (const batch of chunkList(ledgerRows, 100)) {
        const lRes = await deps.supabaseRequest(
          env,
          'ktn_student_tuition_ledger?on_conflict=class_code,student_email',
          {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=representation',
            body: batch
          }
        ).catch(() => ({ ok: false }));
        if (!lRes?.ok && isMissingTableRes(lRes)) {
          return saveLegacyDlpTuitionPlan(env, deps, cleanCls, payload, actor, nowIso);
        }
      }
    }
    return { ok: true, plan: payload };
  }

  return saveLegacyDlpTuitionPlan(env, deps, cleanCls, payload, actor, nowIso);
}

async function upsertSingleStudentTuitionRecord(env, deps, classCode, studentEmail, studentRec, actor = {}, currentPlan = null) {
  const cleanCls = normalizeClassCode(classCode);
  const cleanEmail = String(studentEmail || studentRec?.email || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();

  if (currentPlan?._fromLegacyDlp) {
    const migratedPlan = sanitizeTuitionPlan({
      ...currentPlan,
      students: {
        ...(currentPlan.students || {}),
        [cleanEmail]: sanitizeStudentRecordInput(studentRec, cleanEmail)
      }
    }, cleanCls);
    return saveClassTuitionPlan(env, deps, cleanCls, migratedPlan, actor);
  }

  const row = buildSqlLedgerRow(cleanCls, cleanEmail, studentRec, actor, nowIso);

  const ledgerRes = await deps.supabaseRequest(
    env,
    'ktn_student_tuition_ledger?on_conflict=class_code,student_email',
    {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: row
    }
  ).catch(() => ({ ok: false, status: 500 }));

  if (!isMissingTableRes(ledgerRes) && ledgerRes?.ok) {
    if (currentPlan) {
      await deps.supabaseRequest(env, 'ktn_class_tuition_plans?on_conflict=class_code', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          class_code: cleanCls,
          cycle_label: currentPlan.cycleLabel || '',
          default_amount: Number(currentPlan.defaultAmount || 0),
          due_date: currentPlan.dueDate || null,
          warn_days_before: Number(currentPlan.warnDaysBefore || 5),
          overlay_mode: currentPlan.overlayMode || 'gentle_banner',
          strict_lock: Boolean(currentPlan.strictLock),
          marked_fully_paid: Boolean(currentPlan.markedFullyPaid),
          bank_note: currentPlan.bankNote || '',
          updated_by: String(actor?.email || currentPlan.updatedBy || 'system'),
          updated_at: nowIso
        }
      }).catch(() => null);
    }
    const basePlan = currentPlan ? sanitizeTuitionPlan(currentPlan, cleanCls) : buildDefaultTuitionPlan(cleanCls);
    basePlan.students[cleanEmail] = sanitizeStudentRecordInput(studentRec, cleanEmail);
    return { ok: true, plan: basePlan };
  }

  const fallbackPlan = sanitizeTuitionPlan({
    ...(currentPlan || buildDefaultTuitionPlan(cleanCls)),
    students: {
      ...(currentPlan?.students || {}),
      [cleanEmail]: sanitizeStudentRecordInput(studentRec, cleanEmail)
    }
  }, cleanCls);
  return saveLegacyDlpTuitionPlan(env, deps, cleanCls, fallbackPlan, actor, nowIso);
}

async function loadTuitionPaymentConfig(env, deps) {
  const res = await deps.supabaseRequest(
    env,
    'ktn_payment_config?id=eq.default&select=id,bank_id,bank_name,account_no,account_name,default_amount&limit=1'
  ).catch(() => ({ ok: false, data: [] }));
  const row = res?.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : {};
  const accFromDb = String(row.account_no || '').trim();
  const accFromEnv = String(env?.KTN_SEPAY_ACCOUNT_NO || '').trim();
  return {
    bank_id: String(row.bank_id || env?.KTN_SEPAY_BANK_ID || DEFAULT_BANK_ID).trim() || DEFAULT_BANK_ID,
    bank_name: String(row.bank_name || env?.KTN_SEPAY_BANK_ID || DEFAULT_BANK_NAME).trim() || DEFAULT_BANK_NAME,
    account_no: accFromDb || accFromEnv || '',
    account_name: String(row.account_name || env?.KTN_SEPAY_ACCOUNT_NAME || DEFAULT_ACCOUNT_NAME).trim() || DEFAULT_ACCOUNT_NAME,
    default_amount: Number(row.default_amount) > 0 ? Number(row.default_amount) : 360000
  };
}

async function loadActiveClassesAndStudents(env, deps, scopedClassCodes = null) {
  const normEmail = typeof deps?.normalizeEmail === 'function'
    ? deps.normalizeEmail
    : (e) => String(e || '').trim().toLowerCase();

  let clsPromise;
  if (Array.isArray(scopedClassCodes)) {
    const clean = Array.from(new Set(scopedClassCodes.map((c) => normalizeClassCode(c)).filter(Boolean)));
    if (clean.length === 0) {
      return { classes: [], teacherByEmail: new Map(), teacherByCode: new Map(), studentsByClass: new Map() };
    }
    const batches = chunkList(clean, 50);
    clsPromise = Promise.all(
      batches.map((b) =>
        deps.supabaseRequest(
          env,
          `ktn_classes?active=eq.true&id=in.(${b.map((c) => encodeURIComponent(c)).join(',')})&select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc`
        ).catch(() => ({ ok: false, data: [] }))
      )
    ).then((rs) => ({ ok: true, data: rs.flatMap((r) => (r?.ok && Array.isArray(r.data) ? r.data : [])) }));
  } else {
    clsPromise = fetchAllPaginated(
      env,
      deps,
      'ktn_classes?active=eq.true&select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc'
    );
  }

  const stuPromise = typeof deps?.fetchAllKtnStudents === 'function'
    ? deps.fetchAllKtnStudents(
        env,
        'code,email,name,parent_name,phone,class_code,enrolled_classes,aliases,account_status',
        'created_at.asc'
      ).catch(() => ({ ok: false, data: [] }))
    : fetchAllPaginated(
        env,
        deps,
        'ktn_students?select=code,email,name,parent_name,phone,class_code,enrolled_classes,aliases,account_status&order=created_at.asc'
      );

  let clsRes;
  let teaRes;
  let stuRes;
  let stuLifeMap;
  let scopedMatchedStudents = null;

  if (Array.isArray(scopedClassCodes)) {
    [clsRes, stuRes] = await Promise.all([clsPromise, stuPromise]);
    const rawClasses = clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : [];
    const allowedDraftSet = new Set(rawClasses.map((c) => normalizeClassCode(c.id)).filter(Boolean));
    const teacherEmails = Array.from(
      new Set(rawClasses.map((c) => normEmail(c.teacher_email || '')).filter(Boolean))
    );
    const teacherCodes = Array.from(
      new Set(
        rawClasses
          .filter((c) => !normEmail(c.teacher_email || ''))
          .map((c) => String(c.teacher_code || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const matchedEmailSet = new Set();
    scopedMatchedStudents = [];
    if (stuRes?.ok && Array.isArray(stuRes.data) && allowedDraftSet.size > 0) {
      for (const stu of stuRes.data) {
        const enrolled =
          typeof deps?.extractStudentEnrolledClasses === 'function'
            ? deps.extractStudentEnrolledClasses(stu)
            : [normalizeClassCode(stu.class_code)].filter(Boolean);
        const matchingCls = [];
        for (const cls of enrolled) {
          const cleanCls = normalizeClassCode(cls);
          if (cleanCls && allowedDraftSet.has(cleanCls)) {
            matchingCls.push(cleanCls);
          }
        }
        if (matchingCls.length > 0) {
          const em = normEmail(stu.email);
          if (em) matchedEmailSet.add(em);
          scopedMatchedStudents.push({ stu, matchingCls });
        }
      }
    }

    const emailBatches = teacherEmails.length > 0 ? chunkList(teacherEmails, 50) : [];
    const codeBatches = teacherCodes.length > 0 ? chunkList(teacherCodes, 50) : [];
    const matchedEmailList = Array.from(matchedEmailSet);

    const [teaEmailResults, teaCodeResults, loadedLifeMap] = await Promise.all([
      Promise.all(
        emailBatches.map((b) =>
          deps.supabaseRequest(
            env,
            `ktn_teachers?active=eq.true&email=in.(${b.map((e) => encodeURIComponent(e)).join(',')})&select=code,email,name`
          ).catch(() => ({ ok: false, data: [] }))
        )
      ),
      Promise.all(
        codeBatches.map((b) =>
          deps.supabaseRequest(
            env,
            `ktn_teachers?active=eq.true&code=in.(${b.map((c) => encodeURIComponent(c)).join(',')})&select=code,email,name`
          ).catch(() => ({ ok: false, data: [] }))
        )
      ),
      matchedEmailList.length === 0
        ? Promise.resolve(new Map())
        : typeof deps?.loadStudentLifecycleStatesForEmails === 'function'
          ? deps.loadStudentLifecycleStatesForEmails(env, matchedEmailList).catch(() => new Map())
          : typeof deps?.loadAllStudentLifecycleStates === 'function'
            ? deps.loadAllStudentLifecycleStates(env).catch(() => new Map())
            : Promise.resolve(new Map())
    ]);
    teaRes = {
      ok: true,
      data: [...teaEmailResults, ...teaCodeResults].flatMap((r) => (r?.ok && Array.isArray(r.data) ? r.data : []))
    };
    stuLifeMap = loadedLifeMap instanceof Map ? loadedLifeMap : new Map();
  } else {
    [clsRes, teaRes, stuRes, stuLifeMap] = await Promise.all([
      clsPromise,
      fetchAllPaginated(env, deps, 'ktn_teachers?active=eq.true&select=code,email,name&order=created_at.asc'),
      stuPromise,
      typeof deps?.loadAllStudentLifecycleStates === 'function'
        ? deps.loadAllStudentLifecycleStates(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);
  }

  const teacherByEmail = new Map();
  const teacherByCode = new Map();
  if (teaRes?.ok && Array.isArray(teaRes.data)) {
    for (const t of teaRes.data) {
      const em = normEmail(t.email || '');
      const cd = String(t.code || '').trim().toUpperCase();
      if (em) teacherByEmail.set(em, t);
      if (cd) teacherByCode.set(cd, t);
    }
  }

  const classes = (clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : []).map((c) => {
    const tEmail = normEmail(c.teacher_email || '');
    const tCode = String(c.teacher_code || '').trim().toUpperCase();
    const matchedTeacher = (tEmail && teacherByEmail.get(tEmail)) || (tCode && teacherByCode.get(tCode)) || null;
    return {
      ...c,
      id: normalizeClassCode(c.id),
      teacher_email: tEmail || normEmail(matchedTeacher?.email || ''),
      teacher_name: matchedTeacher?.name || (tEmail ? tEmail : 'Chưa phân công giáo viên')
    };
  });

  const allowedSet = scopedClassCodes ? new Set(classes.map((c) => c.id)) : null;
  const studentsByClass = new Map();
  if (Array.isArray(scopedMatchedStudents)) {
    for (const { stu, matchingCls } of scopedMatchedStudents) {
      if (isStudentAccountInactive(stu, stuLifeMap, normEmail)) continue;
      for (const cleanCls of matchingCls) {
        if (!studentsByClass.has(cleanCls)) studentsByClass.set(cleanCls, []);
        studentsByClass.get(cleanCls).push({
          code: String(stu.code || '').trim(),
          email: normEmail(stu.email),
          name: String(stu.name || stu.email || '').trim(),
          parentName: String(stu.parent_name || '').trim(),
          phone: String(stu.phone || '').trim()
        });
      }
    }
  } else if (stuRes?.ok && Array.isArray(stuRes.data)) {
    for (const stu of stuRes.data) {
      if (isStudentAccountInactive(stu, stuLifeMap, normEmail)) continue;
      const enrolled = typeof deps?.extractStudentEnrolledClasses === 'function'
        ? deps.extractStudentEnrolledClasses(stu)
        : [normalizeClassCode(stu.class_code)].filter(Boolean);
      for (const cls of enrolled) {
        const cleanCls = normalizeClassCode(cls);
        if (!cleanCls) continue;
        if (allowedSet && !allowedSet.has(cleanCls)) continue;
        if (!studentsByClass.has(cleanCls)) studentsByClass.set(cleanCls, []);
        studentsByClass.get(cleanCls).push({
          code: String(stu.code || '').trim(),
          email: normEmail(stu.email),
          name: String(stu.name || stu.email || '').trim(),
          parentName: String(stu.parent_name || '').trim(),
          phone: String(stu.phone || '').trim()
        });
      }
    }
  }

  return { classes, teacherByEmail, teacherByCode, studentsByClass };
}

function buildStudentReminderCopy(className, cycleLabel, studentRollup) {
  const amtText = Number(studentRollup.remainingAmount || studentRollup.amountDue || 0).toLocaleString('vi-VN') + 'đ';
  const dueText = studentRollup.dueDate || 'sớm nhất';
  const cycleText = cycleLabel ? ` (${cycleLabel})` : '';
  if (studentRollup.effectiveStatus === 'overdue') {
    const overdueDays = Math.abs(Number(studentRollup.daysUntilDue || 1));
    return {
      eventType: 'tuition_overdue',
      title: `Nhắc đóng học phí lớp ${className} (quá hạn ${overdueDays} ngày)`,
      body: `Lớp ${className}${cycleText} đã quá hạn ${overdueDays} ngày (hạn ${dueText}, số tiền ${amtText}). Vui lòng hoàn tất để bé tiếp tục học đúng lộ trình.`
    };
  }
  if (studentRollup.daysUntilDue === null || studentRollup.daysUntilDue === undefined) {
    return {
      eventType: 'tuition_due_soon',
      title: `Nhắc nhẹ hoàn tất học phí lớp ${className}`,
      body: `Lớp ${className}${cycleText} cần hoàn tất học phí (số tiền ${amtText}). Mời anh/chị xem thông tin đóng phí trong ứng dụng.`
    };
  }
  const remainDays = Number(studentRollup.daysUntilDue);
  const whenText = remainDays <= 0 ? 'đến hạn hôm nay' : `còn ${remainDays} ngày đến hạn`;
  return {
    eventType: 'tuition_due_soon',
    title: `Nhắc nhẹ học phí lớp ${className} (${whenText})`,
    body: `Lớp ${className}${cycleText} ${whenText} (hạn ${dueText}, số tiền ${amtText}). Mời anh/chị xem thông tin đóng phí trong ứng dụng.`
  };
}

function scheduleBg(ctx, work, label) {
  const p = Promise.resolve(work).catch((err) => {
    console.warn(`[Tuition] ${label}:`, err?.message || err);
  });
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(p);
  }
  return p;
}

export async function runTuitionReminderCron(env, deps, options = {}) {
  const nowMs = Number.isFinite(Number(options?.nowMs)) ? Number(options.nowMs) : Date.now();
  const todayYmd = normalizeYmd(options?.todayYmd) || getHoChiMinhYmd(nowMs);
  const { classes, studentsByClass } = await loadActiveClassesAndStudents(env, deps, null);
  const classCodes = classes.map((c) => c.id);
  const plansMap = await loadAllClassTuitionPlans(env, deps, classCodes);

  let studentRemindersSent = 0;
  let teacherAlertsSent = 0;
  let overdueClasses = 0;
  let dueSoonClasses = 0;
  const attentionSummaries = [];

  for (const cls of classes) {
    const plan = plansMap.get(cls.id);
    const hasStudentCustomDue = Boolean(
      plan && Object.values(plan.students || {}).some((r) => Boolean(normalizeYmd(r?.dueDate)))
    );
    if (!plan || plan.markedFullyPaid || (!plan.dueDate && !hasStudentCustomDue)) continue;
    const students = studentsByClass.get(cls.id) || [];
    const rollup = computeClassTuitionRollup({
      classItem: cls,
      plan,
      students,
      todayYmd
    });
    if (rollup.classStatus === 'paid_full' || rollup.classStatus === 'unconfigured') continue;

    if (rollup.classStatus === 'overdue') overdueClasses += 1;
    if (rollup.classStatus === 'due_soon') dueSoonClasses += 1;
    if (rollup.overdueCount > 0 || rollup.dueSoonCount > 0) {
      attentionSummaries.push(
        `${cls.id} (${rollup.overdueCount} quá hạn, ${rollup.dueSoonCount} sắp hạn)`
      );
    }

    const DAILY_REMINDER_BATCH_CAP = 36;
    let planChanged = false;
    for (const s of rollup.students) {
      if (studentRemindersSent >= DAILY_REMINDER_BATCH_CAP) break;
      if (!s.needsReminder) continue;
      const d = Number(s.daysUntilDue);
      const shouldSendToday =
        d === plan.warnDaysBefore ||
        d === 1 ||
        d === 0 ||
        d === -1 ||
        (d < -1 && Math.abs(d) % 3 === 1);
      if (!shouldSendToday) continue;

      const copy = buildStudentReminderCopy(rollup.className || cls.id, rollup.cycleLabel, s);
      const eventId = `TUITION_${copy.eventType.toUpperCase()}_${cls.id}_${s.email}_${todayYmd}`;
      if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
        const notifRes = await deps.emitTargetedLifecycleNotification(env, {
          eventId,
          type: copy.eventType,
          eventType: copy.eventType,
          recipientEmail: s.email,
          recipientRole: 'student',
          senderEmail: 'admin@khongtunhi.com',
          classCode: cls.id,
          title: copy.title,
          body: copy.body,
          actionUrl: '/custom-page/so-lien-lac-test#/?tuition=open',
          actionLabel: 'Xem học phí'
        }).catch(() => null);
        if (notifRes?.ok && !notifRes?.idempotentReplay) {
          studentRemindersSent += 1;
          const prevRec = plan.students[s.email] || { email: s.email, status: s.rawStatus };
          plan.students[s.email] = sanitizeStudentRecordInput({
            ...prevRec,
            lastRemindedAt: new Date(nowMs).toISOString(),
            reminderCount: Number(prevRec.reminderCount || 0) + 1
          }, s.email);
          planChanged = true;
        }
      }
    }

    if (planChanged) {
      await saveClassTuitionPlan(env, deps, cls.id, plan, {
        email: 'cron@khongtunhi.com',
        name: 'Hệ thống Tự động',
        role: 'admin'
      }).catch(() => null);
    }

    if (
      (rollup.overdueCount > 0 || rollup.dueSoonCount > 0) &&
      rollup.teacherEmail &&
      typeof deps?.emitTargetedLifecycleNotification === 'function'
    ) {
      const teacherEventId = `TUITION_TEACHER_ALERT_${cls.id}_${todayYmd}`;
      const tRes = await deps.emitTargetedLifecycleNotification(env, {
        eventId: teacherEventId,
        type: 'tuition_class_alert',
        eventType: 'tuition_class_alert',
        recipientEmail: rollup.teacherEmail,
        recipientRole: 'teacher',
        senderEmail: 'admin@khongtunhi.com',
        classCode: cls.id,
        title: `Lớp ${cls.id} có ${rollup.overdueCount + rollup.dueSoonCount} HS đến/quá hạn học phí`,
        body: `Lớp ${rollup.className} hiện có ${rollup.overdueCount} HS quá hạn và ${rollup.dueSoonCount} HS sắp đến hạn. Thầy/cô hỗ trợ nhắc nhẹ phụ huynh nhé.`,
        actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(cls.id)}&tuition=1`,
        actionLabel: 'Xem danh sách phí'
      }).catch(() => null);
      if (tRes?.ok && !tRes?.idempotentReplay) {
        teacherAlertsSent += 1;
      }
    }
  }

  let adminDigestSent = 0;
  if (
    attentionSummaries.length > 0 &&
    typeof deps?.getAcademicSupportAdminEmails === 'function' &&
    typeof deps?.emitTargetedLifecycleNotification === 'function'
  ) {
    const adminEmails = deps.getAcademicSupportAdminEmails(env);
    for (const admEmail of adminEmails) {
      const admRes = await deps.emitTargetedLifecycleNotification(env, {
        eventId: `TUITION_ADMIN_SUMMARY_${admEmail}_${todayYmd}`,
        type: 'tuition_admin_summary',
        eventType: 'tuition_admin_summary',
        recipientEmail: admEmail,
        recipientRole: 'admin',
        senderEmail: 'cron@khongtunhi.com',
        title: `Học phí ngày ${todayYmd}: ${overdueClasses} lớp quá hạn · ${dueSoonClasses} lớp sắp đến hạn`,
        body: `Các lớp cần chú ý: ${attentionSummaries.slice(0, 6).join(', ')}${attentionSummaries.length > 6 ? '...' : ''}.`,
        actionUrl: '/custom-page/so-lien-lac-test#/admin/classes?tuition=attention',
        actionLabel: 'Mở danh sách thu phí'
      }).catch(() => null);
      if (admRes?.ok && !admRes?.idempotentReplay) adminDigestSent += 1;
    }
  }

  return {
    ok: true,
    todayYmd,
    scannedClasses: classes.length,
    overdueClasses,
    dueSoonClasses,
    studentRemindersSent,
    teacherAlertsSent,
    adminDigestSent
  };
}

export async function handleTuitionRequest(request, env, ctx, deps) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const isCronRoute = path === '/api/ktn/tuition/cron-remind' && method === 'POST';
  const cronSecret = String(request.headers.get('X-KTN-Cron-Secret') || '').trim();
  const isCronAuthorized = Boolean(
    isCronRoute && cronSecret && env?.KTN_SESSION_SECRET && cronSecret === env.KTN_SESSION_SECRET
  );

  let session = isCronAuthorized
    ? { role: 'admin', email: 'cron@khongtunhi.com', name: 'Cron System' }
    : await deps.extractSessionFromRequest(request, env);

  if (!session) {
    return deps.jsonResponse({ ok: false, error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập lại.' }, 401);
  }
  if (session.role === 'advisor') {
    return deps.jsonResponse({
      ok: false,
      error: 'ADVISOR_SCOPE_FORBIDDEN',
      message: 'Tài khoản Tư vấn viên chỉ có quyền truy cập khu vực Tư vấn.'
    }, 403);
  }

  const todayYmd = getHoChiMinhYmd(Date.now());
  const normEmail = typeof deps?.normalizeEmail === 'function'
    ? deps.normalizeEmail
    : (e) => String(e || '').trim().toLowerCase();

  // 1. Cron trigger endpoint
  if (path === '/api/ktn/tuition/cron-remind' && method === 'POST') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý có quyền kích hoạt nhắc phí tự động.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const result = await runTuitionReminderCron(env, deps, {
      todayYmd: normalizeYmd(body?.todayYmd) || todayYmd
    });
    return deps.jsonResponse(result);
  }

  // 2. Student self tuition status (GET /api/ktn/tuition/me)
  if (path === '/api/ktn/tuition/me' && method === 'GET') {
    if (session.role !== 'student' && session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'STUDENT_ONLY', message: 'Chức năng dành cho học viên.' }, 403);
    }
    const targetEmail = session.role === 'admin' && url.searchParams.get('email')
      ? normEmail(url.searchParams.get('email'))
      : normEmail(session.email);

    const [selfRes, payCfg] = await Promise.all([
      deps.supabaseRequest(
        env,
        `ktn_students?email=eq.${encodeURIComponent(targetEmail)}&select=code,email,name,class_code,enrolled_classes,aliases,account_status&limit=1`
      ).catch(() => ({ ok: false, data: [] })),
      loadTuitionPaymentConfig(env, deps)
    ]);

    const stuRow = selfRes?.ok && Array.isArray(selfRes.data) && selfRes.data[0] ? selfRes.data[0] : null;
    const enrolledClasses = stuRow
      ? (typeof deps?.extractStudentEnrolledClasses === 'function'
          ? deps.extractStudentEnrolledClasses(stuRow)
          : [normalizeClassCode(stuRow.class_code)].filter(Boolean))
      : Array.isArray(session.enrolledClasses)
        ? session.enrolledClasses.map((c) => normalizeClassCode(c)).filter(Boolean)
        : [];

    if (enrolledClasses.length === 0) {
      return deps.jsonResponse({
        ok: true,
        todayYmd,
        shouldShowOverlay: false,
        strictLock: false,
        overlayItems: [],
        bannerItems: [],
        allItems: [],
        paymentConfig: buildTuitionVietQrInfo(deps, payCfg, payCfg.default_amount, 'KTN HOC PHI')
      });
    }

    const inCls = enrolledClasses.map((c) => encodeURIComponent(c)).join(',');
    const [clsRes, plansMap] = await Promise.all([
      deps.supabaseRequest(env, `ktn_classes?active=eq.true&id=in.(${inCls})&select=id,name,active`).catch(() => ({ ok: false, data: [] })),
      loadAllClassTuitionPlans(env, deps, enrolledClasses)
    ]);
    const clsNameMap = new Map();
    if (clsRes?.ok && Array.isArray(clsRes.data)) {
      for (const c of clsRes.data) {
        clsNameMap.set(normalizeClassCode(c.id), String(c.name || c.id));
      }
    }

    const allItems = [];
    for (const clsCode of enrolledClasses) {
      const normCls = normalizeClassCode(clsCode);
      if (!clsNameMap.has(normCls)) continue;
      const plan = plansMap.get(normCls);
      if (!plan) continue;
      const stored = plan.students[targetEmail] || {};
      const computed = computeStudentTuitionStatus({ plan, studentRecord: stored, todayYmd });
      const effectiveStatus = computed.effectiveStatus;
      if (effectiveStatus === 'unconfigured' && !plan.markedFullyPaid) continue;
      const studentCode = String(stuRow?.code || session.code || '').trim();
      const transferContent = buildTuitionTransferContent(normCls, studentCode);
      const qr = buildTuitionVietQrInfo(deps, payCfg, computed.remainingAmount || computed.amountDue, transferContent);

      allItems.push({
        classCode: normCls,
        className: clsNameMap.get(normCls) || normCls,
        cycleLabel: plan.cycleLabel,
        markedFullyPaid: plan.markedFullyPaid,
        overlayMode: plan.overlayMode,
        strictLock: Boolean(plan.strictLock && computed.showOverlay && !stored.transferClaimedAt),
        bankNote: plan.bankNote || '',
        ...computed,
        transferClaimedAt: stored.transferClaimedAt || null,
        transferNote: stored.transferNote || '',
        paidAt: stored.paidAt || null,
        paymentInfo: qr
      });
    }

    const overlayItems = allItems.filter((item) => item.showOverlay);
    const statusPriority = { overdue: 0, due_today: 1, due_soon: 2, upcoming: 3 };
    const bannerItems = allItems
      .filter((item) => item.needsReminder)
      .sort((a, b) => {
        const pa = statusPriority[a.effectiveStatus] ?? 9;
        const pb = statusPriority[b.effectiveStatus] ?? 9;
        if (pa !== pb) return pa - pb;
        return Number(a.daysUntilDue ?? 999) - Number(b.daysUntilDue ?? 999);
      });
    const lockedClassCodes = overlayItems.filter((item) => item.strictLock).map((item) => item.classCode);
    const strictLock = lockedClassCodes.length > 0;

    return deps.jsonResponse({
      ok: true,
      todayYmd,
      shouldShowOverlay: overlayItems.length > 0,
      strictLock,
      lockedClassCodes,
      overlayItems,
      bannerItems,
      allItems,
      paymentConfig: buildTuitionVietQrInfo(deps, payCfg, payCfg.default_amount, 'KTN HOC PHI')
    });
  }

  // 3. Student transfer claim (POST /api/ktn/tuition/me/confirm-transfer)
  if (path === '/api/ktn/tuition/me/confirm-transfer' && method === 'POST') {
    if (session.role !== 'student') {
      return deps.jsonResponse({ ok: false, error: 'STUDENT_ONLY', message: 'Chỉ học viên mới có thể báo đã chuyển khoản học phí.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const classCode = normalizeClassCode(body?.classCode);
    const transferNote = String(body?.note || body?.transferNote || '').trim().slice(0, 400);
    if (!classCode) {
      return deps.jsonResponse({ ok: false, error: 'MISSING_CLASS_CODE', message: 'Thiếu mã lớp học.' }, 400);
    }

    const selfEmail = normEmail(session.email);
    const selfRes = await deps.supabaseRequest(
      env,
      `ktn_students?email=eq.${encodeURIComponent(selfEmail)}&select=code,email,name,class_code,enrolled_classes,aliases&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const stuRow = selfRes?.ok && Array.isArray(selfRes.data) && selfRes.data[0] ? selfRes.data[0] : null;
    const enrolled = stuRow
      ? (typeof deps?.extractStudentEnrolledClasses === 'function'
          ? deps.extractStudentEnrolledClasses(stuRow)
          : [normalizeClassCode(stuRow.class_code)].filter(Boolean))
      : Array.isArray(session.enrolledClasses)
        ? session.enrolledClasses.map((c) => normalizeClassCode(c)).filter(Boolean)
        : [];
    if (!enrolled.includes(classCode)) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_FORBIDDEN', message: 'Bạn không thuộc lớp học này.' }, 403);
    }

    const plansMap = await loadAllClassTuitionPlans(env, deps, [classCode]);
    const plan = plansMap.get(classCode) || buildDefaultTuitionPlan(classCode);
    const prevRec = plan.students[selfEmail] || { email: selfEmail, status: 'unpaid', amountDue: plan.defaultAmount };
    const normalizedTransferNote = transferNote || 'Học viên báo đã chuyển khoản học phí.';
    const prevClaimTs = prevRec.transferClaimedAt ? Date.parse(prevRec.transferClaimedAt) : NaN;
    const prevNoteNorm = String(prevRec.transferNote || '').trim();
    const elapsedSincePrevClaim = Date.now() - prevClaimTs;
    if (
      Number.isFinite(prevClaimTs) &&
      elapsedSincePrevClaim >= 0 &&
      elapsedSincePrevClaim < 3 * 60 * 1000 &&
      prevNoteNorm === normalizedTransferNote
    ) {
      return deps.jsonResponse({
        ok: true,
        idempotent: true,
        classCode,
        transferClaimedAt: prevRec.transferClaimedAt,
        message: 'Đã ghi nhận thông tin chuyển khoản trước đó. Quản lý đang kiểm tra và xác nhận.'
      });
    }
    const nowIso = new Date().toISOString();
    const updatedRec = sanitizeStudentRecordInput({
      ...prevRec,
      transferClaimedAt: nowIso,
      transferNote: normalizedTransferNote
    }, selfEmail);

    const saved = await upsertSingleStudentTuitionRecord(
      env,
      deps,
      classCode,
      selfEmail,
      { ...updatedRec, studentName: session.name || stuRow?.name || '' },
      { email: selfEmail, name: session.name || stuRow?.name || selfEmail, role: 'student' },
      plan
    );
    if (!saved.ok) {
      return deps.jsonResponse({ ok: false, error: 'SAVE_FAILED', message: 'Không lưu được xác nhận chuyển khoản.' }, 500);
    }

    if (
      typeof deps?.getAcademicSupportAdminEmails === 'function' &&
      typeof deps?.emitTargetedLifecycleNotification === 'function'
    ) {
      const adminEmails = deps.getAcademicSupportAdminEmails(env);
      const stuName = stuRow?.name || session.name || selfEmail;
      scheduleBg(
        ctx,
        Promise.all(
          adminEmails.map((admEmail) =>
            deps.emitTargetedLifecycleNotification(env, {
              eventId: `TUITION_TRANSFER_CLAIM_${classCode}_${selfEmail}_${Date.now()}`,
              type: 'tuition_transfer_claimed',
              eventType: 'tuition_transfer_claimed',
              recipientEmail: admEmail,
              recipientRole: 'admin',
              senderEmail: selfEmail,
              classCode,
              title: `${stuName} báo đã chuyển khoản học phí lớp ${classCode}`,
              body: transferNote || `Học viên ${stuName} (${selfEmail}) vừa bấm "Tôi đã chuyển khoản" cho lớp ${classCode}. Mời Quản lý kiểm tra và xác nhận.`,
              actionUrl: `/custom-page/so-lien-lac-test#/admin/classes?tuitionClass=${encodeURIComponent(classCode)}`,
              actionLabel: 'Mở sổ thu phí lớp'
            })
          )
        ),
        'notify admins transfer claim'
      );
    }

    return deps.jsonResponse({
      ok: true,
      classCode,
      transferClaimedAt: nowIso,
      message: 'Đã ghi nhận thông tin chuyển khoản và gửi báo Quản lý xác nhận.'
    });
  }

  const isOpsManager = session.role === 'admin' && session.adminTier === 'ops';

  // Remaining routes require admin or teacher
  if (session.role !== 'admin' && session.role !== 'teacher') {
    return deps.jsonResponse({ ok: false, error: 'STAFF_ONLY', message: 'Bạn không có quyền truy cập quản lý học phí.' }, 403);
  }

  // Resolve teacher scope once if teacher
  let teacherAllowedClasses = null;
  if (session.role === 'teacher') {
    teacherAllowedClasses = typeof deps?.getTeacherAssignedClassCodes === 'function'
      ? await deps.getTeacherAssignedClassCodes(env, session.email).catch(() => [])
      : [];
  }

  // 4. GET /api/ktn/tuition/overview
  if (path === '/api/ktn/tuition/overview' && method === 'GET') {
    const summaryOnly =
      url.searchParams.get('summary') === '1' ||
      url.searchParams.get('includeStudents') === '0';
    const [{ classes, studentsByClass }, payCfg] = await Promise.all([
      loadActiveClassesAndStudents(env, deps, teacherAllowedClasses),
      loadTuitionPaymentConfig(env, deps)
    ]);
    const plansMap = await loadAllClassTuitionPlans(
      env,
      deps,
      Array.isArray(teacherAllowedClasses) ? classes.map((c) => c.id) : null
    );

    const rollups = sortClassesByTuitionPriority(
      classes.map((cls) =>
        computeClassTuitionRollup({
          classItem: cls,
          plan: plansMap.get(cls.id) || buildDefaultTuitionPlan(cls.id),
          students: studentsByClass.get(cls.id) || [],
          todayYmd,
          includeStudents: !summaryOnly
        })
      )
    );

    const isTeacherRole = session.role === 'teacher';
    const summary = {
      totalClasses: rollups.length,
      paidFullClasses: rollups.filter((r) => r.classStatus === 'paid_full').length,
      overdueClasses: rollups.filter((r) => r.classStatus === 'overdue').length,
      dueSoonClasses: rollups.filter((r) => r.classStatus === 'due_soon').length,
      collectingClasses: rollups.filter((r) => r.classStatus === 'collecting').length,
      unconfiguredClasses: rollups.filter((r) => r.classStatus === 'unconfigured').length,
      totalUnpaidStudents: rollups.reduce((acc, r) => acc + r.unpaidCount, 0),
      totalCollectedVnd: (isOpsManager || isTeacherRole) ? null : rollups.reduce((acc, r) => acc + r.totalCollectedVnd, 0),
      totalRemainingVnd: isTeacherRole ? null : rollups.reduce((acc, r) => acc + r.remainingVnd, 0)
    };

    const redactTeacherRollup = (r) => ({
      ...r,
      totalCollectedVnd: null,
      totalExpectedVnd: null,
      students: Array.isArray(r.students)
        ? r.students.map((s) => ({ ...s, amountPaid: null, parentPhone: '', phone: '' }))
        : r.students
    });

    return deps.jsonResponse({
      ok: true,
      todayYmd,
      summary,
      paymentConfig: buildTuitionVietQrInfo(deps, payCfg, payCfg.default_amount, 'KTN HOC PHI'),
      classes: isOpsManager
        ? rollups.map((r) => ({ ...r, totalCollectedVnd: null }))
        : isTeacherRole
          ? rollups.map(redactTeacherRollup)
          : rollups
    });
  }

  // 5. Class detail / update / mark-full / student update
  const classMatch = path.match(/^\/api\/ktn\/tuition\/class\/([^/]+)(?:\/(student|mark-full))?$/);
  if (classMatch) {
    const classCode = normalizeClassCode(decodeURIComponent(classMatch[1]));
    const subAction = classMatch[2] || '';
    if (!classCode) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_CLASS_CODE', message: 'Mã lớp không hợp lệ.' }, 400);
    }

    if (session.role === 'teacher') {
      if (subAction) {
        return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý có quyền cập nhật sổ thu phí.' }, 403);
      }
      if (!teacherAllowedClasses.includes(classCode)) {
        return deps.jsonResponse({ ok: false, error: 'CLASS_FORBIDDEN', message: 'Bạn không phụ trách lớp học này.' }, 403);
      }
    }

    const [{ classes, studentsByClass }, plansMap, payCfg] = await Promise.all([
      loadActiveClassesAndStudents(env, deps, [classCode]),
      loadAllClassTuitionPlans(env, deps, [classCode]),
      loadTuitionPaymentConfig(env, deps)
    ]);
    const clsItem = classes.find((c) => c.id === classCode) || { id: classCode, name: classCode };
    const existingPlan = plansMap.get(classCode) || buildDefaultTuitionPlan(classCode);
    const classStudents = studentsByClass.get(classCode) || [];

    if (!subAction && method === 'GET') {
      const rollup = computeClassTuitionRollup({
        classItem: clsItem,
        plan: existingPlan,
        students: classStudents,
        todayYmd
      });
      const safeRollup = isOpsManager
        ? {
            ...rollup,
            totalCollectedVnd: null,
            students: Array.isArray(rollup.students)
              ? rollup.students.map((s) => ({ ...s, amountPaid: null }))
              : []
          }
        : session.role === 'teacher'
          ? {
              ...rollup,
              totalCollectedVnd: null,
              totalExpectedVnd: null,
              students: Array.isArray(rollup.students)
                ? rollup.students.map((s) => ({ ...s, amountPaid: null, parentPhone: '', phone: '' }))
                : []
            }
          : rollup;
      return deps.jsonResponse({
        ok: true,
        todayYmd,
        paymentConfig: buildTuitionVietQrInfo(deps, payCfg, existingPlan.defaultAmount || payCfg.default_amount, buildTuitionTransferContent(classCode)),
        tuition: safeRollup
      });
    }

    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý có quyền sửa cấu hình học phí.' }, 403);
    }
    if (isOpsManager) {
      return deps.jsonResponse({
        ok: false,
        error: 'SENIOR_ADMIN_ONLY',
        message: 'Chỉ Quản lý cấp cao mới được chỉnh cấu hình hoặc chốt xác nhận thu học phí.'
      }, 403);
    }

    if (!subAction && method === 'PUT') {
      const body = await request.json().catch(() => ({}));
      const rollNewCycle = body?.rollNewCycle === true;
      let nextStudents = { ...existingPlan.students };
      if (rollNewCycle) {
        nextStudents = {};
        for (const stu of classStudents) {
          const prev = existingPlan.students[stu.email] || {};
          const wasExempt = prev.status === 'exempt';
          nextStudents[stu.email] = sanitizeStudentRecordInput({
            email: stu.email,
            status: wasExempt ? 'exempt' : 'unpaid',
            amountPaid: 0,
            ...(wasExempt ? {} : { amountDue: body?.defaultAmount ?? existingPlan.defaultAmount })
          }, stu.email);
        }
      }

      const nextPlan = sanitizeTuitionPlan({
        ...existingPlan,
        ...(body?.cycleLabel !== undefined ? { cycleLabel: body.cycleLabel } : {}),
        ...(body?.defaultAmount !== undefined ? { defaultAmount: body.defaultAmount } : {}),
        ...(body?.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
        ...(body?.warnDaysBefore !== undefined ? { warnDaysBefore: body.warnDaysBefore } : {}),
        ...(body?.overlayMode !== undefined ? { overlayMode: body.overlayMode } : {}),
        ...(body?.strictLock !== undefined ? { strictLock: Boolean(body.strictLock) } : {}),
        ...(body?.markedFullyPaid !== undefined
          ? { markedFullyPaid: Boolean(body.markedFullyPaid) }
          : (rollNewCycle ? { markedFullyPaid: false } : {})),
        ...(body?.bankNote !== undefined ? { bankNote: body.bankNote } : {}),
        students: nextStudents
      }, classCode);

      const saved = await saveClassTuitionPlan(
        env,
        deps,
        classCode,
        nextPlan,
        session,
        { resetStudents: rollNewCycle, previousPlan: existingPlan }
      );
      if (!saved.ok) {
        return deps.jsonResponse({ ok: false, error: 'SAVE_FAILED', message: 'Không lưu được cấu hình học phí.' }, 500);
      }
      if (typeof deps?.recordAdminAuditLog === 'function') {
        scheduleBg(
          ctx,
          deps.recordAdminAuditLog(env, {
            actorEmail: session.email,
            actorName: session.name || session.email,
            actorRole: session.role,
            actorTier: 'senior',
            action: 'tuition_plan_saved',
            targetType: 'class',
            targetId: classCode,
            reason: rollNewCycle
              ? `Mở kỳ học phí mới lớp ${classCode}${nextPlan.cycleLabel ? ` (${nextPlan.cycleLabel})` : ''}`
              : `Lưu cấu hình học phí lớp ${classCode}`,
            metadata: {
              classCode,
              cycleLabel: nextPlan.cycleLabel,
              defaultAmount: nextPlan.defaultAmount,
              dueDate: nextPlan.dueDate,
              rollNewCycle
            }
          }),
          'audit tuition plan saved'
        );
      }
      const rollup = computeClassTuitionRollup({
        classItem: clsItem,
        plan: saved.plan,
        students: classStudents,
        todayYmd
      });
      return deps.jsonResponse({ ok: true, todayYmd, tuition: rollup });
    }

    if (subAction === 'student' && method === 'PATCH') {
      const body = await request.json().catch(() => ({}));
      const stuEmail = normEmail(body?.studentEmail || body?.email || '');
      if (!stuEmail || !stuEmail.includes('@')) {
        return deps.jsonResponse({ ok: false, error: 'INVALID_STUDENT_EMAIL', message: 'Email học viên không hợp lệ.' }, 400);
      }
      const prevRec = existingPlan.students[stuEmail] || { email: stuEmail, status: 'unpaid' };
      const hadTransferClaim = Boolean(prevRec.transferClaimedAt);
      const clearTransferClaim = body?.clearTransferClaim === true || body?.rejectProposal === true;
      const rejectProposal = body?.rejectProposal === true;
      const nextStatus = body?.status !== undefined ? normalizeTuitionStatus(body.status) : normalizeTuitionStatus(prevRec.status);
      const nextDue = body?.amountDue !== undefined
        ? Math.max(0, Math.round(Number(body.amountDue) || 0))
        : (prevRec.amountDue ?? existingPlan.defaultAmount);
      const nextPaid = body?.amountPaid !== undefined
        ? Math.max(0, Math.round(Number(body.amountPaid) || 0))
        : (nextStatus === 'paid' ? nextDue : (nextStatus === 'unpaid' ? 0 : (prevRec.amountPaid ?? 0)));
      const nowIso = new Date().toISOString();

      const updatedRec = sanitizeStudentRecordInput({
        ...prevRec,
        email: stuEmail,
        status: nextStatus,
        amountDue: nextDue,
        amountPaid: nextPaid,
        ...(body?.dueDate !== undefined ? { dueDate: normalizeYmd(body.dueDate) || undefined } : {}),
        ...(body?.paidMethod !== undefined ? { paidMethod: body.paidMethod } : {}),
        ...(body?.note !== undefined ? { note: body.note } : {}),
        paidAt: nextStatus === 'paid' ? (prevRec.paidAt || nowIso) : undefined,
        ...(nextStatus === 'paid' || clearTransferClaim ? { transferClaimedAt: undefined, transferNote: '' } : {}),
        ...(rejectProposal ? { teacherReportedAt: undefined, teacherReportNote: '', proposedByRole: '' } : {}),
        updatedBy: session.email,
        updatedAt: nowIso
      }, stuEmail);

      const matchedStu = classStudents.find((s) => s.email === stuEmail);
      const nextPlan = {
        ...existingPlan,
        ...(nextStatus === 'unpaid' || nextStatus === 'partial' ? { markedFullyPaid: false, markedFullyPaidAt: null } : {}),
        students: {
          ...existingPlan.students,
          [stuEmail]: updatedRec
        }
      };

      const saved = await upsertSingleStudentTuitionRecord(
        env,
        deps,
        classCode,
        stuEmail,
        { ...updatedRec, studentName: matchedStu?.name || '' },
        session,
        nextPlan
      );
      if (!saved.ok) {
        return deps.jsonResponse({ ok: false, error: 'SAVE_FAILED', message: 'Không cập nhật được học phí học viên.' }, 500);
      }

      if (nextStatus === 'paid') {
        await autoResolvePendingTuitionProposals(env, deps, classCode, stuEmail, session, nowIso).catch(() => null);
      } else if (rejectProposal || clearTransferClaim) {
        await autoResolvePendingTuitionProposals(env, deps, classCode, stuEmail, session, nowIso, 'rejected').catch(() => null);
      }

      if (typeof deps?.recordAdminAuditLog === 'function') {
        scheduleBg(
          ctx,
          deps.recordAdminAuditLog(env, {
            actorEmail: session.email,
            actorName: session.name || session.email,
            actorRole: session.role,
            actorTier: 'senior',
            action: 'tuition_student_updated',
            targetType: 'student',
            targetId: stuEmail,
            reason: clearTransferClaim
              ? `Từ chối báo chuyển khoản học viên ${stuEmail} lớp ${classCode}`
              : `Cập nhật học phí học viên ${stuEmail} lớp ${classCode}: ${nextStatus}`,
            metadata: {
              classCode,
              studentEmail: stuEmail,
              previousStatus: prevRec.status,
              status: nextStatus,
              amountDue: nextDue,
              amountPaid: nextPaid,
              ...(clearTransferClaim ? { clearTransferClaim: true } : {}),
              ...(rejectProposal ? { rejectProposal: true } : {})
            }
          }),
          'audit tuition student updated'
        );
      }

      if (prevRec.status !== 'paid' && nextStatus === 'paid' && typeof deps?.emitTargetedLifecycleNotification === 'function') {
        scheduleBg(
          ctx,
          deps.emitTargetedLifecycleNotification(env, {
            eventId: `TUITION_PAID_${classCode}_${stuEmail}_${Date.now()}`,
            type: 'tuition_paid_confirmed',
            eventType: 'tuition_paid_confirmed',
            recipientEmail: stuEmail,
            recipientRole: 'student',
            senderEmail: session.email,
            classCode,
            title: `Đã xác nhận đóng học phí lớp ${clsItem.name || classCode}`,
            body: `Trung tâm đã xác nhận hoàn tất học phí${existingPlan.cycleLabel ? ` (${existingPlan.cycleLabel})` : ''}. Cảm ơn anh/chị đã đồng hành cùng Khổng Tử Nhí!`,
            actionUrl: `/custom-page/so-lien-lac-test#/classrooms?class=${encodeURIComponent(classCode)}`,
            actionLabel: 'Vào lớp học'
          }),
          'notify student paid confirmed'
        );
      } else if (
        clearTransferClaim &&
        hadTransferClaim &&
        nextStatus !== 'paid' &&
        typeof deps?.emitTargetedLifecycleNotification === 'function'
      ) {
        const rejectReasonNote = String(body?.note || '').trim().slice(0, 240);
        const targetDueDate = normalizeYmd(updatedRec.dueDate || prevRec.dueDate || existingPlan.dueDate || '');
        const rejectNotifyType = targetDueDate && targetDueDate > todayYmd ? 'tuition_due_soon' : 'tuition_overdue';
        scheduleBg(
          ctx,
          deps.emitTargetedLifecycleNotification(env, {
            eventId: `TUITION_TRANSFER_REJECTED_${classCode}_${stuEmail}_${Date.now()}`,
            type: rejectNotifyType,
            eventType: rejectNotifyType,
            recipientEmail: stuEmail,
            recipientRole: 'student',
            senderEmail: session.email,
            classCode,
            title: 'Chưa nhận được khoản chuyển học phí',
            body: rejectReasonNote
              ? `Trung tâm chưa tìm thấy khoản chuyển học phí lớp ${clsItem.name || classCode}. Ghi chú: ${rejectReasonNote}. Vui lòng kiểm tra lại và gửi báo chuyển khoản mới nhé.`
              : `Trung tâm chưa tìm thấy khoản chuyển học phí lớp ${clsItem.name || classCode}. Vui lòng kiểm tra lại thông tin giao dịch và gửi báo chuyển khoản lại nhé.`,
            actionUrl: '/custom-page/so-lien-lac-test#/?tuition=open',
            actionLabel: 'Kiểm tra học phí'
          }),
          'notify student transfer claim rejected'
        );
      }

      const rollup = computeClassTuitionRollup({
        classItem: clsItem,
        plan: saved.plan,
        students: classStudents,
        todayYmd
      });
      return deps.jsonResponse({ ok: true, todayYmd, tuition: rollup });
    }

    if (subAction === 'mark-full' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const markedFullyPaid = body?.markedFullyPaid !== false;
      const markAllStudentsPaid = body?.markAllStudentsPaid === true;
      const nowIso = new Date().toISOString();
      let nextStudents = { ...existingPlan.students };
      let nextPreSnapshot = existingPlan.preMarkFullSnapshot;

      if (markedFullyPaid) {
        let existingSnapParsed = null;
        const snapRes = await deps.supabaseRequest(
          env,
          `ktn_dlp_alerts?id=eq.${encodeURIComponent(`TUITION_MARK_FULL_SNAP_${classCode}`)}&limit=1`
        ).catch(() => null);
        if (snapRes?.ok && Array.isArray(snapRes.data) && snapRes.data[0]?.blocked_content) {
          try {
            existingSnapParsed = JSON.parse(snapRes.data[0].blocked_content);
          } catch {}
        }
        const existingSnapStudents =
          existingSnapParsed && existingSnapParsed.__meta
            ? (existingSnapParsed.students && typeof existingSnapParsed.students === 'object' ? existingSnapParsed.students : null)
            : existingSnapParsed;
        const existingMfpAt = existingSnapParsed?.__meta?.markedFullyPaidAt || existingPlan.markedFullyPaidAt || nowIso;

        if (markAllStudentsPaid) {
          if (!nextPreSnapshot && existingSnapStudents) {
            nextPreSnapshot = existingSnapStudents;
          }
          if (!nextPreSnapshot) {
            nextPreSnapshot = JSON.parse(JSON.stringify(existingPlan.students || {}));
          }
          if (!existingSnapStudents) {
            await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
              method: 'POST',
              prefer: 'resolution=merge-duplicates,return=minimal',
              body: {
                id: `TUITION_MARK_FULL_SNAP_${classCode}`,
                room_id: 'TUITION_CLASS_PLAN_SNAPSHOT',
                sender_email: session.email,
                sender_name: classCode,
                sender_role: session.role || 'admin',
                reason: 'TUITION_MARK_FULL_SNAPSHOT',
                blocked_content: JSON.stringify({
                  __meta: { markedFullyPaidAt: existingMfpAt },
                  students: nextPreSnapshot
                }),
                created_at: existingMfpAt
              }
            }).catch(() => null);
          }
          for (const stu of classStudents) {
            const prev = nextStudents[stu.email] || { email: stu.email, status: 'unpaid' };
            if (prev.status === 'exempt') continue;
            const due = prev.amountDue ?? existingPlan.defaultAmount;
            nextStudents[stu.email] = sanitizeStudentRecordInput({
              ...prev,
              email: stu.email,
              status: 'paid',
              amountDue: due,
              amountPaid: Math.max(Number(prev.amountPaid || 0), due),
              paidAt: prev.paidAt || nowIso,
              paidMethod: prev.paidMethod || 'Chuyển khoản',
              updatedBy: session.email,
              updatedAt: nowIso
            }, stu.email);
          }
        } else if (!existingSnapParsed?.__meta?.markedFullyPaidAt) {
          // Persist markedFullyPaidAt metadata on live SQL DB even when markAllStudentsPaid is false
          await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            body: {
              id: `TUITION_MARK_FULL_SNAP_${classCode}`,
              room_id: 'TUITION_CLASS_PLAN_SNAPSHOT',
              sender_email: session.email,
              sender_name: classCode,
              sender_role: session.role || 'admin',
              reason: 'TUITION_MARK_FULL_SNAPSHOT',
              blocked_content: JSON.stringify({
                __meta: { markedFullyPaidAt: existingMfpAt },
                ...(existingSnapStudents ? { students: existingSnapStudents } : {})
              }),
              created_at: existingMfpAt
            }
          }).catch(() => null);
        }
      } else if (!markedFullyPaid) {
        let restoredFromSnap = nextPreSnapshot;
        if (!restoredFromSnap) {
          const snapRes = await deps.supabaseRequest(
            env,
            `ktn_dlp_alerts?id=eq.${encodeURIComponent(`TUITION_MARK_FULL_SNAP_${classCode}`)}&limit=1`
          ).catch(() => null);
          if (snapRes?.ok && Array.isArray(snapRes.data) && snapRes.data[0]?.blocked_content) {
            try {
              const parsedSnap = JSON.parse(snapRes.data[0].blocked_content);
              restoredFromSnap = parsedSnap?.__meta
                ? (parsedSnap.students && typeof parsedSnap.students === 'object' ? parsedSnap.students : null)
                : parsedSnap;
            } catch {}
          }
        }
        if (
          body?.keepStudentStatuses !== true &&
          restoredFromSnap &&
          typeof restoredFromSnap === 'object'
        ) {
          const snapCopy = JSON.parse(JSON.stringify(restoredFromSnap));
          for (const stu of classStudents) {
            if (snapCopy[stu.email]) {
              nextStudents[stu.email] = snapCopy[stu.email];
            } else if (nextStudents[stu.email]) {
              nextStudents[stu.email] = sanitizeStudentRecordInput({
                ...nextStudents[stu.email],
                email: stu.email,
                status: 'unpaid',
                amountPaid: 0,
                paidAt: undefined,
                paidMethod: undefined,
                updatedBy: session.email,
                updatedAt: nowIso
              }, stu.email);
            }
          }
        }
        nextPreSnapshot = undefined;
        await deps.supabaseRequest(
          env,
          `ktn_dlp_alerts?id=eq.${encodeURIComponent(`TUITION_MARK_FULL_SNAP_${classCode}`)}`,
          { method: 'DELETE', prefer: 'return=minimal' }
        ).catch(() => null);
      }

      const saved = await saveClassTuitionPlan(env, deps, classCode, {
        ...existingPlan,
        markedFullyPaid,
        markedFullyPaidAt: markedFullyPaid ? (existingPlan.markedFullyPaidAt || nowIso) : null,
        preMarkFullSnapshot: nextPreSnapshot,
        students: nextStudents
      }, session);
      if (!saved.ok) {
        return deps.jsonResponse({ ok: false, error: 'SAVE_FAILED', message: 'Không cập nhật được trạng thái thu đủ lớp.' }, 500);
      }

      if (markedFullyPaid) {
        await autoResolvePendingTuitionProposals(env, deps, classCode, null, session, nowIso).catch(() => null);
      }

      if (typeof deps?.recordAdminAuditLog === 'function') {
        scheduleBg(
          ctx,
          deps.recordAdminAuditLog(env, {
            actorEmail: session.email,
            actorName: session.name || session.email,
            actorRole: session.role,
            actorTier: 'senior',
            action: 'tuition_class_marked_full',
            targetType: 'class',
            targetId: classCode,
            reason: markedFullyPaid
              ? `Đánh dấu lớp ${classCode} đã thu đủ học phí`
              : `Bỏ đánh dấu thu đủ học phí lớp ${classCode}`,
            metadata: {
              classCode,
              markedFullyPaid,
              markAllStudentsPaid
            }
          }),
          'audit tuition class marked full'
        );
      }

      const rollup = computeClassTuitionRollup({
        classItem: clsItem,
        plan: saved.plan,
        students: classStudents,
        todayYmd
      });
      return deps.jsonResponse({ ok: true, todayYmd, tuition: rollup });
    }
  }

  // 6. POST /api/ktn/tuition/remind (Admin or assigned Teacher)
  if (path === '/api/ktn/tuition/remind' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const classCode = normalizeClassCode(body?.classCode);
    const targetEmail = body?.studentEmail ? normEmail(body.studentEmail) : '';
    const customMessage = String(body?.customMessage || body?.note || '').trim().slice(0, 400);
    const notifyTeacher = body?.notifyTeacher === true;

    if (!classCode) {
      return deps.jsonResponse({ ok: false, error: 'MISSING_CLASS_CODE', message: 'Thiếu mã lớp học.' }, 400);
    }
    if (session.role === 'teacher' && !teacherAllowedClasses.includes(classCode)) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_FORBIDDEN', message: 'Bạn chỉ được nhắc học phí học viên trong lớp phụ trách.' }, 403);
    }

    const [{ classes, studentsByClass }, plansMap] = await Promise.all([
      loadActiveClassesAndStudents(env, deps, [classCode]),
      loadAllClassTuitionPlans(env, deps, [classCode])
    ]);
    const clsItem = classes.find((c) => c.id === classCode) || { id: classCode, name: classCode };
    const plan = plansMap.get(classCode) || buildDefaultTuitionPlan(classCode);
    const rollup = computeClassTuitionRollup({
      classItem: clsItem,
      plan,
      students: studentsByClass.get(classCode) || [],
      todayYmd
    });
    if (plan.markedFullyPaid && rollup.unpaidCount === 0) {
      return deps.jsonResponse({
        ok: true,
        sentCount: 0,
        teacherNotified: false,
        message: 'Lớp đã báo thu đủ, không cần gửi nhắc phí.'
      });
    }

    const targets = targetEmail
      ? rollup.students.filter((s) => s.email === targetEmail && s.effectiveStatus !== 'paid' && s.effectiveStatus !== 'exempt')
      : rollup.students.filter((s) => s.needsReminder || s.effectiveStatus === 'partial');

    const nowIso = new Date().toISOString();
    let sentCount = 0;
    const nextPlan = { ...plan, students: { ...plan.students } };

    const remindedUpdates = [];
    for (const stu of targets) {
      const copy = buildStudentReminderCopy(rollup.className || classCode, rollup.cycleLabel, stu);
      const bodyText = customMessage ? `${copy.body} (${customMessage})` : copy.body;
      if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
        const res = await deps.emitTargetedLifecycleNotification(env, {
          eventId: `TUITION_MANUAL_${clsItem.id}_${stu.email}_${Date.now()}`,
          type: copy.eventType,
          eventType: copy.eventType,
          recipientEmail: stu.email,
          recipientRole: 'student',
          senderEmail: session.email,
          classCode,
          title: copy.title,
          body: bodyText,
          actionUrl: '/custom-page/so-lien-lac-test#/?tuition=open',
          actionLabel: 'Xem học phí'
        }).catch(() => null);
        if (res?.ok) {
          sentCount += 1;
          const prevRec = nextPlan.students[stu.email] || { email: stu.email, status: stu.rawStatus };
          const updatedStuRec = sanitizeStudentRecordInput({
            ...prevRec,
            lastRemindedAt: nowIso,
            reminderCount: Number(prevRec.reminderCount || 0) + 1
          }, stu.email);
          nextPlan.students[stu.email] = updatedStuRec;
          remindedUpdates.push({ email: stu.email, name: stu.name || '', rec: updatedStuRec });
        }
      }
    }

    if (sentCount > 0) {
      if (plan._fromLegacyDlp) {
        await saveClassTuitionPlan(env, deps, classCode, nextPlan, session).catch(() => null);
      } else if (remindedUpdates.length === 1) {
        const u = remindedUpdates[0];
        await upsertSingleStudentTuitionRecord(
          env,
          deps,
          classCode,
          u.email,
          { ...u.rec, studentName: u.name },
          session,
          nextPlan
        ).catch(() => null);
      } else {
        await saveClassTuitionPlan(env, deps, classCode, nextPlan, session).catch(() => null);
      }
    }

    let teacherNotified = false;
    if (
      notifyTeacher &&
      session.role === 'admin' &&
      rollup.teacherEmail &&
      typeof deps?.emitTargetedLifecycleNotification === 'function'
    ) {
      const tRes = await deps.emitTargetedLifecycleNotification(env, {
        eventId: `TUITION_TEACHER_MANUAL_${classCode}_${Date.now()}`,
        type: 'tuition_class_alert',
        eventType: 'tuition_class_alert',
        recipientEmail: rollup.teacherEmail,
        recipientRole: 'teacher',
        senderEmail: session.email,
        classCode,
        title: `Nhờ thầy/cô nhắc học phí lớp ${classCode}`,
        body: `Lớp ${rollup.className} hiện còn ${rollup.unpaidCount} HS chưa hoàn tất học phí (${rollup.overdueCount} quá hạn, ${rollup.dueSoonCount} sắp đến hạn).`,
        actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(classCode)}&tuition=1`,
        actionLabel: 'Xem danh sách phí'
      }).catch(() => null);
      teacherNotified = Boolean(tRes?.ok);
    }

    if (typeof deps?.recordAdminAuditLog === 'function' && session.role === 'admin') {
      scheduleBg(
        ctx,
        deps.recordAdminAuditLog(env, {
          actorEmail: session.email,
          actorName: session.name || session.email,
          actorRole: session.role,
          actorTier: isOpsManager ? 'ops' : 'senior',
          action: 'tuition_reminder_sent',
          targetType: 'class',
          targetId: classCode,
          reason: customMessage || `Nhắc học phí lớp ${classCode} (${sentCount} học viên)`,
          metadata: { classCode, targetEmail: targetEmail || null, sentCount }
        }),
        'audit tuition reminder'
      );
    }

    return deps.jsonResponse({
      ok: true,
      classCode,
      sentCount,
      teacherNotified,
      tuition: computeClassTuitionRollup({
        classItem: clsItem,
        plan: nextPlan,
        students: studentsByClass.get(classCode) || [],
        todayYmd
      })
    });
  }

  // 7. POST /api/ktn/tuition/teacher-report or /api/ktn/tuition/propose-paid
  if ((path === '/api/ktn/tuition/teacher-report' || path === '/api/ktn/tuition/propose-paid') && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const classCode = normalizeClassCode(body?.classCode);
    const studentEmail = normEmail(body?.studentEmail || '');
    const note = String(body?.note || '').trim().slice(0, 400);
    const proposedAmountRaw = Number(body?.amountPaid ?? body?.proposedAmount ?? 0);
    if (!classCode || !studentEmail) {
      return deps.jsonResponse({ ok: false, error: 'MISSING_FIELDS', message: 'Vui lòng chọn lớp và học viên.' }, 400);
    }
    if (session.role === 'teacher' && !teacherAllowedClasses.includes(classCode)) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_FORBIDDEN', message: 'Bạn không phụ trách lớp học này.' }, 403);
    }

    const [{ classes, studentsByClass }, plansMap] = await Promise.all([
      loadActiveClassesAndStudents(env, deps, [classCode]),
      loadAllClassTuitionPlans(env, deps, [classCode])
    ]);
    const clsItem = classes.find((c) => c.id === classCode) || { id: classCode, name: classCode };
    const classStudents = studentsByClass.get(classCode) || [];
    const enrolledStu = classStudents.find((s) => s.email === studentEmail);
    if (!enrolledStu) {
      return deps.jsonResponse({
        ok: false,
        error: 'STUDENT_NOT_IN_CLASS',
        message: 'Học viên này không thuộc lớp học đã chọn.'
      }, 404);
    }

    const plan = plansMap.get(classCode) || buildDefaultTuitionPlan(classCode);
    const prevRec = plan.students[studentEmail] || { email: studentEmail, status: 'unpaid', amountDue: plan.defaultAmount };
    const effectiveDue = Number(prevRec.amountDue ?? plan.defaultAmount ?? 0) || 0;
    const proposedAmount = Number.isFinite(proposedAmountRaw) && proposedAmountRaw > 0
      ? Math.round(proposedAmountRaw)
      : effectiveDue;
    const nowIso = new Date().toISOString();
    const defaultProposalNote = session.role === 'teacher'
      ? 'Giáo viên báo phụ huynh đã chuyển khoản học phí.'
      : 'Quản lý vận hành đề xuất xác nhận đã đóng học phí.';
    const proposerRole = session.role === 'teacher' ? 'teacher' : (isOpsManager ? 'ops' : 'senior');
    const updatedRec = sanitizeStudentRecordInput({
      ...prevRec,
      email: studentEmail,
      teacherReportedAt: nowIso,
      teacherReportNote: note || defaultProposalNote,
      proposedByRole: proposerRole
    }, studentEmail);
    plan.students[studentEmail] = updatedRec;

    const saved = await upsertSingleStudentTuitionRecord(
      env,
      deps,
      classCode,
      studentEmail,
      { ...updatedRec, studentName: enrolledStu.name || '' },
      session,
      plan
    );
    if (!saved.ok) {
      return deps.jsonResponse({ ok: false, error: 'SAVE_FAILED', message: 'Không lưu được đề xuất xác nhận học phí.' }, 500);
    }

    const proposalId = `TPROP_${classCode}_${studentEmail}`;
    const proposalPayload = {
      id: proposalId,
      type: 'tuition_proposal',
      status: 'pending',
      classCode,
      className: clsItem.name || classCode,
      studentEmail,
      studentName: enrolledStu.name || studentEmail,
      proposedAmount,
      note: note || defaultProposalNote,
      proposedByEmail: normEmail(session.email),
      proposedByName: session.name || session.email,
      proposedByRole: session.role === 'teacher' ? 'teacher' : (isOpsManager ? 'ops' : 'senior'),
      proposedAt: nowIso,
      updatedAt: nowIso
    };
    await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: proposalId,
        room_id: 'APPROVAL_QUEUE',
        sender_email: normEmail(session.email),
        sender_name: String(session.name || session.email).trim(),
        sender_role: session.role === 'teacher' ? 'teacher' : 'admin',
        blocked_content: JSON.stringify(proposalPayload),
        reason: 'TUITION_PAID_PROPOSAL',
        resolved: false,
        created_at: nowIso
      }
    }).catch(() => null);

    if (typeof deps?.recordAdminAuditLog === 'function' && session.role === 'admin') {
      scheduleBg(
        ctx,
        deps.recordAdminAuditLog(env, {
          actorEmail: session.email,
          actorName: session.name || session.email,
          actorRole: session.role,
          actorTier: isOpsManager ? 'ops' : 'senior',
          action: 'tuition_paid_proposed',
          targetType: 'student',
          targetId: studentEmail,
          reason: note || defaultProposalNote,
          metadata: { classCode, studentEmail, proposedAmount, proposalId }
        }),
        'audit tuition proposal'
      );
    }

    if (
      typeof deps?.getAcademicSupportAdminEmails === 'function' &&
      typeof deps?.emitTargetedLifecycleNotification === 'function'
    ) {
      const adminEmails = deps.getAcademicSupportAdminEmails(env);
      const senderLabel = session.name || session.email;
      const rolePrefix = session.role === 'teacher' ? 'GV' : 'Quản lý vận hành';
      scheduleBg(
        ctx,
        Promise.all(
          adminEmails.map((admEmail) =>
            deps.emitTargetedLifecycleNotification(env, {
              eventId: `TUITION_PROPOSAL_${classCode}_${studentEmail}_${Date.now()}`,
              type: 'tuition_teacher_report',
              eventType: 'tuition_teacher_report',
              recipientEmail: admEmail,
              recipientRole: 'admin',
              senderEmail: session.email,
              classCode,
              title: `${rolePrefix} đề xuất xác nhận học phí (${enrolledStu.name || studentEmail} · ${classCode})`,
              body: `${senderLabel}: ${note || defaultProposalNote}`,
              actionUrl: `/custom-page/so-lien-lac-test#/admin/classes?tuitionClass=${encodeURIComponent(classCode)}`,
              actionLabel: 'Kiểm tra & duyệt chốt'
            })
          )
        ),
        'notify admins tuition proposal'
      );
    }

    return deps.jsonResponse({
      ok: true,
      proposalId,
      classCode,
      studentEmail,
      teacherReportedAt: nowIso,
      message: 'Đã gửi đề xuất xác nhận đã đóng học phí lên Quản lý cấp cao.'
    });
  }

  return deps.jsonResponse({ ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy endpoint thu học phí.' }, 404);
}

async function autoResolvePendingTuitionProposals(
  env,
  deps,
  classCode,
  studentEmail = null,
  session = {},
  nowIso = new Date().toISOString(),
  outcome = 'approved'
) {
  const isRejected = outcome === 'rejected';
  const resolvedReason = isRejected ? 'TUITION_PROPOSAL_REJECTED' : 'TUITION_PROPOSAL_APPROVED';
  const cleanCls = normalizeClassCode(classCode);
  const cleanStu = studentEmail ? normEmailSafe(deps, studentEmail) : '';
  if (!cleanCls) return 0;

  const qRes = await deps.supabaseRequest(
    env,
    'ktn_dlp_alerts?room_id=eq.APPROVAL_QUEUE&order=created_at.desc&limit=1000'
  ).catch(() => ({ ok: false, data: [] }));
  if (!qRes?.ok || !Array.isArray(qRes.data)) return 0;

  let resolvedCount = 0;
  for (const row of qRes.data) {
    const rowId = String(row?.id || '');
    let proposal = {};
    try {
      proposal = JSON.parse(row?.blocked_content || '{}');
    } catch {
      proposal = {};
    }
    const matchesClass =
      rowId.startsWith(`TPROP_${cleanCls}_`) ||
      (proposal?.type === 'tuition_proposal' && normalizeClassCode(proposal?.classCode) === cleanCls);
    if (!matchesClass) continue;

    const isPending = proposal?.status === 'pending' || (!proposal?.status && row?.resolved !== true);
    if (!isPending) continue;

    if (cleanStu) {
      const propStu = normEmailSafe(
        deps,
        proposal?.studentEmail || (rowId.startsWith(`TPROP_${cleanCls}_`) ? rowId.slice(`TPROP_${cleanCls}_`.length) : '')
      );
      if (propStu !== cleanStu) continue;
    }

    const updatedProposal = {
      ...proposal,
      status: isRejected ? 'rejected' : 'approved',
      reviewedAt: nowIso,
      reviewedBy: session?.email || 'admin@khongtunhi.com',
      reviewNote: proposal?.reviewNote || (
        isRejected
          ? 'Quản lý cấp cao đã từ chối báo chuyển khoản.'
          : 'Quản lý cấp cao đã xác nhận trực tiếp.'
      )
    };

    const saveRes = await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: rowId,
        room_id: 'APPROVAL_QUEUE',
        sender_email: proposal?.proposedByEmail || row?.sender_email || 'admin@khongtunhi.com',
        sender_name: proposal?.proposedByName || row?.sender_name || 'Ban Quản Lý',
        sender_role: row?.sender_role || 'admin',
        blocked_content: JSON.stringify(updatedProposal),
        reason: resolvedReason,
        resolved: true,
        created_at: row?.created_at || nowIso
      }
    }).catch(() => ({ ok: false }));

    if (!saveRes?.ok) {
      await deps.supabaseRequest(env, `ktn_dlp_alerts?id=eq.${encodeURIComponent(rowId)}&resolved=eq.false`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          blocked_content: JSON.stringify(updatedProposal),
          reason: resolvedReason,
          resolved: true
        }
      }).catch(() => null);
    }
    resolvedCount += 1;
  }
  return resolvedCount;
}

export async function loadTuitionExecutiveSummary(env, deps) {
  const todayYmd = getHoChiMinhYmd(Date.now());
  const [{ classes, studentsByClass }, ledgerPaidRes, archiveRes] = await Promise.all([
    loadActiveClassesAndStudents(env, deps, null),
    fetchAllPaginated(
      env,
      deps,
      'ktn_student_tuition_ledger?amount_paid=gt.0&select=class_code,student_email,amount_paid,status,paid_at,updated_at'
    ),
    fetchAllPaginated(
      env,
      deps,
      'ktn_dlp_alerts?room_id=eq.TUITION_CYCLE_ARCHIVE&select=id,blocked_content,created_at&order=created_at.desc'
    ).then((r) =>
      r && !r.ok && Number(r.status) === 400
        ? fetchAllPaginated(env, deps, 'ktn_dlp_alerts?room_id=eq.TUITION_CYCLE_ARCHIVE&order=created_at.desc')
        : r
    )
  ]);
  const plansMap = await loadAllClassTuitionPlans(
    env,
    deps,
    classes.map((c) => c.id)
  );
  const rollups = classes.map((cls) =>
    computeClassTuitionRollup({
      classItem: cls,
      plan: plansMap.get(cls.id) || buildDefaultTuitionPlan(cls.id),
      students: studentsByClass.get(cls.id) || [],
      todayYmd
    })
  );
  const paidEntries = [];
  const currentKeys = new Set();
  const currentPaySig = new Set();

  const addCurrentPaidEntry = (clsCode, stuEmail, amountPaid, paidAt) => {
    const cleanCls = normalizeClassCode(clsCode);
    const cleanEm = normEmailSafe(deps, stuEmail);
    const amt = Math.max(0, Number(amountPaid || 0));
    if (!cleanCls || !cleanEm || amt <= 0) return;
    const curKey = `${cleanCls}|${cleanEm}`;
    if (currentKeys.has(curKey)) return;
    currentKeys.add(curKey);
    currentPaySig.add(`${cleanCls}|${cleanEm}|${amt}|${paidAt || ''}`);
    paidEntries.push({
      classCode: cleanCls,
      studentEmail: cleanEm,
      amountPaid: amt,
      paidAt: paidAt || null
    });
  };

  const ledgerMissing = isMissingTableRes(ledgerPaidRes) || !ledgerPaidRes?.ok;
  if (!ledgerMissing && Array.isArray(ledgerPaidRes.data)) {
    for (const row of ledgerPaidRes.data) {
      if (Number(row?.amount_paid || 0) <= 0) continue;
      addCurrentPaidEntry(
        row.class_code,
        row.student_email,
        row.amount_paid,
        row.paid_at || row.updated_at || null
      );
    }
  } else {
    const allPlansMap = await loadAllClassTuitionPlans(env, deps, null);
    for (const [clsCode, plan] of allPlansMap.entries()) {
      for (const s of Object.values(plan?.students || {})) {
        if (Number(s?.amountPaid || 0) > 0) {
          addCurrentPaidEntry(clsCode, s.email, s.amountPaid, s.paidAt || s.updatedAt || plan.updatedAt || null);
        }
      }
    }
  }

  for (const r of rollups) {
    for (const s of r.students || []) {
      const hasRealPayment =
        Number(s.amountPaid || 0) > 0 &&
        (Boolean(s.paidAt) || s.rawStatus === 'partial' || (!r.markedFullyPaid && s.rawStatus === 'paid'));
      if (hasRealPayment) {
        addCurrentPaidEntry(r.classCode, s.email, s.amountPaid, s.paidAt || s.updatedAt || r.updatedAt || null);
      }
    }
  }

  const archivedKeys = new Set();
  if (archiveRes?.ok && Array.isArray(archiveRes.data)) {
    for (const row of archiveRes.data) {
      let parsed = null;
      try {
        parsed = JSON.parse(row?.blocked_content || '{}');
      } catch {
        parsed = null;
      }
      if (!parsed || !Array.isArray(parsed.paidEntries)) continue;
      for (const entry of parsed.paidEntries) {
        const cleanCls = normalizeClassCode(entry?.classCode || parsed.classCode);
        const cleanEm = normEmailSafe(deps, entry?.studentEmail);
        const amt = Math.max(0, Number(entry?.amountPaid || 0));
        const paidAt = entry?.paidAt || parsed.archivedAt || row?.created_at || null;
        if (!cleanCls || !cleanEm || amt <= 0) continue;
        const sig = `${cleanCls}|${cleanEm}|${amt}|${paidAt || ''}`;
        if (currentPaySig.has(sig)) continue;
        const arcKey = `${cleanCls}|${cleanEm}|${amt}|${entry?.paidAt || parsed.cycleLabel || parsed.archivedAt || row?.id || ''}`;
        if (archivedKeys.has(arcKey)) continue;
        archivedKeys.add(arcKey);
        paidEntries.push({
          classCode: cleanCls,
          studentEmail: cleanEm,
          amountPaid: amt,
          paidAt
        });
      }
    }
  }

  return {
    todayYmd,
    overdueClassesCount: rollups.filter((r) => r.classStatus === 'overdue').length,
    dueSoonClassesCount: rollups.filter((r) => r.classStatus === 'due_soon').length,
    attentionClassesCount: rollups.filter((r) => r.classStatus === 'overdue' || r.classStatus === 'due_soon').length,
    unpaidStudentsCount: rollups.reduce((acc, r) => acc + Number(r.unpaidCount || 0), 0),
    totalCollectedVnd: paidEntries.reduce((acc, e) => acc + Number(e.amountPaid || 0), 0),
    totalRemainingVnd: rollups.reduce((acc, r) => acc + Number(r.remainingVnd || 0), 0),
    paidEntries
  };
}

export async function approveTuitionPaidProposal(env, deps, { classCode, studentEmail, amountPaid, note, actorSession }) {
  const cleanCode = normalizeClassCode(classCode);
  const cleanEmail = String(studentEmail || '').trim().toLowerCase();
  if (!cleanCode || !cleanEmail) {
    return { ok: false, status: 400, error: 'MISSING_FIELDS', message: 'Thiếu mã lớp hoặc email học viên.' };
  }
  const [{ classes, studentsByClass }, plansMap] = await Promise.all([
    loadActiveClassesAndStudents(env, deps, [cleanCode]),
    loadAllClassTuitionPlans(env, deps, [cleanCode])
  ]);
  const clsItem = classes.find((c) => c.id === cleanCode) || { id: cleanCode, name: cleanCode };
  const classStudents = studentsByClass.get(cleanCode) || [];
  const matchedStu = classStudents.find((s) => s.email === cleanEmail);
  const existingPlan = plansMap.get(cleanCode) || buildDefaultTuitionPlan(cleanCode);
  const prevRec = existingPlan.students[cleanEmail] || { email: cleanEmail, status: 'unpaid' };
  const nextDue = Number(prevRec.amountDue ?? existingPlan.defaultAmount ?? 0) || 0;
  const resolvedPaid = Number(amountPaid) > 0 ? Math.round(Number(amountPaid)) : Math.max(nextDue, Number(prevRec.amountPaid || 0));
  const nowIso = new Date().toISOString();

  const updatedRec = sanitizeStudentRecordInput({
    ...prevRec,
    email: cleanEmail,
    status: 'paid',
    amountDue: Math.max(nextDue, resolvedPaid),
    amountPaid: resolvedPaid,
    paidMethod: prevRec.paidMethod || 'Chuyển khoản',
    note: note !== undefined ? String(note) : (prevRec.note || prevRec.teacherReportNote || ''),
    paidAt: prevRec.paidAt || nowIso,
    transferClaimedAt: undefined,
    updatedBy: actorSession?.email || 'admin@khongtunhi.com',
    updatedAt: nowIso
  }, cleanEmail);

  const nextPlan = {
    ...existingPlan,
    students: {
      ...existingPlan.students,
      [cleanEmail]: updatedRec
    }
  };
  const saved = await upsertSingleStudentTuitionRecord(
    env,
    deps,
    cleanCode,
    cleanEmail,
    { ...updatedRec, studentName: matchedStu?.name || '' },
    actorSession,
    nextPlan
  );
  if (!saved.ok) {
    return { ok: false, status: 500, error: 'SAVE_FAILED', message: 'Không thể duyệt cập nhật học phí.' };
  }
  if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
    await deps.emitTargetedLifecycleNotification(env, {
      eventId: `TUITION_PAID_${cleanCode}_${cleanEmail}_${Date.now()}`,
      type: 'tuition_paid_confirmed',
      eventType: 'tuition_paid_confirmed',
      recipientEmail: cleanEmail,
      recipientRole: 'student',
      senderEmail: actorSession?.email || 'admin@khongtunhi.com',
      classCode: cleanCode,
      title: `Đã xác nhận đóng học phí lớp ${clsItem.name || cleanCode}`,
      body: `Trung tâm đã xác nhận hoàn tất học phí${existingPlan.cycleLabel ? ` (${existingPlan.cycleLabel})` : ''}. Cảm ơn anh/chị đã đồng hành cùng Khổng Tử Nhí!`,
      actionUrl: `/custom-page/so-lien-lac-test#/classrooms?class=${encodeURIComponent(cleanCode)}`,
      actionLabel: 'Vào lớp học'
    }).catch(() => null);
  }
  return { ok: true, classCode: cleanCode, studentEmail: cleanEmail, amountPaid: resolvedPaid };
}
