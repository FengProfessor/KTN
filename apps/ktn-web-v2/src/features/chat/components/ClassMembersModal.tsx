import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  GraduationCap,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatRoom,
  ChatRoomMember,
  ChatRoomMembersResponse,
  ChatStorageMediaItem,
} from '../types/chat.types';
import {
  extractRoomStorageItems,
  normalizeVietnameseSearchText,
  translateChatRoomLabel,
} from '../services/chatApi';
import { formatChatTimestamp, getInitials } from '@/lib/utils';
import { useI18n } from '@/i18n';

export type ChatInfoDrawerTab = 'members' | 'media' | 'files' | 'links';

interface ClassMembersModalProps {
  open: boolean;
  onClose: () => void;
  room?: ChatRoom | null;
  membersData?: ChatRoomMembersResponse | null;
  messages?: ChatMessage[];
  isLoading: boolean;
  error?: unknown;
  initialSelectedStudentEmail?: string | null;
  initialTab?: ChatInfoDrawerTab;
  onStartDirectChat?: (student: ChatRoomMember) => void;
  onRefresh?: () => void;
  onJumpToMessage?: (messageId: string) => void;
  onOpenMediaItem?: (item: ChatStorageMediaItem) => void;
}

export const ClassMembersModal: React.FC<ClassMembersModalProps> = ({
  open,
  onClose,
  room = null,
  membersData,
  messages,
  isLoading,
  error,
  initialSelectedStudentEmail = null,
  initialTab,
  onStartDirectChat,
  onRefresh,
  onJumpToMessage,
  onOpenMediaItem,
}) => {
  const { lang, tr } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentEmail, setSelectedStudentEmail] = useState<string | null>(
    initialSelectedStudentEmail
  );
  const isClassRoom = !room || room.type === 'class';
  const defaultTab: ChatInfoDrawerTab = initialTab || (isClassRoom ? 'members' : 'media');
  const [activeTab, setActiveTab] = useState<ChatInfoDrawerTab>(defaultTab);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setSelectedStudentEmail(null);
      setCopiedUrl(null);
      return;
    }
    setActiveTab(initialTab || (isClassRoom ? 'members' : 'media'));
    setSelectedStudentEmail(
      initialSelectedStudentEmail ? initialSelectedStudentEmail.trim().toLowerCase() : null
    );
  }, [open, initialSelectedStudentEmail, initialTab, isClassRoom]);

  const storage = useMemo(
    () => extractRoomStorageItems(messages || []),
    [messages]
  );

  const handleCopyLink = (url: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).catch(() => null);
    }
    setCopiedUrl(url);
    window.setTimeout(() => {
      setCopiedUrl((prev) => (prev === url ? null : prev));
    }, 1500);
  };

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedStudentEmail) {
          setSelectedStudentEmail(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, selectedStudentEmail, onClose]);

  const teachers = membersData?.teachers || [];
  const students = membersData?.students || [];
  const classInfo = membersData?.classInfo;

  const selectedStudent = useMemo(() => {
    if (!selectedStudentEmail) return null;
    const norm = selectedStudentEmail.trim().toLowerCase();
    return students.find((s) => String(s.email || '').trim().toLowerCase() === norm) || null;
  }, [selectedStudentEmail, students]);

  const filteredStudents = useMemo(() => {
    const qNorm = normalizeVietnameseSearchText(searchQuery);
    if (!qNorm) return students;
    return students.filter((s) =>
      normalizeVietnameseSearchText(`${s.name} ${s.code || ''} ${s.email || ''}`).includes(qNorm)
    );
  }, [students, searchQuery]);

  if (!open) return null;

  const viewerIsStaff =
    membersData?.viewerRole === 'admin' || membersData?.viewerRole === 'teacher';

  const renderStudentQuickInfo = (student: ChatRoomMember) => {
    const hasProtectedDetails =
      viewerIsStaff ||
      Boolean(student.isSelf) ||
      Boolean(student.phone || student.parentName || student.parentPhone || student.attendance);

    const att = student.attendance;
    const hasAttendanceRows = Boolean(att && att.total > 0);
    const contactPhone = student.parentPhone || student.phone || '';

    return (
      <div
        data-testid="chat-student-quick-info"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-3.5 py-3">
          <button
            type="button"
            data-testid="member-quick-info-back-btn"
            onClick={() => setSelectedStudentEmail(null)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{tr('Danh sách', 'Members')}</span>
          </button>

          <h3 className="truncate font-display text-sm font-bold text-stone-900">
            {tr('Thông tin học viên', 'Student Info')}
          </h3>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Top identity summary */}
          <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-[#FBF8F3] p-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-red-200 bg-red-100 font-display text-sm font-bold text-red-900">
              {getInitials(student.name || student.email)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate font-display text-sm font-bold text-stone-900">
                  {student.name || student.email}
                </p>
                {student.isSelf && (
                  <span className="rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {tr('Bạn', 'You')}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                {student.code && (
                  <span className="rounded bg-stone-200/80 px-1.5 py-0.5 font-mono font-semibold text-stone-700">
                    {student.code}
                  </span>
                )}
                {student.classCode && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
                    {tr('Lớp', 'Class')} {student.classCode}
                  </span>
                )}
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                  <UserCheck className="h-3 w-3" />
                  {tr('Đang học', 'Active')}
                </span>
              </div>
            </div>
          </div>

          {hasProtectedDetails ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <p className="text-[11px] font-medium text-stone-500">
                  {tr('Phụ huynh', 'Parent')}
                </p>
                <p className="mt-0.5 truncate text-xs font-bold text-stone-900">
                  {student.parentName || tr('Chưa cập nhật', 'Not updated')}
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-2.5">
                <p className="text-[11px] font-medium text-stone-500">
                  {tr('SĐT liên hệ', 'Phone')}
                </p>
                {contactPhone ? (
                  <a
                    href={`tel:${contactPhone}`}
                    className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-bold text-red-800 hover:underline"
                  >
                    <Phone className="h-3 w-3 shrink-0" />
                    <span className="truncate">{contactPhone}</span>
                  </a>
                ) : (
                  <p className="mt-0.5 text-xs font-semibold text-stone-400">
                    {tr('Chưa cập nhật', 'Not updated')}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-2.5 sm:col-span-2">
                <p className="text-[11px] font-medium text-stone-500">Email</p>
                <p className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-xs font-semibold text-stone-800">
                  <Mail className="h-3 w-3 shrink-0 text-stone-400" />
                  <span className="truncate">{student.email}</span>
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-2.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500">
                    <CalendarCheck className="h-3.5 w-3.5 text-red-800" />
                    {tr('Chuyên cần tại lớp', 'Class attendance')}
                  </span>
                  {hasAttendanceRows && att && (
                    <span className="text-xs font-bold text-emerald-700">
                      {tr(`Có mặt ${att.present}/${att.total} buổi`, `${att.present}/${att.total} present`)}
                    </span>
                  )}
                </div>
                {hasAttendanceRows && att ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                      {tr(`Có mặt: ${att.present}`, `Present: ${att.present}`)}
                    </span>
                    {att.late > 0 && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                        {tr(`Muộn: ${att.late}`, `Late: ${att.late}`)}
                      </span>
                    )}
                    {att.excused > 0 && (
                      <span className="rounded-md bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                        {tr(`Có phép: ${att.excused}`, `Excused: ${att.excused}`)}
                      </span>
                    )}
                    {att.absent > 0 && (
                      <span className="rounded-md bg-red-50 px-2 py-0.5 font-semibold text-red-800">
                        {tr(`Vắng: ${att.absent}`, `Absent: ${att.absent}`)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-stone-500">
                    {tr('Chưa có dữ liệu điểm danh', 'No attendance records yet')}
                  </p>
                )}
              </div>

              {Array.isArray(student.enrolledClasses) && student.enrolledClasses.length > 1 && (
                <div className="rounded-xl border border-stone-200 bg-white p-2.5 sm:col-span-2">
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500">
                    <BookOpen className="h-3 w-3 text-stone-400" />
                    {tr('Các lớp đang tham gia', 'Enrolled classes')}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {student.enrolledClasses.map((cls) => (
                      <span
                        key={cls}
                        className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700"
                      >
                        #{cls}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {student.notes && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 sm:col-span-2">
                  <p className="text-[11px] font-semibold text-amber-900">
                    {tr('Ghi chú học vụ', 'Academic note')}
                  </p>
                  <p className="mt-0.5 line-clamp-3 text-xs text-stone-800">{student.notes}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
              <div className="flex items-center gap-1.5 font-semibold text-stone-800">
                <ShieldCheck className="h-4 w-4 text-red-800" />
                <span>{tr('Học viên cùng lớp', 'Classmate')}</span>
              </div>
              <p className="mt-1 text-[11px] text-stone-500">
                {tr(
                  'Thông tin liên hệ cá nhân được bảo mật theo quy định trung tâm.',
                  'Personal contact details are private.'
                )}
              </p>
            </div>
          )}
        </div>

        {student.canDirectMessage && onStartDirectChat && (
          <div className="border-t border-stone-200 bg-white px-4 py-3">
            <button
              type="button"
              data-testid="member-quick-direct-chat-btn"
              onClick={() => onStartDirectChat(student)}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-red-900"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{tr('Nhắn riêng 1-1', 'Send 1-1 message')}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="chat-class-members-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Thành viên lớp học', 'Class members')}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:max-h-[82vh] sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {selectedStudent ? (
          renderStudentQuickInfo(selectedStudent)
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-red-800" />
                  <h2 className="truncate font-display text-sm font-bold text-stone-900">
                    {isClassRoom
                      ? tr('Thông tin lớp & Kho tệp', 'Class Info & Storage')
                      : translateChatRoomLabel(room?.label || '', room?.type, lang) ||
                        tr('Kho Ảnh, Tệp & Link', 'Media, Files & Links')}
                  </h2>
                  {classInfo?.classCode && (
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-stone-700">
                      #{classInfo.classCode}
                    </span>
                  )}
                  {isClassRoom && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 font-mono text-[11px] font-bold text-red-900">
                      {membersData?.memberCount ?? teachers.length + students.length}
                    </span>
                  )}
                </div>
                {(classInfo?.schedule || classInfo?.currentLesson) && (
                  <p className="mt-0.5 truncate text-[11px] text-stone-500">
                    {[
                      classInfo.schedule,
                      classInfo.currentLesson
                        ? tr(`Buổi ${classInfo.currentLesson}`, `Session ${classInfo.currentLesson}`)
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {onRefresh && isClassRoom && activeTab === 'members' && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    aria-label={tr('Làm mới danh sách', 'Refresh members')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="chat-class-members-close-btn"
                  onClick={onClose}
                  aria-label={tr('Đóng', 'Close')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Navigation Tabs: Thành viên · Ảnh/Video · Tệp · Link */}
            <div className="flex shrink-0 items-center gap-1 border-b border-stone-200 bg-stone-50/70 px-3 py-1.5">
              {isClassRoom && (
                <button
                  type="button"
                  data-testid="chat-info-tab-members"
                  onClick={() => setActiveTab('members')}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                    activeTab === 'members'
                      ? 'bg-white text-red-900 shadow-2xs ring-1 ring-stone-200'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Users className="h-3 w-3 shrink-0" />
                  <span className="truncate">{tr('Thành viên', 'Members')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="chat-info-tab-media"
                onClick={() => setActiveTab('media')}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  activeTab === 'media'
                    ? 'bg-white text-red-900 shadow-2xs ring-1 ring-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <ImageIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">{tr('Ảnh/Video', 'Media')}</span>
                {storage.media.length > 0 && (
                  <span className="rounded-full bg-stone-200/80 px-1 text-[9.5px] text-stone-700">
                    {storage.media.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="chat-info-tab-files"
                onClick={() => setActiveTab('files')}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  activeTab === 'files'
                    ? 'bg-white text-red-900 shadow-2xs ring-1 ring-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <FileText className="h-3 w-3 shrink-0" />
                <span className="truncate">{tr('Tệp', 'Files')}</span>
                {storage.files.length > 0 && (
                  <span className="rounded-full bg-stone-200/80 px-1 text-[9.5px] text-stone-700">
                    {storage.files.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="chat-info-tab-links"
                onClick={() => setActiveTab('links')}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                  activeTab === 'links'
                    ? 'bg-white text-red-900 shadow-2xs ring-1 ring-stone-200'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Link2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{tr('Link', 'Links')}</span>
                {storage.links.length > 0 && (
                  <span className="rounded-full bg-stone-200/80 px-1 text-[9.5px] text-stone-700">
                    {storage.links.length}
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'members' && students.length >= 6 && (
              <div className="border-b border-stone-100 px-3.5 py-2.5">
                <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 focus-within:border-red-700 focus-within:bg-white">
                  <Search className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tr('Tìm học viên theo tên hoặc mã HV...', 'Search student by name or ID...')}
                    className="w-full bg-transparent text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                      className="text-stone-400 hover:text-stone-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto">
              {activeTab === 'members' && isClassRoom ? (
                isLoading && !membersData ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-stone-500">
                    <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                    <span>{tr('Đang tải danh sách lớp...', 'Loading class roster...')}</span>
                  </div>
                ) : error && !membersData ? (
                  <div className="p-6 text-center text-xs text-red-700">
                    <p>{tr('Không tải được danh sách thành viên.', 'Could not load class members.')}</p>
                    {onRefresh && (
                      <button
                        type="button"
                        onClick={onRefresh}
                        className="mt-3 inline-flex min-h-[36px] items-center rounded-xl bg-red-800 px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        {tr('Thử lại', 'Retry')}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {teachers.length > 0 && (
                      <div className="border-b border-stone-100">
                        <div className="bg-stone-50/80 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500">
                          {tr(`Giáo viên (${teachers.length})`, `Teachers (${teachers.length})`)}
                        </div>
                        <div className="divide-y divide-stone-100">
                          {teachers.map((t) => (
                            <div
                              key={t.email || t.name}
                              className="flex items-center gap-3 px-4 py-2.5"
                            >
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-red-800 to-red-950 text-xs font-bold text-amber-100">
                                {getInitials(t.name || t.email)}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-xs font-bold text-stone-900">
                                    {t.name || t.email}
                                  </p>
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-red-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                    <GraduationCap className="h-2.5 w-2.5" />
                                    {tr('Giáo viên', 'Teacher')}
                                  </span>
                                </div>
                                {(t.specialty || t.code) && (
                                  <p className="mt-0.5 truncate text-[11px] text-stone-500">
                                    {[t.code, t.specialty].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="bg-stone-50/80 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500">
                        {tr(`Học viên (${filteredStudents.length})`, `Students (${filteredStudents.length})`)}
                      </div>
                      {filteredStudents.length === 0 ? (
                        <div className="py-8 text-center text-xs text-stone-500">
                          {searchQuery
                            ? tr('Không tìm thấy học viên phù hợp.', 'No matching students.')
                            : tr('Lớp chưa có học viên nào.', 'No students enrolled yet.')}
                        </div>
                      ) : (
                        <div className="divide-y divide-stone-100">
                          {filteredStudents.map((stu) => (
                            <button
                              key={stu.email}
                              type="button"
                              data-testid="class-member-student-row"
                              data-student-email={stu.email}
                              onClick={() => setSelectedStudentEmail(stu.email)}
                              className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-red-50/50 active:bg-red-50"
                            >
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-stone-100 text-xs font-bold text-stone-700">
                                {getInitials(stu.name || stu.email)}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-xs font-bold text-stone-900">
                                    {stu.name || stu.email}
                                  </p>
                                  {stu.isSelf && (
                                    <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                                      {tr('Bạn', 'You')}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-stone-500">
                                  {stu.code ? `${stu.code}` : stu.email}
                                  {stu.parentName ? ` · ${stu.parentName}` : ''}
                                </p>
                              </div>
                              <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )
              ) : activeTab === 'media' ? (
                storage.media.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center text-xs text-stone-500">
                    <ImageIcon className="h-8 w-8 text-stone-300" />
                    <p className="mt-2 font-semibold text-stone-700">
                      {tr('Chưa có ảnh hoặc video nào được gửi', 'No photos or videos shared yet')}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 p-3" data-testid="chat-storage-media-grid">
                    {storage.media.map((item) => (
                      <button
                        key={`${item.messageId}-${item.name}`}
                        type="button"
                        onClick={() => {
                          if (!item.expired && item.kind === 'image' && onOpenMediaItem) {
                            onOpenMediaItem(item);
                            return;
                          }
                          if (onJumpToMessage) {
                            onClose();
                            onJumpToMessage(item.messageId);
                          }
                        }}
                        className="group relative aspect-square overflow-hidden rounded-xl border border-stone-200 bg-stone-100 text-left"
                        title={`${item.name} · ${item.senderName}`}
                      >
                        {item.kind === 'image' && item.url ? (
                          <img
                            src={item.url}
                            alt={item.name}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-stone-900/90 p-2 text-center text-white">
                            <Film className="h-5 w-5 text-amber-300" />
                            <span className="line-clamp-2 text-[10px] font-medium leading-tight">
                              {item.name}
                            </span>
                            {item.expired && (
                              <span className="rounded bg-stone-700 px-1 py-0.5 text-[9px] text-stone-200">
                                {tr('Hết hạn 7 ngày', 'Expired')}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )
              ) : activeTab === 'files' ? (
                storage.files.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center text-xs text-stone-500">
                    <FileText className="h-8 w-8 text-stone-300" />
                    <p className="mt-2 font-semibold text-stone-700">
                      {tr('Chưa có tệp tài liệu nào', 'No documents shared yet')}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100" data-testid="chat-storage-files-list">
                    {storage.files.map((item) => (
                      <div
                        key={`${item.messageId}-${item.name}`}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-800">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-stone-900">{item.name}</p>
                          <p className="truncate text-[11px] text-stone-500">
                            {[item.sizeLabel, item.senderName, formatChatTimestamp(item.createdAt)]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {onJumpToMessage && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onJumpToMessage(item.messageId);
                              }}
                              className="rounded-lg border border-stone-200 px-2 py-1 text-[10.5px] font-semibold text-stone-600 hover:bg-stone-100"
                            >
                              {tr('Xem tin', 'Locate')}
                            </button>
                          )}
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={item.name}
                            aria-label={tr('Tải xuống', 'Download')}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : storage.links.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center text-xs text-stone-500">
                  <Link2 className="h-8 w-8 text-stone-300" />
                  <p className="mt-2 font-semibold text-stone-700">
                    {tr('Chưa có link nào được gửi', 'No links shared yet')}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-100" data-testid="chat-storage-links-list">
                  {storage.links.map((item) => (
                    <div
                      key={`${item.messageId}-${item.url}`}
                      className="flex items-start gap-3 px-4 py-2.5 hover:bg-stone-50"
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
                        <Link2 className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                            {item.domain}
                          </span>
                          <span className="truncate text-[10.5px] text-stone-400">
                            {item.senderName} · {formatChatTimestamp(item.createdAt)}
                          </span>
                        </div>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 block truncate text-xs font-semibold text-red-800 hover:underline"
                        >
                          {item.url}
                        </a>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(item.url)}
                          aria-label={tr('Sao chép link', 'Copy link')}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                        >
                          {copiedUrl === item.url ? (
                            <Check className="h-3.5 w-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={tr('Mở link', 'Open link')}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
