import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TeacherAssignmentsPanel } from '@/features/admin/components/TeacherAssignmentsPanel';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnTeacherRecord, KtnTeachingAssignment } from '@/types/ktn.types';

const MOCK_TEACHERS: KtnTeacherRecord[] = [
  {
    code: 'GV-KTN-3913',
    name: 'test',
    email: 'test@khongtunhi.com',
    active: true,
    status: 'active',
    assigned_classes: [],
  },
  {
    code: 'GV-KTN-6039',
    name: 'Cô Trần Phương Anh',
    email: 'phuonganh@khongtunhi.com',
    active: true,
    status: 'active',
    assigned_classes: [],
  },
  {
    code: 'GV005',
    name: 'Cô Linh SCP',
    email: 'linh.scp@khongtunhi.com',
    active: true,
    status: 'active',
    assigned_classes: [],
  },
  {
    code: 'GV001',
    name: 'Cô Đặng Thùy Dương',
    email: 'thuyduong@khongtunhi.com',
    active: true,
    status: 'active',
    assigned_classes: [],
  },
  {
    code: 'GV-KTN-6850',
    name: 'Nguyễn Thị Nga - văn cấp 2',
    email: 'nga.van2@khongtunhi.com',
    active: true,
    status: 'active',
    assigned_classes: [],
  },
];

const BASE_ASSIGNMENT: KtnTeachingAssignment = {
  id: 'SUB-BASE',
  assignmentType: 'substitute',
  status: 'pending_assign',
  classCode: 'LO2-N16',
  className: 'Lộ 2 N16',
  sessionNum: 20,
  sessionDate: '2026-12-25',
  startTime: '20:00',
  endTime: '21:00',
  originalTeacherEmail: 'phuonganh@khongtunhi.com',
  originalTeacherName: 'Cô Trần Phương Anh',
  assignedTeacherEmail: '',
  assignedTeacherName: '',
  requestReason: '',
  requestedByEmail: 'phuonganh@khongtunhi.com',
  requestedAt: '2026-12-22T10:00:00Z',
  assignedByEmail: '',
  assignedAt: null,
  meetingUrl: '',
  proofImageUrl: '',
  recordingUrl: '',
  completedAt: null,
  trialStudentName: '',
  trialLevelNote: '',
  notes: '',
  createdAt: '2026-12-22T10:00:00Z',
  updatedAt: '2026-12-22T10:00:00Z',
} as KtnTeachingAssignment;

const MOCK_ASSIGNMENTS: KtnTeachingAssignment[] = [
  {
    ...BASE_ASSIGNMENT,
    id: 'SUB-101',
    classCode: 'LO2-N16',
    sessionNum: 20,
    sessionDate: '2026-12-25',
    startTime: '20:00',
    endTime: '21:00',
    originalTeacherEmail: 'phuonganh@khongtunhi.com',
    originalTeacherName: 'Cô Trần Phương Anh',
    requestReason: 'Bận công tác',
  },
  {
    ...BASE_ASSIGNMENT,
    id: 'SUB-102',
    classCode: 'HSK1-08',
    sessionNum: 5,
    sessionDate: '2026-12-26',
    startTime: '18:30',
    endTime: '19:45',
    originalTeacherEmail: 'linh.scp@khongtunhi.com',
    originalTeacherName: 'Cô Linh SCP',
    requestReason: 'Xin nghỉ phép',
  },
];

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TeacherAssignmentsPanel isDemoMode={false} />
    </QueryClientProvider>
  );
}

