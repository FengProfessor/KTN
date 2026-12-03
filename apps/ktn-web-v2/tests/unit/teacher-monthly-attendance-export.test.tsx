import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  buildTeacherAttendanceExportCsv,
  buildTeacherAttendanceExportXlsx,
  downloadTeacherAttendanceCsv,
  downloadTeacherAttendanceXlsx,
  filterMonthlyAttendanceSummary,
  getTeacherAttendanceExportFilename,
  getTeacherAttendanceXlsxFilename,
} from '@/features/admin/utils/teacherAttendanceExport';
import { TeacherMonthlyAttendancePanel } from '@/features/admin/components/TeacherMonthlyAttendancePanel';
import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { TeacherDetailDrawer } from '@/features/admin/components/TeacherDetailDrawer';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type {
  KtnMonthlyAttendanceSummaryResponse,
  KtnTeacherRecord,
} from '@/types/ktn.types';

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

function makeSampleSummary(): KtnMonthlyAttendanceSummaryResponse {
  return {
    ok: true,
    month: '2026-11',
    generatedAt: '2026-11-30T15:00:00.000Z',
    kpi: {
      totalTeachers: 3,
      totalScheduledPastSessions: 12,
      totalCountedSessions: 9,
      totalUncompletedExcluded: 3,
      totalPostponedExcluded: 1,
      teachersWithMissingConfirmations: 2,
    },
    items: [
      {
        teacherCode: '008',
        teacherEmail: 'lananh@khongtunhi.com',
        teacherName: 'Cô "Lan, Anh"',
        assignedClasses: ['YCT1-02'],
        scheduledTotalCount: 6,
        scheduledPastCount: 5,
        upcomingScheduledCount: 1,
        completedCountedCount: 4,
        uncompletedExcludedCount: 1,
        postponedExcludedCount: 1,
        extraTaughtCount: 0,
        reconciliationStatus: 'incomplete',
        reconciliationLabel: 'Thiếu 1 buổi chưa xác nhận',
        lastConfirmedAt: '2026-11-28T10:00:00.000Z',
      },
      {
        teacherCode: 'GV009',
        teacherEmail: 'quanghuy@khongtunhi.com',
        teacherName: 'Thầy Quang Huy',
        assignedClasses: ['HSK2-03'],
        scheduledTotalCount: 5,
        scheduledPastCount: 5,
        upcomingScheduledCount: 0,
        completedCountedCount: 5,
        uncompletedExcludedCount: 0,
        postponedExcludedCount: 0,
        extraTaughtCount: 0,
        reconciliationStatus: 'complete',
        reconciliationLabel: 'Đã đối soát đủ',
        lastConfirmedAt: '2026-11-29T12:00:00.000Z',
      },
      {
        teacherCode: 'GV-UN1',
        teacherEmail: '',
        teacherName: 'Chưa phân công (HSK1-05)',
        assignedClasses: ['HSK1-05'],
        scheduledTotalCount: 2,
        scheduledPastCount: 2,
        upcomingScheduledCount: 0,
        completedCountedCount: 0,
        uncompletedExcludedCount: 2,
        postponedExcludedCount: 0,
        extraTaughtCount: 0,
        reconciliationStatus: 'incomplete',
        reconciliationLabel: 'Thiếu 2 buổi chưa xác nhận',
        lastConfirmedAt: null,
      },
    ],
    sessionDetails: [
      {
        id: 'det-1',
        classCode: 'YCT1-02',
        className: 'YCT1 Thiếu nhi',
        teacherCode: '008',
        teacherEmail: 'lananh@khongtunhi.com',
        teacherName: 'Cô "Lan, Anh"',
        sessionNum: 4,
        sessionDate: '2026-11-20',
        startTime: '18:00',
        endTime: '19:30',
        sessionType: 'scheduled',
        sessionStatus: 'taught',
        isCountedForPayroll: true,
        countedValue: 1,
        exclusionReason: '',
        taughtAt: '2026-11-20T13:00:00.000Z',
        taughtByEmail: 'lananh@khongtunhi.com',
        updatedBy: 'lananh@khongtunhi.com',
        notes: '=SUM(A1:A5)',
      },
      {
        id: 'det-2',
        classCode: 'YCT1-02',
        className: '+cmd|calc',
        teacherCode: '008',
        teacherEmail: 'lananh@khongtunhi.com',
        teacherName: 'Cô "Lan, Anh"',
        sessionNum: 5,
        sessionDate: '2026-11-24',
        startTime: '18:00',
        endTime: '19:30',
        sessionType: 'scheduled',
        sessionStatus: 'uncompleted_excluded',
        isCountedForPayroll: false,
        countedValue: 0,
        exclusionReason: 'Chưa xác nhận hoàn thành - Không tính công',
        taughtAt: null,
        taughtByEmail: '',
        updatedBy: '',
        notes: '',
      },
      {
        id: 'det-3',
        classCode: 'YCT1-02',
        className: 'YCT1 Thiếu nhi',
        teacherCode: '008',
        teacherEmail: 'lananh@khongtunhi.com',
        teacherName: 'Cô "Lan, Anh"',
        sessionNum: 3,
        sessionDate: '2026-11-15',
        startTime: '18:00',
        endTime: '19:30',
        sessionType: 'scheduled',
        sessionStatus: 'postponed_cancelled',
        isCountedForPayroll: false,
        countedValue: 0,
        exclusionReason: '@IMPORTXML("http://bad")',
        taughtAt: null,
        taughtByEmail: '',
        updatedBy: 'admin@khongtunhi.com',
        notes: '-1+1',
      },
      {
        id: 'det-4',
        classCode: 'HSK2-03',
        className: 'HSK2 Giao tiếp',
        teacherCode: 'GV009',
        teacherEmail: 'quanghuy@khongtunhi.com',
        teacherName: 'Thầy Quang Huy',
        sessionNum: 9,
        sessionDate: '2026-11-26',
        startTime: '20:00',
        endTime: '21:30',
        sessionType: 'scheduled',
        sessionStatus: 'taught',
        isCountedForPayroll: true,
        countedValue: 1,
        exclusionReason: '',
        taughtAt: '2026-11-26T14:40:00.000Z',
        taughtByEmail: 'quanghuy@khongtunhi.com',
        updatedBy: 'quanghuy@khongtunhi.com',
        notes: 'Ôn tập bài 9',
      },
      {
        id: 'det-5',
        classCode: 'HSK1-05',
        className: 'HSK1 Tối T2-T4',
        teacherCode: 'GV-UN1',
        teacherEmail: '',
        teacherName: 'Chưa phân công (HSK1-05)',
        sessionNum: 1,
        sessionDate: '2026-11-25',
        startTime: '19:00',
        endTime: '20:30',
        sessionType: 'scheduled',
        sessionStatus: 'uncompleted_excluded',
        isCountedForPayroll: false,
        countedValue: 0,
        exclusionReason: 'Chưa xác nhận hoàn thành - Không tính công',
        taughtAt: null,
        taughtByEmail: '',
        updatedBy: '',
        notes: '',
      },
    ],
  };
}

