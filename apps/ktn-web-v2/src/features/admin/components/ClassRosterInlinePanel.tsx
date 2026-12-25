import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { KtnStudentRecord } from '@/types/ktn.types';
import { useI18n } from '@/i18n';
import { normalizeVietnameseText } from '@/lib/utils';
import { useUiStore } from '@/stores/useUiStore';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';
import { VALID_EMAIL_REGEX } from '@/features/admin/components/adminWorkspaceUtils';
import {
  detectEmailTypoWarning,
  findSameClassDuplicateStudents,
} from '@/features/admin/utils/opsInputGuards';

export interface ClassRosterInlinePanelProps {
  classItem: {
    id: string;
    name: string;
    teacher_name?: string;
    studentCount?: number;
  };
  allClasses: Array<{ id: string; name: string; active?: boolean }>;
  isDemoMode: boolean;
  isOpsManager: boolean;
  onLoadClassStudents: (
    classCode: string,
    signal?: AbortSignal,
    forceRefresh?: boolean
  ) => Promise<KtnStudentRecord[]>;
  onSearchAllStudents: (
    q: string,
    signal?: AbortSignal
  ) => Promise<KtnStudentRecord[]>;
  onAddOrUpdateStudentClasses: (params: {
    email: string;
    classCode: string | null;
    enrolledClasses: string[];
    prevClasses: string[];
  }) => Promise<unknown>;
  onCreateStudentInClass: (params: {
    name: string;
    email: string;
    phone?: string;
    parentName?: string;
    classCode: string;
  }) => Promise<unknown>;
  onUpdateStudentProfile: (params: {
    email: string;
    name: string;
    phone?: string;
    parentName?: string;
    code?: string;
  }) => Promise<unknown>;
  onDeleteStudentAccount?: (params: {
    email: string;
    action: 'delete';
    confirmDelete: true;
    reason: string;
    prevClasses: string[];
  }) => Promise<unknown>;
  onOpenStudentProfile: (student: KtnStudentRecord) => void;
  onCollapse?: () => void;
}

const VALID_PHONE_REGEX = /^[\d\s+().-]{8,20}$/;

const INACTIVE_STUDENT_STATUSES = new Set(['deleted', 'archived', 'dropped', 'paused']);
const SUSPENDED_STUDENT_STATUSES = new Set(['suspended', 'locked']);

function getStudentStatusPair(stu: KtnStudentRecord): { lifecycle: string; account: string } {
  return {
    lifecycle: String(stu.lifecycleStatus || '').trim().toLowerCase(),
    account: String(stu.accountStatus || stu.account_status || '').trim().toLowerCase(),
  };
}

function isSuspendedStudentRow(stu: KtnStudentRecord): boolean {
  const { lifecycle, account } = getStudentStatusPair(stu);
  return SUSPENDED_STUDENT_STATUSES.has(lifecycle) || SUSPENDED_STUDENT_STATUSES.has(account);
}

function getStudentClassList(stu: KtnStudentRecord): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw?: string | null) => {
    const clean = String(raw || '').trim().toUpperCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };
  add(stu.class_code);
  if (Array.isArray(stu.enrolledClasses)) {
    stu.enrolledClasses.forEach((c) => add(c));
  }
  return out;
}

function isInactiveStudentRow(stu: KtnStudentRecord): boolean {
  const { lifecycle, account } = getStudentStatusPair(stu);
  return INACTIVE_STUDENT_STATUSES.has(lifecycle) || INACTIVE_STUDENT_STATUSES.has(account);
}

function getStudentStatusMeta(
  student: KtnStudentRecord,
  tr: (vi: string, en: string) => string
): { label: string; badgeClass: string } {
  const { account } = getStudentStatusPair(student);

  if (isSuspendedStudentRow(student)) {
    return {
      label: tr('Tạm khóa', 'Suspended'),
      badgeClass: 'bg-red-100 text-red-900',
    };
  }
  if (account === 'pending_activation' || account === 'pending') {
    return {
      label: tr('Chờ kích hoạt', 'Pending'),
      badgeClass: 'bg-amber-100 text-amber-900',
    };
  }
  return {
    label: tr('Đang học', 'Active'),
    badgeClass: 'bg-emerald-100 text-emerald-900',
  };
}

