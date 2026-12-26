// ============================================================================
// KTN Live Class Attendance API (Section D3)
// GET /api/ktn/attendance | POST /api/ktn/attendance
// ============================================================================

const OFFICIAL_WEB_PAYROLL_START_MONTH = '2026-12';

const VALID_ATT_STATUS = new Set([
  'present',
  'absent',
  'late',
  'excused',
  'absent_excused',
  'absent_unexcused',
]);

export function buildAttendanceSummary(list) {
  const present = list.filter((r) => r.status === 'present').length;
  const late = list.filter((r) => r.status === 'late').length;
  const absentExcused = list.filter(
    (r) => r.status === 'excused' || r.status === 'absent_excused'
  ).length;
  const absentUnexcused = list.filter(
    (r) => r.status === 'absent' || r.status === 'absent_unexcused'
  ).length;
  return {
    present,
    late,
    absent: absentUnexcused,
    excused: absentExcused,
    absentExcused,
    absentUnexcused,
    total: list.length,
  };
}

export async function handleAttendanceRequest(request, url, env, ctx, deps) {
  const {
    jsonResponse,
    extractSessionFromRequest,
    supabaseRequest,
    normalizeEmail,
    checkStudentLifecycleAccess,
    getTeacherAssignedClassCodes,
    hasTeacherClassOrActiveAssignmentAccess,
    hasTeacherClassAccess,
    getVnDateTimeParts,
    emitTargetedLifecycleNotification,
    shouldAwaitPushSynchronously,
  } = deps;

  const session = await extractSessionFromRequest(request, env);
  if (!session) {
    return jsonResponse({ ok: false, message: 'Vui lòng đăng nhập.' }, 401);
  }

  if (request.method === 'GET') {
    const reqClass = String(url.searchParams.get('classCode') || '').trim().toUpperCase();
    const reqSessionNum = url.searchParams.get('sessionNum')
      ? Number(url.searchParams.get('sessionNum'))
      : null;
    const reqStudentEmail = normalizeEmail(url.searchParams.get('studentEmail') || '');
    const hasExplicitLimit = url.searchParams.has('limit');
    const explicitLimit = hasExplicitLimit
      ? Math.max(1, Math.min(5000, Math.floor(Number(url.searchParams.get('limit')) || 500)))
      : null;
    const explicitOffset = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0));

    let baseQuery = 'ktn_attendance?select=*&order=date.desc';
    let maxTotalRows = 5000;
    if (session.role === 'student') {
      const lifeCheck = await checkStudentLifecycleAccess(env, session.email);
      if (lifeCheck.blockedResponse) return lifeCheck.blockedResponse;
      const studentClassFilter = reqClass ? `&class_code=eq.${encodeURIComponent(reqClass)}` : '';
      baseQuery = `ktn_attendance?student_email=eq.${encodeURIComponent(session.email)}${studentClassFilter}&order=date.desc`;
      maxTotalRows = 1000;
    } else if (session.role === 'teacher') {
      const checkClassAccess = hasTeacherClassOrActiveAssignmentAccess || hasTeacherClassAccess;
      if (reqClass) {
        const hasAccess = typeof checkClassAccess === 'function'
          ? await checkClassAccess(env, session.email, reqClass)
          : (await getTeacherAssignedClassCodes(env, session.email)).includes(reqClass);
        if (!hasAccess) {
          return jsonResponse(
            {
              ok: false,
              message: `Cô không phụ trách lớp ${reqClass} nên không có quyền xem điểm danh của lớp này.`,
            },
            403
          );
        }
        baseQuery = `ktn_attendance?class_code=eq.${encodeURIComponent(reqClass)}&order=date.desc`;
      } else {
        const assignedClasses = await getTeacherAssignedClassCodes(env, session.email);
        if (assignedClasses.length === 0) {
          return jsonResponse({
            ok: true,
            classCode: reqClass || '',
            sessionNum: reqSessionNum,
            records: [],
            attendance: [],
            summary: buildAttendanceSummary([]),
          });
        }
        baseQuery = `ktn_attendance?class_code=in.(${assignedClasses
          .map((c) => encodeURIComponent(c))
          .join(',')})&order=date.desc`;
      }
    } else if (reqClass) {
      baseQuery = `ktn_attendance?class_code=eq.${encodeURIComponent(reqClass)}&order=date.desc`;
    }

    const fetchAttendancePages = async (qBase) => {
      const targetMax = explicitLimit !== null ? explicitLimit : maxTotalRows;
      const pageSize = Math.min(1000, targetMax);
      const combined = [];
      let curOffset = explicitOffset;
      let lastRes = null;
      while (combined.length < targetMax) {
        const take = Math.min(pageSize, targetMax - combined.length);
        const pageQuery = `${qBase}&limit=${take}&offset=${curOffset}`;
        let pageRes = await supabaseRequest(env, pageQuery);
        if ((!pageRes || !pageRes.ok) && pageRes?.status === 400 && pageQuery.includes('order=date.desc')) {
          pageRes = await supabaseRequest(env, pageQuery.replace('order=date.desc', 'order=recorded_at.desc'));
        }
        if (lastRes === null) lastRes = pageRes;
        if (!pageRes || !pageRes.ok || !Array.isArray(pageRes.data)) {
          if (combined.length === 0) return pageRes;
          break;
        }
        combined.push(...pageRes.data);
        if (pageRes.data.length < take) break;
        curOffset += pageRes.data.length;
      }
      return { ...(lastRes || {}), ok: true, data: combined };
    };

    const sbRes = await fetchAttendancePages(baseQuery);
    if (!sbRes || !sbRes.ok) {
      return jsonResponse(
        {
          ok: false,
          retryable: true,
          message: 'Chưa tải được dữ liệu điểm danh lúc này. Vui lòng thử lại.',
        },
        sbRes?.status || 503
      );
    }

    let records = (Array.isArray(sbRes.data) ? sbRes.data : []).map((r) => ({
      ...r,
      session_num: r.session_num ?? r.lesson_num ?? 1,
      lesson_num: r.lesson_num ?? r.session_num ?? 1,
      date: r.date || (r.recorded_at ? String(r.recorded_at).slice(0, 10) : ''),
      note: r.note ?? r.teacher_note ?? '',
    }));
    if (session.role === 'student' && reqClass) {
      records = records.filter((r) => String(r.class_code || '').trim().toUpperCase() === reqClass);
    }
    if (reqSessionNum !== null && Number.isFinite(reqSessionNum)) {
      records = records.filter((r) => Number(r.session_num || 1) === reqSessionNum);
    }
    if (reqStudentEmail && session.role !== 'student') {
      records = records.filter((r) => normalizeEmail(r.student_email) === reqStudentEmail);
    }

    const summary = buildAttendanceSummary(records);
    return jsonResponse({
      ok: true,
      classCode: reqClass || '',
      sessionNum: reqSessionNum,
      records,
      attendance: records,
      summary,
    });
  }

  if (request.method === 'POST') {
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return jsonResponse(
        { ok: false, message: 'Chỉ Giáo viên hoặc Quản lý mới được phép điểm danh lớp học.' },
        403
      );
    }
    const body = await request.json().catch(() => ({}));
    const classCode = String(body.classCode || '').trim().toUpperCase();
    if (!classCode) {
      return jsonResponse({ ok: false, message: 'Vui lòng chọn mã lớp học cần điểm danh.' }, 400);
    }

    if (session.role === 'teacher') {
      const checkClassAccess = hasTeacherClassOrActiveAssignmentAccess || hasTeacherClassAccess;
      const hasAccess = typeof checkClassAccess === 'function'
        ? await checkClassAccess(env, session.email, classCode)
        : (await getTeacherAssignedClassCodes(env, session.email)).includes(classCode);
      if (!hasAccess) {
        return jsonResponse(
          {
            ok: false,
            message: `Cô không phụ trách lớp ${classCode} nên không có quyền điểm danh lớp này.`,
          },
          403
        );
      }
    }

    const effectiveNowMs =
      typeof deps.resolveEffectiveRequestNowMs === 'function'
        ? deps.resolveEffectiveRequestNowMs(request, session, env)
        : Date.now();
    const sessionNum = Math.max(1, Number(body.sessionNum || 1));
    let attDate = String(body.date || body.sessionDate || getVnDateTimeParts(effectiveNowMs).dateStr).trim();
    if (typeof supabaseRequest === 'function') {
      const sessLookup = await supabaseRequest(
        env,
        `ktn_class_sessions?class_code=eq.${encodeURIComponent(classCode)}&session_num=eq.${sessionNum}&select=session_date&limit=1`
      ).catch(() => ({ ok: false, data: [] }));
      const dbSessDate = String(sessLookup?.data?.[0]?.session_date || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dbSessDate)) {
        attDate = dbSessDate;
      }
    }
    const currentVnMonth = String(getVnDateTimeParts(effectiveNowMs).dateStr || '').slice(0, 7);
    const attMonth = attDate.slice(0, 7);
    if (
      session.role === 'teacher' &&
      /^\d{4}-\d{2}/.test(attDate) &&
      attMonth >= OFFICIAL_WEB_PAYROLL_START_MONTH &&
      currentVnMonth &&
      attMonth < currentVnMonth
    ) {
      return jsonResponse(
        {
          ok: false,
          error: 'PAST_MONTH_ATTENDANCE_LOCKED',
          message: `Bảng điểm danh tháng ${attMonth} đã chốt công, giáo viên không thể tự chỉnh sửa. Vui lòng liên hệ Quản lý.`,
        },
        403
      );
    }

    const rawEntries = Array.isArray(body.records)
      ? body.records
      : body.studentEmail
      ? [body]
      : [];

    if (rawEntries.length === 0) {
      return jsonResponse({ ok: false, message: 'Danh sách điểm danh trống.' }, 400);
    }

    const existingNotesByEmail = new Map();
    const needsNoteLookup = rawEntries.some(
      (entry) => entry && entry.note === undefined && entry.teacher_note === undefined
    );
    if (needsNoteLookup && typeof supabaseRequest === 'function') {
      let prevAttRes = await supabaseRequest(
        env,
        `ktn_attendance?class_code=eq.${encodeURIComponent(classCode)}&session_num=eq.${sessionNum}&select=student_email,session_num,lesson_num,note,teacher_note&limit=1000`
      ).catch(() => ({ ok: false, data: [] }));
      if ((!prevAttRes || !prevAttRes.ok) && prevAttRes?.status === 400) {
        prevAttRes = await supabaseRequest(
          env,
          `ktn_attendance?class_code=eq.${encodeURIComponent(classCode)}&lesson_num=eq.${sessionNum}&select=student_email,lesson_num,note,teacher_note&limit=1000`
        ).catch(() => ({ ok: false, data: [] }));
      }
      if ((!prevAttRes || !prevAttRes.ok) && prevAttRes?.status === 400) {
        prevAttRes = await supabaseRequest(
          env,
          `ktn_attendance?class_code=eq.${encodeURIComponent(classCode)}&date=eq.${encodeURIComponent(attDate)}&select=student_email,note,teacher_note&limit=1000`
        ).catch(() => ({ ok: false, data: [] }));
      }
      if (prevAttRes?.ok && Array.isArray(prevAttRes.data)) {
        for (const r of prevAttRes.data) {
          const rEmail = normalizeEmail(r?.student_email || '');
          const rNum = Number(r?.session_num ?? r?.lesson_num ?? sessionNum);
          if (rEmail && rNum === sessionNum) {
            const existingNote = String(r?.note ?? r?.teacher_note ?? '').trim();
            if (existingNote) existingNotesByEmail.set(rEmail, existingNote);
          }
        }
      }
    }

    const nowAttIso = new Date().toISOString();
    const preparedEntries = [];
    for (const entry of rawEntries) {
      const stuEmail = normalizeEmail(entry.studentEmail || entry.student_email || '');
      if (!stuEmail) continue;
      const stuName = String(entry.studentName || entry.student_name || stuEmail.split('@')[0]).trim();
      const rawStatus = String(entry.status || '').trim().toLowerCase();
      const status = VALID_ATT_STATUS.has(rawStatus) ? rawStatus : 'present';
      const hasExplicitNote = entry.note !== undefined || entry.teacher_note !== undefined;
      const note = hasExplicitNote
        ? String(entry.note ?? entry.teacher_note ?? '').trim()
        : (existingNotesByEmail.get(stuEmail) || '');
      const rawClientAttId = String(entry.id || '').trim();
      const attId =
        session.role === 'admin' && rawClientAttId.startsWith(`ATT-${classCode}-`)
          ? rawClientAttId
          : `ATT-${classCode}-S${sessionNum}-${stuEmail}`;
      const baseAttRow = {
        id: attId,
        class_code: classCode,
        student_email: stuEmail,
        date: attDate,
        status,
        note,
        recorded_by: session.email,
      };
      const extAttRow = {
        ...baseAttRow,
        student_name: stuName,
        session_num: sessionNum,
        lesson_num: sessionNum,
        updated_by: session.email,
        updated_at: nowAttIso,
      };
      const v2AttRow = {
        class_code: classCode,
        student_code: String(entry.studentCode || entry.student_code || stuEmail).trim(),
        student_email: stuEmail,
        lesson_num: sessionNum,
        status:
          status === 'absent_excused'
            ? 'excused'
            : status === 'absent_unexcused'
            ? 'absent'
            : status,
        teacher_note: note,
        recorded_by: session.email,
        recorded_at: nowAttIso,
      };
      preparedEntries.push({ stuEmail, stuName, status, note, baseAttRow, extAttRow, v2AttRow });
    }

    const savedRecords = [];
    if (preparedEntries.length > 0) {
      let batchRes = await supabaseRequest(env, 'ktn_attendance', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: preparedEntries.map((p) => p.extAttRow),
      });
      if ((!batchRes || !batchRes.ok) && batchRes?.status === 400) {
        batchRes = await supabaseRequest(env, 'ktn_attendance', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=representation',
          body: preparedEntries.map((p) => p.baseAttRow),
        });
      }
      if (
        batchRes &&
        batchRes.ok &&
        Array.isArray(batchRes.data) &&
        batchRes.data.length === preparedEntries.length
      ) {
        for (let idx = 0; idx < batchRes.data.length; idx++) {
          const savedRow = batchRes.data[idx];
          const meta = preparedEntries[idx];
          savedRecords.push({
            ...savedRow,
            student_name: savedRow.student_name || meta?.stuName || '',
            session_num: savedRow.session_num ?? savedRow.lesson_num ?? sessionNum,
            lesson_num: savedRow.lesson_num ?? savedRow.session_num ?? sessionNum,
            date: savedRow.date || attDate,
            note: savedRow.note ?? savedRow.teacher_note ?? meta?.note ?? '',
          });
        }
      } else {
        for (const item of preparedEntries) {
          let wRes = await supabaseRequest(env, 'ktn_attendance', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=representation',
            body: item.extAttRow,
          });
          if ((!wRes || !wRes.ok) && wRes?.status === 400) {
            wRes = await supabaseRequest(env, 'ktn_attendance', {
              method: 'POST',
              prefer: 'resolution=merge-duplicates,return=representation',
              body: item.baseAttRow,
            });
          }
          if ((!wRes || !wRes.ok) && wRes?.status === 400) {
            wRes = await supabaseRequest(
              env,
              'ktn_attendance?on_conflict=class_code,student_code,lesson_num',
              {
                method: 'POST',
                prefer: 'resolution=merge-duplicates,return=representation',
                body: item.v2AttRow,
              }
            );
          }
          if (!wRes || !wRes.ok || !Array.isArray(wRes.data) || wRes.data.length === 0) {
            return jsonResponse(
              {
                ok: false,
                retryable: true,
                error: 'SUPABASE_ATTENDANCE_SAVE_FAILED',
                message: 'Chưa lưu được dữ liệu điểm danh lúc này. Vui lòng thử lại.',
              },
              502
            );
          }
          const savedRow = wRes.data[0];
          savedRecords.push({
            ...savedRow,
            student_name: savedRow.student_name || item.stuName,
            session_num: savedRow.session_num ?? savedRow.lesson_num ?? sessionNum,
            lesson_num: savedRow.lesson_num ?? savedRow.session_num ?? sessionNum,
            date: savedRow.date || attDate,
            note: savedRow.note ?? savedRow.teacher_note ?? item.note,
          });
        }
      }
    }

    // Chỉ bắn Push + in-app cho học viên khi bị đánh Vắng (absent / absent_unexcused) hoặc Muộn (late)
    const alertDispatches = [];
    if (body.notifyStudents !== false) {
      const alertTargets = savedRecords.filter((rec) => {
        const st = String(rec?.status || '').trim().toLowerCase();
        return st === 'absent' || st === 'absent_unexcused' || st === 'late';
      });
      if (alertTargets.length > 0) {
        const alertPromises = alertTargets.map((rec) => {
          const stuEm = normalizeEmail(rec.student_email || '');
          const stuNm = String(rec.student_name || stuEm.split('@')[0] || 'Học viên').trim();
          const st = String(rec.status || '').trim().toLowerCase();
          const isLate = st === 'late';
          return emitTargetedLifecycleNotification(env, {
            type: 'attendance_alert',
            recipientEmail: stuEm,
            recipientRole: 'student',
            senderEmail: session.email,
            classCode,
            eventId: `ATT-ALERT-${classCode}-S${sessionNum}-${stuEm}-${st}-${attDate}`,
            title: isLate ? `Đi học muộn · ${classCode}` : `Vắng học · ${classCode}`,
            body: isLate
              ? `Buổi ${sessionNum} (${attDate}): ${stuNm} vào lớp muộn.`
              : `Buổi ${sessionNum} (${attDate}): ${stuNm} vắng mặt không phép.`,
            actionUrl: `/custom-page/so-lien-lac-test#/classrooms?class=${encodeURIComponent(
              classCode
            )}&session=${sessionNum}`,
            actionLabel: 'Xem lớp học',
            meta: { classCode, sessionNum, date: attDate, status: st },
            ctx,
          }).catch(() => null);
        });
        const combinedAlertPromise = Promise.all(alertPromises);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(combinedAlertPromise);
        if (shouldAwaitPushSynchronously(request, ctx)) {
          const results = await combinedAlertPromise;
          alertDispatches.push(...results.filter(Boolean));
        }
      }
    }

    const summary = buildAttendanceSummary(savedRecords);
    return jsonResponse({
      ok: true,
      classCode,
      sessionNum,
      date: attDate,
      savedCount: savedRecords.length,
      records: savedRecords,
      attendance: savedRecords,
      summary,
      alertNotificationsSent: alertDispatches.length,
      message: `Đã lưu điểm danh Buổi ${sessionNum} lớp ${classCode} (${savedRecords.length} học sinh)!`,
    });
  }

  return jsonResponse({ ok: false, message: 'Method Not Allowed' }, 405);
}
