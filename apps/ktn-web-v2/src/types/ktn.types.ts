export type UserRole = 'student' | 'teacher' | 'admin' | 'advisor' | 'writer';
export type AdminTier = 'senior' | 'ops';
export type StudentCase = 'both' | 'online_only' | 'sll_only' | 'unassigned';
export type CourseDurationUnit = 'd' | 'w' | 'm' | 'unlimited';
export type CourseDurationPreset =
  | '1w'
  | '2w'
  | '1m'
  | '2m'
  | '3m'
  | 'unlimited'
  | `${number}${'d' | 'w' | 'm'}`
  | string;
export type CourseDurationMode = 'set_from_now' | 'extend_from_current';

export interface OnlineCourseEntitlement {
  id: string;
  _id?: string;
  code?: string;
  title: string;
  shortTitle?: string;
  userPermissionId?: string | null;
  limitTime?: string | null;
  expiresAt?: string | null;
  durationPreset?: CourseDurationPreset;
  isExpired?: boolean;
  syncStatus?: string;
  updatedAt?: string | null;
}

export interface KtnUserSession {
  id: string;
  userId?: string;
  studentId?: string;
  code?: string;
  email: string;
  name: string;
  phone?: string;
  parentName?: string;
  role: UserRole;
  roles: UserRole[];
  adminTier?: AdminTier;
  advisorRole?: 'advisor' | 'manager';
  displayAuthorName?: string;
  authorTitle?: string;
  classCode: string | null;
  enrolledClasses?: string[];
  assignedClasses?: string[];
  assignedCourses?: string[];
  hasLiveClass: boolean;
  hasOnlineCourses: boolean;
  onlineCourses: OnlineCourseEntitlement[];
  studentCase?: StudentCase | string;
  token?: string;
  serverNow?: string;
}

export interface KtnCourse {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  badge: string;
  ageGroup?: string;
  description?: string;
  lessonsCount: number;
  price: number;
  oldPrice: number;
  monthlyPrice?: number | null;
  combo3MonthsPrice?: number | null;
  isCustomPrice?: boolean;
  sortOrder?: number;
  thumb?: string | null;
  demoVideoUrl?: string | null;
  demoDurationSeconds?: number;
  lessonSample?: string;
  isBundle?: boolean;
  bundleCourseIds?: string[];
}

export interface KtnAudioTrack {
  id?: string;
  name: string;
  url: string;
  category?: 'mp3_sgk' | 'mp3_sbt' | string;
  filename?: string;
  size?: number;
  mimeType?: string;
  httpStatus?: number;
}

export interface KtnLearningMaterial {
  id: string;
  title: string;
  type?: 'sgk_pdf' | 'sbt_pdf' | 'voviet_pdf' | 'vocab_pdf' | 'reference_pdf' | 'lesson_pdf' | 'lesson_doc' | 'teacher_attachment' | string;
  category?: string;
  url: string;
  baseUrl?: string;
  fileUrl?: string;
  objectKey?: string;
  page?: number | null;
  bookPage?: number | null;
  size?: number | null;
  mime?: string;
  mimeType?: string;
  actionLabel?: string;
  canView?: boolean;
  canDownload?: boolean;
  httpStatus?: number;
}

export interface KtnHomeworkStructuredTask {
  order: number;
  skill: 'listening' | 'reading' | 'writing' | 'mock_exam' | string;
  label: string;
  audioFileHint?: string | null;
  audioMatchKey?: string | null;
  pages: string;
  startPage?: number;
  endPage?: number;
  pdfStartPage?: number;
  pdfEndPage?: number;
  exerciseRange?: string;
  howTo?: string;
}

export interface KtnHomeworkStudyGuide {
  steps: string[];
  tips: string[];
  submissionGuide?: string;
}

export interface KtnHomeworkMockExam {
  title: string;
  startPage: string;
  pdfStartPage?: number;
  pdfEndPage?: number;
  audioFileHint: string;
  note?: string;
}

export interface KtnHomeworkAssignment {
  assigned: boolean;
  mandatory?: boolean;
  title?: string;
  instructions?: string;
  relatedPages?: string | null;
  sbtStartPage?: number;
  sbtEndPage?: number;
  sbtPdfOffset?: number;
  sbtPdfStartPage?: number;
  sbtPdfEndPage?: number;
  allowedTypes?: string[];
  maxFiles?: number;
  deadline?: string | null;
  completionCriteria?: string | null;
  sampleAttachmentUrl?: string | null;
  structuredTasks?: KtnHomeworkStructuredTask[];
  studyGuide?: KtnHomeworkStudyGuide | null;
  mockExam?: KtnHomeworkMockExam | null;
  updatedBy?: string;
  updatedAt?: string;
}

export type KtnDrmPolicy =
  | 'drmDisabled'
  | 'drmPilot'
  | 'drmRequired'
  | 'drmFallbackAllowed';

export type KtnDrmSystem = 'widevine' | 'playready' | 'fairplay';

export interface KtnDrmProviderStatus {
  configured: boolean;
  status: 'READY' | 'BLOCKED' | string;
  reason?: string | null;
}

export interface KtnDrmPlaybackInfo {
  ok: boolean;
  unitId: string;
  courseId: string;
  videoId?: string | null;
  policy: KtnDrmPolicy;
  drmActiveForUser: boolean;
  drmToken?: string | null;
  expiresInSeconds?: number;
  licenseStatus: 'READY' | 'BLOCKED_MISSING_CREDENTIALS' | 'DISABLED' | string;
  blockedReason?: string | null;
  licenseProviders: {
    widevine: KtnDrmProviderStatus;
    playready: KtnDrmProviderStatus;
    fairplay: KtnDrmProviderStatus;
  };
  licenseEndpoints: {
    widevine: string;
    playready: string;
    fairplay: string;
  };
  fairplayCertificateUrl: string;
  manifests: {
    packaged: boolean;
    encryptionScheme?: 'cbcs' | 'cenc' | string | null;
    keyId?: string | null;
    dashUrl?: string | null;
    hlsFairPlayUrl?: string | null;
  };
  fallbackAllowed: boolean;
  fallbackStreamUrl?: string | null;
  captureProtectionGuaranteed: boolean;
  captureProtectionWarning?: string | null;
  serverNow?: string;
}

export interface KtnDrmPolicyConfigResponse {
  ok: boolean;
  courseId: string;
  policy?: KtnDrmPolicy;
  isPilotEmail?: boolean;
  config?: {
    courseId: string;
    policy: KtnDrmPolicy;
    pilotEmails: string[];
    pilotUnitIds: string[];
    pilotVideoIds: string[];
    packagedAssetKeys: string[];
    updatedAt?: string | null;
    updatedBy?: string | null;
  };
  licenseProviders?: {
    widevine: KtnDrmProviderStatus;
    playready: KtnDrmProviderStatus;
    fairplay: KtnDrmProviderStatus;
  };
}

export interface KtnLessonVideoPart {
  unitId: string;
  partNumber?: string | number | null;
  rawTitle?: string;
  title: string;
  videoId?: string;
  duration?: string;
  durationSec?: number;
  url?: string | null;
  streamUrl?: string | null;
  posterUrl?: string;
  drmEnabled?: boolean;
  drmPolicy?: KtnDrmPolicy;
  drmPlaybackUrl?: string | null;
  drmFallbackAllowed?: boolean;
  drmCaptureProtectionGuaranteed?: boolean;
}

export interface KtnLessonUnit {
  _id: string;
  id?: string;
  unitId?: string;
  videoUnitId?: string;
  chapterId?: string;
  num: number;
  lessonNumber?: number | null;
  partNumber?: string | number | null;
  partLabel?: string | null;
  unitType?: 'lesson' | 'workbook' | string;
  rawTitle?: string;
  course: string;
  title: string;
  titleZh?: string;
  titleVi?: string;
  grammar?: string;
  duration?: string;
  durationSec?: number;
  sgkPage?: number | null;
  sbtPage?: number | null;
  voVietPage?: number | null;
  type: string;
  video: string;
  videoId?: string;
  streamUrl?: string | null;
  posterUrl?: string;
  drmEnabled?: boolean;
  drmPolicy?: KtnDrmPolicy;
  drmPlaybackUrl?: string | null;
  drmFallbackAllowed?: boolean;
  drmCaptureProtectionGuaranteed?: boolean;
  audioTracks?: KtnAudioTrack[];
  materials?: KtnLearningMaterial[];
  homeworkAssignment?: KtnHomeworkAssignment | null;
  parts?: KtnLessonVideoPart[];
  resourceIds?: string[];
  confidence?: 'HIGH' | 'NEEDS_REVIEW' | string;
  verified?: boolean;
  workbookTitle?: string | null;
}

