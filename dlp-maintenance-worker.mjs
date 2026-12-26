// ============================================================================
// KTN Ephemeral State & DLP Maintenance Worker
// Prunes strictly time-bounded operational namespaces in `ktn_dlp_alerts`
// while preserving permanent configuration, audit, and credential records.
// ============================================================================

export const EPHEMERAL_DLP_RETENTION_RULES = [
  { prefix: 'PUSH_EVENT_DEDUP', match: 'prefix_or_eq', retentionDays: 3 },
  {
    prefix: 'AUTH_REVOKED',
    match: 'prefix_or_eq',
    retentionDays: 90,
    extraFilter: 'id=not.like.REVOKED_BEFORE_*&id=not.like.REVOKED_EMAIL_*',
  },
  { prefix: 'PROVISIONING_JOB', match: 'prefix_or_eq', retentionDays: 60 },
  { prefix: 'CLASS_CREATE_IDEMPOTENCY', match: 'prefix_or_eq', retentionDays: 30 },
  { prefix: 'CLASS_REMINDER_LOG', match: 'prefix_or_eq', retentionDays: 8 },
];

export const EXTENDED_DLP_RETENTION_RULES = [
  { prefix: 'FORUM_SLA_REMINDER_LOG', match: 'prefix_or_eq', retentionDays: 30 },
  { prefix: 'KTN_LIFECYCLE_NOTIFICATION', match: 'prefix_or_eq', retentionDays: 45 },
  { prefix: 'TEACHER_COMPLETION_REMINDER', match: 'prefix_or_eq', retentionDays: 60 },
  { prefix: 'WD_TRAFFIC_DAILY', match: 'prefix_or_eq', retentionDays: 120 },
];

export const PROTECTED_DLP_PREFIXES = new Set([
  'OPS_MANAGER_DIRECTORY',
  'STUDENT_CREDENTIAL_META',
  'ADMIN_CREDENTIAL_META',
  'CLASS_SCHEDULE_CONFIG',
  'NOTIF_PREFS',
  'PIN',
  'ADMIN_AUDIT_LOG',
  'STUDENT_LIFECYCLE',
  'CLASS_TEACHING_ASSIGNMENT',
  'WATCHDOG_CONFIG',
  'CLASS_SESSION_AUDIT',
  'ATTENDANCE_LOG',
  'PARENT_MEETING_STATE',
  'TUITION_CYCLE_ARCHIVE',
  'APPROVAL_QUEUE',
  'ZALO_OA_TOKEN_STATE',
  'SYNC_CURSOR_STATE',
]);

/**
 * Deletes expired rows for strictly ephemeral operational namespaces from `ktn_dlp_alerts`.
 * Never touches protected configuration, directory, or credential records.
 */
export async function pruneEphemeralDlpState(env, supabaseRequest, nowMs = Date.now(), options = {}) {
  const summary = {
    ok: true,
    ranAt: new Date(nowMs).toISOString(),
    prunedByPrefix: {},
    errors: [],
  };
  const rules = options?.includeExtended
    ? [...EPHEMERAL_DLP_RETENTION_RULES, ...EXTENDED_DLP_RETENTION_RULES]
    : EPHEMERAL_DLP_RETENTION_RULES;

  for (const rule of rules) {
    if (PROTECTED_DLP_PREFIXES.has(rule.prefix)) continue;
    const cutoffIso = new Date(nowMs - rule.retentionDays * 86400_000).toISOString();
    let filter = `or=(room_id.eq.${encodeURIComponent(rule.prefix)},room_id.like.${encodeURIComponent(
      `${rule.prefix}:*`
    )})&created_at=lt.${encodeURIComponent(cutoffIso)}`;
    if (rule.extraFilter) {
      filter += `&${rule.extraFilter}`;
    }

    try {
      const delRes = await supabaseRequest(env, `ktn_dlp_alerts?select=id&${filter}`, {
        method: 'DELETE',
        prefer: 'return=representation',
      });
      if (!delRes || !delRes.ok) {
        summary.errors.push(`${rule.prefix}:${delRes?.status || 'ERR'}`);
        summary.prunedByPrefix[rule.prefix] = 0;
      } else {
        summary.prunedByPrefix[rule.prefix] = Array.isArray(delRes.data) ? delRes.data.length : 0;
      }
    } catch (err) {
      summary.errors.push(`${rule.prefix}:${err?.message || 'EXCEPTION'}`);
      summary.prunedByPrefix[rule.prefix] = 0;
    }
  }

  return summary;
}
