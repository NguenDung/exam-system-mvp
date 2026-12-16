import { useState } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';

export default function EditScoreModal({ attempt, maxPoints, onClose, onUpdated }) {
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
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr('Điều chỉnh điểm thi thí sinh', 'Adjust Student Score')}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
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
            <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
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