describe('M3 Monthly Teacher Attendance Summary & Spreadsheet Export', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ lang: 'vi', isDemoMode: false, toasts: [], notifDropdownOpen: false });
    useAuthStore.setState({
      user: {
        id: 'ADM-01',
        code: 'ADMIN-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });
  });

  it('1. Builds valid 3-sheet .xlsx workbook + UTF-8 BOM CSV without double-counting and preserves operator audit trail & leading-zero codes', () => {
    const summary = makeSampleSummary();

    // 1A. Real 3-sheet .xlsx verification (PK\x03\x04 ZIP header + 3 sheet names + formula guard + TongHop_TheoLop)
    const xlsxBytes = buildTeacherAttendanceExportXlsx(summary);
    expect(xlsxBytes[0]).toBe(0x50); // 'P'
    expect(xlsxBytes[1]).toBe(0x4b); // 'K'
    expect(xlsxBytes[2]).toBe(0x03);
    expect(xlsxBytes[3]).toBe(0x04);
    const xlsxRawAscii = new TextDecoder('utf-8', { fatal: false }).decode(xlsxBytes);
    expect(xlsxRawAscii).toContain('TongHop_Thang');
    expect(xlsxRawAscii).toContain('TongHop_TheoLop');
    expect(xlsxRawAscii).toContain('ChiTiet_BuoiDay');
    expect(xlsxRawAscii).toContain('admin@khongtunhi.com (Quản lý chấm hộ)');
    expect(xlsxRawAscii).toContain('&apos;=SUM(A1:A5)');
    expect(xlsxRawAscii).toContain('008');
    expect(getTeacherAttendanceXlsxFilename('2026-11')).toBe(
      'cham-cong-giao-vien-2026-11.xlsx'
    );

    // 1B. Legacy CSV compatibility with audit trail + non-overlapping labels
    const csv = buildTeacherAttendanceExportCsv(summary);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('\r\n');
    expect(csv.replace(/\r\n/g, '')).not.toContain('\n');

    // Leading-zero teacher code preserved as literal 008 (with Dạy thay = 0, Dạy thử = 0)
    expect(csv).toContain('\r\n008,"Cô ""Lan, Anh""",lananh@khongtunhi.com,YCT1-02,4,0,0,0,4,1,1,1,');
    expect(csv).toContain('admin@khongtunhi.com (Quản lý chấm hộ)');

    // Formula payloads neutralized with leading apostrophe
    expect(csv).toContain("'=SUM(A1:A5)");
    expect(csv).toContain("'+cmd|calc");
    expect(csv).toContain("'@IMPORTXML");

    // Zero technical jargon inside exported file
    expect(csv).not.toMatch(/\b(CSV|API|DB|KPI|SQL|JSON)\b/);
    expect(getTeacherAttendanceExportFilename('2026-11')).toBe(
      'cham-cong-giao-vien-2026-11.csv'
    );
    expect(
      getTeacherAttendanceXlsxFilename('2026-11', '2026-10-11', '2026-11-10')
    ).toBe('cham-cong-giao-vien-2026-10-11_den_2026-11-10.xlsx');
  });

  it('2. Includes Summary & Detail sections without double-counting labels and handles empty month cleanly', () => {
    const summary = makeSampleSummary();
    const csv = buildTeacherAttendanceExportCsv(summary);
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');

    expect(lines.some((l) => l.startsWith('Bảng Tổng hợp theo Giáo viên'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Chi tiết Đối soát từng Buổi dạy'))).toBe(true);

    const summaryHeaderIdx = lines.findIndex((l) => l.startsWith('Mã GV,Họ và tên Giáo viên,'));
    const detailHeaderIdx = lines.findIndex((l) => l.startsWith('Ngày dạy,Khung giờ,Mã lớp,'));
    expect(summaryHeaderIdx).toBeGreaterThan(0);
    expect(detailHeaderIdx).toBeGreaterThan(summaryHeaderIdx);
    const summaryHeader = lines[summaryHeaderIdx];
    expect(summaryHeader).toContain('Buổi chính & bù đã dạy');
    expect(summaryHeader).toContain('Buổi dạy thêm (đã gộp)');
    expect(summaryHeader).toContain('Tổng buổi tính công');
    const firstSummaryDataIdx = lines.findIndex((l) => l.startsWith('008,'));
    const firstDetailDataIdx = lines.findIndex((l) => l.startsWith('2026-11-20,'));
    expect(firstSummaryDataIdx).toBeGreaterThan(summaryHeaderIdx);
    expect(firstSummaryDataIdx).toBeLessThan(detailHeaderIdx);
    expect(firstDetailDataIdx).toBeGreaterThan(detailHeaderIdx);

    // Detail rows show Có,1 vs Không,0 without "buổi" suffix in numeric cells
    const taughtRow = lines.find((l) => l.includes('2026-11-20') && l.includes('YCT1-02'));
    expect(taughtRow).toContain(',Đã dạy,—,Có,1,');
    const uncompletedRow = lines.find(
      (l) => l.includes('2026-11-24') && l.includes('YCT1-02')
    );
    expect(uncompletedRow).toContain(',Chưa chấm công,—,Không,0,');

    // Empty month edge case
    const emptyCsv = buildTeacherAttendanceExportCsv({
      ok: true,
      month: '2026-02',
      generatedAt: '2026-02-28T10:00:00.000Z',
      kpi: {
        totalTeachers: 0,
        totalScheduledPastSessions: 0,
        totalCountedSessions: 0,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: [],
      sessionDetails: [],
    });
    expect(emptyCsv).toContain('Bảng Tổng hợp theo Giáo viên');
    expect(emptyCsv).toContain('Chi tiết Đối soát từng Buổi dạy');
    expect(emptyCsv).not.toContain('undefined');
    expect(emptyCsv).not.toContain('NaN');
  });

  it('3. filterMonthlyAttendanceSummary recomputes items, sessionDetails (including composite unassigned keys), and totals consistently', () => {
    const summary = makeSampleSummary();

    const filteredByName = filterMonthlyAttendanceSummary(summary, {
      search: 'quang huy',
      reconciliationStatus: 'all',
    });
    expect(filteredByName.items).toHaveLength(1);
    expect(filteredByName.items[0].teacherCode).toBe('GV009');
    expect(filteredByName.sessionDetails).toHaveLength(1);
    expect(filteredByName.kpi).toEqual({
      totalTeachers: 1,
      totalScheduledPastSessions: 5,
      totalCountedSessions: 5,
      totalUncompletedExcluded: 0,
      totalPostponedExcluded: 0,
      teachersWithMissingConfirmations: 0,
    });

    // Unassigned teacher retains its own detail item without mixing
    const filteredUnassigned = filterMonthlyAttendanceSummary(summary, {
      search: 'GV-UN1',
      reconciliationStatus: 'incomplete',
    });
    expect(filteredUnassigned.items).toHaveLength(1);
    expect(filteredUnassigned.sessionDetails).toHaveLength(1);
    expect(filteredUnassigned.sessionDetails[0].classCode).toBe('HSK1-05');
  });

  it('4. Renders TeacherMonthlyAttendancePanel with stable full-month KPI strip, Vietnamese month stepper, inline drill-down, zero jargon, and full-month .xlsx Blob', async () => {
    const summary = makeSampleSummary();
    summary.items.push({
      teacherCode: 'GV010',
      teacherEmail: 'tranthuha@khongtunhi.com',
      teacherName: 'Cô Trần Thu Hà',
      assignedClasses: ['YCT1-03'],
      scheduledTotalCount: 1,
      scheduledPastCount: 0,
      upcomingScheduledCount: 1,
      scheduledTaughtCount: 0,
      completedCountedCount: 0,
      uncompletedExcludedCount: 0,
      postponedExcludedCount: 1,
      extraTaughtCount: 0,
      reconciliationStatus: 'complete',
      reconciliationLabel: 'Đã đủ',
      lastConfirmedAt: null,
    });
    summary.kpi.totalTeachers = 4;

    const getSummarySpy = vi
      .spyOn(ktnApi, 'getAdminTeacherAttendanceSummary')
      .mockResolvedValue(summary);

    let capturedBytes: Uint8Array | null = null;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      if (blob instanceof Blob) {
        capturedBytes = null;
        const reader = new FileReader();
        reader.onload = () => {
          capturedBytes = new Uint8Array(reader.result as ArrayBuffer);
        };
        reader.readAsArrayBuffer(blob);
      }
      return 'blob:mock-attendance-xlsx-url';
    });
    URL.revokeObjectURL = vi.fn();

    try {
      renderWithProviders(<TeacherMonthlyAttendancePanel isDemoMode={false} />);

      await waitFor(() => {
        expect(screen.getByTestId('monthly-kpi-counted-sessions')).toHaveTextContent('9');
      });

      expect(getSummarySpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('monthly-kpi-total-teachers')).toHaveTextContent('4');
      expect(screen.getByTestId('monthly-kpi-uncompleted-sessions')).toHaveTextContent('3');
      expect(screen.getByTestId('monthly-kpi-postponed-sessions')).toHaveTextContent('1');
      expect(screen.queryByTestId('monthly-attendance-warning-banner')).not.toBeInTheDocument();

      // Vietnamese month stepper works cleanly
      fireEvent.click(screen.getByTestId('monthly-attendance-prev-month-btn'));
      expect(getSummarySpy).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByTestId('monthly-attendance-next-month-btn'));

      // Teacher with 0 counted & 0 pending renders neutral dash instead of misleading "✓ Đủ"
      expect(
        screen.getByTestId('monthly-row-uncompleted-tranthuha@khongtunhi.com')
      ).toHaveTextContent('—');

      // Zero technical jargon in rendered UI
      const panelText = screen.getByTestId('teacher-monthly-attendance-panel').textContent || '';
      expect(panelText).not.toMatch(/\b(CSV|API|DB|KPI|SQL|JSON)\b/);
      expect(screen.getByTestId('monthly-attendance-export-btn')).toHaveTextContent(
        'Xuất Excel'
      );

      // Filter by teacher search -> full-month KPI strip STAYS constant while filtered table updates!
      fireEvent.change(screen.getByTestId('monthly-attendance-search-input'), {
        target: { value: 'quang huy' },
      });

      await waitFor(() => {
        expect(screen.getByTestId('monthly-attendance-totals-row')).toHaveTextContent('Tổng (1 GV)');
      });
      expect(screen.getByTestId('monthly-kpi-counted-sessions')).toHaveTextContent('9');
      expect(screen.getByTestId('monthly-kpi-total-teachers')).toHaveTextContent('4');

      // Open inline drill-down for Quang Huy
      fireEvent.click(
        screen.getByTestId('monthly-attendance-drilldown-btn-quanghuy@khongtunhi.com')
      );
      expect(screen.getByTestId('monthly-attendance-drilldown')).toHaveTextContent(
        'Đã dạy'
      );

      // Click export and verify real full-month .xlsx Blob (includes all teachers even when filtered on screen)
      fireEvent.click(screen.getByTestId('monthly-attendance-export-btn'));
      await waitFor(() => {
        expect(capturedBytes).not.toBeNull();
      });
      expect(capturedBytes![0]).toBe(0x50);
      expect(capturedBytes![1]).toBe(0x4b);
      const decodedXlsx = new TextDecoder('utf-8', { fatal: false }).decode(capturedBytes!);
      expect(decodedXlsx).toContain('TongHop_Thang');
      expect(decodedXlsx).toContain('TongHop_TheoLop');
      expect(decodedXlsx).toContain('ChiTiet_BuoiDay');
      expect(decodedXlsx).toContain('quanghuy@khongtunhi.com');
      expect(decodedXlsx).toContain('lananh@khongtunhi.com');
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it('5. Supports English i18n mode cleanly in TeacherMonthlyAttendancePanel', async () => {
    useUiStore.setState({ lang: 'en', isDemoMode: true, toasts: [] });
    renderWithProviders(<TeacherMonthlyAttendancePanel isDemoMode={true} />);

    await waitFor(() => {
      expect(screen.getByTestId('monthly-attendance-export-btn')).toHaveTextContent(
        'Export Excel'
      );
    });
    expect(
      screen.getByText('Monthly attendance')
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('Missing 1').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/Thiếu 1 buổi/)).not.toBeInTheDocument();
  });

  it('6. AdminWorkspace /admin/teachers defaults to roster sub-tab and switches to Monthly Attendance cleanly', async () => {
    useUiStore.setState({ lang: 'vi', isDemoMode: true, toasts: [] });
    renderWithProviders(
      <Routes>
        <Route path="/admin/:section" element={<AdminWorkspace />} />
      </Routes>,
      ['/admin/teachers']
    );

    expect(screen.getByTestId('admin-teachers-subtabs')).toBeInTheDocument();
    expect(screen.getByTestId('admin-teachers-section')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('admin-teachers-subtab-attendance'));

    await waitFor(() => {
      expect(
        screen.getByTestId('teacher-monthly-attendance-panel')
      ).toBeInTheDocument();
    });
  });

  it('7. TeacherDetailDrawer Teaching tab prioritizes confirmedTaughtSessionsCount, removes stale điểm danh phrasing, and triggers monthly attendance shortcut', () => {
    const teacher: KtnTeacherRecord = {
      code: 'GV001',
      name: 'Cô Minh Thư',
      email: 'minhthu@khongtunhi.com',
      assigned_classes: ['YCT1-02'],
      active: true,
      scheduledSessionsCount: 10,
      activitySessionsCount: 7,
      confirmedTaughtSessionsCount: 6,
      confirmedSessionsCount: 2,
      teachingVerificationStatus: 'verified',
    };
    const onOpenMonthlyAttendance = vi.fn();

    renderWithProviders(
      <TeacherDetailDrawer
        teacher={teacher}
        open={true}
        onClose={vi.fn()}
        classesList={[]}
        catalogCourses={[]}
        isSaving={false}
        initialTab="teaching"
        onOpenMonthlyAttendance={onOpenMonthlyAttendance}
      />
    );

    expect(screen.getByTestId('teacher-drawer-confirmed-sessions')).toHaveTextContent(
      '6 buổi'
    );
    expect(screen.getByTestId('teacher-verified-sessions-badge')).toHaveTextContent(
      'Đã dạy 6 buổi'
    );

    const panelText = screen.getByTestId('teacher-drawer-teaching-panel').textContent || '';
    expect(panelText).not.toContain('điểm danh');
    expect(panelText).not.toContain('ktn_class_sessions');
    expect(panelText).not.toContain('ktn_attendance');

    fireEvent.click(screen.getByTestId('teacher-drawer-open-monthly-attendance-btn'));
    expect(onOpenMonthlyAttendance).toHaveBeenCalledWith('minhthu@khongtunhi.com');
  });

  it('8. initialTeacherEmail opens drill-down once and stays closed after manual close and search clear', async () => {
    useUiStore.setState({ lang: 'vi', isDemoMode: true, toasts: [] });
    renderWithProviders(
      <TeacherMonthlyAttendancePanel
        isDemoMode={true}
        initialTeacherEmail="minhthu@khongtunhi.com"
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('monthly-attendance-drilldown')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('monthly-attendance-close-drilldown-btn'));
    expect(screen.queryByTestId('monthly-attendance-drilldown')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('monthly-attendance-search-input'), {
      target: { value: '' },
    });

    await waitFor(() => {
      expect(screen.getByTestId('monthly-kpi-total-teachers')).toHaveTextContent('3');
    });
    expect(screen.queryByTestId('monthly-attendance-drilldown')).not.toBeInTheDocument();
  });

  it('9. Supports custom date range toggle (Theo khoảng ngày), substitute/trial sub-pills, and proof image lightbox + recording link', async () => {
    useUiStore.setState({ lang: 'vi', isDemoMode: false, toasts: [] });
    const summarySpy = vi
      .spyOn(ktnApi, 'getAdminTeacherAttendanceSummary')
      .mockResolvedValue({
        ok: true,
        month: '2026-11',
        fromDate: '2026-10-11',
        toDate: '2026-11-10',
        generatedAt: '2026-11-11T08:00:00.000Z',
        kpi: {
          totalTeachers: 1,
          totalScheduledPastSessions: 3,
          totalCountedSessions: 4,
          totalUncompletedExcluded: 0,
          totalPostponedExcluded: 0,
          teachersWithMissingConfirmations: 0,
        },
        items: [
          {
            teacherCode: 'GV002',
            teacherEmail: 'mai@khongtunhi.com',
            teacherName: 'Cô Mai',
            assignedClasses: ['HSK1-05'],
            scheduledTotalCount: 2,
            scheduledPastCount: 2,
            upcomingScheduledCount: 0,
            scheduledTaughtCount: 2,
            substituteTaughtCount: 1,
            trialTaughtCount: 1,
            completedCountedCount: 4,
            uncompletedExcludedCount: 0,
            postponedExcludedCount: 0,
            extraTaughtCount: 0,
            reconciliationStatus: 'complete',
            reconciliationLabel: 'Đã đủ',
            lastConfirmedAt: '2026-11-10T14:00:00.000Z',
          },
        ],
        sessionDetails: [
          {
            id: 'det-sub-99',
            classCode: 'YCT1-01',
            className: 'YCT1-01',
            teacherCode: 'GV002',
            teacherEmail: 'mai@khongtunhi.com',
            teacherName: 'Cô Mai',
            sessionNum: 5,
            sessionDate: '2026-11-05',
            startTime: '19:00',
            endTime: '20:30',
            sessionType: 'substitute',
            sessionStatus: 'taught',
            isCountedForPayroll: true,
            countedValue: 1,
            exclusionReason: '',
            taughtAt: '2026-11-05T14:00:00.000Z',
            taughtByEmail: 'mai@khongtunhi.com',
            updatedBy: 'mai@khongtunhi.com',
            notes: '',
            originalTeacherName: 'Cô Lan',
            proofImageUrl: '/api/ktn/local-media?key=proof-99.png',
            recordingUrl: 'https://zoom.us/rec/99',
          },
        ],
      });

    renderWithProviders(<TeacherMonthlyAttendancePanel isDemoMode={false} />);

    // Wait for row with Thay: 1 & Thử: 1 pills
    const rowCountCell = await screen.findByTestId('monthly-row-counted-mai@khongtunhi.com');
    expect(rowCountCell).toHaveTextContent('4');
    expect(rowCountCell).toHaveTextContent('Thay: 1');
    expect(rowCountCell).toHaveTextContent('Thử: 1');

    // Toggle to Theo khoảng ngày and apply custom dates
    fireEvent.click(screen.getByTestId('attendance-period-mode-range'));
    fireEvent.change(screen.getByTestId('attendance-from-date-input'), {
      target: { value: '2026-10-11' },
    });
    fireEvent.change(screen.getByTestId('attendance-to-date-input'), {
      target: { value: '2026-11-10' },
    });
    fireEvent.click(screen.getByTestId('attendance-apply-range-btn'));

    await waitFor(() => {
      expect(summarySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          fromDate: '2026-10-11',
          toDate: '2026-11-10',
        })
      );
    });

    // Open drilldown -> verify proof lightbox button & record link
    const drillBtn = await screen.findByTestId('monthly-attendance-drilldown-btn-mai@khongtunhi.com');
    fireEvent.click(drillBtn);
    const proofBtns = await screen.findAllByTestId('drilldown-proof-btn-det-sub-99');
    expect(proofBtns.length).toBeGreaterThanOrEqual(1);
    const recordLinks = screen.getAllByTestId('drilldown-record-link-det-sub-99');
    expect(recordLinks[0]).toHaveAttribute('href', 'https://zoom.us/rec/99');
    fireEvent.click(proofBtns[0]);
    expect(await screen.findByTestId('attendance-proof-lightbox')).toBeInTheDocument();
  });
});

// Unused import check safeguard for legacy CSV & XLSX direct calls
void downloadTeacherAttendanceCsv;
void downloadTeacherAttendanceXlsx;