export const ClassRosterInlinePanel: React.FC<ClassRosterInlinePanelProps> = ({
  classItem,
  allClasses,
  isDemoMode,
  isOpsManager,
  onLoadClassStudents,
  onSearchAllStudents,
  onAddOrUpdateStudentClasses,
  onCreateStudentInClass,
  onUpdateStudentProfile,
  onDeleteStudentAccount,
  onOpenStudentProfile,
  onCollapse,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const normClassCode = String(classItem.id || '').trim().toUpperCase();

  const [rosterSearch, setRosterSearch] = useState('');
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [recentlyAddedEmail, setRecentlyAddedEmail] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const recentAddTimerRef = useRef<number | null>(null);
  const actionInFlightRef = useRef(false);
  const existingSearchInputRef = useRef<HTMLInputElement | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const editNameInputRef = useRef<HTMLInputElement | null>(null);
  const onSearchAllStudentsRef = useRef(onSearchAllStudents);
  onSearchAllStudentsRef.current = onSearchAllStudents;

  // Add student panel state
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [addTab, setAddTab] = useState<'existing' | 'new'>('existing');
  const [existingSearch, setExistingSearch] = useState('');
  const [existingCandidates, setExistingCandidates] = useState<KtnStudentRecord[]>([]);
  const [searchingExisting, setSearchingExisting] = useState(false);
  const [searchExistingError, setSearchExistingError] = useState<string | null>(null);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);
  const [addingExistingEmail, setAddingExistingEmail] = useState<string | null>(null);

  // Create new student form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newParent, setNewParent] = useState('');
  const [isCreatingStudent, setIsCreatingStudent] = useState(false);

  // Edit / transfer student inline state
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editParent, setEditParent] = useState('');
  const [editTargetClass, setEditTargetClass] = useState(normClassCode);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Remove from class / Delete account confirmation state
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [busyStudentEmail, setBusyStudentEmail] = useState<string | null>(null);

  const isPanelBusy = Boolean(
    addingExistingEmail || isCreatingStudent || isSavingEdit || busyStudentEmail
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (recentAddTimerRef.current !== null) {
        window.clearTimeout(recentAddTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showAddPanel) return;
    const timer = window.setTimeout(() => {
      (addTab === 'existing' ? existingSearchInputRef : newNameInputRef).current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [showAddPanel, addTab]);

  useEffect(() => {
    if (!editingEmail) return;
    const timer = window.setTimeout(() => {
      editNameInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editingEmail]);

  const markRecentlyAdded = useCallback((email: string) => {
    const norm = String(email || '').trim().toLowerCase();
    if (!norm) return;
    setRecentlyAddedEmail(norm);
    if (recentAddTimerRef.current !== null) {
      window.clearTimeout(recentAddTimerRef.current);
    }
    recentAddTimerRef.current = window.setTimeout(() => {
      setRecentlyAddedEmail(null);
    }, 4000);
  }, []);

  const rosterQuery = useQuery<KtnStudentRecord[]>({
    queryKey: ['ktn-admin-class-students', 'inline', normClassCode, isDemoMode],
    queryFn: ({ signal }) => onLoadClassStudents(normClassCode, signal, false),
    staleTime: 30_000,
    retry: false,
  });

  const rosterStudents = useMemo(
    () => (Array.isArray(rosterQuery.data) ? rosterQuery.data : []).filter((s) => !isInactiveStudentRow(s)),
    [rosterQuery.data]
  );

  const suspendedCount = useMemo(
    () => rosterStudents.filter((s) => isSuspendedStudentRow(s)).length,
    [rosterStudents]
  );
  const activeRosterCount = Math.max(0, rosterStudents.length - suspendedCount);

  const filteredRosterStudents = useMemo(() => {
    const q = normalizeVietnameseText(rosterSearch);
    if (!q) return rosterStudents;
    return rosterStudents.filter((stu) => {
      const hay = normalizeVietnameseText(
        [stu.name, stu.email, stu.code, stu.phone, stu.parent_name]
          .filter(Boolean)
          .join(' ')
      );
      return hay.includes(q);
    });
  }, [rosterStudents, rosterSearch]);

  const rosterEmailSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of rosterStudents) {
      const em = String(s.email || '').trim().toLowerCase();
      if (em) set.add(em);
    }
    return set;
  }, [rosterStudents]);

  // Debounced search for existing students when Add -> Existing tab is open
  useEffect(() => {
    if (!showAddPanel || addTab !== 'existing') return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingExisting(true);
      setSearchExistingError(null);
      try {
        const items = await onSearchAllStudentsRef.current(
          existingSearch,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setExistingCandidates(
            (Array.isArray(items) ? items : []).filter((s) => !isInactiveStudentRow(s))
          );
        }
      } catch (err) {
        if (!controller.signal.aborted && !(err instanceof Error && err.name === 'AbortError')) {
          setExistingCandidates([]);
          setSearchExistingError(
            err instanceof Error
              ? err.message
              : tr('Không tìm được danh sách học viên lúc này.', 'Unable to search students.')
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingExisting(false);
        }
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [showAddPanel, addTab, existingSearch, searchRetryNonce, tr]);

  const activeTargetClasses = useMemo(
    () => allClasses.filter((c) => c.active !== false),
    [allClasses]
  );

  const activeClassIdSet = useMemo(
    () =>
      new Set(
        allClasses
          .filter((c) => c.active !== false)
          .map((c) => String(c.id || '').trim().toUpperCase())
          .filter(Boolean)
      ),
    [allClasses]
  );

  const filterToActiveClasses = useCallback(
    (list: string[]) => {
      if (activeClassIdSet.size === 0) return list;
      return list.filter((c) => activeClassIdSet.has(String(c || '').trim().toUpperCase()));
    },
    [activeClassIdSet]
  );

  const newEmailTypo = useMemo(() => detectEmailTypoWarning(newEmail), [newEmail]);
  const cleanNewEmailLower = newEmail.trim().toLowerCase();
  const isNewEmailAlreadyInClass = Boolean(
    cleanNewEmailLower && rosterEmailSet.has(cleanNewEmailLower)
  );
  const duplicateNewStudents = useMemo(
    () => findSameClassDuplicateStudents(newName, normClassCode, rosterStudents),
    [newName, normClassCode, rosterStudents]
  );

  const refreshRoster = useCallback(async () => {
    const fresh = await onLoadClassStudents(normClassCode, undefined, true);
    queryClient.setQueryData(
      ['ktn-admin-class-students', 'inline', normClassCode, isDemoMode],
      fresh
    );
  }, [isDemoMode, normClassCode, onLoadClassStudents, queryClient]);

  const handleCopyEmail = (email: string) => {
    if (!email) return;
    try {
      navigator.clipboard?.writeText(email).catch(() => {});
    } catch {
      // ignore clipboard errors in headless environments
    }
    setCopiedEmail(email);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedEmail(null), 1600);
  };

  const handleAddExistingStudent = async (stu: KtnStudentRecord) => {
    const cleanEmail = String(stu.email || '').trim().toLowerCase();
    if (!cleanEmail || actionInFlightRef.current || isPanelBusy) return;
    actionInFlightRef.current = true;
    setInlineError(null);
    setAddingExistingEmail(cleanEmail);
    try {
      const prevClasses = getStudentClassList(stu);
      const activePrevClasses = filterToActiveClasses(prevClasses);
      const nextClasses = Array.from(new Set([...activePrevClasses, normClassCode]));
      const currPrimary = String(stu.class_code || '').trim().toUpperCase();
      const nextPrimary =
        currPrimary && activePrevClasses.includes(currPrimary)
          ? currPrimary
          : nextClasses[0] || normClassCode;
      await onAddOrUpdateStudentClasses({
        email: cleanEmail,
        classCode: nextPrimary,
        enrolledClasses: nextClasses,
        prevClasses,
      });
      setRosterSearch('');
      markRecentlyAdded(cleanEmail);
      await refreshRoster();
      setExistingCandidates((prev) =>
        prev.map((item) =>
          String(item.email || '').trim().toLowerCase() === cleanEmail
            ? { ...item, class_code: nextPrimary, enrolledClasses: nextClasses }
            : item
        )
      );
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : tr('Không thể thêm học viên vào lớp.', 'Unable to add student to class.')
      );
    } finally {
      actionInFlightRef.current = false;
      setAddingExistingEmail(null);
    }
  };

  const handleCreateNewStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionInFlightRef.current || isPanelBusy) return;
    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();
    const cleanPhone = newPhone.trim();
    if (!cleanName || !VALID_EMAIL_REGEX.test(cleanEmail)) {
      setInlineError(
        tr(
          'Vui lòng nhập đầy đủ họ tên và email hợp lệ cho học viên.',
          'Please enter a valid student name and email.'
        )
      );
      return;
    }
    if (rosterEmailSet.has(cleanEmail)) {
      setInlineError(
        tr(
          `Email này đã có trong danh sách lớp ${normClassCode}. Hãy bấm Sửa ở danh sách bên dưới nếu cần cập nhật.`,
          `This email is already in ${normClassCode}. Click Edit below if you need to update.`
        )
      );
      return;
    }
    if (cleanPhone && !VALID_PHONE_REGEX.test(cleanPhone)) {
      setInlineError(
        tr(
          'Số điện thoại chưa đúng định dạng (cần 8–20 chữ số).',
          'Invalid phone number format (8–20 digits expected).'
        )
      );
      return;
    }
    actionInFlightRef.current = true;
    setInlineError(null);
    setIsCreatingStudent(true);
    try {
      await onCreateStudentInClass({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        parentName: newParent.trim() || undefined,
        classCode: normClassCode,
      });
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewParent('');
      setShowAddPanel(false);
      setRosterSearch('');
      markRecentlyAdded(cleanEmail);
      await refreshRoster();
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : tr('Không thể tạo học viên vào lớp.', 'Unable to add student to class.')
      );
    } finally {
      actionInFlightRef.current = false;
      setIsCreatingStudent(false);
    }
  };

  const openEditRow = (stu: KtnStudentRecord) => {
    if (isPanelBusy) return;
    setInlineError(null);
    setShowAddPanel(false);
    setConfirmRemoveEmail(null);
    setConfirmDeleteEmail(null);
    setEditingEmail(stu.email);
    setEditName(stu.name || '');
    setEditPhone(stu.phone || '');
    setEditParent(stu.parent_name || '');
    setEditTargetClass(normClassCode);
  };

  const handleSaveEditRow = async (e: React.FormEvent, stu: KtnStudentRecord) => {
    e.preventDefault();
    if (actionInFlightRef.current || isPanelBusy) return;
    const cleanName = editName.trim();
    const cleanPhone = editPhone.trim();
    const cleanParent = editParent.trim();
    const targetCls = String(editTargetClass || '').trim().toUpperCase();
    if (!cleanName) {
      setInlineError(tr('Họ tên học viên không được để trống.', 'Student name cannot be empty.'));
      return;
    }
    if (cleanPhone && !VALID_PHONE_REGEX.test(cleanPhone)) {
      setInlineError(
        tr(
          'Số điện thoại chưa đúng định dạng (cần 8–20 chữ số).',
          'Invalid phone number format (8–20 digits expected).'
        )
      );
      return;
    }
    const profileChanged =
      cleanName !== String(stu.name || '').trim() ||
      cleanPhone !== String(stu.phone || '').trim() ||
      cleanParent !== String(stu.parent_name || '').trim();
    const classChanged = targetCls !== normClassCode;

    if (!profileChanged && !classChanged) {
      setEditingEmail(null);
      return;
    }

    actionInFlightRef.current = true;
    setInlineError(null);
    setIsSavingEdit(true);
    let profileSaved = false;
    try {
      if (profileChanged) {
        await onUpdateStudentProfile({
          email: stu.email,
          name: cleanName,
          phone: cleanPhone,
          parentName: cleanParent,
          code: stu.code,
        });
        profileSaved = true;
      }
      if (classChanged) {
        const prevClasses = getStudentClassList(stu);
        const withoutCurrent = filterToActiveClasses(
          prevClasses.filter((c) => c !== normClassCode)
        );
        const nextClasses = targetCls
          ? Array.from(new Set([...withoutCurrent, targetCls]))
          : withoutCurrent;
        const currPrimary = String(stu.class_code || '').trim().toUpperCase();
        const nextPrimary =
          currPrimary && currPrimary !== normClassCode && nextClasses.includes(currPrimary)
            ? currPrimary
            : targetCls || nextClasses[0] || null;
        await onAddOrUpdateStudentClasses({
          email: stu.email,
          classCode: nextPrimary,
          enrolledClasses: nextClasses,
          prevClasses,
        });
      }
      setEditingEmail(null);
      await refreshRoster();
    } catch (err) {
      if (profileSaved) {
        await refreshRoster().catch(() => {});
        const msg = err instanceof Error ? err.message : String(err || '');
        setInlineError(
          tr(
            `Đã lưu thông tin hồ sơ, nhưng chưa chuyển được lớp${msg ? `: ${msg}` : ''}. Vui lòng thử lại.`,
            `Profile saved, but class transfer failed${msg ? `: ${msg}` : ''}. Please try again.`
          )
        );
      } else {
        setInlineError(
          err instanceof Error
            ? err.message
            : tr('Không thể lưu thay đổi cho học viên.', 'Failed to update student.')
        );
      }
    } finally {
      actionInFlightRef.current = false;
      setIsSavingEdit(false);
    }
  };

  const handleRemoveFromClass = async (stu: KtnStudentRecord) => {
    if (actionInFlightRef.current || isPanelBusy) return;
    actionInFlightRef.current = true;
    setInlineError(null);
    setBusyStudentEmail(stu.email);
    try {
      const prevClasses = getStudentClassList(stu);
      const nextClasses = filterToActiveClasses(
        prevClasses.filter((c) => c !== normClassCode)
      );
      const currPrimary = String(stu.class_code || '').trim().toUpperCase();
      const nextPrimary =
        currPrimary && currPrimary !== normClassCode && nextClasses.includes(currPrimary)
          ? currPrimary
          : nextClasses[0] || null;
      await onAddOrUpdateStudentClasses({
        email: stu.email,
        classCode: nextPrimary,
        enrolledClasses: nextClasses,
        prevClasses,
      });
      const removedEmail = String(stu.email || '').trim().toLowerCase();
      setExistingCandidates((prev) =>
        prev.map((item) =>
          String(item.email || '').trim().toLowerCase() === removedEmail
            ? { ...item, class_code: nextPrimary, enrolledClasses: nextClasses }
            : item
        )
      );
      setConfirmRemoveEmail(null);
      await refreshRoster();
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : tr('Không thể gỡ học viên khỏi lớp.', 'Unable to remove student from class.')
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyStudentEmail(null);
    }
  };

  const handleDeleteStudentAccount = async (stu: KtnStudentRecord) => {
    if (!onDeleteStudentAccount || isOpsManager || actionInFlightRef.current || isPanelBusy) return;
    actionInFlightRef.current = true;
    setInlineError(null);
    setBusyStudentEmail(stu.email);
    try {
      const prevClasses = getStudentClassList(stu);
      await onDeleteStudentAccount({
        email: stu.email,
        action: 'delete',
        confirmDelete: true,
        reason: tr(
          `Xóa tài khoản từ danh sách lớp ${normClassCode}`,
          `Deleted account from class ${normClassCode} roster`
        ),
        prevClasses,
      });
      const deletedEmail = String(stu.email || '').trim().toLowerCase();
      setExistingCandidates((prev) =>
        prev.filter((item) => String(item.email || '').trim().toLowerCase() !== deletedEmail)
      );
      setConfirmDeleteEmail(null);
      await refreshRoster();
    } catch (err) {
      setInlineError(
        err instanceof Error
          ? err.message
          : tr('Không thể xóa tài khoản học viên.', 'Unable to delete student account.')
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyStudentEmail(null);
    }
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || isPanelBusy) return;
    if (editingEmail || confirmRemoveEmail || confirmDeleteEmail || showAddPanel) {
      e.stopPropagation();
      setEditingEmail(null);
      setConfirmRemoveEmail(null);
      setConfirmDeleteEmail(null);
      setShowAddPanel(false);
    }
  };

  const handleQuickSwitchToCreateNew = () => {
    const raw = existingSearch.trim();
    setInlineError(null);
    setAddTab('new');
    if (raw.includes('@')) {
      setNewEmail(raw);
    } else if (raw) {
      setNewName(raw);
    }
  };

  return (
    <div
      data-testid={`class-inline-roster-${normClassCode}`}
      onKeyDown={handlePanelKeyDown}
      className="mt-2 min-w-0 overflow-x-hidden rounded-xl border border-stone-200 bg-white p-2 shadow-2xs sm:p-2.5"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-stone-100 pb-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Users className="h-3.5 w-3.5 shrink-0 text-red-800" />
          <span className="text-xs font-extrabold text-stone-900">
            {tr('Danh sách học viên', 'Class students')}{' '}
            {rosterQuery.isLoading && !rosterQuery.data ? (
              <>
                {typeof classItem.studentCount === 'number'
                  ? `(${classItem.studentCount})`
                  : tr('(đang tải...)', '(loading...)')}
                <Loader2 className="ml-1 inline h-3 w-3 animate-spin text-stone-400" />
              </>
            ) : suspendedCount > 0 ? (
              tr(
                `(${activeRosterCount} đang học · ${suspendedCount} tạm khóa)`,
                `(${activeRosterCount} active · ${suspendedCount} suspended)`
              )
            ) : (
              `(${rosterStudents.length})`
            )}
          </span>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <div className="relative min-w-[150px] flex-1 sm:w-52 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              data-testid={`class-inline-search-${normClassCode}`}
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder={tr('Tìm tên, email, SĐT...', 'Search name, email...')}
              className="min-h-[34px] w-full rounded-lg border border-stone-300 bg-stone-50 pr-2.5 pl-8 text-xs font-medium text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            data-testid={`class-roster-refresh-${normClassCode}`}
            onClick={() => {
              setInlineError(null);
              refreshRoster().catch((err) =>
                addToast({
                  title: tr('Không thể tải lại danh sách', 'Refresh failed'),
                  description: err instanceof Error ? err.message : undefined,
                  variant: 'error',
                })
              );
            }}
            disabled={rosterQuery.isFetching || isPanelBusy}
            aria-label={tr('Tải lại danh sách học viên', 'Refresh class students')}
            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-600 hover:bg-stone-100 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${rosterQuery.isFetching ? 'animate-spin' : ''}`}
            />
          </button>

          <button
            type="button"
            data-testid={`class-roster-add-toggle-${normClassCode}`}
            disabled={isPanelBusy}
            onClick={() => {
              setInlineError(null);
              setEditingEmail(null);
              setConfirmRemoveEmail(null);
              setConfirmDeleteEmail(null);
              setShowAddPanel((prev) => !prev);
            }}
            className={`inline-flex min-h-[34px] w-full shrink-0 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors disabled:opacity-50 sm:w-auto ${
              showAddPanel
                ? 'border border-stone-300 bg-stone-100 text-stone-800'
                : 'bg-red-800 text-white hover:bg-red-900'
            }`}
          >
            {showAddPanel ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span>
              {showAddPanel
                ? tr('Đóng thêm', 'Close')
                : tr('+ Thêm học viên', '+ Add student')}
            </span>
          </button>
        </div>
      </div>

      {inlineError && (
        <div
          data-testid={`class-inline-error-${normClassCode}`}
          className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
        >
          <span>{inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError(null)}
            className="shrink-0 rounded p-0.5 hover:bg-red-100"
            aria-label={tr('Đóng thông báo lỗi', 'Dismiss error')}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Add Student Inline Panel (2 modes: Existing vs Create New) */}
      {showAddPanel && (
        <div
          data-testid={`class-roster-add-panel-${normClassCode}`}
          className="mt-2.5 space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid={`class-roster-add-tab-existing-${normClassCode}`}
              onClick={() => {
                setAddTab('existing');
                setInlineError(null);
              }}
              className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                addTab === 'existing'
                  ? 'bg-red-800 text-white'
                  : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {tr('Chọn học viên có sẵn', 'Pick existing student')}
            </button>
            <button
              type="button"
              data-testid={`class-roster-add-tab-new-${normClassCode}`}
              onClick={() => {
                setAddTab('new');
                setInlineError(null);
              }}
              className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                addTab === 'new'
                  ? 'bg-red-800 text-white'
                  : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {tr('Tạo học viên mới', 'Create new student')}
            </button>
          </div>

          {addTab === 'existing' ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  ref={existingSearchInputRef}
                  type="search"
                  data-testid={`class-roster-existing-search-${normClassCode}`}
                  value={existingSearch}
                  onChange={(e) => setExistingSearch(e.target.value)}
                  placeholder={tr(
                    'Nhập tên, email hoặc mã học viên đã có trong trung tâm...',
                    'Search existing student name, email, or code...'
                  )}
                  className="min-h-[36px] w-full rounded-lg border border-stone-300 bg-white pr-3 pl-8 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              {searchingExisting ? (
                <div className="flex items-center gap-2 py-2 text-xs text-stone-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-red-800" />
                  <span>{tr('Đang tìm học viên...', 'Searching students...')}</span>
                </div>
              ) : searchExistingError ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-red-800">
                  <span>{searchExistingError}</span>
                  <button
                    type="button"
                    onClick={() => setSearchRetryNonce((n) => n + 1)}
                    className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                  >
                    {tr('Thử lại', 'Retry')}
                  </button>
                </div>
              ) : existingCandidates.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-stone-500">
                  <span>
                    {tr(
                      'Không tìm thấy học viên phù hợp. Bạn có thể chuyển sang tab “Tạo học viên mới”.',
                      'No matching students found. Switch to "Create new student" tab.'
                    )}
                  </span>
                  {existingSearch.trim() && (
                    <button
                      type="button"
                      data-testid={`class-roster-quick-switch-new-${normClassCode}`}
                      onClick={handleQuickSwitchToCreateNew}
                      className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                    >
                      <UserPlus className="h-3 w-3" />
                      <span>
                        {tr(
                          `Tạo mới “${existingSearch.trim()}” vào lớp`,
                          `Create "${existingSearch.trim()}" in class`
                        )}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                  {existingCandidates.map((cand) => {
                    const candEmail = String(cand.email || '').trim().toLowerCase();
                    const candClasses = getStudentClassList(cand);
                    const alreadyInThisClass =
                      rosterEmailSet.has(candEmail) || candClasses.includes(normClassCode);
                    const isBusy = addingExistingEmail === candEmail;
                    return (
                      <div
                        key={candEmail || cand.code}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-stone-900">{cand.name}</span>
                            {cand.code && (
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-stone-600">
                                {cand.code}
                              </span>
                            )}
                            {candClasses.length > 0 && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                                {tr('Đang học:', 'Classes:')} {candClasses.join(', ')}
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-stone-500">
                            {cand.email}
                            {cand.phone ? ` · ${cand.phone}` : ''}
                          </p>
                        </div>

                        {alreadyInThisClass ? (
                          <span className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                            <Check className="h-3 w-3" />
                            {tr('Đã có trong lớp', 'In class')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-testid={`class-roster-add-existing-btn-${candEmail}`}
                            disabled={isBusy || isPanelBusy}
                            onClick={() => handleAddExistingStudent(cand)}
                            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserPlus className="h-3 w-3" />
                            )}
                            <span>{tr('Thêm vào lớp', 'Add to class')}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleCreateNewStudent} className="space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  ref={newNameInputRef}
                  type="text"
                  data-testid={`class-roster-new-name-${normClassCode}`}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={tr('Họ tên học viên *', 'Student name *')}
                  className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                />
                <input
                  type="email"
                  data-testid={`class-roster-new-email-${normClassCode}`}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={tr('Email đăng nhập *', 'Login email *')}
                  className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                />
                <input
                  type="tel"
                  data-testid={`class-roster-new-phone-${normClassCode}`}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder={tr('Số điện thoại (không bắt buộc)', 'Phone (optional)')}
                  className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                />
                <input
                  type="text"
                  data-testid={`class-roster-new-parent-${normClassCode}`}
                  value={newParent}
                  onChange={(e) => setNewParent(e.target.value)}
                  placeholder={tr('Tên phụ huynh (không bắt buộc)', 'Parent name (optional)')}
                  className="min-h-[36px] rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              {newEmailTypo?.hasWarning && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <span>{newEmailTypo.message}</span>
                  {newEmailTypo.suggestedEmail && (
                    <button
                      type="button"
                      onClick={() => setNewEmail(newEmailTypo.suggestedEmail!)}
                      className="rounded bg-white px-2 py-0.5 font-bold text-amber-950 shadow-2xs hover:bg-amber-100"
                    >
                      {tr('Sửa nhanh', 'Fix')}
                    </button>
                  )}
                </div>
              )}

              {isNewEmailAlreadyInClass && (
                <div
                  data-testid={`class-roster-new-email-exists-${normClassCode}`}
                  className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    {tr(
                      `Email ${cleanNewEmailLower} đã có trong danh sách lớp ${normClassCode}. Hãy bấm Sửa ở danh sách bên dưới nếu cần cập nhật.`,
                      `${cleanNewEmailLower} is already in ${normClassCode}. Use Edit below to update.`
                    )}
                  </span>
                </div>
              )}

              {duplicateNewStudents.length > 0 && !isNewEmailAlreadyInClass && (
                <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    {tr(
                      `Trong lớp ${normClassCode} đã có học viên tên "${duplicateNewStudents[0].name}" (${duplicateNewStudents[0].email}). Vui lòng kiểm tra tránh tạo trùng.`,
                      `Class ${normClassCode} already has "${duplicateNewStudents[0].name}" (${duplicateNewStudents[0].email}).`
                    )}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isCreatingStudent}
                  onClick={() => setShowAddPanel(false)}
                  className="min-h-[34px] rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid={`class-roster-create-submit-${normClassCode}`}
                  disabled={isCreatingStudent || isPanelBusy}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-red-800 px-3.5 py-1 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  {isCreatingStudent ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isCreatingStudent
                      ? tr('Đang thêm...', 'Adding...')
                      : tr(`Thêm vào lớp ${normClassCode}`, `Add to ${normClassCode}`)}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Roster Content */}
      <div className="mt-2.5">
        {rosterQuery.isLoading ? (
          <div
            data-testid={`class-inline-loading-${normClassCode}`}
            className="flex items-center justify-center gap-2 py-5 text-xs font-semibold text-stone-500"
          >
            <Loader2 className="h-4 w-4 animate-spin text-red-800" />
            <span>{tr('Đang tải danh sách học viên...', 'Loading students...')}</span>
          </div>
        ) : rosterQuery.isError ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50/60 p-4 text-center">
            <p className="text-xs font-semibold text-red-800">
              {rosterQuery.error instanceof Error
                ? rosterQuery.error.message
                : tr('Không tải được danh sách học viên.', 'Unable to load students.')}
            </p>
            <button
              type="button"
              onClick={() => refreshRoster()}
              className="rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
            >
              {tr('Thử lại', 'Retry')}
            </button>
          </div>
        ) : filteredRosterStudents.length === 0 ? (
          <div
            data-testid={`class-inline-empty-${normClassCode}`}
            className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-3 py-5 text-center text-xs text-stone-500"
          >
            {rosterStudents.length === 0
              ? tr(
                  `Lớp ${normClassCode} chưa có học viên nào. Bấm “+ Thêm học viên” để xếp học viên có sẵn hoặc tạo mới.`,
                  `No students in ${normClassCode} yet. Click "+ Add student" to assign or create one.`
                )
              : tr('Không tìm thấy học viên khớp từ khóa.', 'No matching students found.')}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredRosterStudents.map((stu, idx) => {
              const stuEmail = String(stu.email || '').trim().toLowerCase();
              const statusMeta = getStudentStatusMeta(stu, tr);
              const otherClasses = getStudentClassList(stu).filter(
                (c) => c !== normClassCode
              );
              const isEditingThis = editingEmail === stu.email;
              const isConfirmingRemove = confirmRemoveEmail === stu.email;
              const isConfirmingDelete = confirmDeleteEmail === stu.email;
              const isBusyThis = busyStudentEmail === stu.email;
              const isJustAdded = recentlyAddedEmail === stuEmail;

              return (
                <div
                  key={stuEmail || `${stu.code}-${idx}`}
                  data-testid={`class-inline-student-row-${normClassCode}-${stuEmail}`}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    isJustAdded
                      ? 'border-emerald-300 bg-emerald-50/50 ring-1 ring-emerald-200'
                      : 'border-stone-200 bg-stone-50/60 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded bg-white px-1 font-mono text-[10px] font-bold text-stone-600 shadow-2xs">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-extrabold text-stone-900">
                          {stu.name || tr('Chưa có tên', 'Unnamed')}
                        </span>
                        {isJustAdded && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            {tr('Vừa thêm', 'Just added')}
                          </span>
                        )}
                        {stu.code && (
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-600">
                            {stu.code}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {otherClasses.length > 0 && (
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                            {tr('Thêm lớp:', 'Also in:')} {otherClasses.join(', ')}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-stone-600">
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <Mail className="h-3 w-3 shrink-0 text-red-800" />
                          <span className="break-all font-mono font-semibold text-stone-800">
                            {stu.email}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(stu.email)}
                            aria-label={tr('Sao chép email', 'Copy email')}
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-stone-500 hover:bg-white hover:text-stone-900"
                          >
                            {copiedEmail === stu.email ? (
                              <Check className="h-3 w-3 text-emerald-700" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </span>
                        {stu.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-stone-400" />
                            <span>{stu.phone}</span>
                          </span>
                        )}
                        {stu.parent_name && (
                          <span className="text-stone-500">
                            {tr('Phụ huynh:', 'Parent:')} {stu.parent_name}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex w-full items-center gap-1 sm:w-auto sm:shrink-0 sm:gap-1.5">
                      <button
                        type="button"
                        data-testid={`class-inline-edit-btn-${stuEmail}`}
                        disabled={isPanelBusy && !isEditingThis}
                        onClick={() => {
                          if (isSavingEdit) return;
                          if (isEditingThis) {
                            setEditingEmail(null);
                          } else {
                            openEditRow(stu);
                          }
                        }}
                        className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-50 sm:min-h-[32px] sm:flex-initial sm:px-2.5"
                      >
                        <Edit3 className="h-3 w-3 shrink-0 text-red-800" />
                        <span>{tr('Sửa', 'Edit')}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`class-inline-remove-btn-${stuEmail}`}
                        disabled={isBusyThis || isPanelBusy}
                        onClick={() => {
                          setInlineError(null);
                          setShowAddPanel(false);
                          setEditingEmail(null);
                          setConfirmDeleteEmail(null);
                          setConfirmRemoveEmail(
                            isConfirmingRemove ? null : stu.email
                          );
                        }}
                        className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50 sm:min-h-[32px] sm:flex-initial sm:px-2.5"
                      >
                        <UserMinus className="h-3 w-3 shrink-0" />
                        <span className="sm:hidden">{tr('Gỡ lớp', 'Remove')}</span>
                        <span className="hidden sm:inline">{tr('Gỡ khỏi lớp', 'Remove')}</span>
                      </button>

                      {!isOpsManager && onDeleteStudentAccount && (
                        <button
                          type="button"
                          data-testid={`class-inline-delete-btn-${stuEmail}`}
                          disabled={isBusyThis || isPanelBusy}
                          onClick={() => {
                            setInlineError(null);
                            setShowAddPanel(false);
                            setEditingEmail(null);
                            setConfirmRemoveEmail(null);
                            setConfirmDeleteEmail(
                              isConfirmingDelete ? null : stu.email
                            );
                          }}
                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-800 hover:bg-red-50 disabled:opacity-50 sm:min-h-[32px] sm:flex-initial sm:px-2.5"
                        >
                          <Trash2 className="h-3 w-3 shrink-0" />
                          <span>{tr('Xóa', 'Delete')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`class-inline-profile-btn-${stuEmail}`}
                        disabled={isPanelBusy}
                        onClick={() => onOpenStudentProfile(stu)}
                        className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50 sm:min-h-[32px] sm:flex-initial sm:px-2.5"
                        title={tr('Mở hồ sơ đầy đủ (khóa học video, mật khẩu...)', 'Open full profile')}
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span>{tr('Hồ sơ', 'Profile')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline Edit + Quick Class Transfer Form */}
                  {isEditingThis && (
                    <form
                      onSubmit={(e) => handleSaveEditRow(e, stu)}
                      data-testid={`class-inline-edit-form-${stuEmail}`}
                      className="mt-2.5 space-y-2 rounded-lg border border-stone-200 bg-white p-2.5"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-stone-600">
                            {tr('Họ tên học viên', 'Student name')}
                          </label>
                          <input
                            ref={editNameInputRef}
                            type="text"
                            data-testid={`class-inline-edit-name-${stuEmail}`}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="min-h-[34px] w-full rounded-lg border border-stone-300 px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-stone-600">
                            {tr('Số điện thoại', 'Phone')}
                          </label>
                          <input
                            type="tel"
                            data-testid={`class-inline-edit-phone-${stuEmail}`}
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            className="min-h-[34px] w-full rounded-lg border border-stone-300 px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-stone-600">
                            {tr('Tên phụ huynh', 'Parent name')}
                          </label>
                          <input
                            type="text"
                            data-testid={`class-inline-edit-parent-${stuEmail}`}
                            value={editParent}
                            onChange={(e) => setEditParent(e.target.value)}
                            className="min-h-[34px] w-full rounded-lg border border-stone-300 px-2.5 text-xs font-medium text-stone-900 focus:border-red-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold text-stone-600">
                            {tr('Chuyển lớp', 'Move class')}
                          </label>
                          <SearchableEntityCombobox
                            compact
                            value={editTargetClass}
                            onChange={(nextVal) => setEditTargetClass(nextVal)}
                            selectTestId={`class-inline-edit-class-${stuEmail}`}
                            ariaLabel={tr('Chuyển lớp', 'Move class')}
                            placeholder={tr('Gõ mã hoặc tên lớp...', 'Type class code or name...')}
                            options={[
                              {
                                value: '',
                                label: tr('— Bỏ xếp lớp này —', '— Unassign from this class —'),
                                isPinned: true,
                              },
                              ...activeTargetClasses.map((clsOption) => {
                                const optCode = clsOption.id.toUpperCase();
                                const isOtherEnrolled = otherClasses.includes(optCode);
                                return {
                                  value: optCode,
                                  label: `${clsOption.id} · ${clsOption.name}${
                                    isOtherEnrolled ? ` ${tr('(đang học)', '(enrolled)')}` : ''
                                  }`,
                                  badge: optCode === normClassCode ? tr('Hiện tại', 'Current') : undefined,
                                  isPinned: optCode === normClassCode || isOtherEnrolled,
                                  searchText: `${clsOption.id} ${clsOption.name}`,
                                };
                              }),
                            ]}
                          />
                        </div>
                      </div>

                      {stu.phone && !editPhone.trim() && (
                        <p className="text-[11px] text-stone-500">
                          {tr(
                            `Bỏ trống và bấm Lưu sẽ xóa SĐT cũ (${stu.phone}) khỏi hồ sơ.`,
                            `Leave empty and Save to remove the old phone (${stu.phone}).`
                          )}
                        </p>
                      )}

                      {editTargetClass !== normClassCode && (
                        <p
                          data-testid={`class-inline-transfer-hint-${stuEmail}`}
                          className="rounded-md bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-900"
                        >
                          {editTargetClass === ''
                            ? tr(
                                `Sẽ gỡ khỏi lớp ${normClassCode} (giữ nguyên tài khoản, khóa học video và các lớp khác nếu có).`,
                                `Will unassign from ${normClassCode} (account, video courses, and other classes stay intact).`
                              )
                            : otherClasses.includes(editTargetClass)
                              ? tr(
                                  `Học viên đã học lớp ${editTargetClass} — lưu sẽ gỡ khỏi lớp ${normClassCode}.`,
                                  `Student is already in ${editTargetClass} — saving will remove from ${normClassCode}.`
                                )
                              : otherClasses.length > 0
                                ? tr(
                                    `Đổi lớp ${normClassCode} → ${editTargetClass} (giữ nguyên: ${otherClasses.join(', ')}).`,
                                    `Move ${normClassCode} → ${editTargetClass} (keeping: ${otherClasses.join(', ')}).`
                                  )
                                : tr(
                                    `Chuyển từ lớp ${normClassCode} → ${editTargetClass}.`,
                                    `Transfer from ${normClassCode} → ${editTargetClass}.`
                                  )}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingEdit}
                          onClick={() => setEditingEmail(null)}
                          className="min-h-[32px] rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                        <button
                          type="submit"
                          data-testid={`class-inline-save-edit-btn-${stuEmail}`}
                          disabled={isSavingEdit || isPanelBusy}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                        >
                          {isSavingEdit && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>{isSavingEdit ? tr('Đang lưu...', 'Saving...') : tr('Lưu thay đổi', 'Save')}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Confirm Remove from Class */}
                  {isConfirmingRemove && (
                    <div
                      data-testid={`class-inline-confirm-remove-box-${stuEmail}`}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
                    >
                      <span>
                        {tr(
                          `Gỡ ${stu.name} khỏi lớp ${normClassCode}? (Tài khoản và khóa học video vẫn giữ nguyên.)`,
                          `Remove ${stu.name} from ${normClassCode}? (Account and video courses stay intact.)`
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusyThis}
                          onClick={() => setConfirmRemoveEmail(null)}
                          className="min-h-[30px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 disabled:opacity-50"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          data-testid={`class-inline-confirm-remove-btn-${stuEmail}`}
                          disabled={isBusyThis || isPanelBusy}
                          onClick={() => handleRemoveFromClass(stu)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                        >
                          {isBusyThis && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>{tr('Xác nhận gỡ', 'Confirm remove')}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Confirm Delete Student Account (Senior Admin only) */}
                  {isConfirmingDelete && !isOpsManager && (
                    <div
                      data-testid={`class-inline-confirm-delete-box-${stuEmail}`}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-950"
                    >
                      <span>
                        {tr(
                          `Xóa tài khoản học viên ${stu.name} (${stu.email}) khỏi danh sách đang hoạt động?`,
                          `Delete student account ${stu.name} (${stu.email}) from active list?`
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusyThis}
                          onClick={() => setConfirmDeleteEmail(null)}
                          className="min-h-[30px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 disabled:opacity-50"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          data-testid={`class-inline-confirm-delete-btn-${stuEmail}`}
                          disabled={isBusyThis || isPanelBusy}
                          onClick={() => handleDeleteStudentAccount(stu)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                        >
                          {isBusyThis && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>{tr('Xác nhận xóa', 'Confirm delete')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {onCollapse && filteredRosterStudents.length >= 4 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  data-testid={`class-inline-collapse-bottom-${normClassCode}`}
                  onClick={onCollapse}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>
                    {tr(
                      `Thu gọn danh sách lớp ${normClassCode}`,
                      `Collapse ${normClassCode} roster`
                    )}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
