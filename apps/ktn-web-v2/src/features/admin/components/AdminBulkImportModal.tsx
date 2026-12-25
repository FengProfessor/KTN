import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { KTN_CENTER_SAMPLE_CSV, type BulkImportParseResult } from '@/lib/bulkImportParser';
import { translateScheduleText, useI18n } from '@/i18n';

interface AdminBulkImportModalProps {
  open: boolean;
  onClose: () => void;
  bulkCsvText: string;
  setBulkCsvText: React.Dispatch<React.SetStateAction<string>>;
  bulkDefaultPassword: string;
  setBulkDefaultPassword: React.Dispatch<React.SetStateAction<string>>;
  bulkPreviewResult: BulkImportParseResult | null;
  bulkImportProgress: { current: number; total: number } | null;
  isAnalyzingBulk: boolean;
  isExecutingBulk: boolean;
  bulkError: string | null;
  onPreview: (overrideCsvText?: string) => Promise<void> | void;
  onConfirm: () => Promise<void> | void;
}

export const AdminBulkImportModal: React.FC<AdminBulkImportModalProps> = ({
  open,
  onClose,
  bulkCsvText,
  setBulkCsvText,
  bulkDefaultPassword,
  setBulkDefaultPassword,
  bulkPreviewResult,
  bulkImportProgress,
  isAnalyzingBulk,
  isExecutingBulk,
  bulkError,
  onPreview,
  onConfirm,
}) => {
  const { lang, tr } = useI18n();
  const [bulkPreviewTab, setBulkPreviewTab] = useState<
    'classes' | 'teachers' | 'students' | 'warnings'
  >('classes');
  const [bulkStudentsPage, setBulkStudentsPage] = useState(1);
  const bulkStudentsPageSize = 50;

  useEffect(() => {
    setBulkStudentsPage(1);
  }, [bulkPreviewResult?.students.length]);

  const bulkStudentsTotalPages = Math.max(
    1,
    Math.ceil((bulkPreviewResult?.students.length || 0) / bulkStudentsPageSize)
  );
  const safeBulkStudentsPage = Math.min(bulkStudentsPage, bulkStudentsTotalPages);
  const paginatedBulkStudents = useMemo(() => {
    if (!bulkPreviewResult?.students) return [];
    const start = (safeBulkStudentsPage - 1) * bulkStudentsPageSize;
    return bulkPreviewResult.students.slice(start, start + bulkStudentsPageSize);
  }, [bulkPreviewResult, safeBulkStudentsPage, bulkStudentsPageSize]);

  if (!open) return null;

  return (
    <div
      data-testid="bulk-import-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(
        'Nhập hàng loạt Lớp · Giáo viên · Học sinh',
        'Bulk Import Classes · Teachers · Students'
      )}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-800">
              <Upload className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                {tr(
                  'Nhập danh sách Lớp · Giáo viên · Học sinh',
                  'Import Classes · Teachers · Students'
                )}
              </h2>
              <p className="text-[11px] text-stone-500">
                {lang === 'en' ? (
                  <>
                    Auto-normalizes class codes (<code className="font-mono">LO2-N01</code>,{' '}
                    <code className="font-mono">HSK-N01</code>...), Teacher IDs (
                    <code className="font-mono">GV001@khongtunhi.com</code>), Student IDs (
                    <code className="font-mono">20260001@khongtunhi.com</code>) & default password{' '}
                    <code className="font-mono font-bold text-red-800">12345678</code>
                  </>
                ) : (
                  <>
                    Tự động chuẩn hóa mã lớp (<code className="font-mono">LO2-N01</code>,{' '}
                    <code className="font-mono">HSK-N01</code>...), mã Giáo viên (
                    <code className="font-mono">GV001@khongtunhi.com</code>), mã Học sinh (
                    <code className="font-mono">20260001@khongtunhi.com</code>) & mật khẩu mặc
                    định <code className="font-mono font-bold text-red-800">12345678</code>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-500 hover:bg-stone-100"
            aria-label={tr('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {bulkError && (
            <div
              data-testid="bulk-import-error"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {bulkError}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-stone-800">
                {lang === 'en' ? (
                  <>
                    5-column data (
                    <code className="font-mono">
                      CLASS · SCHEDULE, TEACHER, STUDENT, PHONE, PARENT
                    </code>
                    )
                  </>
                ) : (
                  <>
                    Dữ liệu 5 cột (
                    <code className="font-mono">
                      LỚP · LỊCH HỌC, GIÁO VIÊN, HỌC SINH, SĐT, PHỤ HUYNH
                    </code>
                    )
                  </>
                )}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="bulk-import-load-sample-btn"
                  onClick={() => {
                    setBulkCsvText(KTN_CENTER_SAMPLE_CSV);
                    void onPreview(KTN_CENTER_SAMPLE_CSV);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-amber-100"
                >
                  <span>{tr('Tải dữ liệu mẫu của Trung tâm', 'Load Center Sample Data')}</span>
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50">
                  <span>{tr('Chọn tệp (.csv/.tsv)', 'Choose file (.csv/.tsv)')}</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const content = String(reader.result || '');
                        setBulkCsvText(content);
                        void onPreview(content);
                      };
                      reader.readAsText(file, 'utf-8');
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              data-testid="bulk-import-csv-textarea"
              value={bulkCsvText}
              onChange={(e) => setBulkCsvText(e.target.value)}
              placeholder={tr(
                'Dán bảng 5 cột từ Excel:\n"LỘ 2 · Nhóm 1\nT2-T4_ 20h-21h",Cô Hồng,Trần Minh Khang,0900000001,Phụ huynh Khang',
                'Paste 5-column Excel table here:\n"LỘ 2 · Nhóm 1\nT2-T4_ 20h-21h",Ms. Hong,Tran Minh Khang,0900000001,Parent Khang'
              )}
              className="w-full rounded-xl border border-stone-300 p-3 font-mono text-xs text-stone-900 focus:border-red-800 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-stone-700">
                  {tr('Mật khẩu mặc định:', 'Default password:')}
                </span>
                <input
                  type="text"
                  data-testid="bulk-import-default-password-input"
                  value={bulkDefaultPassword}
                  onChange={(e) => setBulkDefaultPassword(e.target.value)}
                  className="w-32 rounded-lg border border-stone-300 px-2.5 py-1 font-mono text-xs font-bold text-red-900"
                />
              </div>
              <button
                type="button"
                data-testid="bulk-import-preview-btn"
                disabled={isAnalyzingBulk}
                onClick={() => void onPreview()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
              >
                {isAnalyzingBulk && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{tr('Phân tích & Xem trước', 'Parse & Preview')}</span>
              </button>
            </div>
          </div>

          {bulkPreviewResult && (
            <div data-testid="bulk-import-preview-section" className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <span className="block text-[11px] font-semibold text-stone-500">
                    {tr('Tổng số Lớp học', 'Total Classes')}
                  </span>
                  <span
                    data-testid="bulk-preview-class-count"
                    className="mt-0.5 block font-display text-lg font-extrabold text-stone-900"
                  >
                    {bulkPreviewResult.summary.classCount} {tr('lớp', 'classes')}
                  </span>
                  <span className="text-[11px] text-stone-600">
                    {bulkPreviewResult.summary.activeClassCount} {tr('đang học', 'active')} ·{' '}
                    {bulkPreviewResult.summary.archivedClassCount} {tr('bảo lưu', 'archived')}
                  </span>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <span className="block text-[11px] font-semibold text-stone-500">
                    {tr('Giáo viên phụ trách', 'Teachers')}
                  </span>
                  <span
                    data-testid="bulk-preview-teacher-count"
                    className="mt-0.5 block font-display text-lg font-extrabold text-red-900"
                  >
                    {bulkPreviewResult.summary.teacherCount} {tr('GV', 'teachers')}
                  </span>
                  <span className="font-mono text-[11px] text-stone-600">
                    {bulkPreviewResult.teachers[0]?.code || 'GV001'} →{' '}
                    {bulkPreviewResult.teachers[bulkPreviewResult.teachers.length - 1]?.code ||
                      'GVxxx'}
                  </span>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <span className="block text-[11px] font-semibold text-stone-500">
                    {tr('Tổng số Học sinh', 'Total Students')}
                  </span>
                  <span
                    data-testid="bulk-preview-student-count"
                    className="mt-0.5 block font-display text-lg font-extrabold text-emerald-900"
                  >
                    {bulkPreviewResult.summary.studentCount} {tr('học viên', 'students')}
                  </span>
                  <span className="text-[11px] text-stone-600">
                    {bulkPreviewResult.summary.activeStudentCount} {tr('đang học', 'active')} ·{' '}
                    {bulkPreviewResult.summary.archivedStudentCount} {tr('bảo lưu', 'archived')}
                  </span>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                  <span className="block text-[11px] font-semibold text-amber-900">
                    {tr('Mật khẩu mặc định & Cảnh báo', 'Default Password & Notes')}
                  </span>
                  <span className="mt-0.5 block font-mono text-base font-extrabold text-red-800">
                    {bulkPreviewResult.summary.defaultPassword}
                  </span>
                  <span className="text-[11px] font-medium text-amber-900">
                    {bulkPreviewResult.summary.warningCount}{' '}
                    {tr('ghi chú chuẩn hóa SĐT/tên', 'phone/name normalization note(s)')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-b border-stone-200 pb-2">
                {(
                  [
                    {
                      id: 'classes',
                      label: `${tr('Lớp học', 'Classes')} (${bulkPreviewResult.classes.length})`,
                    },
                    {
                      id: 'teachers',
                      label: `${tr('Giáo viên', 'Teachers')} (${bulkPreviewResult.teachers.length})`,
                    },
                    {
                      id: 'students',
                      label: `${tr('Học sinh', 'Students')} (${bulkPreviewResult.students.length})`,
                    },
                    {
                      id: 'warnings',
                      label: `${tr('Chuẩn hóa tự động', 'Auto-normalized')} (${bulkPreviewResult.warnings.length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBulkPreviewTab(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      bulkPreviewTab === tab.id
                        ? 'bg-red-800 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-xl border border-stone-200">
                {bulkPreviewTab === 'classes' && (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-stone-100 text-[11px] font-bold uppercase text-stone-600">
                      <tr>
                        <th className="px-3 py-2">{tr('Mã lớp', 'Class code')}</th>
                        <th className="px-3 py-2">{tr('Tên lớp', 'Class name')}</th>
                        <th className="px-3 py-2">{tr('Lịch học', 'Schedule')}</th>
                        <th className="px-3 py-2">{tr('Giáo viên', 'Teacher')}</th>
                        <th className="px-3 py-2">{tr('Sĩ số', 'Size')}</th>
                        <th className="px-3 py-2">{tr('Trạng thái', 'Status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {bulkPreviewResult.classes.map((cls) => (
                        <tr key={cls.code} className="hover:bg-stone-50">
                          <td className="px-3 py-2 font-mono font-bold text-red-900">{cls.code}</td>
                          <td className="px-3 py-2 font-semibold text-stone-900">{cls.title}</td>
                          <td className="px-3 py-2 text-stone-600">
                            {cls.schedule === 'Đang cập nhật lịch học'
                              ? tr('Đang cập nhật lịch học', 'Schedule pending')
                              : translateScheduleText(cls.schedule, lang)}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-semibold text-stone-800">
                              {cls.teacherDisplayName === 'Chưa phân công'
                                ? tr('Chưa phân công', 'Unassigned')
                                : cls.teacherDisplayName}
                            </span>{' '}
                            {cls.teacherCode && (
                              <span className="font-mono text-[11px] text-stone-500">
                                ({cls.teacherCode})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-bold text-stone-800">
                            {cls.studentCount} {tr('HV', 'st')}
                          </td>
                          <td className="px-3 py-2">
                            {cls.isArchived ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                {tr('Bảo lưu (Archived)', 'Archived')}
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                {tr('Đang hoạt động', 'Active')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {bulkPreviewTab === 'teachers' && (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-stone-100 text-[11px] font-bold uppercase text-stone-600">
                      <tr>
                        <th className="px-3 py-2">{tr('Mã GV', 'Teacher ID')}</th>
                        <th className="px-3 py-2">{tr('Tên giáo viên', 'Teacher name')}</th>
                        <th className="px-3 py-2">{tr('Email đăng nhập', 'Login email')}</th>
                        <th className="px-3 py-2">{tr('Mật khẩu mặc định', 'Default password')}</th>
                        <th className="px-3 py-2">{tr('Lớp phụ trách', 'Assigned classes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {bulkPreviewResult.teachers.map((t) => (
                        <tr key={t.code} className="hover:bg-stone-50">
                          <td className="px-3 py-2 font-mono font-bold text-red-900">{t.code}</td>
                          <td className="px-3 py-2 font-semibold text-stone-900">{t.name}</td>
                          <td className="px-3 py-2 font-mono text-stone-700">{t.email}</td>
                          <td className="px-3 py-2 font-mono font-bold text-stone-800">
                            {t.defaultPassword}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-stone-600">
                            {t.assignedClasses.join(', ') || tr('Chưa gán lớp', 'No class assigned')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {bulkPreviewTab === 'students' && (
                  <div>
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-stone-100 text-[11px] font-bold uppercase text-stone-600">
                        <tr>
                          <th className="px-3 py-2">{tr('Mã HS', 'Student ID')}</th>
                          <th className="px-3 py-2">{tr('Email đăng nhập', 'Login email')}</th>
                          <th className="px-3 py-2">{tr('Họ tên học sinh', 'Student name')}</th>
                          <th className="px-3 py-2">{tr('SĐT', 'Phone')}</th>
                          <th className="px-3 py-2">{tr('Phụ huynh', 'Parent')}</th>
                          <th className="px-3 py-2">{tr('Lớp', 'Class')}</th>
                          <th className="px-3 py-2">{tr('Trạng thái', 'Status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {paginatedBulkStudents.map((s) => (
                          <tr key={`${s.code}-${s.rowIndex}`} className="hover:bg-stone-50">
                            <td className="px-3 py-2 font-mono font-bold text-red-900">{s.code}</td>
                            <td className="px-3 py-2 font-mono text-stone-700">{s.email}</td>
                            <td className="px-3 py-2 font-semibold text-stone-900">{s.name}</td>
                            <td className="px-3 py-2 font-mono text-stone-700">
                              {s.phone || '—'}
                            </td>
                            <td className="px-3 py-2 text-stone-600">{s.parentName || '—'}</td>
                            <td className="px-3 py-2 font-mono font-bold text-stone-800">
                              {s.classCode}
                            </td>
                            <td className="px-3 py-2">
                              {s.status === 'archived' ? (
                                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                  {tr('Bảo lưu', 'Archived')}
                                </span>
                              ) : (
                                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                  {tr('Đang học', 'Active')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {bulkPreviewResult.students.length > bulkStudentsPageSize && (
                      <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-3 py-2 text-[11px]">
                        <span className="text-stone-600">
                          {tr('Trang', 'Page')} {safeBulkStudentsPage}/{bulkStudentsTotalPages} (
                          {bulkPreviewResult.students.length} {tr('học sinh', 'students')})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safeBulkStudentsPage <= 1}
                            onClick={() => setBulkStudentsPage((p) => Math.max(1, p - 1))}
                            className="rounded border border-stone-300 bg-white px-2 py-0.5 font-bold text-stone-700 disabled:opacity-40"
                          >
                            {tr('Trước', 'Prev')}
                          </button>
                          <button
                            type="button"
                            disabled={safeBulkStudentsPage >= bulkStudentsTotalPages}
                            onClick={() =>
                              setBulkStudentsPage((p) => Math.min(bulkStudentsTotalPages, p + 1))
                            }
                            className="rounded border border-stone-300 bg-white px-2 py-0.5 font-bold text-stone-700 disabled:opacity-40"
                          >
                            {tr('Sau', 'Next')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {bulkPreviewTab === 'warnings' && (
                  <div className="space-y-1.5 p-3 text-xs">
                    {bulkPreviewResult.warnings.length === 0 ? (
                      <p className="text-stone-500">
                        {tr('Không có cảnh báo dữ liệu.', 'No data warnings.')}
                      </p>
                    ) : (
                      bulkPreviewResult.warnings.map((w, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-amber-950"
                        >
                          •{' '}
                          {typeof w === 'string'
                            ? w
                            : (w as { message?: string })?.message || JSON.stringify(w)}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-4 py-3">
          <p className="text-[11px] text-stone-600">
            {lang === 'en' ? (
              <>
                Students sign in with <strong className="font-mono">2026xxxx</strong> (or{' '}
                <strong className="font-mono">2026xxxx@khongtunhi.com</strong>) · Teachers with{' '}
                <strong className="font-mono">GVxxx</strong> · Password:{' '}
              </>
            ) : (
              <>
                Học sinh đăng nhập bằng <strong className="font-mono">2026xxxx</strong> (hoặc{' '}
                <strong className="font-mono">2026xxxx@khongtunhi.com</strong>) · Giáo viên bằng{' '}
                <strong className="font-mono">GVxxx</strong> · Mật khẩu:{' '}
              </>
            )}
            <strong className="font-mono text-red-800">{bulkDefaultPassword}</strong>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              {tr('Đóng', 'Close')}
            </button>
            <button
              type="button"
              data-testid="bulk-import-confirm-btn"
              disabled={isExecutingBulk || !bulkCsvText.trim()}
              onClick={() => void onConfirm()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-900 disabled:opacity-50"
            >
              {isExecutingBulk && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {bulkImportProgress
                  ? tr(
                      `Đang nhập lô ${bulkImportProgress.current}/${bulkImportProgress.total}...`,
                      `Importing batch ${bulkImportProgress.current}/${bulkImportProgress.total}...`
                    )
                  : tr('Xác nhận tạo hàng loạt', 'Confirm Bulk Create')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
