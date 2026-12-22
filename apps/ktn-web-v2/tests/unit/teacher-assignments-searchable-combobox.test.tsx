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
});
