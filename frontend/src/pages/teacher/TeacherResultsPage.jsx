import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getServerNowMs } from '../../api/axios';
import { teacherAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useToast } from '../../hooks/useToast';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { getExamLockState, useServerNow } from '../../utils/examTime';
import { downloadBlob, extractBlobError } from '../../utils/download';
import { buildExamScoreReportHtml } from '../../utils/printReport';
import ReportPreviewModal from '../../components/ReportPreviewModal';
import Spinner from '../../components/Spinner';
import ToastBanner from '../../components/ToastBanner';
import EditScoreModal from '../../components/EditScoreModal';
import TeacherAttemptDetailModal from '../../components/TeacherAttemptDetailModal';
import QuestionAnalyticsPanel from '../../components/QuestionAnalyticsPanel';
import { PageBannerHeader } from '../../components/CmcBrand';

function StatCard({ label, value }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center shadow-sm">
      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wide">{label}</div>
    </div>
  );
}

export default function TeacherResultsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, isEn, tr } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editingAttempt, setEditingAttempt] = useState(null);
  const [viewingAttemptId, setViewingAttemptId] = useState(null);
  const [resettingAttempt, setResettingAttempt] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const { toast, showToast } = useToast(4000);
  const [exportingCSV, setExportingCSV] = useState(false);
  const [exportingXLSX, setExportingXLSX] = useState(false);
  const [showReportPreview, setShowReportPreview] = useState(false);
  const [nowMs, setNowMs] = useServerNow(15000);

  const fetchResults = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadError('');
    try {
      const { data: d } = await teacherAPI.getResults(id);
      setNowMs(getServerNowMs());
      setData(d);
      if (silent) setLoadError('');
    } catch (err) {
      if (!silent) {
        setLoadError(err.response?.data?.error || tr('Không thể tải bảng điểm bài thi.', 'Unable to load exam results.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, setNowMs, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchResults();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchResults]);

  useLiveRefresh(() => fetchResults({ silent: true }), {
    enabled: !editingAttempt && !viewingAttemptId && !resettingAttempt && !showReportPreview,
  });

  const handleResetAttempt = async () => {
    if (!resettingAttempt) return;
    setResetLoading(true);
    setResetError('');
    try {
      await teacherAPI.resetAttempt(resettingAttempt.attempt_id);
      showToast(
        tr(
          `Đã xóa lượt thi của thí sinh ${resettingAttempt.full_name}. Sinh viên có thể thi lại.`,
          `Reset attempt for ${resettingAttempt.full_name}. The student can now retake the exam.`
        )
      );
      setResettingAttempt(null);
      fetchResults();
    } catch (err) {
      setResetError(err.response?.data?.error || tr('Không thể xóa lượt thi', 'Unable to reset attempt'));
    } finally {
      setResetLoading(false);
    }
  };

  const handleExportCSV = async () => {
    setExportingCSV(true);
    try {
      const response = await teacherAPI.exportResultsCSV(id);
      downloadBlob(
        response.data,
        `${isEn ? 'results' : 'bang-diem'}-${exam.exam_code || id}.csv`,
        'text/csv;charset=utf-8;'
      );
      showToast(tr('Đã tải xuống bảng điểm CSV', 'Downloaded results CSV'));
    } catch (err) {
      const message = await extractBlobError(
        err,
        tr('Lỗi khi xuất bảng điểm CSV', 'Failed to export results CSV')
      );
      showToast(message, 'error');
    } finally {
      setExportingCSV(false);
    }
  };

  const handleExportXLSX = async () => {
    setExportingXLSX(true);
    try {
      const response = await teacherAPI.exportResultsXLSX(id);
      downloadBlob(
        response.data,
        `${isEn ? 'results' : 'bang-diem'}-${exam.exam_code || id}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      showToast(tr('Đã tải xuống bảng điểm Excel (.xlsx) chuẩn ĐH CMC', 'Downloaded formatted Excel (.xlsx) results'));
    } catch (err) {
      const message = await extractBlobError(
        err,
        tr('Lỗi khi xuất bảng điểm Excel (.xlsx)', 'Failed to export Excel (.xlsx) results')
      );
      showToast(message, 'error');
    } finally {
      setExportingXLSX(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  if (loadError) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-rose-900/60 p-8 max-w-md mx-auto text-center space-y-4">
        <p className="text-sm text-red-700 dark:text-rose-300">{loadError}</p>
        <div className="flex justify-center gap-2">
          <button onClick={() => navigate('/teacher')} className="btn-secondary btn-sm">{tr('Quay lại', 'Back')}</button>
          <button onClick={fetchResults} className="btn-primary btn-sm">{tr('Thử lại', 'Retry')}</button>
        </div>
      </div>
    );
  }
  if (!data) return null;

  const { exam, statistics: stats, results } = data;
  const totalExamPoints = Number(data.total_points || 0);
  const { isEnded: isExamEnded } = getExamLockState(exam, nowMs);
  const completedCount = data.stats?.completed ?? results.filter((r) => r.status === 'completed').length;

  return (
    <div className="space-y-5">
      <ToastBanner toast={toast} />
      <div>
        <button
          type="button"
          onClick={() => navigate(`/teacher/exams/${id}`)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>{tr('Quay lại chi tiết đề thi', 'Back to exam details')}</span>
        </button>
      </div>

      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · THỐNG KÊ KẾT QUẢ', 'CMC UNIVERSITY · EXAM ANALYTICS')}
        title={exam.title}
        description={tr(
          'Tổng hợp điểm số, số câu đúng/sai, cảnh báo vi phạm và thao tác hiệu chỉnh bài làm của sinh viên.',
          'Summary of scores, correct/wrong counts, violation alerts, and student attempt adjustments.'
        )}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
          </svg>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowReportPreview(true)}
              disabled={results.length === 0}
              className="btn-primary btn-sm"
            >
              {tr('Xem & Xuất biên bản A4', 'A4 Report (PDF/Word)')}
            </button>
            <button
              type="button"
              onClick={handleExportXLSX}
              disabled={exportingXLSX || results.length === 0}
              className="btn-secondary btn-sm text-emerald-700 dark:text-emerald-300"
            >
              {exportingXLSX ? tr('Đang xuất .xlsx...', 'Exporting .xlsx...') : tr('Xuất Excel (.xlsx)', 'Export Excel (.xlsx)')}
            </button>
            <button
              onClick={handleExportCSV}
              disabled={exportingCSV || results.length === 0}
              className="btn-secondary btn-sm"
            >
              {exportingCSV ? tr('Đang xuất CSV...', 'Exporting CSV...') : tr('Xuất CSV', 'Export CSV')}
            </button>
            <button onClick={() => fetchResults()} className="btn-secondary btn-sm">{tr('Làm mới', 'Refresh')}</button>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label={tr('Lượt làm bài', 'Total Attempts')} value={stats.total_students} />
        <StatCard label={tr('Điểm trung bình', 'Average Score')} value={completedCount > 0 ? stats.avg_score.toFixed(2) : '—'} />
        <StatCard label={tr('Điểm cao nhất', 'Highest Score')} value={completedCount > 0 ? stats.max_score.toFixed(2) : '—'} />
        <StatCard label={tr('Điểm thấp nhất', 'Lowest Score')} value={completedCount > 0 ? stats.min_score.toFixed(2) : '—'} />
      </div>

      {/* Results table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{tr('Bảng điểm', 'Scoreboard')}</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {tr(`${results.length} bài thi`, `${results.length} attempts`)}
          </span>
        </div>
        {results.length === 0 ? (
          <div className="text-center py-16 text-slate-500 dark:text-slate-400">
            <p>{tr('Chưa có sinh viên nào tham gia làm bài thi này', 'No students have attempted this exam yet')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-300 text-xs uppercase tracking-wider">
                  <th className="px-3.5 py-3 font-semibold whitespace-nowrap w-10">{tr('STT', '#')}</th>
                  <th className="px-3.5 py-3 font-semibold">{tr('Thí sinh', 'Student')}</th>
                  <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">{tr('Điểm số', 'Score')}</th>
                  <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">{tr('Đúng / Sai', 'Correct / Wrong')}</th>
                  <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">{tr('Trạng thái', 'Status')}</th>
                  <th className="px-3.5 py-3 font-semibold text-center whitespace-nowrap">{tr('Vi phạm', 'Violations')}</th>
                  <th className="px-3.5 py-3 font-semibold">{tr('Ghi chú', 'Notes')}</th>
                  <th className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {results.map((r, i) => (
                  <tr key={r.attempt_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="px-3.5 py-3 text-slate-400 font-mono text-xs">{i + 1}</td>
                    <td className="px-3.5 py-3 min-w-[175px]">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">{r.full_name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[210px]">{r.email}</div>
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      <span className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                        {r.status === 'completed' ? Number(r.score).toFixed(2) : '—'}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap tabular-nums text-xs font-semibold">
                      <span className="text-emerald-700 dark:text-emerald-400">{r.correct_count}</span>
                      <span className="text-slate-400 mx-1">/</span>
                      <span className="text-rose-600 dark:text-rose-400">{r.wrong_count}</span>
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                          r.status === 'completed'
                            ? 'bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {r.status === 'completed' ? tr('Đã nộp', 'Submitted') : tr('Đang làm', 'In progress')}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      {r.violation_count >= 3 ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
                          {tr(`${r.violation_count} (Đình chỉ)`, `${r.violation_count} (Suspended)`)}
                        </span>
                      ) : r.violation_count > 0 ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                          {r.violation_count}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">0</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-slate-500 dark:text-slate-400 text-xs max-w-[180px] truncate" title={r.teacher_note || ''}>
                      {r.teacher_note || '—'}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setViewingAttemptId(r.attempt_id)}
                          className="btn-secondary btn-sm text-xs py-1 px-2.5 text-[#0055B8] dark:text-[#56C8FF]"
                        >
                          {tr('Xem bài làm', 'View Attempt')}
                        </button>
                        {r.status === 'completed' && (
                          <button
                            onClick={() => setEditingAttempt(r)}
                            className="btn-secondary btn-sm text-xs py-1 px-2.5"
                          >
                            {tr('Sửa điểm', 'Edit Score')}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setResetError('');
                            setResettingAttempt(r);
                          }}
                          disabled={isExamEnded}
                          title={
                            isExamEnded
                              ? tr('Kỳ thi đã kết thúc, không thể xóa lượt thi', 'Exam has ended; attempts cannot be reset')
                              : tr('Xóa lượt thi để cho sinh viên thi lại', 'Reset attempt so the student can retake the exam')
                          }
                          className="btn-danger-outline btn-sm text-xs py-1 px-2.5 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {tr('Cho thi lại', 'Reset Attempt')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-question Item Analysis */}
      {data.question_analytics?.length > 0 && (
        <QuestionAnalyticsPanel
          analytics={data.question_analytics}
          completedCount={completedCount}
        />
      )}

      {/* Modal: View Student Attempt Detail */}
      {viewingAttemptId && (
        <TeacherAttemptDetailModal
          attemptId={viewingAttemptId}
          onClose={() => setViewingAttemptId(null)}
        />
      )}

      {/* Modal: Edit Score */}
      {editingAttempt && (
        <EditScoreModal
          attempt={editingAttempt}
          maxPoints={totalExamPoints}
          onClose={() => setEditingAttempt(null)}
          onUpdated={() => {
            showToast(tr('Đã cập nhật điểm thi thành công', 'Score updated successfully'));
            fetchResults();
          }}
        />
      )}

      {/* Modal: Reset Attempt */}
      {resettingAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-red-600 dark:text-red-400">
              {tr('Xác nhận cho thi lại (Xóa lượt thi)', 'Confirm Attempt Reset')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isEn ? (
                <>
                  Are you sure you want to reset the attempt for{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{resettingAttempt.full_name}</span>?
                </>
              ) : (
                <>
                  Bạn có chắc chắn muốn xóa lượt thi của thí sinh{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{resettingAttempt.full_name}</span>?
                </>
              )}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {tr(
                'Toàn bộ bài làm và kết quả của thí sinh sẽ bị xóa. Sinh viên có thể thi lại từ đầu.',
                'All answers and results for this student will be deleted. The student can retake the exam from the beginning.'
              )}
            </p>
            {resetError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {resetError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setResettingAttempt(null)}
                disabled={resetLoading}
                className="btn-secondary"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleResetAttempt}
                disabled={resetLoading}
                className="btn-danger"
              >
                {resetLoading ? tr('Đang xử lý...', 'Processing...') : tr('Xác nhận xóa lượt thi', 'Confirm Reset')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ReportPreviewModal
        isOpen={showReportPreview}
        onClose={() => setShowReportPreview(false)}
        title={tr(
          `Biên bản tổng hợp kết quả thi · ${exam?.exam_code || ''}`,
          `Exam Score Sheet · ${exam?.exam_code || ''}`
        )}
        filenameBase={`bien-ban-diem-${exam?.exam_code || exam?.id || 'exam'}`}
        landscape
        initialDepartment={user?.department || ''}
        buildHtml={({ department, proctorName, note }) =>
          buildExamScoreReportHtml({
            exam,
            results,
            totalPoints: totalExamPoints,
            questionCount: data?.question_analytics?.length || exam?.question_count || 0,
            teacherName: user?.full_name || '',
            department,
            proctorName,
            note,
            lang,
          })
        }
        onDownloadSuccess={(savedFile) =>
          showToast(tr(`Đã lưu biên bản về máy: ${savedFile}`, `Saved report to disk: ${savedFile}`), 'success')
        }
      />
    </div>
  );
}
