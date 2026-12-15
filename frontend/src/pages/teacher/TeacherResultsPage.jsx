import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getServerNowMs } from '../../api/axios';
import { teacherAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import TeacherAttemptDetailModal from '../../components/TeacherAttemptDetailModal';

function StatCard({ label, value }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center shadow-sm">
      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 uppercase tracking-wide">{label}</div>
    </div>
  );
}

function EditScoreModal({ attempt, maxPoints, onClose, onUpdated }) {
  const [score, setScore] = useState(attempt.score !== undefined ? attempt.score : 0);
  const [teacherNote, setTeacherNote] = useState(attempt.teacher_note || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const hasMaxCap = typeof maxPoints === 'number' && !Number.isNaN(maxPoints) && maxPoints > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const parsedScore = parseFloat(score);
    if (score === '' || Number.isNaN(parsedScore) || parsedScore < 0) {
      setError('Điểm số phải là số không âm');
      return;
    }
    if (hasMaxCap && parsedScore > maxPoints + 1e-6) {
      setError(`Điểm số không được vượt quá tổng điểm tối đa của đề thi (${maxPoints.toFixed(2)} điểm)`);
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
      setError(err.response?.data?.error || 'Không thể cập nhật điểm số');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Điều chỉnh điểm thi thí sinh</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">&times;</button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Thí sinh: <span className="font-semibold text-slate-900 dark:text-slate-100">{attempt.full_name}</span> ({attempt.email})
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label className="label">Điểm số mới *</label>
              {hasMaxCap && (
                <span className="text-xs text-slate-500 dark:text-slate-400">Tối đa: {maxPoints.toFixed(2)} điểm</span>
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
            <label className="label">Ghi chú của giảng viên (Lý do sửa điểm)</label>
            <textarea
              rows={3}
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder="Ví dụ: Đính chính điểm câu 4 sau khi rà soát khiếu nại"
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
              Hủy
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Spinner size="sm" /> : null} Lưu điểm số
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
      setLoadError(err.response?.data?.error || 'Không thể tải bảng điểm bài thi.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  const handleResetAttempt = async () => {
    if (!resettingAttempt) return;
    setResetLoading(true);
    setResetError('');
    try {
      await teacherAPI.resetAttempt(resettingAttempt.attempt_id);
      setFeedbackMsg(`Đã xóa lượt thi của thí sinh ${resettingAttempt.full_name}. Sinh viên có thể thi lại.`);
      setResettingAttempt(null);
      fetchResults();
      setTimeout(() => setFeedbackMsg(''), 4000);
    } catch (err) {
      setResetError(err.response?.data?.error || 'Không thể xóa lượt thi');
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
      link.setAttribute('download', `bang-diem-${exam.exam_code || id}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setFeedbackMsg('Đã tải xuống bảng điểm CSV');
      setTimeout(() => setFeedbackMsg(''), 4000);
    } catch (err) {
      let message = 'Lỗi khi xuất bảng điểm CSV';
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
          <button onClick={() => navigate('/teacher')} className="btn-secondary btn-sm">Quay lại</button>
          <button onClick={fetchResults} className="btn-primary btn-sm">Thử lại</button>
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
    <div>
      {/* Header */}
      <div className="flex items-start gap-4 mb-6 flex-wrap">
        <button onClick={() => navigate(`/teacher/exams/${id}`)} className="btn-secondary btn-sm mt-0.5">
          Quay lại đề thi
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-slate-900">{exam.title}</h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={handleExportCSV}
            disabled={exportingCSV}
            className="btn-secondary btn-sm"
          >
            {exportingCSV ? 'Đang xuất CSV...' : 'Xuất CSV'}
          </button>
          <button onClick={fetchResults} className="btn-secondary btn-sm">Làm mới</button>
        </div>
      </div>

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
        <StatCard label="Lượt làm bài" value={stats.total_students} />
        <StatCard label="Điểm trung bình" value={completedCount > 0 ? stats.avg_score.toFixed(2) : '—'} />
        <StatCard label="Điểm cao nhất" value={completedCount > 0 ? stats.max_score.toFixed(2) : '—'} />
        <StatCard label="Điểm thấp nhất" value={completedCount > 0 ? stats.min_score.toFixed(2) : '—'} />
      </div>

      {/* Results table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">Bảng điểm</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">{results.length} bài thi</span>
        </div>
        {results.length === 0 ? (
          <div className="text-center py-16 text-slate-500 dark:text-slate-400">
            <p>Chưa có sinh viên nào tham gia làm bài thi này</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-300">
                  <th className="px-5 py-3 font-semibold">STT</th>
                  <th className="px-5 py-3 font-semibold">Họ và tên</th>
                  <th className="px-5 py-3 font-semibold">Email</th>
                  <th className="px-5 py-3 font-semibold text-center">Điểm số</th>
                  <th className="px-5 py-3 font-semibold text-center">Đúng</th>
                  <th className="px-5 py-3 font-semibold text-center">Sai / Trống</th>
                  <th className="px-5 py-3 font-semibold text-center">Trạng thái</th>
                  <th className="px-5 py-3 font-semibold text-center">Vi phạm</th>
                  <th className="px-5 py-3 font-semibold">Ghi chú</th>
                  <th className="px-5 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r, i) => (
                  <tr key={r.attempt_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="px-5 py-3.5 text-slate-400 font-mono">{i + 1}</td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{r.full_name}</td>
                    <td className="px-5 py-3.5 text-slate-500">{r.email}</td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="font-bold text-slate-900">
                        {r.status === 'completed' ? Number(r.score).toFixed(2) : '—'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-center text-emerald-700 font-medium">
                      {r.correct_count}
                    </td>
                    <td className="px-5 py-3.5 text-center text-red-600 font-medium">
                      {r.wrong_count}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={`px-2.5 py-0.5 rounded text-xs font-semibold ${r.status === 'completed' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                        {r.status === 'completed' ? 'Đã nộp' : 'Đang làm'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      {r.violation_count >= 3 ? (
                        <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800 border border-red-200">
                          {r.violation_count} (Đình chỉ)
                        </span>
                      ) : r.violation_count > 0 ? (
                        <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          {r.violation_count}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">0</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 text-xs max-w-xs truncate">
                      {r.teacher_note || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => setViewingAttemptId(r.attempt_id)}
                        className="btn-secondary btn-sm text-xs py-1 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        Xem bài làm
                      </button>
                      {r.status === 'completed' && (
                        <button
                          onClick={() => setEditingAttempt(r)}
                          className="btn-secondary btn-sm text-xs py-1"
                        >
                          Sửa điểm
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setResetError('');
                          setResettingAttempt(r);
                        }}
                        disabled={isExamEnded}
                        title={isExamEnded ? 'Kỳ thi đã kết thúc, không thể xóa lượt thi' : 'Xóa lượt thi để cho sinh viên thi lại'}
                        className="btn-secondary btn-sm text-xs py-1 text-red-600 hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Cho thi lại
                      </button>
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
            setFeedbackMsg('Đã cập nhật điểm thi thành công');
            fetchResults();
            setTimeout(() => setFeedbackMsg(''), 4000);
          }}
        />
      )}

      {/* Modal: Reset Attempt */}
      {resettingAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-red-600 dark:text-red-400">Xác nhận cho thi lại (Xóa lượt thi)</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Bạn có chắc chắn muốn xóa lượt thi của thí sinh{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">{resettingAttempt.full_name}</span>?
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
              Toàn bộ bài làm và kết quả của thí sinh sẽ bị xóa. Sinh viên có thể thi lại từ đầu.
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
                Hủy
              </button>
              <button
                type="button"
                onClick={handleResetAttempt}
                disabled={resetLoading}
                className="btn-danger"
              >
                {resetLoading ? 'Đang xử lý...' : 'Xác nhận xóa lượt thi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