export interface ClassScheduleException {
  date: string;
  originalStartTime?: string;
  type: 'rescheduled' | 'postponed' | 'holiday' | 'cancelled';
  status?: 'rescheduled' | 'postponed' | 'holiday' | 'cancelled';
  newDate?: string;
  makeupDate?: string;
  makeupTime?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface CustomClassSession {
  date: string;
  startTime: string;
  endTime: string;
  title?: string;
  meetingUrl?: string;
}

export interface UpcomingClassSession {
  classCode: string;
  sessionDate: string;
  date?: string;
  originalDate?: string;
  dayOfWeek: number;
  dayLabel: string;
  dayShortLabel?: string;
  startTime: string;
  endTime: string;
  startEpochMs: number;
  endEpochMs: number;
  timezone: string;
  status: 'scheduled' | 'rescheduled' | 'postponed' | 'holiday' | 'cancelled';
  isCancelled?: boolean;
  isMakeup?: boolean;
  note?: string;
  title?: string;
  meetingUrl?: string;
  meetingUrlSource?: 'session' | 'class_default' | 'none';
}

export interface ClassScheduleConfig {
  classCode: string;
  daysOfWeek: number[];
  dayOfWeek?: string;
  startTime: string;
  endTime: string;
  scheduleSlots?:
    | Record<string, { startTime: string; endTime: string }>
    | Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
  timezone: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  mode: 'weekly' | 'custom_sessions';
  scheduleMode?: 'weekly' | 'custom_sessions';
  customSessions: CustomClassSession[];
  exceptions: ClassScheduleException[];
  meetingUrl?: string;
  sessionMeetingUrls?: Record<string, string>;
  lastMeetingUrl?: string;
  lastMeetingUrlAt?: string;
  webStartDate?: string | null;
  webStartSessionNum?: number | null;
  webStartUpdatedBy?: string | null;
  webStartUpdatedByName?: string | null;
  webStartUpdatedAt?: string | null;
  teacherWeeklyLocked?: boolean;
  teacherWeeklyLockedAt?: string | null;
  teacherWeeklyLockedBy?: string | null;
  teacherWeeklyLockedByName?: string | null;
  status: 'confirmed' | 'unconfirmed' | 'paused';
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface KtnClassItem {
  id: string;
  name: string;
  teacher_code: string;
  teacher_email?: string;
  teacher_name: string;
  schedule: string;
  total_lessons: number | null;
  current_lesson: number;
  active: boolean;
  studentCount?: number;
  student_count?: number;
  scheduleStatus?: 'confirmed' | 'legacy_unconfirmed' | 'unconfirmed' | 'paused';
  officialScheduleText?: string;
  legacyScheduleText?: string;
  scheduleConfig?: ClassScheduleConfig | null;
  upcomingSessions?: UpcomingClassSession[];
  nextSession?: UpcomingClassSession | null;
  suggestedFromLegacyText?: {
    daysOfWeek?: number[];
    startTime?: string;
    endTime?: string;
    legacyText?: string;
  } | null;
  lifecycleStatus?: 'active' | 'closed' | 'deleted';
  closedAt?: string;
  closedDate?: string;
  closedByEmail?: string;
  closedByName?: string;
  requestedByEmail?: string;
  requestedByName?: string;
  closeReason?: string;
  previousTeacherName?: string;
  previousTeacherEmail?: string;
  previousTeacherCode?: string;
  closedStudentCount?: number;
  isSubstituteOnly?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface KtnClassCloseRequest {
  id: string;
  classCode: string;
  className: string;
  teacherEmail: string;
  teacherCode?: string;
  teacherName: string;
  currentLesson: number;
  totalLessons: number | null;
  studentCount: number;
  requestType?: 'close' | 'advance_level';
  suggestedNextCode?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAt: string;
  updatedAt?: string;
  reviewedByEmail?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface KtnExerciseAttachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface KtnSessionExercise {
  id: string;
  num: number;
  title: string;
  prompt: string;
  instruction?: string;
  type: 'audio' | 'photo' | 'video' | string;
  submissionType?: 'mixed' | 'file' | 'audio' | 'text' | string;
  dueDate?: string;
  deadline?: string;
  status?: 'draft' | 'published';
  attachments?: KtnExerciseAttachment[];
}

export interface KtnClassSession {
  id?: string;
  classCode: string;
  session_num: number;
  sessionNum: number;
  session_title: string;
  title: string;
  session_date?: string | null;
  sessionDate?: string | null;
  slot_start_time?: string | null;
  slotStartTime?: string | null;
  status?: 'scheduled' | 'taught' | 'postponed';
  postpone_reason?: string;
  postponeReason?: string;
  makeup_date?: string;
  makeupDate?: string;
  makeup_time?: string;
  makeupTime?: string;
  taught_at?: string | null;
  taughtAt?: string | null;
  taught_by_email?: string | null;
  taughtByEmail?: string | null;
  teacher_code?: string | null;
  teacherCode?: string | null;
  recording_url?: string;
  recordingUrl?: string;
  proof_image_url?: string;
  proofImageUrl?: string;
  summary?: string | null;
  exercises: KtnSessionExercise[];
  assignments?: KtnSessionExercise[];
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export type HomeworkStatus = 'pending' | 'graded' | 'revision_requested';

export interface HomeworkAttachment {
  title: string;
  fileUrl: string;
  cdnUrl?: string;
  mediaType: string;
  size?: number;
}

export interface KtnHomework {
  id: string;
  student_code?: string;
  student_email: string;
  student_name: string;
  class_code?: string | null;
  course_id: string;
  lesson_num: number;
  lesson_title: string;
  file_url: string;
  file_type: string;
  attachments: HomeworkAttachment[];
  workbook_answers?: Record<string, unknown>;
  student_note?: string;
  status: HomeworkStatus;
  score?: number | null;
  teacher_feedback?: string | null;
  teacher_audio_url?: string | null;
  graded_by?: string | null;
  graded_at?: string | null;
  submitted_at: string;
  updated_at?: string;
}

export type NotificationType =
  | 'class_created'
  | 'class_joined'
  | 'class_teacher_changed'
  | 'homework_graded'
  | 'homework_submitted'
  | 'homework_assigned'
  | 'homework_reminder'
  | 'attendance_alert'
  | 'chat_message'
  | 'chat_group_message'
  | 'chat_private_message'
  | 'chat_course_message'
  | 'class_reminder'
  | 'class_schedule_reminder'
  | 'class_removed'
  | 'class_closed'
  | 'class_close_requested'
  | 'class_close_rejected'
  | 'schedule_changed'
  | 'session_cancelled'
  | 'course_granted'
  | 'course_unlocked'
  | 'course_revoked'
  | 'class_announcement'
  | 'announcement_pinned'
  | 'order_pending'
  | 'order_approved'
  | 'forum_question'
  | 'forum_question_created'
  | 'forum_answer'
  | 'forum_answer_posted'
  | 'forum_answer_accepted'
  | 'course_request_pending'
  | 'course_request_reviewed'
  | 'teaching_completion_reminder';

export interface KtnNotification {
  id: string;
  eventId?: string;
  type: NotificationType;
  classCode?: string;
  roomId?: string;
  messageId?: string;
  homeworkId?: string;
  courseId?: string;
  unitId?: string;
  questionId?: string;
  lessonNum?: number;
  sessionNum?: number;
  sessionDate?: string;
  teacherName?: string;
  title: string;
  body: string;
  actionUrl: string;
  actionLabel?: string;
  priority?: 'high' | 'normal';
  coalescedCount?: number;
  createdAt: string;
  read: boolean;
}

export interface UserNotificationSettings {
  chat: boolean;
  homework: boolean;
  grades?: boolean;
  schedule: boolean;
  important: boolean;
  reminder10Min: boolean;
  forumPushMode?: 'immediate' | 'digest' | 'off';
  updatedAt?: string | null;
}

export type AccountStatus = 'ready_to_login' | 'pending_activation' | 'error' | 'active' | 'suspended' | 'archived' | 'deleted';
export type SyncStatus = 'synced' | 'pending_activation' | 'partial_failure' | 'sync_failed' | 'drift_detected';

export interface KtnStudentRecord {
  code: string;
  email: string;
  name: string;
  parent_name?: string;
  phone?: string;
  cognito_user_id?: string | null;
  izteach_student_id?: string | null;
  class_code: string | null;
  enrolledClasses?: string[];
  has_live_class: boolean;
  has_online_courses: boolean;
  online_courses: OnlineCourseEntitlement[];
  studentCase: StudentCase;
  accountStatus?: AccountStatus | string;
  syncStatus?: SyncStatus | string;
  account_status?: AccountStatus | string;
  sync_status?: SyncStatus | string;
  lifecycleStatus?: 'active' | 'suspended' | 'archived' | 'deleted' | string;
  lifecycleReason?: string | null;
  lifecycleUpdatedAt?: string | null;
  lifecycleUpdatedBy?: string | null;
  readyToLogin?: boolean;
  fullySynced?: boolean;
  last_sync_error?: string | null;
  internal_note?: string | null;
  lead_source?: string | null;
  zalo_user_id?: string | null;
  consultation_id?: string | null;
  assigned_advisor?: string | null;
  updated_at?: string;
}

export interface KtnStudentSearchResult {
  ok: boolean;
  items: KtnStudentRecord[];
  students: KtnStudentRecord[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextCursor: string | null;
  query: string;
  queryMs: number;
}

export interface KtnProvisionStudentResponse {
  ok: boolean;
  operationId: string;
  idempotentReplay?: boolean;
  syncStatus: string;
  accountStatus: string;
  accountProvisioned: boolean;
  readyToLogin: boolean;
  fullySynced: boolean;
  accountCreated: boolean;
  existingAccount: boolean;
  credentialMode: string;
  initialPassword?: string | null;
  student: KtnStudentRecord;
  message: string;
}

export interface KtnTeacherContributionEvent {
  event_id: string;
  teacher_id: string;
  teacher_email: string;
  teacher_name?: string;
  question_id?: string | null;
  answer_id?: string | null;
  event_type:
    | 'answer_created'
    | 'fast_response'
    | 'helpful_vote'
    | 'accepted_answer'
    | 'video_attached'
    | 'audio_attached'
    | 'long_pending_resolved'
    | 'answer_hidden_revoke'
    | 'period_bonus'
    | 'admin_adjust'
    | 'admin_revoke'
    | string;
  points_delta: number;
  month_key?: string;
  revoked_event_id?: string | null;
  reason?: string;
  verified_at?: string | null;
  created_by_email?: string | null;
  created_at: string;
}

export interface KtnTeacherPerformanceStats {
  scheduledSessionsCount: number;
  confirmedTaughtSessionsCount: number;
  cancelledOrSubstituteSessionsCount: number;
  unverifiedTeachingLog: boolean;
  submissionsReviewedCount: number;
  pendingGradingCount: number;
  avgGradingHours: number | null;
  forumAnswersCount: number;
  acceptedAnswersCount: number;
  videoAnswersCount: number;
  totalContributionPoints: number;
}

export interface KtnTeacherRecord {
  code: string;
  name: string;
  email: string;
  phone?: string;
  specialty?: string;
  specialization?: string;
  bio?: string;
  notes?: string;
  status?: 'active' | 'locked' | 'inactive' | string;
  assigned_classes: string[];
  assigned_courses?: string[];
  active: boolean;
  cognito_user_id?: string | null;
  provisioningStatus?: string;
  readyToLogin?: boolean;
  syncStatus?: string;
  managedStudentsCount?: number;
  scheduledSessionsCount?: number;
  recordedClassSessionsCount?: number;
  activitySessionsCount?: number;
  confirmedSessionsCount?: number;
  attendanceConfirmedSessionsCount?: number;
  confirmedTaughtSessionsCount?: number;
  teachingVerificationStatus?: 'verified' | 'unverified';
  teachingVerificationLabel?: string;
  gradedHomeworksCount?: number;
  pendingHomeworksCount?: number;
  avgGradingTurnaroundHours?: number | null;
  forumAnswersCount?: number;
  acceptedAnswersCount?: number;
  forumAcceptedAnswersCount?: number;
  helpfulVotesCount?: number;
  videoGuidesCount?: number;
  forumVideoAnswersCount?: number;
  monthlyContributionPoints?: number;
  totalContributionPoints?: number;
  recentContributionEvents?: KtnTeacherContributionEvent[];
  courseRequestsCount?: number;
  pendingCourseRequestsCount?: number;
  stats?: KtnTeacherPerformanceStats;
}

export interface KtnTeacherSearchResult {
  ok: boolean;
  items: KtnTeacherRecord[];
  totalCount: number;
  hasMore: boolean;
  limit: number;
  offset: number;
}

export type KtnTeachingAssignmentType = 'substitute' | 'trial' | 'native_teacher' | 'assistant';
export type KtnTeachingAssignmentStatus =
  | 'pending_assign'
  | 'assigned'
  | 'pending_approval'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export interface KtnTeacherColleague {
  code: string;
  name: string;
  email: string;
}

export interface KtnTeachingAssignment {
  id: string;
  assignmentType: KtnTeachingAssignmentType;
  status: KtnTeachingAssignmentStatus;
  classCode: string;
  className: string;
  sessionNum: number | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  originalTeacherCode?: string;
  originalTeacherEmail: string;
  originalTeacherName: string;
  assignedTeacherCode?: string;
  assignedTeacherEmail: string;
  assignedTeacherName: string;
  replacesPrimaryCredit?: boolean;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string | null;
  rejectionReason?: string;
  requestReason: string;
  requestedByEmail: string;
  requestedAt: string | null;
  assignedByEmail: string;
  assignedAt: string | null;
  meetingUrl: string;
  proofImageUrl: string;
  recordingUrl: string;
  completedAt: string | null;
  trialStudentName: string;
  trialLevelNote: string;
  notes: string;
  updatedAt: string | null;
}

export interface KtnPendingCompletionSession {
  classCode: string;
  className: string;
  sessionNum: number | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  endEpochMs: number;
  teacherEmail: string;
  teacherName: string;
  status: 'uncompleted_excluded';
  hoursOverdue: number;
  isMakeup?: boolean;
  hasWebStartAnchor?: boolean;
  webStartDate?: string | null;
  assignmentId?: string;
  assignmentType?: KtnTeachingAssignmentType;
  originalTeacherName?: string;
  trialStudentName?: string;
}

export interface KtnPendingCompletionsResponse {
  ok: boolean;
  teacherEmail: string;
  asOfDate: string;
  month: string;
  isNearMonthEnd: boolean;
  cutoffNotice: string | null;
  pendingCount: number;
  items: KtnPendingCompletionSession[];
}

export interface KtnTeacherClassAttendanceBreakdown {
  classCode: string;
  className: string;
  taughtCount: number;
  uncompletedCount: number;
  postponedCount: number;
}

export interface KtnTeacherMonthlyAttendanceRow {
  teacherCode: string;
  teacherEmail: string;
  teacherName: string;
  assignedClasses: string[];
  scheduledTotalCount: number;
  scheduledPastCount: number;
  upcomingScheduledCount: number;
  scheduledTaughtCount?: number;
  substituteTaughtCount?: number;
  trialTaughtCount?: number;
  mainTaughtCount?: number;
  nativeTaughtCount?: number;
  assistantTaughtCount?: number;
  pendingApprovalCount?: number;
  completedCountedCount: number;
  uncompletedExcludedCount: number;
  postponedExcludedCount: number;
  extraTaughtCount: number;
  classBreakdown?: KtnTeacherClassAttendanceBreakdown[];
  reconciliationStatus: 'incomplete' | 'complete';
  reconciliationLabel: string;
  lastConfirmedAt: string | null;
}

export interface KtnTeacherSessionAuditItem {
  id: string;
  classCode: string;
  className: string;
  teacherCode: string;
  teacherEmail: string;
  teacherName: string;
  sessionNum: number | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  sessionType: 'scheduled' | 'makeup' | 'extra' | 'substitute' | 'trial' | 'native_teacher' | 'assistant';
  sessionStatus:
    | 'taught'
    | 'pending_approval'
    | 'rejected'
    | 'uncompleted_excluded'
    | 'postponed_cancelled'
    | 'upcoming_scheduled';
  isCountedForPayroll: boolean;
  countedValue: 0 | 1;
  exclusionReason: string;
  taughtAt: string | null;
  taughtByEmail: string;
  updatedBy: string;
  notes: string;
  studentAttendanceCount?: number;
  proofImageUrl?: string;
  recordingUrl?: string;
  assignmentId?: string;
  originalTeacherEmail?: string;
  originalTeacherName?: string;
  trialStudentName?: string;
  replacesPrimaryCredit?: boolean;
  sameDayShiftCount?: number;
  sameDayDuplicateProof?: boolean;
  reviewedByName?: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface KtnSessionAuditLogEntry {
  id: string;
  action: string;
  classCode: string;
  sessionNum?: number | null;
  oldSessionNum?: number | null;
  sessionDate?: string;
  oldSessionDate?: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  teacherEmail?: string;
  detail: string;
  createdAt: string;
}

export interface KtnCrossMonthSessionAnomaly {
  id: string;
  classCode: string;
  className: string;
  sessionNum: number;
  sessionDate: string;
  taughtVnDate: string;
  taughtAt: string | null;
  teacherCode: string;
  teacherEmail: string;
  teacherName: string;
  proofImageUrl?: string;
  recordingUrl?: string;
  notes?: string;
}

export interface KtnMonthlyAttendanceSummaryResponse {
  ok: boolean;
  month: string;
  fromDate?: string;
  toDate?: string;
  generatedAt: string;
  kpi: {
    totalTeachers: number;
    totalScheduledPastSessions: number;
    totalCountedSessions: number;
    totalMainTaught?: number;
    totalNativeTaught?: number;
    totalAssistantTaught?: number;
    totalPendingApprovals?: number;
    totalUncompletedExcluded: number;
    totalPostponedExcluded: number;
    teachersWithMissingConfirmations: number;
  };
  items: KtnTeacherMonthlyAttendanceRow[];
  sessionDetails: KtnTeacherSessionAuditItem[];
  pendingApprovals?: KtnTeacherSessionAuditItem[];
  auditLogs?: KtnSessionAuditLogEntry[];
  crossMonthAnomalies?: KtnCrossMonthSessionAnomaly[];
}

export type KtnStudentProfile = Partial<KtnStudentRecord> & {
  email: string;
  name: string;
  code?: string;
  class_code?: string | null;
};

export interface KtnForumAttachment {
  id?: string;
  name: string;
  url: string;
  type: 'image' | 'audio' | 'video' | 'pdf' | 'file' | string;
  kind?: 'image' | 'audio' | 'video' | 'pdf' | 'file' | string;
  size?: number;
}

export interface KtnForumAnswer {
  id: string;
  question_id: string;
  author_email?: string;
  author_name: string;
  author_role: 'teacher' | 'admin' | 'student' | string;
  teacher_id?: string | null;
  teacher_email?: string | null;
  teacher_name?: string;
  teacher_title?: string;
  content: string;
  attachments?: KtnForumAttachment[];
  video_url?: string | null;
  video_duration_seconds?: number | null;
  video_file_size?: number | null;
  video_verified?: boolean;
  audio_url?: string | null;
  audio_verified?: boolean;
  response_business_minutes?: number | null;
  homework_score?: number | null;
  homework_status?: string | null;
  is_accepted: boolean;
  helpful_count: number;
  viewerHasVotedHelpful?: boolean;
  status?: 'visible' | 'hidden' | string;
  created_at: string;
  updated_at?: string;
}

export interface KtnForumQuestion {
  id: string;
  course_id: string;
  course_title?: string;
  unit_id: string;
  lesson_number?: number;
  lesson_num?: number;
  lesson_title_snapshot: string;
  student_id: string;
  student_email?: string;
  student_name: string;
  class_code?: string | null;
  title: string;
  content: string;
  video_timestamp_seconds?: number | null;
  video_timestamp_label?: string | null;
  attachments?: KtnForumAttachment[];
  status: 'open' | 'claimed' | 'answered' | 'resolved' | 'hidden';
  claimed_by_email?: string | null;
  claimed_by_name?: string | null;
  claimed_by_teacher_id?: string | null;
  claimed_by_teacher_name?: string | null;
  claimed_at?: string | null;
  claim_expires_at?: string | null;
  claimRemainingMinutes?: number | null;
  slaStatus?: 'normal' | 'warn_2h' | 'overdue_12h' | string;
  businessWaitMinutes?: number;
  vnBusinessHoursActive?: boolean;
  accepted_answer_id?: string | null;
  answers_count?: number;
  answer_count?: number;
  answersCount?: number;
  answers?: KtnForumAnswer[];
  isFollowing?: boolean;
  followCount?: number;
  isOwnQuestion?: boolean;
  entry_type?: 'qa' | 'homework_submission' | string;
  homework_id?: string | null;
  homework_score?: number | null;
  homework_status?: 'pending' | 'graded' | 'revision_requested' | string | null;
  homework_graded_by_name?: string | null;
  homework_graded_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface KtnForumTeacherBadge {
  id: string;
  label: string;
  tone: 'gold' | 'silver' | 'bronze' | 'sky' | 'crimson' | 'amber' | 'emerald' | 'purple' | string;
}

export interface KtnForumPeriodLock {
  monthKey: string;
  status: 'open' | 'locked';
  locked: boolean;
  lockedAt?: string | null;
  lockedByEmail?: string | null;
  lockedByName?: string | null;
  lockNote?: string;
  unlockedAt?: string | null;
  unlockedByEmail?: string | null;
  unlockReason?: string;
}

export interface KtnForumSlaOverview {
  totalVisibleQuestions: number;
  openUnclaimedCount: number;
  claimedInProgressCount: number;
  warn2hCount: number;
  overdue12hCount: number;
  answeredCount: number;
  resolvedCount: number;
  avgResponseMinutes: number | null;
}

export interface KtnForumCompetitionEventDetail {
  eventId: string;
  teacherId: string;
  teacherEmail: string;
  teacherName: string;
  questionId?: string | null;
  answerId?: string | null;
  eventType: string;
  eventTypeLabel: string;
  pointsDelta: number;
  reason: string;
  monthKey: string;
  createdAt: string;
}

export interface KtnForumPointsConfig {
  FIRST_ANSWER_POINTS?: number;
  FOLLOWUP_ANSWER_POINTS?: number;
  FAST_RESPONSE_POINTS?: number;
  VIDEO_ATTACHED_POINTS?: number;
  AUDIO_ATTACHED_POINTS?: number;
  ACCEPTED_ANSWER_POINTS?: number;
  HELPFUL_VOTE_POINTS?: number;
  LONG_PENDING_RESOLVED_POINTS?: number;
  DAILY_DIRECT_POINTS_CAP?: number;
  MAX_SCORED_HELPFUL_PER_ANSWER?: number;
  CLAIM_TTL_MINUTES?: number;
  MIN_ANSWER_LENGTH?: number;
  FAST_RESPONSE_MAX_BUSINESS_MINUTES?: number;
  LONG_PENDING_HOURS?: number;
  [key: string]: number | undefined;
}

export interface KtnForumLeaderboardEntry {
  rank?: number;
  teacherId: string;
  teacherCode?: string;
  teacherEmail: string;
  teacherName: string;
  title: string;
  avatar?: string | null;
  active: boolean;
  totalPoints: number;
  monthlyPoints: number;
  periodPoints?: number;
  todayDirectPointsUsed?: number;
  dailyDirectPointsCap?: number;
  answersCount: number;
  firstAnswersCount?: number;
  fastResponsesCount?: number;
  acceptedAnswersCount: number;
  helpfulVotesCount: number;
  videoGuidesCount: number;
  audioGuidesCount?: number;
  longPendingResolvedCount: number;
  revokedPoints?: number;
  adminAdjustPoints?: number;
  avgResponseMinutes?: number | null;
  badges?: KtnForumTeacherBadge[];
  recentEvents: KtnTeacherContributionEvent[];
}

export interface KtnForumLeaderboardResponse {
  ok: boolean;
  periodType?: 'week' | 'month' | 'all' | string;
  month?: string;
  periodLabel?: string;
  week?: {
    weekKey: string;
    startDate: string;
    endDate: string;
    label: string;
  };
  periodLock?: KtnForumPeriodLock;
  openQuestionsCount?: number;
  totalQuestionsCount?: number;
  slaOverview?: KtnForumSlaOverview;
  pointsConfig?: KtnForumPointsConfig;
  leaderboard: KtnForumLeaderboardEntry[];
  eventDetails?: KtnForumCompetitionEventDetail[];
}

export interface KtnCourseGrantRequest {
  id: string;
  teacher_id: string;
  teacher_email: string;
  teacher_name: string;
  student_id: string;
  student_email: string;
  student_name: string;
  class_code: string;
  course_id: string;
  course_title: string;
  requested_course_id?: string;
  requested_course_title?: string;
  requested_course_ids?: string[];
  requested_course_titles?: string[];
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewed_by_email?: string | null;
  reviewed_at?: string | null;
  review_note?: string;
  entitlement_result?: Record<string, unknown> | null;
  created_at: string;
  updated_at?: string;
}

export interface KtnVietQrPaymentInfo {
  bankId: string;
  bankName: string;
  accountNo?: string;
  accountNumber?: string;
  accountName: string;
  amount: number;
  transferContent: string;
  qrUrl: string;
}

export type OrderContactStatus =
  | 'not_called'
  | 'called'
  | 'no_answer'
  | 'callback'
  | 'callback_scheduled';
export type OrderPaymentDetailedStatus =
  | 'unpaid'
  | 'customer_reported'
  | 'checking_tx'
  | 'verifying_tx'
  | 'verified_paid'
  | 'refunded'
  | 'mismatch'
  | 'amount_mismatch';
export type OrderAccountDetailedStatus =
  | 'no_account'
  | 'existing_account'
  | 'pending_account_creation'
  | 'pending_creation'
  | 'activated'
  | 'sync_error'
  | 'awaiting_password_or_handoff'
  | 'credentials_handed_off';
export type StudentOrderTrackerStage =
  | 'received'
  | 'contacted'
  | 'awaiting_payment'
  | 'awaiting_payment_verification'
  | 'payment_verified'
  | 'activating'
  | 'unlocked'
  | 'needs_support';

export interface KtnOrder {
  order_id: string;
  student_name: string;
  parent_name?: string;
  student_email: string;
  raw_student_email?: string;
  has_valid_email?: boolean;
  phone: string;
  parent_phone?: string;
  zalo_url?: string | null;
  course_id: string;
  course_name: string;
  amount: number;
  server_course_price?: number;
  course_valid?: boolean;
  amount_valid?: boolean;
  payment_method: string;
  payment_status: 'pending_verification' | 'paid' | 'refunded' | 'cancelled';
  approval_status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  note?: string;
  customer_note?: string;
  contact_status?: OrderContactStatus;
  contact_note?: string;
  consultation_note?: string;
  contact_updated_at?: string | null;
  contact_updated_by?: string | null;
  payment_detailed_status?: OrderPaymentDetailedStatus;
  payment_verified_by?: string | null;
  payment_verified_at?: string | null;
  payment_tx_ref?: string;
  payment_received_amount?: number | null;
  payment_proof_auto?: boolean;
  source?:
    | 'website'
    | 'authenticated_student'
    | 'zalo_oa'
    | 'web_chat'
    | 'messenger'
    | 'consultation'
    | string;
  source_label?: string;
  assigned_advisor?: string | null;
  owner_email?: string | null;
  consultation_id?: string | null;
  zalo_user_id?: string | null;
  can_activate?: boolean;
  activation_block_reasons?: string[];
  account_detailed_status?: OrderAccountDetailedStatus;
  account_created?: boolean | null;
  credential_handed_off?: boolean;
  credential_handed_off_at?: string | null;
  credential_handed_off_by?: string | null;
  existing_student_code?: string | null;
  existing_student_email?: string | null;
  existing_student?: {
    code?: string;
    email?: string;
    name?: string;
    class_code?: string | null;
    online_courses_count?: number;
  } | null;
  student_tracker_stage?: StudentOrderTrackerStage;
  student_tracker_label?: string;
  provisioning_status?: string;
  provisioningStatus?: string;
  duration_preset?: CourseDurationPreset;
  durationPreset?: CourseDurationPreset;
  duration_mode?: CourseDurationMode;
  durationMode?: CourseDurationMode;
  limit_time?: string | null;
  limitTime?: string | null;
  expires_at?: string | null;
  expiresAt?: string | null;
  assigned_user_id?: string | null;
  assigned_student_id?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  created_at: string;
  updated_at?: string;
  paymentInfo?: KtnVietQrPaymentInfo | null;
  payment_info?: KtnVietQrPaymentInfo | null;
}

export interface KtnSyncDriftItem {
  id: string;
  driftCode: string;
  severity: 'error' | 'warning';
  entityType: 'student' | 'order' | 'homework' | 'class' | string;
  entityKey: string;
  title: string;
  detail: string;
  studentName?: string;
  studentEmail?: string;
  reason?: string;
  retryAction?: {
    type:
      | 'student_sync'
      | 'student_provision'
      | 'teacher_provision'
      | 'order_approve'
      | 'homework_sync'
      | 'course_duration'
      | 'bulk_sync';
    email?: string;
    orderId?: string;
    homeworkId?: string;
    courseId?: string;
    preset?: CourseDurationPreset;
    mode?: CourseDurationMode;
  };
}

export interface KtnSyncStatusResponse {
  ok: boolean;
  checkedAt: string;
  summary: {
    totalStudents: number;
    healthyCount: number;
    needsResyncCount: number;
    manualReviewCount: number;
    driftTotal: number;
    totalDriftItems?: number;
  };
  driftItems: KtnSyncDriftItem[];
}

export interface KtnAttendanceRecord {
  id: string;
  class_code: string;
  session_num: number;
  student_email: string;
  student_name: string;
  status: 'present' | 'absent_excused' | 'absent_unexcused' | 'late' | 'excused' | 'absent';
  note?: string;
  recorded_by?: string;
  session_date?: string;
  updated_at?: string;
}

export interface KtnAttendanceResponse {
  ok: boolean;
  classCode: string;
  sessionNum: number | null;
  records: KtnAttendanceRecord[];
  attendance?: KtnAttendanceRecord[];
  summary: {
    total: number;
    present: number;
    late: number;
    absent?: number;
    excused?: number;
    absentExcused: number;
    absentUnexcused: number;
  };
}

export type ConsultationChannel = 'web' | 'messenger' | 'zalo_oa';
export type ConsultationStatus = 'bot' | 'waiting' | 'open' | 'closed';
export type ConsultationOutcome = 'registered' | 'declined' | 'no_response' | 'other';
export type ConsultationSender =
  | 'customer'
  | 'bot'
  | 'advisor'
  | 'manager'
  | 'external'
  | 'system'
  | 'note';
export type ConsultationDeliveryStatus = 'queued' | 'sending' | 'sent' | 'failed';
export type ConsultationFlagCategory = 'price' | 'promotion' | 'fit';
export type ConsultationFlagStatus = 'pending' | 'confirmed' | 'dismissed';
export type ConsultationAdvisorRole = 'advisor' | 'manager';
export type SepayReconciliationKind =
  | 'unmatched'
  | 'unknown_order'
  | 'account_mismatch'
  | 'mismatch'
  | 'duplicate'
  | 'needs_review'
  | 'accepted';
export type SepayReconciliationResolutionStatus = 'open' | 'resolved' | 'ignored';

export interface ConsultationActor {
  email: string;
  name: string;
  admin: boolean;
  role?: ConsultationAdvisorRole;
}

export interface ConsultationAdvisor {
  email: string;
  name: string;
  active: boolean;
  role?: ConsultationAdvisorRole;
  ktn_user_id?: string | null;
  has_custom_password?: boolean;
  updated_at?: string;
}

export interface ConsultationLeadMeta {
  target_learner?: string;
  age?: number | string;
  goal?: string;
  background?: string;
  timeslot?: string;
  ad_source?: string;
  menu_state?: string;
  flow_step?: string;
  recommended_course_id?: string;
  [key: string]: unknown;
}

export interface ConsultationQuickReply {
  id: string;
  label: string;
  payload?: string;
  action?: string;
}

export type ConsultationSupportCategory =
  | 'tuyen_sinh'
  | 'nghi_hoc'
  | 'hoc_bu'
  | 'bao_luu'
  | 'hoc_phi'
  | 'khieu_nai'
  | 'ky_thuat'
  | 'khac';

export type ConsultationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface ConsultationVerifiedClass {
  code: string;
  name: string;
  scheduleText?: string;
  scheduleConfig?: Record<string, unknown> | null;
  teacherName?: string;
  status?: string;
}

export interface ConsultationVerifiedOrder {
  orderId: string;
  courseName: string;
  amount: number;
  paymentStatus: string;
  approvalStatus: string;
  createdAt?: string | null;
}

export interface ConsultationVerifiedCustomer {
  name: string;
  studentCode: string | null;
  maskedPhone?: string;
  classes: ConsultationVerifiedClass[];
  onlineCourses: unknown[];
  recentOrders: ConsultationVerifiedOrder[];
}

export interface ConsultationActiveTicket {
  ticketCode: string;
  category: ConsultationSupportCategory;
  priority: ConsultationPriority;
  status: string;
  slaDueAt: string | null;
  createdAt?: string;
}

export interface ConsultationStaffAlertItem {
  consultationId: string;
  channel: ConsultationChannel;
  category: ConsultationSupportCategory;
  ticketCode: string | null;
  priority: ConsultationPriority;
  customerName: string | null;
  ownerEmail: string | null;
  status: ConsultationStatus;
  isOverdue: boolean;
  overdueMinutes: number;
  waitingMinutes: number;
  replyPending: boolean;
  slaDueAt: string | null;
  type: 'overdue' | 'waiting' | 'unread';
}

export interface ConsultationStaffAlertsResponse {
  ok: boolean;
  unreadCount: number;
  overdueCount: number;
  waitingCount: number;
  staleAnonymousCount?: number;
  alerts: ConsultationStaffAlertItem[];
}

export interface ConsultationInboxItem {
  id: string;
  channel: ConsultationChannel;
  external_id?: string | null;
  owner_email?: string | null;
  status: ConsultationStatus;
  outcome?: ConsultationOutcome | null;
  follow_up_at?: string | null;
  queued_at?: string | null;
  first_reply_at?: string | null;
  last_customer_at?: string | null;
  last_reply_at?: string | null;
  next_review_at?: string | null;
  created_at: string;
  updated_at: string;
  reply_pending: boolean;
  has_paid_pending: boolean;
  customer_name?: string | null;
  customer_phone?: string | null;
  zalo_user_id?: string | null;
  source_tag?: string | null;
  lead_meta?: ConsultationLeadMeta | null;
  student_code?: string | null;
  category?: ConsultationSupportCategory;
  ticket_code?: string | null;
  priority?: ConsultationPriority;
  sla_due_at?: string | null;
  resolved_at?: string | null;
  verified_phone?: string | null;
  verified_student_code?: string | null;
  verified_at?: string | null;
  ticket_meta?: Record<string, unknown> | null;
  is_overdue?: boolean;
  overdue_minutes?: number;
  waiting_minutes?: number;
  last_message_preview?: string;
  last_message_sender?: ConsultationSender | null;
}

export type ConsultationThread = Omit<
  ConsultationInboxItem,
  'reply_pending' | 'has_paid_pending'
> & {
  reply_pending?: boolean;
  has_paid_pending?: boolean;
};

export interface ConsultationMessage {
  id: string;
  consultation_id?: string;
  sender: ConsultationSender;
  actor_email?: string | null;
  body: string;
  external_id?: string | null;
  delivery?: ConsultationDeliveryStatus;
  delivery_note?: string | null;
  claimed_at?: string | null;
  created_at: string;
  ai_mode?: 'live' | 'simulated' | 'scripted' | string;
  bot_mode?: 'scripted' | 'ai' | 'simulated' | 'handoff' | string;
  menu_options?: ConsultationQuickReply[];
  quick_replies?: ConsultationQuickReply[];
}

export interface ConsultationEvent {
  id: number | string;
  consultation_id: string;
  actor_email?: string | null;
  kind: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface ConsultationFlag {
  message_id: string;
  consultation_id: string;
  category: ConsultationFlagCategory;
  reason: string;
  excerpt: string;
  status: ConsultationFlagStatus;
  reviewed_by?: string | null;
  review_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface ConsultationThreadOrderLink {
  order_id: string;
  owner_email?: string | null;
  payment_info?: KtnVietQrPaymentInfo | null;
  paymentInfo?: KtnVietQrPaymentInfo | null;
  ktn_orders?: {
    course_name: string;
    amount: number;
    payment_status: string;
    approval_status: string;
    ktn_consultation_payments?: Array<{
      transaction_id: string;
      amount: number;
      status: string;
      error?: string | null;
    }>;
  };
}

export interface ConsultationExample {
  question: string;
  answer: string;
  hints: string[];
}

export interface ConsultationBotFlowBranch {
  label: string;
  reply: string;
  course_id?: string;
}

export interface ConsultationBotFlow {
  welcome_message: string;
  root_buttons: {
    kids: string;
    giasu?: string;
    adult: string;
    support?: string;
    trial: string;
    handoff: string;
  };
  support_intro?: string;
  giasu_intro?: string;
  giasu_branches?: {
    cap1: ConsultationBotFlowBranch;
    cap2: ConsultationBotFlowBranch;
    cap3: ConsultationBotFlowBranch;
  };
  kids_intro: string;
  kids_branches: {
    age_4_6: ConsultationBotFlowBranch;
    age_7_11: ConsultationBotFlowBranch;
    age_12_15: ConsultationBotFlowBranch;
  };
  adult_intro: string;
  adult_branches: {
    office: ConsultationBotFlowBranch;
    trade: ConsultationBotFlowBranch;
    hsk: ConsultationBotFlowBranch;
  };
  trial_intro: string;
  trial_video: ConsultationBotFlowBranch;
  trial_live: ConsultationBotFlowBranch;
}

export interface ConsultationGuidanceConfig {
  id?: string;
  course_ids: string[];
  duration_presets: Record<string, CourseDurationPreset>;
  policy: string;
  examples: ConsultationExample[];
  bot_flow?: ConsultationBotFlow;
  bot_enabled: boolean;
  checkout_enabled: boolean;
  updated_by?: string | null;
  updated_at?: string;
}

export interface ConsultationCatalogCourse {
  id: string;
  title: string;
  price: number;
  monthlyPrice?: number | null;
  combo3MonthsPrice?: number | null;
  shortTermMode?: 'full_month' | 'prorate_daily';
  duration?: string;
  ageGroup?: string;
  description?: string;
  isBundle?: boolean;
}

export interface ConsultationReportResponse {
  start: string;
  end: string;
  responseMinutes: number | null;
  conversations: ConsultationInboxItem[];
  assigned: Array<{
    consultation_id: string;
    owner_email: string;
    channel: ConsultationChannel;
    assigned_at: string;
  }>;
  overdue: Array<{
    id: string;
    channel: ConsultationChannel;
    owner_email?: string | null;
    follow_up_at: string;
  }>;
  flags: Array<{
    message_id: string;
    consultation_id: string;
    category: ConsultationFlagCategory;
    reviewed_at: string;
    ktn_consultations?: { channel: ConsultationChannel };
    ktn_consultation_messages?: { actor_email?: string | null };
  }>;
  paid: Array<{
    order_id: string;
    consultation_id: string;
    owner_email?: string | null;
    channel: ConsultationChannel;
    course_name: string;
    amount: number;
    approval_status: string;
    paid_at: string;
  }>;
  revenue: number | null;
}

export interface SepayReconciliationLog {
  id: string;
  transaction_id: string;
  order_id?: string | null;
  claimed_order_code?: string | null;
  consultation_id?: string | null;
  kind: SepayReconciliationKind;
  amount: number;
  expected_amount?: number | null;
  account_number?: string | null;
  transfer_content?: string | null;
  raw_payload?: Record<string, unknown>;
  resolution_status: SepayReconciliationResolutionStatus;
  resolved_by?: string | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
  created_at: string;
  updated_at: string;
}

export type KtnSepayReconciliationLog = SepayReconciliationLog;

export interface KtnTeacherSheetStudent extends KtnStudentRecord {
  parent_phone?: string;
  parentPhone?: string;
  attendanceRate?: number | null;
  homeworkRate?: number | null;
  pendingCount?: number;
}

export interface KtnSubstituteSessionScope {
  assignmentId: string;
  assignmentType: string;
  status: string;
  sessionNum: number;
  sessionDate: string;
  startTime?: string;
  endTime?: string;
  originalTeacherName?: string;
  meetingUrl?: string;
}

export interface KtnTeacherClassSheetResponse {
  ok: boolean;
  classCode: string;
  isSubstituteOnly?: boolean;
  substituteSession?: KtnSubstituteSessionScope | null;
  classInfo: KtnClassItem | null;
  scheduleConfig?: ClassScheduleConfig | null;
  upcomingSessions?: UpcomingClassSession[];
  students: KtnTeacherSheetStudent[];
  sessions: KtnClassSession[];
  attendance: Array<{
    id?: string;
    class_code: string;
    student_email: string;
    student_name?: string;
    student_code?: string;
    session_num: number;
    lesson_num?: number;
    date: string;
    status: string;
    note?: string;
  }>;
  homeworks: KtnHomework[];
  stats?: {
    studentCount: number;
    sessionCount: number;
    assignedHomeworkSessionCount: number;
    pendingGradingCount: number;
  };
}

export type KtnTuitionRecordStatus = 'paid' | 'partial' | 'unpaid' | 'exempt';
export type KtnTuitionEffectiveStatus =
  | 'paid'
  | 'exempt'
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'upcoming'
  | 'partial'
  | 'unconfigured';
export type KtnClassTuitionStatus =
  | 'paid_full'
  | 'overdue'
  | 'due_soon'
  | 'collecting'
  | 'unconfigured';
export type KtnTuitionOverlayMode = 'gentle_banner' | 'blocking_modal';

export interface KtnTuitionPaymentInfo {
  bankId: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  transferContent: string;
  qrUrl: string;
  hotline: string;
  hasBankAccount: boolean;
}

export interface KtnTuitionStudentRow {
  email: string;
  code: string;
  name: string;
  parentName?: string;
  phone?: string;
  rawStatus: KtnTuitionRecordStatus;
  effectiveStatus: KtnTuitionEffectiveStatus;
  daysUntilDue: number | null;
  dueDate: string | null;
  amountDue: number;
  amountPaid: number;
  remainingAmount: number;
  needsReminder: boolean;
  showOverlay: boolean;
  urgency: 'high' | 'medium' | 'low' | 'none';
  paidAt?: string | null;
  paidMethod?: string;
  note?: string;
  transferClaimedAt?: string | null;
  transferNote?: string;
  teacherReportedAt?: string | null;
  teacherReportNote?: string;
  lastRemindedAt?: string | null;
  reminderCount: number;
  transferContent: string;
}

export interface KtnClassTuitionRollup {
  classCode: string;
  className: string;
  teacherEmail: string;
  teacherName: string;
  cycleLabel: string;
  dueDate: string | null;
  defaultAmount: number;
  warnDaysBefore: number;
  overlayMode: KtnTuitionOverlayMode;
  strictLock: boolean;
  markedFullyPaid: boolean;
  bankNote: string;
  classStatus: KtnClassTuitionStatus;
  totalStudents: number;
  paidCount: number;
  exemptCount: number;
  partialCount: number;
  overdueCount: number;
  dueSoonCount: number;
  upcomingCount: number;
  unpaidCount: number;
  totalExpectedVnd: number;
  totalCollectedVnd: number;
  remainingVnd: number;
  nearestDueDate: string | null;
  daysUntilNearestDue: number | null;
  updatedAt?: string | null;
  updatedBy?: string;
  studentsOmitted?: boolean;
  students: KtnTuitionStudentRow[];
}

export interface KtnTuitionOverviewResponse {
  ok: boolean;
  todayYmd: string;
  summary: {
    totalClasses: number;
    paidFullClasses: number;
    overdueClasses: number;
    dueSoonClasses: number;
    collectingClasses: number;
    unconfiguredClasses: number;
    totalUnpaidStudents: number;
    totalCollectedVnd: number;
    totalRemainingVnd: number;
  };
  paymentConfig: KtnTuitionPaymentInfo;
  classes: KtnClassTuitionRollup[];
}

export interface KtnStudentSelfTuitionItem {
  classCode: string;
  className: string;
  cycleLabel: string;
  markedFullyPaid: boolean;
  overlayMode: KtnTuitionOverlayMode;
  strictLock: boolean;
  bankNote: string;
  rawStatus: KtnTuitionRecordStatus;
  effectiveStatus: KtnTuitionEffectiveStatus;
  daysUntilDue: number | null;
  dueDate: string | null;
  amountDue: number;
  amountPaid: number;
  remainingAmount: number;
  needsReminder: boolean;
  showOverlay: boolean;
  urgency: 'high' | 'medium' | 'low' | 'none';
  transferClaimedAt?: string | null;
  transferNote?: string;
  paidAt?: string | null;
  paymentInfo: KtnTuitionPaymentInfo;
}

export interface KtnStudentSelfTuitionResponse {
  ok: boolean;
  todayYmd: string;
  shouldShowOverlay: boolean;
  strictLock: boolean;
  overlayItems: KtnStudentSelfTuitionItem[];
  bannerItems: KtnStudentSelfTuitionItem[];
  allItems: KtnStudentSelfTuitionItem[];
  paymentConfig: KtnTuitionPaymentInfo;
}

export interface KtnOpsManagerRecord {
  email: string;
  name: string;
  active: boolean;
  adminTier: 'ops';
  has_custom_password?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface KtnAdminAuditLogEntry {
  id: string;
  actor_email: string;
  actor_name?: string;
  actor_role?: string;
  actor_tier?: 'senior' | 'ops' | 'teacher' | 'staff' | string;
  action_type: string;
  target_type?: string;
  target_id?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface KtnPendingApprovalItem {
  id: string;
  type: 'tuition_proposal' | 'course_request' | 'order_pending' | 'class_close_request';
  title: string;
  subtitle: string;
  note?: string;
  classCode?: string;
  studentEmail?: string;
  courseId?: string;
  orderId?: string;
  proposedAmount?: number;
  teacherName?: string;
  currentLesson?: number;
  totalLessons?: number | null;
  studentCount?: number;
  createdAt?: string;
}

export interface KtnExecutiveMonthlySeriesItem {
  month: string;
  label: string;
  totalVnd: number;
  liveVnd: number;
  videoVnd: number;
  oneOnOneVnd: number;
}

export interface KtnExecutiveOverviewResponse {
  ok: boolean;
  generatedAt: string;
  metrics: {
    activeStudentsCount: number;
    newStudentsThisMonth: number;
    newStudentsPrevMonth: number;
    inactiveOrArchivedCount: number;
    tuitionDebt: {
      attentionClassesCount: number;
      overdueClassesCount: number;
      dueSoonClassesCount: number;
      unpaidStudentsCount: number;
      remainingVnd: number;
    };
    revenue: {
      thisMonthVnd: number;
      total6MonthsVnd: number;
      monthlySeries: KtnExecutiveMonthlySeriesItem[];
      breakdown: {
        liveClassesVnd: number;
        videoCoursesVnd: number;
        oneOnOneVnd: number;
      };
    };
  };
  pendingApprovals: KtnPendingApprovalItem[];
  recentAuditLogs: KtnAdminAuditLogEntry[];
  opsManagersCount?: number;
}

export type KtnBlogCategoryId =
  | 'tieng-trung-tre-em'
  | 'tai-lieu-mien-phi'
  | 'lo-trinh-yct-hsk'
  | 'tieng-trung-nguoi-di-lam'
  | 'gia-su-k12'
  | 'goc-phu-huynh';

export interface KtnBlogGiftFile {
  title: string;
  url: string;
  description?: string;
  formatLabel?: string;
  buttonLabel?: string;
}

export type KtnBlogCtaPreset =
  | 'kids_chinese'
  | 'adult_chinese'
  | 'k12_tutor'
  | 'free_library'
  | 'none';

export type KtnBlogPostStatus =
  | 'draft'
  | 'pending_review'
  | 'needs_revision'
  | 'scheduled'
  | 'published'
  | 'archived';

export type KtnBlogRenderMode = 'editorial' | 'scoped_html';
export type KtnBlogLayoutWidth = 'standard' | 'wide';

export interface KtnBlogTocItem {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface KtnBlogFaqItem {
  question: string;
  answer: string;
}

export interface KtnBlogPost {
  id: string;
  slug: string;
  legacyIzteachId?: string | null;
  source: 'ktn_studio' | 'legacy_izteach';
  title: string;
  seoTitle?: string;
  seoDescription?: string;
  focusKeyword?: string;
  secondaryKeywords?: string[];
  secondary_keywords?: string[];
  canonicalUrl?: string;
  canonical_url?: string;
  noindex?: boolean;
  renderMode?: KtnBlogRenderMode;
  render_mode?: KtnBlogRenderMode;
  customCss?: string;
  custom_css?: string;
  layoutWidth?: KtnBlogLayoutWidth;
  layout_width?: KtnBlogLayoutWidth;
  scheduledAt?: string | null;
  scheduled_at?: string | null;
  previewToken?: string;
  preview_token?: string;
  excerpt?: string;
  tldrSummary?: string;
  giftFile?: KtnBlogGiftFile | null;
  coverImageUrl?: string;
  coverImageAlt?: string;
  category: KtnBlogCategoryId;
  tags: string[];
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  tocJson?: KtnBlogTocItem[];
  faqJson?: KtnBlogFaqItem[];
  ctaPreset: KtnBlogCtaPreset;
  authorEmail: string;
  authorDisplayName: string;
  authorTitle?: string;
  status: KtnBlogPostStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string | null;
  featured: boolean;
  displayOrder: number;
  wordCount: number;
  readingTimeMinutes: number;
  seoScore: number;
  viewCount?: number;
  uniqueReaderCount?: number;
  giftClickCount?: number;
  consultClickCount?: number;
  readCompleteCount?: number;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface KtnBlogAnalyticsSettings {
  ga4MeasurementId: string;
  googleAdsId?: string;
  cfAnalyticsToken: string;
  googleSiteVerification: string;
  metaPixelId: string;
  clarityProjectId?: string;
  indexnowKey?: string;
  updatedAt?: string | null;
}

export interface KtnBlogAnalyticsSummary {
  totalViews: number;
  uniqueReaders: number;
  giftClicks: number;
  consultClicks: number;
  readCompletes: number;
  outboundClicks?: number;
  completionRatePct: number;
  avgReadSeconds: number;
  publishedCount: number;
}

export interface KtnBlogAnalyticsDailyPoint {
  date: string;
  views: number;
  giftClicks: number;
  consultClicks: number;
}

export interface KtnBlogAnalyticsSourceItem {
  channel: string;
  label: string;
  count: number;
  percent: number;
}

export interface KtnBlogAnalyticsDeviceItem {
  device: string;
  label: string;
  count: number;
  percent: number;
}

export interface KtnBlogAnalyticsTopPost {
  id: string;
  slug: string;
  title: string;
  category: KtnBlogCategoryId;
  hasGift: boolean;
  authorDisplayName: string;
  views: number;
  uniqueReaders: number;
  giftClicks: number;
  consultClicks: number;
  readCompletes: number;
  completionRatePct: number;
  avgReadSeconds: number;
}

export interface KtnBlogCampaignStat {
  campaign: string;
  utmSource?: string;
  utmMedium?: string;
  views: number;
  giftClicks: number;
  consultClicks: number;
  outboundClicks: number;
  shortlinkClicks: number;
}

export interface KtnTrackingLink {
  code: string;
  shortUrl?: string;
  postId?: string | null;
  destinationUrl: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  refCode?: string;
  label?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  clickCount: number;
  uniqueClickCount?: number;
  active: boolean;
  expiresAt?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface KtnQuickPackLink {
  channel: string;
  label: string;
  code: string;
  shortUrl: string;
  destinationUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  clickCount: number;
}

export interface KtnBlogMediaItem {
  id: string;
  fileUrl: string;
  fileName: string;
  altText: string;
  mimeType: string;
  fileSize: number;
  width?: number | null;
  height?: number | null;
  uploadedBy?: string | null;
  createdAt?: string | null;
}

export interface KtnBlogRevisionItem {
  id: string;
  postId: string;
  versionNum: number;
  title: string;
  renderMode: 'editorial' | 'scoped_html';
  savedBy: string;
  note: string;
  createdAt?: string | null;
}

export interface KtnBlogRedirectItem {
  oldSlug: string;
  postId: string;
  targetSlug: string;
  targetTitle: string;
  createdAt?: string | null;
}

export interface KtnBlogAnalyticsResponse {
  ok: boolean;
  days: string;
  scope: 'all' | 'mine';
  summary: KtnBlogAnalyticsSummary;
  dailyTrend: KtnBlogAnalyticsDailyPoint[];
  sources: KtnBlogAnalyticsSourceItem[];
  devices: KtnBlogAnalyticsDeviceItem[];
  topPosts: KtnBlogAnalyticsTopPost[];
  publishedPosts?: Array<{
    id: string;
    slug: string;
    title: string;
    category: KtnBlogCategoryId;
  }>;
  campaigns?: KtnBlogCampaignStat[];
  shortlinks?: KtnTrackingLink[];
}

export interface KtnBlogCounts {
  all: number;
  published: number;
  pending_review: number;
  needs_revision: number;
  scheduled?: number;
  draft: number;
  archived: number;
  legacy: number;
}

export interface KtnBlogListResponse {
  ok: boolean;
  posts: KtnBlogPost[];
  counts: KtnBlogCounts;
}

export interface KtnBlogWriterRecord {
  email: string;
  name: string;
  displayAuthorName: string;
  authorTitle: string;
  active: boolean;
  has_custom_password?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export type KtnCoursePriceEntry =
  | number
  | {
      title?: string;
      price?: number;
      price_3m?: number;
      price3m?: number;
      three_months?: number;
      threeMonths?: number;
      short_term_mode?: 'full_month' | 'prorate_daily' | string;
    };

export interface KtnPaymentConfigRecord {
  id?: string;
  bank_id?: string;
  bank_name?: string;
  account_no?: string;
  account_name?: string;
  default_amount?: number;
  auto_approve_webhook?: boolean;
  course_prices?: Record<string, KtnCoursePriceEntry>;
  updated_at?: string | null;
  updated_by?: string | null;
}

export interface KtnStandardPlanPrices {
  monthly: number;
  twoMonths: number;
  threeMonths: number;
  bundle: number;
  shortTermMode?: 'full_month' | 'prorate_daily';
}

export interface KtnAdminCourseCatalogItem {
  courseId: string;
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  badge: string;
  ageGroup: string;
  lessonsCount: number;
  oldPrice: number;
  thumbUrl: string;
  isBundle: boolean;
  bundleCourseIds: string[];
  active: boolean;
  sortOrder: number;
  inDatabase: boolean;
  customPrice: number | null;
  customPrice3m: number | null;
  price: number;
  monthlyPrice: number | null;
  combo3MonthsPrice: number | null;
  isCustomPrice: boolean;
  updatedAt?: string | null;
}

export type KtnLectureTrackId =
  | 'LO_MINI'
  | 'LO_1'
  | 'LO_2'
  | 'LO_3'
  | 'LO_4'
  | 'LO_5'
  | 'LO_6'
  | 'LO_7'
  | 'HSK_MINI'
  | 'HSK'
  | 'PHON_THE'
  | 'ONE_PER_WEEK'
  | 'ONE_ON_ONE'
  | 'VAN_HOA_TH_THCS'
  | 'VAN_HOA_THPT'
  | 'OTHER';

export interface KtnLectureTrackMeta {
  id: KtnLectureTrackId;
  labelVi: string;
  labelEn: string;
}

export interface KtnLectureDeckItem {
  id: string;
  trackId: KtnLectureTrackId;
  title: string;
  lessonNumber: number | null;
  description: string;
  fileName: string;
  fileSize: number;
  sortOrder: number;
  active: boolean;
  uploadedByEmail?: string;
  uploadedByName?: string;
  uploadedByTier?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KtnLectureTeacherClassRef {
  id: string;
  name: string;
  trackId: KtnLectureTrackId;
  tracks: KtnLectureTrackId[];
}

export interface KtnLectureListResponse {
  ok: boolean;
  canManage: boolean;
  tracks: KtnLectureTrackMeta[];
  allowedTracks: KtnLectureTrackId[];
  teacherClasses: KtnLectureTeacherClassRef[];
  countsByTrack: Partial<Record<KtnLectureTrackId, number>>;
  items: KtnLectureDeckItem[];
}

export interface KtnLectureLaunchResponse {
  ok: boolean;
  launchUrl: string;
  expiresInSec: number;
  lecture: KtnLectureDeckItem;
}





