import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getServerNowMs } from '../../api/axios';
import { teacherAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import Spinner from '../../components/Spinner';
import TeacherAttemptDetailModal from '../../components/TeacherAttemptDetailModal';
import { PageBannerHeader } from '../../components/CmcBrand';

function StatCard({ label, value }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center shadow-sm">
      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wide">{label}</div>
    </div>
  );
}

function EditScoreModal({ attempt, maxPoints, onClose, onUpdated }) {
  const { tr } = useLanguage();
  const [score, setScore] = useState(attempt.score !== undefined ? attempt.score : 0);
  const [teacherNote, setTeacherNote] = useState(attempt.teacher_note || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const hasMaxCap = typeof maxPoints === 'number' && !Number.isNaN(maxPoints) && maxPoints > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const parsedScore = parseFloat(score);
    if (score === '' || Number.isNaN(parsedScore) || parsedScore < 0) {
      setError(tr('Điểm số phải là số không âm', 'Score must be a non-negative number'));
      return;
    }
    if (hasMaxCap && parsedScore > maxPoints + 1e-6) {
      setError(
        tr(
          `Điểm số không được vượt quá tổng điểm tối đa của đề thi (${maxPoints.toFixed(2)} điểm)`,
          `Score cannot exceed the exam maximum (${maxPoints.toFixed(2)} pts)`
        )
      );
      return;
    }
    setLoading(true);
    setError('');
    try {
      await teacherAPI.updateAttemptScore(attempt.attempt_id, {
        score: parsedScore,
        teacher_note: teacherNote,
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể cập nhật điểm số', 'Unable to update score'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Điều chỉnh điểm thi thí sinh', 'Adjust Student Score')}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">&times;</button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tr('Thí sinh:', 'Student:')}{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-100">{attempt.full_name}</span> ({attempt.email})
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label className="label">{tr('Điểm số mới *', 'New Score *')}</label>
              {hasMaxCap && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {tr(`Tối đa: ${maxPoints.toFixed(2)} điểm`, `Max: ${maxPoints.toFixed(2)} pts`)}
                </span>
              )}
            </div>
            <input
              type="number"
              step="0.01"
              min="0"
              max={hasMaxCap ? maxPoints : 10000}
              value={score}
              onChange={(e) => setScore(e.target.value)}
              className="input"
              required
            />
          </div>
          <div>
            <label className="label">{tr('Ghi chú của giảng viên (Lý do sửa điểm)', 'Teacher Note (Reason for adjustment)')}</label>
            <textarea
              rows={3}
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder={tr('Ví dụ: Đính chính điểm câu 4 sau khi rà soát khiếu nại', 'e.g. Adjusted Q4 score after reviewing grade appeal')}
              className="input resize-none"
            />
          </div>
          {error && (
            <div className="rounded bg-red-50 p-3 text-xs text-red-700 border border-red-200">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={onClose} disabled={loading} className="btn-secondary">
              {tr('Hủy', 'Cancel')}
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Spinner size="sm" /> : null} {tr('Lưu điểm số', 'Save Score')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function TeacherResultsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isEn, tr } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editingAttempt, setEditingAttempt] = useState(null);
  const [viewingAttemptId, setViewingAttemptId] = useState(null);
  const [resettingAttempt, setResettingAttempt] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [exportingCSV, setExportingCSV] = useState(false);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 15000);
    return () => clearInterval(timer);
  }, []);

  const fetchResults = useCallback(async () => {
    setLoadError('');
    try {
      const { data: d } = await teacherAPI.getResults(id);
      setNowMs(getServerNowMs());
      setData(d);
    } catch (err) {
      setLoadError(err.response?.data?.error || tr('Không thể tải bảng điểm bài thi.', 'Unable to load exam results.'));
    } finally {
      setLoading(false);
    }
  }, [id, tr]);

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

  const handleResetAttempt = async () => {
    if (!resettingAttempt) return;
    setResetLoading(true);
    setResetError('');
    try {
      await teacherAPI.resetAttempt(resettingAttempt.attempt_id);
      setFeedbackMsg(
        tr(
          `Đã xóa lượt thi của thí sinh ${resettingAttempt.full_name}. Sinh viên có thể thi lại.`,
          `Reset attempt for ${resettingAttempt.full_name}. The student can now retake the exam.`
        )
      );
      setResettingAttempt(null);
      fetchResults();
      setTimeout(() => setFeedbackMsg(''), 4000);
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
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${isEn ? 'results' : 'bang-diem'}-${exam.exam_code || id}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setFeedbackMsg(tr('Đã tải xuống bảng điểm CSV', 'Downloaded results CSV'));
      setTimeout(() => setFeedbackMsg(''), 4000);
    } catch (err) {
      let message = tr('Lỗi khi xuất bảng điểm CSV', 'Failed to export results CSV');
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.error) message = parsed.error;
        } catch { }
      } else if (err.response?.data?.error) {
        message = err.response.data.error;
      }
      setErrorMsg(message);
      setTimeout(() => setErrorMsg(''), 5000);
    } finally {
      setExportingCSV(false);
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
  const isExamEnded =
    exam?.status === 'published' &&
    Boolean(exam?.end_time) &&
    nowMs > new Date(exam.end_time).getTime();
  const completedCount = data.stats?.completed ?? results.filter((r) => r.status === 'completed').length;

  return (
    <div className="space-y-5">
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
              onClick={handleExportCSV}
              disabled={exportingCSV}
              className="btn-secondary btn-sm"
            >
              {exportingCSV ? tr('Đang xuất CSV...', 'Exporting CSV...') : tr('Xuất CSV', 'Export CSV')}
            </button>
            <button onClick={fetchResults} className="btn-primary btn-sm">{tr('Làm mới', 'Refresh')}</button>
          </>
        }
      />

      {feedbackMsg && (
        <div className="mb-4 rounded-md bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">
          {feedbackMsg}
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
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
            setFeedbackMsg(tr('Đã cập nhật điểm thi thành công', 'Score updated successfully'));
            fetchResults();
            setTimeout(() => setFeedbackMsg(''), 4000);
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
    </div>
  );
}
