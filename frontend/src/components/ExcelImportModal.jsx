import { useState, useRef } from 'react';
import { teacherAPI, classroomAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';

// Reusable modal for bulk Excel (.xlsx) / CSV import with:
//   - Styled .xlsx template download
//   - Dry-run row-by-row validation preview
//   - Commit import + CSV export of generated temporary student passwords
export default function ExcelImportModal({
  isOpen,
  onClose,
  mode, // 'students' | 'class_members' | 'exam_questions' | 'question_bank'
  targetId, // classID for class_members, examID for exam_questions
  title,
  onImported,
}) {
  const { tr } = useLanguage();
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const templateType =
    mode === 'students' ? 'students' : mode === 'class_members' ? 'class_members' : 'questions';

  const runUpload = async (dryRun) => {
    if (!file) {
      setError(tr('Vui lòng chọn tệp .xlsx hoặc .csv trước.', 'Please select a .xlsx or .csv file first.'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      let res;
      if (mode === 'students') {
        res = await teacherAPI.importStudents(file, { dryRun });
      } else if (mode === 'class_members') {
        res = await classroomAPI.importMembers(targetId, file, { dryRun });
      } else if (mode === 'exam_questions') {
        res = await teacherAPI.importExamQuestions(targetId, file, { dryRun });
      } else {
        res = await teacherAPI.importQuestionBank(file, { dryRun });
      }
      setReport(res.data);
      if (!dryRun && onImported) {
        onImported(res.data);
      }
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          tr('Không thể xử lý tệp tải lên.', 'Failed to process uploaded spreadsheet.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await teacherAPI.downloadTemplate(templateType);
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mau-import-${templateType}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(tr('Không thể tải tệp mẫu.', 'Failed to download template.'));
    }
  };

  const handleExportCredentialsCSV = () => {
    const createdRows = (report?.rows || []).filter((r) => r.status === 'created' && r.temporary_password);
    if (createdRows.length === 0) return;
    const lines = [
      'Ho_va_ten,Email,Mat_khau_tam_thoi',
      ...createdRows.map((r) => `"${(r.full_name || '').replace(/"/g, '""')}","${r.email}","${r.temporary_password}"`),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'danh-sach-mat-khau-tam-sinh-vien.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = report?.summary;
  const rows = report?.rows || [];
  const hasTempPasswords = rows.some((r) => r.status === 'created' && r.temporary_password);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {title || tr('Import hàng loạt từ Excel / CSV', 'Bulk Excel / CSV Import')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Hỗ trợ định dạng .xlsx và .csv (tối đa 1.000 dòng / 5MB). Nên kiểm thử trước khi ghi vào hệ thống.',
                'Supports .xlsx and .csv (up to 1,000 rows / 5MB). Run a dry-run preview before committing.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={tr('Đóng', 'Close')}
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
            <div className="text-xs text-blue-900 dark:text-blue-200">
              <span className="font-semibold">{tr('Bước 1:', 'Step 1:')} </span>
              {tr('Tải tệp Excel mẫu chuẩn cột và điền dữ liệu của bạn.', 'Download the formatted Excel template and populate your rows.')}
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="px-3 py-1.5 rounded-lg bg-[#0055B8] hover:bg-[#004494] text-white text-xs font-semibold transition-colors"
            >
              {tr('Tải tệp mẫu (.xlsx)', 'Download .xlsx Template')}
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {tr('Bước 2: Chọn tệp .xlsx hoặc .csv', 'Step 2: Choose .xlsx or .csv file')}
            </label>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setReport(null);
                setError('');
              }}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 dark:file:bg-slate-800 dark:file:text-slate-200"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {summary && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {report.dry_run
                      ? tr('Kết quả kiểm thử (chưa lưu):', 'Dry-run preview (not committed):')
                      : tr('Kết quả Import:', 'Import completed:')}
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {tr('Thành công / Hợp lệ:', 'Created / Valid:')} {summary.created || summary.enrolled || summary.valid || 0}
                  </span>
                  {summary.skipped > 0 && (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      {tr('Bỏ qua:', 'Skipped:')} {summary.skipped}
                    </span>
                  )}
                  {summary.errors > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                      {tr('Lỗi:', 'Errors:')} {summary.errors}
                    </span>
                  )}
                </div>

                {hasTempPasswords && (
                  <button
                    type="button"
                    onClick={handleExportCredentialsCSV}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {tr('Tải danh sách mật khẩu tạm (.csv)', 'Download Temp Passwords (.csv)')}
                  </button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="min-w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-500 dark:text-slate-400 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">{tr('Dòng', 'Row')}</th>
                      <th className="px-3 py-2">{tr('Trạng thái', 'Status')}</th>
                      <th className="px-3 py-2">{tr('Thông tin', 'Record')}</th>
                      <th className="px-3 py-2">{tr('Chi tiết', 'Details')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.slice(0, 200).map((r, i) => (
                      <tr key={`${r.row}-${i}`}>
                        <td className="px-3 py-2 font-mono text-slate-500">#{r.row}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              r.status === 'error'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : r.status === 'skipped'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-800 dark:text-slate-200">
                          {r.email || r.full_name || '—'}
                          {r.temporary_password && (
                            <span className="ml-2 font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                              {r.temporary_password}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            {tr('Đóng', 'Close')}
          </button>
          <button
            type="button"
            onClick={() => runUpload(true)}
            disabled={loading || !file}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold disabled:opacity-40"
          >
            {loading ? tr('Đang kiểm tra...', 'Checking...') : tr('Kiểm thử trước (Dry-Run)', 'Preview (Dry-Run)')}
          </button>
          <button
            type="button"
            onClick={() => runUpload(false)}
            disabled={loading || !file}
            className="px-4 py-2 rounded-xl bg-[#0055B8] hover:bg-[#004494] text-white text-xs font-semibold disabled:opacity-40"
          >
            {loading ? tr('Đang nhập...', 'Importing...') : tr('Xác nhận Import', 'Commit Import')}
          </button>
        </div>
      </div>
    </div>
  );
}