describe('TeacherAssignmentsPanel — Type-to-Filter SearchableTeacherCombobox (v3.14.22)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    useUiStore.setState({ lang: 'vi', toasts: [] });
    vi.spyOn(ktnApi, 'getTeachers').mockResolvedValue(MOCK_TEACHERS);
    vi.spyOn(ktnApi, 'getAdminTeachingAssignments').mockResolvedValue({
      ok: true,
      items: MOCK_ASSIGNMENTS,
      pendingSubstituteCount: 2,
    });
  });

  it('1. Filters substitute teachers incrementally without diacritics, sorts test accounts last, excludes original teacher, and assigns cleanly', async () => {
    const assignSpy = vi.spyOn(ktnApi, 'assignSubstituteTeacher').mockResolvedValue({
      ok: true,
      assignment: {
        ...MOCK_ASSIGNMENTS[0],
        status: 'assigned',
        assignedTeacherEmail: 'linh.scp@khongtunhi.com',
        assignedTeacherName: 'Cô Linh SCP',
      },
    });

    renderPanel();

    const subInput = await screen.findByTestId('assign-sub-combobox-SUB-101-input');
    const assignBtn = screen.getByTestId('assign-sub-btn-SUB-101') as HTMLButtonElement;
    expect(assignBtn.disabled).toBe(true);

    // Open dropdown on click -> excludes original teacher (Cô Trần Phương Anh) and places 'test' at bottom
    fireEvent.click(subInput);
    const dropdown = screen.getByTestId('assign-sub-combobox-SUB-101-dropdown');
    const allOpts = within(dropdown).getAllByRole('option');
    expect(allOpts).toHaveLength(4); // 5 active minus original teacher Cô Trần Phương Anh
    expect(within(dropdown).queryByText('Cô Trần Phương Anh')).not.toBeInTheDocument();
    expect(allOpts[allOpts.length - 1]).toHaveAttribute('data-teacher-email', 'test@khongtunhi.com');

    // Type diacritic-free partial query 'thuy duong' -> narrows to 1 option
    fireEvent.change(subInput, { target: { value: 'thuy duong' } });
    expect(within(dropdown).getAllByRole('option')).toHaveLength(1);
    expect(within(dropdown).getByText(/Tìm thấy 1\/4 giáo viên/)).toBeInTheDocument();

    // Type code 'gv005' -> narrows to Cô Linh SCP and select via Enter
    fireEvent.change(subInput, { target: { value: 'gv005' } });
    expect(within(dropdown).getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(subInput, { key: 'Enter', code: 'Enter' });

    // Input shows Name + Code and enables Assign Now button
    expect((subInput as HTMLInputElement).value).toBe('Cô Linh SCP (GV005)');
    expect(assignBtn.disabled).toBe(false);

    fireEvent.click(assignBtn);
    await waitFor(() => {
      expect(assignSpy).toHaveBeenCalledWith({
        assignmentId: 'SUB-101',
        teacherEmail: 'linh.scp@khongtunhi.com',
      });
    });
  });

  it('2. Filters trial class teacher via combobox without premature form submission on Enter, supports 1-tap clear, and submits trial session', async () => {
    const createTrialSpy = vi.spyOn(ktnApi, 'createTrialAssignment').mockResolvedValue({
      ok: true,
      assignment: {
        ...BASE_ASSIGNMENT,
        id: 'TRIAL-201',
        assignmentType: 'trial',
        status: 'assigned',
        classCode: 'TRIAL',
        sessionDate: '2026-12-27',
        startTime: '19:30',
        endTime: '20:15',
        originalTeacherEmail: 'thuyduong@khongtunhi.com',
        assignedTeacherEmail: 'thuyduong@khongtunhi.com',
        assignedTeacherName: 'Cô Đặng Thùy Dương',
        trialStudentName: 'Bé Minh Anh',
      },
    });

    renderPanel();

    const trialInput = await screen.findByTestId('trial-teacher-combobox-input');
    await waitFor(() => {
      expect(screen.getByTestId('trial-teacher-select').querySelectorAll('option').length).toBe(6);
    });

    // Type 'van cap 2' and press Enter -> selects teacher WITHOUT triggering trial form validation error!
    fireEvent.change(trialInput, { target: { value: 'van cap 2' } });
    fireEvent.keyDown(trialInput, { key: 'Enter', code: 'Enter' });

    expect((trialInput as HTMLInputElement).value).toBe('Nguyễn Thị Nga - văn cấp 2 (GV-KTN-6850)');
    expect(screen.queryByText(/Vui lòng nhập tên học viên học thử/)).not.toBeInTheDocument();

    // 1-tap clear button clears selection and reopens dropdown to pick Cô Đặng Thùy Dương
    const clearBtn = screen.getByTestId('trial-teacher-combobox-clear');
    fireEvent.click(clearBtn);
    expect((trialInput as HTMLInputElement).value).toBe('');

    fireEvent.change(trialInput, { target: { value: 'GV001' } });
    fireEvent.click(screen.getByTestId('trial-teacher-combobox-option-thuyduong@khongtunhi.com'));
    expect((trialInput as HTMLInputElement).value).toBe('Cô Đặng Thùy Dương (GV001)');

    // Fill student name & submit form
    fireEvent.change(screen.getByTestId('trial-student-input'), {
      target: { value: 'Bé Minh Anh (8 tuổi)' },
    });
    fireEvent.click(screen.getByTestId('trial-submit-btn'));

    await waitFor(() => {
      expect(createTrialSpy).toHaveBeenCalledTimes(1);
    });
    expect(createTrialSpy.mock.calls[0][0]).toMatchObject({
      teacherEmail: 'thuyduong@khongtunhi.com',
      trialStudentName: 'Bé Minh Anh (8 tuổi)',
    });
  });

  it('3. Handles empty match state, Escape rollback, and upward viewport auto-flip near bottom edge', async () => {
    renderPanel();

    const secondCardInput = await screen.findByTestId('assign-sub-combobox-SUB-102-input');
    const secondWrapper = screen.getByTestId('assign-sub-combobox-SUB-102');

    // Mock bottom-of-viewport position so spaceBelow < 235 and top > 250
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    vi.spyOn(secondWrapper, 'getBoundingClientRect').mockReturnValue({
      top: 680,
      bottom: 720,
      left: 40,
      right: 440,
      width: 400,
      height: 40,
      x: 40,
      y: 680,
      toJSON: () => ({}),
    });

    fireEvent.click(secondCardInput);
    const dropdown = screen.getByTestId('assign-sub-combobox-SUB-102-dropdown');
    expect(dropdown.className).toContain('bottom-full');

    // Empty search shows friendly message
    fireEvent.change(secondCardInput, { target: { value: 'khong-co-gv-999' } });
    expect(screen.getByTestId('assign-sub-combobox-SUB-102-empty-state')).toBeInTheDocument();

    // Escape closes cleanly without selecting anything
    fireEvent.keyDown(secondCardInput, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByTestId('assign-sub-combobox-SUB-102-dropdown')).not.toBeInTheDocument();
    expect((secondCardInput as HTMLInputElement).value).toBe('');
  });

  it('4. Caps pending queue to 3 cards & history table to 10 non-cancelled rows by default, flags overdue uncompleted rows, and filters cancelled/search cleanly', async () => {
    const pendingItems: KtnTeachingAssignment[] = [
      {
        ...BASE_ASSIGNMENT,
        id: 'PEND-PAST-1',
        status: 'pending_assign',
        classCode: 'LO2-N10',
        sessionNum: 2,
        sessionDate: '2020-01-10',
        requestReason: 'Lý do xin nghỉ dạy thay dài để kiểm tra cắt gọn 1 dòng',
      },
      {
        ...BASE_ASSIGNMENT,
        id: 'PEND-PAST-2',
        status: 'pending_assign',
        classCode: 'LO2-N16',
        sessionNum: 20,
        sessionDate: '2020-01-15',
      },
      {
        ...BASE_ASSIGNMENT,
        id: 'PEND-PAST-3',
        status: 'pending_assign',
        classCode: 'LO2-N16',
        sessionNum: 21,
        sessionDate: '2020-01-17',
      },
      {
        ...BASE_ASSIGNMENT,
        id: 'PEND-FUTURE-1',
        status: 'pending_assign',
        classCode: 'HSK2-99',
        sessionNum: 8,
        sessionDate: '2099-12-30',
      },
    ];

    const historyPool: KtnTeachingAssignment[] = Array.from({ length: 12 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return {
        ...BASE_ASSIGNMENT,
        id: `HIST-${idx + 1}`,
        assignmentType: idx % 3 === 0 ? 'trial' : 'substitute',
        status: idx === 11 ? 'assigned' : 'completed',
        classCode: `CLS-${day}`,
        sessionNum: idx + 5,
        sessionDate: `2020-05-${day}`,
        assignedTeacherEmail: 'linh.scp@khongtunhi.com',
        assignedTeacherName: idx === 11 ? 'Cô Thúy Hằng' : 'Cô Linh SCP',
        trialStudentName: idx % 3 === 0 ? `Bé Học Thử ${day}` : '',
        proofImageUrl: idx === 11 ? '' : '/media/proof-sample.jpg',
      };
    });

    const cancelledItem: KtnTeachingAssignment = {
      ...BASE_ASSIGNMENT,
      id: 'HIST-CANCEL-1',
      assignmentType: 'substitute',
      status: 'cancelled',
      classCode: 'LO2-CANCEL',
      sessionDate: '2020-05-25',
    };

    vi.spyOn(ktnApi, 'getAdminTeachingAssignments').mockResolvedValue({
      ok: true,
      items: [...pendingItems, ...historyPool, cancelledItem],
      pendingSubstituteCount: 4,
    });

    renderPanel();

    // Pending queue paginates 3 cards/page, putting upcoming PEND-FUTURE-1 first and tagging past items
    expect(await screen.findByTestId('pending-sub-card-PEND-FUTURE-1')).toBeInTheDocument();
    expect(screen.getByTestId('assignments-pending-past-count')).toHaveTextContent('3 quá ngày');
    expect(screen.queryByTestId('pending-sub-card-PEND-PAST-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('assignments-pending-pagination-summary')).toHaveTextContent(
      '1–3 / 4 yêu cầu'
    );

    fireEvent.click(screen.getByTestId('assignments-pending-pagination-page-2'));
    expect(screen.getByTestId('pending-sub-card-PEND-PAST-1')).toBeInTheDocument();
    expect(screen.queryByTestId('pending-sub-card-PEND-FUTURE-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('pending-sub-past-badge-PEND-PAST-1')).toHaveTextContent('Quá ngày');
    expect(screen.getByTestId('assignments-pending-pagination-summary')).toHaveTextContent(
      '4–4 / 4 yêu cầu'
    );

    // History table hides cancelled by default and paginates 12 active rows at 10/page (page 1: HIST-12 .. HIST-3)
    expect(screen.queryByTestId('assignment-history-row-HIST-CANCEL-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('assignment-history-row-HIST-12')).toBeInTheDocument();
    expect(screen.queryByTestId('assignment-history-row-HIST-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('assignment-history-row-HIST-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('assignments-history-pagination-summary')).toHaveTextContent(
      '1–10 / 12 buổi'
    );

    // Past-date assigned row HIST-12 shows overdue missing-proof badge
    expect(screen.getByTestId('assignment-overdue-badge-HIST-12')).toHaveTextContent(
      'Quá ngày · Chưa nộp công'
    );

    // Navigate to page 2 -> shows remaining 2 oldest rows (HIST-2 & HIST-1) without bloating height
    fireEvent.click(screen.getByTestId('assignments-history-pagination-page-2'));
    expect(screen.getByTestId('assignment-history-row-HIST-1')).toBeInTheDocument();
    expect(screen.getByTestId('assignment-history-row-HIST-2')).toBeInTheDocument();
    expect(screen.queryByTestId('assignment-history-row-HIST-12')).not.toBeInTheDocument();
    expect(screen.getByTestId('assignments-history-pagination-summary')).toHaveTextContent(
      '11–12 / 12 buổi'
    );

    // Filter overdue -> resets to page 1 with only HIST-12
    fireEvent.click(screen.getByTestId('assignments-history-filter-overdue'));
    expect(screen.getByTestId('assignment-history-row-HIST-12')).toBeInTheDocument();
    expect(screen.queryByTestId('assignment-history-row-HIST-11')).not.toBeInTheDocument();

    // Filter cancelled -> shows HIST-CANCEL-1
    fireEvent.click(screen.getByTestId('assignments-history-filter-cancelled'));
    expect(screen.getByTestId('assignment-history-row-HIST-CANCEL-1')).toBeInTheDocument();

    // Switch back to All + diacritic-free search 'thuy hang' -> finds HIST-12 immediately
    fireEvent.click(screen.getByTestId('assignments-history-filter-all'));
    fireEvent.change(screen.getByTestId('assignments-history-search-input'), {
      target: { value: 'thuy hang' },
    });
    expect(screen.getByTestId('assignment-history-row-HIST-12')).toBeInTheDocument();
    expect(screen.queryByTestId('assignment-history-row-HIST-10')).not.toBeInTheDocument();
  });
});
