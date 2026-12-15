import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import ReuseQuestionsModal from '../../components/ReuseQuestionsModal';
import CreateExamModal from '../../components/CreateExamModal';
import BulkQuestionImportModal from '../../components/BulkQuestionImportModal';
import TeacherAttemptDetailModal from '../../components/TeacherAttemptDetailModal';
import ExamAppealsTab from './ExamAppealsTab';
import { OPTION_LABELS, formatQuestionsAsJSON } from '../../utils/questionParser';

const VALID_TABS = new Set(['info', 'questions', 'scores', 'appeals']);

function toLocalDatetimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY_QUESTION = {
  prompt: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  points: 1,
};

function QuestionForm({ onSave, onCancel, saving }) {
  const [q, setQ] = useState(EMPTY_QUESTION);
  const set = (k) => (e) => setQ((p) => ({ ...p, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ok = await onSave({ ...q, points: parseFloat(q.points) || 1 });
    if (ok) {
      setQ(EMPTY_QUESTION);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-slate-50 border border-slate-300 rounded-lg p-5 space-y-4">
      <h4 className="font-semibold text-slate-900">Thêm câu hỏi mới</h4>
      <div>
        <label className="label">Nội dung câu hỏi *</label>
        <textarea
          value={q.prompt}
          onChange={set('prompt')}
          className="input resize-none"
          rows={3}
          placeholder="Nhập nội dung câu hỏi..."
          required
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {['a', 'b', 'c', 'd'].map((opt) => (
          <div key={opt}>
            <label className="label">Đáp án {opt.toUpperCase()} *</label>
            <input
              value={q[`option_${opt}`]}
              onChange={set(`option_${opt}`)}
              className="input"
              placeholder={`Nội dung đáp án ${opt.toUpperCase()}`}
              required
            />
          </div>
        ))}
      </div>
      <div className="flex gap-4 items-end flex-wrap">
        <div>
          <label className="label">Đáp án đúng *</label>
          <div className="flex gap-2">
            {OPTION_LABELS.map((opt) => (
              <label
                key={opt}
                className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded border text-sm font-semibold transition-all ${
                  q.correct_option === opt
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  name="correct_option"
                  value={opt}
                  checked={q.correct_option === opt}
                  onChange={set('correct_option')}
                  className="sr-only"
                />
                {opt}
              </label>
            ))}
          </div>
        </div>
        <div className="w-28">
          <label className="label">Điểm số</label>
          <input
            type="number"
            step="0.5"
            min="0.5"
            value={q.points}
            onChange={set('points')}
            className="input"
          />
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="button" onClick={onCancel} className="btn-secondary">
            Hủy
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Spinner size="sm" /> : null} Lưu câu hỏi
          </button>
        </div>
      </div>
    </form>
  );
}

function EditQuestionModal({ question, onSave, onCancel, saving }) {
  const [form, setForm] = useState({
    prompt: question.prompt || '',
    option_a: question.option_a || '',
    option_b: question.option_b || '',
    option_c: question.option_c || '',
    option_d: question.option_d || '',
    correct_option: question.correct_option || 'A',
    points: question.points || 1,
  });

  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(question.id, {
      ...form,
      points: parseFloat(form.points) || 1,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Chỉnh sửa câu hỏi #{question.id}</h3>
          <button onClick={onCancel} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Nội dung câu hỏi *</label>
            <textarea
              value={form.prompt}
              onChange={set('prompt')}
              className="input resize-none"
              rows={3}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['a', 'b', 'c', 'd'].map((opt) => (
              <div key={opt}>
                <label className="label">Đáp án {opt.toUpperCase()} *</label>
                <input
                  value={form[`option_${opt}`]}
                  onChange={set(`option_${opt}`)}
                  className="input"
                  required
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="label">Đáp án đúng *</label>
              <div className="flex gap-2">
                {OPTION_LABELS.map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded border text-sm font-semibold transition-all ${
                      form.correct_option === opt
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="modal_correct_option"
                      value={opt}
                      checked={form.correct_option === opt}
                      onChange={set('correct_option')}
                      className="sr-only"
                    />
                    {opt}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Điểm số</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={form.points}
                onChange={set('points')}
                className="input"
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={onCancel} className="btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Spinner size="sm" /> : null} Lưu thay đổi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function QuestionCard({ q, index, isDraft, onEdit, onDelete, onSaveToBank, savingToBank }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5">
      <div className="flex items-start gap-3 flex-wrap sm:flex-nowrap">
        <span className="flex-shrink-0 w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100 mb-3 whitespace-pre-wrap">{q.prompt}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {OPTION_LABELS.map((opt) => (
              <div
                key={opt}
                className={`flex items-center gap-2 px-3 py-2 rounded border text-xs sm:text-sm ${
                  q.correct_option === opt
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                    q.correct_option === opt ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {opt}
                </span>
                <span className="truncate">{q[`option_${opt.toLowerCase()}`]}</span>
                {q.correct_option === opt && <span className="ml-auto text-xs text-emerald-700 dark:text-emerald-300 font-medium flex-shrink-0">Đáp án đúng</span>}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
            <span>Trọng số: <strong>{q.points} điểm</strong></span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => onSaveToBank(q.id)}
              disabled={savingToBank}
              title="Lưu câu hỏi này vào Kho câu hỏi để dùng lại cho đề khác"
              className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50"
            >
              {savingToBank ? 'Đang lưu...' : 'Lưu vào Kho'}
            </button>
          )}
          {isDraft && (
            <>
              <button
                type="button"
                onClick={() => onEdit(q)}
                className="btn-secondary btn-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100"
              >
                Sửa
              </button>
              {confirming ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => onDelete(q.id)} className="btn-danger btn-sm">
                    Xác nhận
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className="btn-secondary btn-sm">
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="btn-secondary btn-sm text-red-600 hover:bg-red-50 hover:border-red-200"
                >
                  Xóa
                </button>
              )}
            </>
          )}
        </div>
      </div>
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
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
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
              placeholder="Ví dụ: Đính chính điểm sau khi phúc khảo"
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

function AuditLogModal({ onClose }) {
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await teacherAPI.getAuditLogs({ page, page_size: 20 });
        if (!active) return;
        const list = data.logs || [];
        setLogs(list);
        setPagination(data.pagination || { page, page_size: 20, total: list.length, total_pages: 1 });
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.error || 'Không thể tải nhật ký thao tác');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-3xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Nhật ký can thiệp điểm số và lượt thi (Audit Log)</h3>
            <p className="text-xs text-slate-500">Lưu vết minh bạch các hành vi sửa điểm hoặc cho phép thi lại</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-12"><Spinner size="md" /></div>
          ) : error ? (
            <p className="text-xs text-red-600 p-3 bg-red-50 rounded border border-red-200">{error}</p>
          ) : logs.length === 0 ? (
            <p className="text-center py-10 text-slate-500 text-sm">Chưa có hành vi can thiệp nào được ghi lại.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                    <th className="py-2.5 px-3">Thời gian</th>
                    <th className="py-2.5 px-3">Người thực hiện</th>
                    <th className="py-2.5 px-3">Hành động</th>
                    <th className="py-2.5 px-3">Đối tượng</th>
                    <th className="py-2.5 px-3">Nội dung chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => {
                    const actionMap = {
                      UPDATE_SCORE: { label: 'Sửa điểm', cls: 'bg-blue-100 text-blue-800' },
                      RESET_ATTEMPT: { label: 'Cho thi lại', cls: 'bg-amber-100 text-amber-800' },
                      CLONE_EXAM: { label: 'Sao chép đề', cls: 'bg-indigo-100 text-indigo-800' },
                      COPY_QUESTIONS: { label: 'Chép câu hỏi', cls: 'bg-cyan-100 text-cyan-800' },
                      DELETE_EXAM: { label: 'Xóa đề thi', cls: 'bg-rose-100 text-rose-800' },
                      STUDENT_SUBMIT_EXAM: { label: 'SV nộp bài', cls: 'bg-emerald-100 text-emerald-800' },
                      CHEATING_VIOLATION_AUTO_SUBMIT: { label: 'Thu bài vi phạm', cls: 'bg-red-100 text-red-800' },
                    };
                    const badge = actionMap[log.action] || { label: log.action, cls: 'bg-slate-100 text-slate-800' };
                    return (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">
                        {log.actor?.full_name || 'Giảng viên'}
                        {log.actor?.email && <span className="block text-[11px] text-slate-400 font-normal">{log.actor.email}</span>}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded font-semibold text-[11px] whitespace-nowrap ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">#{log.target_id}</td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-xs">{log.details}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="nhật ký" loading={loading} />

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary btn-sm">
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

function EditExamModal({ exam, classes, onClose, onUpdated, onRequestClone }) {
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  const hasAttempts = Number(exam.attempt_count || 0) > 0;
  const isEnded =
    exam.status === 'published' &&
    Boolean(exam.end_time) &&
    nowMs > new Date(exam.end_time).getTime();
  const isLiveNow =
    exam.status === 'published' &&
    Boolean(exam.start_time) &&
    Boolean(exam.end_time) &&
    nowMs >= new Date(exam.start_time).getTime() &&
    nowMs <= new Date(exam.end_time).getTime();
  const isEditLocked = hasAttempts || isLiveNow || isEnded;
  const lockReasonText = isEnded
    ? 'Đề thi đã kết thúc: toàn bộ thông tin đề thi đã bị khóa vĩnh viễn để bảo toàn kết quả và quyền xem lại bài thi của sinh viên. Hãy dùng nút "Tạo bản sao" để tái sử dụng cho kỳ thi mới.'
    : hasAttempts
      ? 'Đề thi đã có sinh viên làm bài: toàn bộ thông tin đề thi (kể cả tiêu đề, mô tả, thời gian, thời lượng, lớp học và trạng thái) đã bị khóa hoàn toàn. Hãy dùng nút "Tạo bản sao" để tạo ca thi mới.'
      : 'Kỳ thi đang diễn ra: toàn bộ thông tin đề thi đã bị khóa hoàn toàn để đảm bảo công bằng cho thí sinh. Hãy dùng nút "Tạo bản sao" nếu cần tạo đề mới.';

  const [form, setForm] = useState({
    title: exam.title || '',
    description: exam.description || '',
    duration: exam.duration || 30,
    start_time: toLocalDatetimeInputValue(exam.start_time),
    end_time: toLocalDatetimeInputValue(exam.end_time),
    is_published: exam.status === 'published',
    classroom_id: exam.classroom_id || '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isEditLocked) {
      setError(lockReasonText);
      return;
    }
    if (form.start_time && form.end_time && new Date(form.end_time) <= new Date(form.start_time)) {
      setError('Thời gian kết thúc phải sau thời gian bắt đầu');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = {
        title: form.title,
        description: form.description,
      };

      const parsedDuration = parseInt(form.duration, 10);
      if (parsedDuration !== exam.duration) {
        payload.duration = parsedDuration;
      }

      const initStart = toLocalDatetimeInputValue(exam.start_time);
      if (form.start_time && form.start_time !== initStart) {
        payload.start_time = new Date(form.start_time).toISOString();
      }

      const initEnd = toLocalDatetimeInputValue(exam.end_time);
      if (form.end_time && form.end_time !== initEnd) {
        payload.end_time = new Date(form.end_time).toISOString();
      }

      const nextStatus = form.is_published ? 'published' : 'draft';
      if (nextStatus !== exam.status) {
        payload.status = nextStatus;
      }

      const nextClassId = form.classroom_id ? parseInt(form.classroom_id, 10) : 0;
      const prevClassId = exam.classroom_id || 0;
      if (nextClassId !== prevClassId) {
        payload.classroom_id = nextClassId;
      }

      const { data } = await teacherAPI.updateExam(exam.id, payload);
      onUpdated(data.exam);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Cập nhật đề thi không thành công');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Thiết lập thông tin đề thi #{exam.id}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isEditLocked && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
              {lockReasonText}
            </div>
          )}
          <div>
            <label className="label">Tên đề thi / môn thi *</label>
            <input
              name="title"
              value={form.title}
              onChange={handleChange}
              disabled={isEditLocked}
              className="input disabled:opacity-60 disabled:cursor-not-allowed"
              required
            />
          </div>
          <div>
            <label className="label">Mô tả đề thi</label>
            <textarea
              name="description"
              rows={2}
              value={form.description}
              onChange={handleChange}
              disabled={isEditLocked}
              className="input resize-none disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
          <div>
            <label className="label">Gán cho Lớp học (tùy chọn)</label>
            <select
              name="classroom_id"
              value={form.classroom_id || ''}
              onChange={handleChange}
              disabled={isEditLocked}
              className="input disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <option value="">Công khai cho tất cả sinh viên</option>
              {(classes || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Thời lượng làm bài (phút) *</label>
            <input
              name="duration"
              type="number"
              min="1"
              max="720"
              value={form.duration}
              onChange={handleChange}
              disabled={isEditLocked}
              className="input disabled:opacity-60 disabled:cursor-not-allowed"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Thời gian bắt đầu *</label>
              <input
                name="start_time"
                type="datetime-local"
                value={form.start_time}
                onChange={handleChange}
                disabled={isEditLocked}
                className="input disabled:opacity-60 disabled:cursor-not-allowed"
                required
              />
            </div>
            <div>
              <label className="label">Thời gian kết thúc *</label>
              <input
                name="end_time"
                type="datetime-local"
                value={form.end_time}
                onChange={handleChange}
                disabled={isEditLocked}
                className="input disabled:opacity-60 disabled:cursor-not-allowed"
                required
              />
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              id="is_published"
              name="is_published"
              type="checkbox"
              checked={form.is_published}
              onChange={handleChange}
              disabled={isEditLocked}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <label htmlFor="is_published" className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Xuất bản đề thi (Cho phép sinh viên thi)
            </label>
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Đóng</button>
            {isEditLocked ? (
              onRequestClone ? (
                <button type="button" onClick={onRequestClone} className="btn-primary">
                  Dùng lại đề này
                </button>
              ) : null
            ) : (
              <button type="submit" disabled={loading} className="btn-primary">
                {loading ? <Spinner size="sm" /> : null} Lưu thay đổi
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export default function TeacherExamDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const [exam, setExam] = useState(null);
  const [classes, setClasses] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState(VALID_TABS.has(initialTabParam) ? initialTabParam : 'info');
  const [scoreData, setScoreData] = useState(null);
  const [scoreLoading, setScoreLoading] = useState(false);
  const [scoreError, setScoreError] = useState('');
  const [scoreSearch, setScoreSearch] = useState('');
  const [scoreStatusFilter, setScoreStatusFilter] = useState('all'); // 'all' | 'completed' | 'in_progress' | 'violated'

  // New states for CRUD features
  const [showEditExamModal, setShowEditExamModal] = useState(false);
  const [showCloneExamModal, setShowCloneExamModal] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [editingQuestionSaving, setEditingQuestionSaving] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [showReuseModal, setShowReuseModal] = useState(false);
  const [savingToBankId, setSavingToBankId] = useState(null);
  const [editingAttempt, setEditingAttempt] = useState(null);
  const [viewingAttemptId, setViewingAttemptId] = useState(null);
  const [resettingAttempt, setResettingAttempt] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [showDeleteExamModal, setShowDeleteExamModal] = useState(false);
  const [deleteExamLoading, setDeleteExamLoading] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showQuestionToolsMenu, setShowQuestionToolsMenu] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [exportingCSV, setExportingCSV] = useState(false);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!showQuestionToolsMenu) return undefined;
    const handleOutside = () => setShowQuestionToolsMenu(false);
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  }, [showQuestionToolsMenu]);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && VALID_TABS.has(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const fetchData = useCallback(async () => {
    setLoadError('');
    try {
      const [{ data }, classList] = await Promise.all([
        teacherAPI.getExam(id),
        fetchAllPages(classroomAPI.list, 'classes').catch(() => []),
      ]);
      setNowMs(getServerNowMs());
      setExam(data.exam);
      setQuestions(data.exam.questions || []);
      setClasses(classList || []);
    } catch (err) {
      setLoadError(err.response?.data?.error || 'Không thể tải chi tiết đề thi.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchData();
    const handleRefresh = () => fetchData();
    window.addEventListener('app:refresh-route', handleRefresh);
    return () => window.removeEventListener('app:refresh-route', handleRefresh);
  }, [fetchData]);

  const fetchScores = useCallback(() => {
    setScoreLoading(true);
    setScoreError('');
    teacherAPI
      .getResults(id)
      .then(({ data }) => setScoreData(data))
      .catch((err) => setScoreError(err.response?.data?.error || 'Không thể tải bảng điểm.'))
      .finally(() => setScoreLoading(false));
  }, [id]);

  useEffect(() => {
    if (activeTab === 'scores') {
      fetchScores();
    }
  }, [activeTab, fetchScores]);

  const handleAddQuestion = async (questionData) => {
    setSaving(true);
    try {
      const { data } = await teacherAPI.addQuestions(id, { questions: [questionData] });
      setQuestions((q) => [...q, ...(data.questions || [])]);
      setShowForm(false);
      showToast('Đã thêm câu hỏi thành công');
      return true;
    } catch (err) {
      showToast(err.response?.data?.error || 'Thêm câu hỏi không thành công', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateQuestion = async (qId, updatePayload) => {
    setEditingQuestionSaving(true);
    try {
      const { data } = await teacherAPI.updateQuestion(qId, updatePayload);
      setQuestions((prev) => prev.map((q) => (q.id === qId ? data.question : q)));
      setEditingQuestion(null);
      showToast('Đã cập nhật câu hỏi');
    } catch (err) {
      showToast(err.response?.data?.error || 'Cập nhật câu hỏi không thành công', 'error');
    } finally {
      setEditingQuestionSaving(false);
    }
  };

  const handleBulkImport = async (parsedQuestions) => {
    setBulkImporting(true);
    try {
      const { data } = await teacherAPI.bulkAddQuestions(id, { questions: parsedQuestions });
      setQuestions((prev) => [...prev, ...(data.questions || [])]);
      setShowBulkModal(false);
      showToast(`Đã thêm thành công ${data.count || parsedQuestions.length} câu hỏi`);
    } catch (err) {
      showToast(err.response?.data?.error || 'Nhập câu hỏi hàng loạt thất bại', 'error');
    } finally {
      setBulkImporting(false);
    }
  };

  const handleSaveToBank = async (questionIds = []) => {
    const key = questionIds.length === 1 ? questionIds[0] : 'all';
    setSavingToBankId(key);
    try {
      const payload = questionIds.length > 0 ? { question_ids: questionIds } : {};
      const { data } = await teacherAPI.saveExamQuestionsToBank(id, payload);
      showToast(`Đã lưu ${data.count || questionIds.length || questions.length} câu hỏi vào Ngân hàng câu hỏi.`);
    } catch (err) {
      showToast(err.response?.data?.error || 'Lưu câu hỏi vào ngân hàng thất bại', 'error');
    } finally {
      setSavingToBankId(null);
    }
  };

  const handleCopyQuestionsJSON = async () => {
    if (questions.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatQuestionsAsJSON(questions));
      showToast(`Đã sao chép JSON của ${questions.length} câu hỏi.`);
    } catch {
      showToast('Trình duyệt không cho phép truy cập Clipboard.', 'error');
    }
  };

  const handleDelete = async (qId) => {
    try {
      await teacherAPI.deleteQuestion(qId);
      setQuestions((qs) => qs.filter((q) => q.id !== qId));
      showToast('Đã xóa câu hỏi');
    } catch (err) {
      showToast(err.response?.data?.error || 'Xóa câu hỏi không thành công', 'error');
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      await teacherAPI.publishExam(id);
      setShowPublishModal(false);
      showToast('Đề thi đã được xuất bản thành công');
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.error || 'Xuất bản không thành công', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteExam = async () => {
    setDeleteExamLoading(true);
    try {
      await teacherAPI.deleteExam(id);
      navigate('/teacher');
    } catch (err) {
      showToast(err.response?.data?.error || 'Lỗi khi xóa bài thi', 'error');
      setDeleteExamLoading(false);
    }
  };

  const handleResetAttempt = async () => {
    if (!resettingAttempt) return;
    setResetLoading(true);
    setResetError('');
    try {
      await teacherAPI.resetAttempt(resettingAttempt.attempt_id);
      showToast(`Đã xóa lượt thi của thí sinh ${resettingAttempt.full_name}. Sinh viên có thể thi lại.`);
      setResettingAttempt(null);
      fetchScores();
      fetchData();
    } catch (err) {
      const msg = err.response?.data?.error || 'Không thể xóa lượt thi';
      setResetError(msg);
      showToast(msg, 'error');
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
      showToast('Đã tải xuống bảng điểm CSV thành công');
    } catch (err) {
      let message = 'Lỗi khi xuất bảng điểm CSV';
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.error) message = parsed.error;
        } catch {}
      } else if (err.response?.data?.error) {
        message = err.response.data.error;
      }
      showToast(message, 'error');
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
          <button onClick={() => navigate('/teacher')} className="btn-secondary btn-sm">Quay lại danh sách</button>
          <button onClick={fetchData} className="btn-primary btn-sm">Thử lại</button>
        </div>
      </div>
    );
  }
  if (!exam) return null;

  const isDraft = exam.status === 'draft';
  const hasAttempts = Number(exam.attempt_count || 0) > 0;
  const isEnded =
    exam.status === 'published' &&
    Boolean(exam.end_time) &&
    nowMs > new Date(exam.end_time).getTime();
  const isLiveNow =
    exam.status === 'published' &&
    Boolean(exam.start_time) &&
    Boolean(exam.end_time) &&
    nowMs >= new Date(exam.start_time).getTime() &&
    nowMs <= new Date(exam.end_time).getTime();
  const isEditLocked = hasAttempts || isLiveNow || isEnded;
  const isDeleteLocked = hasAttempts || isLiveNow;
  const editLockTooltip = isEnded
    ? 'Đề thi đã kết thúc, không thể chỉnh sửa. Hãy dùng Tạo bản sao.'
    : hasAttempts
      ? 'Đề thi đã có sinh viên làm bài, không thể chỉnh sửa. Hãy dùng Tạo bản sao.'
      : isLiveNow
        ? 'Kỳ thi đang diễn ra, không thể chỉnh sửa thông tin đề thi.'
        : 'Chỉnh sửa thông tin đề thi';
  const deleteLockTooltip = hasAttempts
    ? 'Đề thi đã có sinh viên làm bài, không thể xóa.'
    : isLiveNow
      ? 'Kỳ thi đang diễn ra, không thể xóa.'
      : 'Xóa đề thi';
  const lockBannerText = isEnded
    ? 'Đề thi đã kết thúc: toàn bộ thông tin đề thi và câu hỏi đã bị khóa vĩnh viễn để bảo toàn kết quả và đáp án xem lại của sinh viên.'
    : hasAttempts
      ? `Đề thi đã có ${exam.attempt_count} lượt sinh viên làm bài: toàn bộ thông tin đề thi (kể cả tiêu đề, mô tả, khung giờ, lớp học) và câu hỏi đã bị khóa hoàn toàn để đảm bảo công bằng.`
      : isLiveNow
        ? 'Kỳ thi đang diễn ra: toàn bộ thông tin đề thi và câu hỏi đã bị khóa hoàn toàn. Không thể sửa hay xóa trong lúc ca thi đang mở.'
        : '';
  const totalExamPoints =
    scoreData?.total_points !== undefined
      ? Number(scoreData.total_points)
      : questions.reduce((sum, question) => sum + Number(question.points || 0), 0);
  const assignedClass = exam.classroom_id ? classes.find((c) => c.id === exam.classroom_id) : null;
  const tabs = [
    { id: 'info', label: 'Thông tin chung' },
    { id: 'questions', label: 'Câu hỏi & Đáp án' },
    { id: 'scores', label: 'Bảng điểm' },
    { id: 'appeals', label: 'Phúc khảo' },
  ];

  return (
    <div>
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-[60] px-4 py-2.5 rounded-md shadow-lg text-white text-sm font-medium transition-all ${
            toast.type === 'error' ? 'bg-red-700' : 'bg-emerald-700'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Top Breadcrumb + Full-Width CMC Exam Header Card */}
      <div className="mb-3">
        <button
          type="button"
          onClick={() => navigate('/teacher')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>Quay lại danh sách đề</span>
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] p-5 sm:p-6 mb-6 shadow-sm space-y-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-[#0055B8] via-[#00C6FF] to-[#0055B8] animate-cmc-gradient"
        />
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50 leading-snug">
                {exam.title}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                  isDraft
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {isDraft ? 'Bản nháp' : 'Đã xuất bản'}
              </span>
              {isEnded && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  Đã kết thúc
                </span>
              )}
              {isLiveNow && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF]">
                  Đang diễn ra
                </span>
              )}
            </div>
            {exam.description && (
              <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed max-w-3xl">
                {exam.description}
              </p>
            )}
            <div className="flex items-center gap-x-5 gap-y-1.5 pt-0.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span>
                Mã đề:{' '}
                <code className="bg-[#EBF5FF] dark:bg-[#13284A] text-[#0055B8] dark:text-[#7CC9FF] px-2 py-0.5 rounded-md font-mono font-bold">
                  {exam.exam_code}
                </code>
              </span>
              <span>
                Thời lượng: <strong className="text-slate-800 dark:text-slate-200">{exam.duration} phút</strong>
              </span>
              <span>Bắt đầu: {new Date(exam.start_time).toLocaleString('vi-VN')}</span>
              <span>Kết thúc: {new Date(exam.end_time).toLocaleString('vi-VN')}</span>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap items-center flex-shrink-0">
            <button
              onClick={() => setShowCloneExamModal(true)}
              className="btn-secondary btn-sm text-[#0055B8] dark:text-[#56C8FF]"
              title="Chép toàn bộ câu hỏi sang một bản nháp mới cho lớp hoặc ca thi khác"
            >
              Dùng lại đề này
            </button>
            <span title={editLockTooltip} className="inline-flex">
              <button
                onClick={() => setShowEditExamModal(true)}
                disabled={isEditLocked}
                className="btn-secondary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isEditLocked ? 'Đã khóa sửa' : 'Sửa đề thi'}
              </button>
            </span>
            <span title={deleteLockTooltip} className="inline-flex">
              <button
                onClick={() => setShowDeleteExamModal(true)}
                disabled={isDeleteLocked}
                className="btn-danger-outline btn-sm disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Xóa đề thi
              </button>
            </span>
            {!isDraft && (
              <Link to={`/teacher/exams/${id}/results`} className="btn-primary btn-sm">
                Thống kê chi tiết
              </Link>
            )}
            {isDraft && (
              <span
                title={questions.length === 0 ? 'Cần thêm ít nhất 1 câu hỏi trước khi xuất bản' : 'Mở đề thi cho sinh viên'}
                className="inline-flex"
              >
                <button
                  onClick={() => setShowPublishModal(true)}
                  disabled={publishing || questions.length === 0}
                  className="btn-primary btn-sm"
                >
                  {publishing ? <Spinner size="sm" /> : null} Xuất bản đề
                </button>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3-Step Guiding Stepper for Draft Exams */}
      {isDraft && (
        <div className="mb-5 rounded-2xl border border-[#CBE6FF] dark:border-[#1B355B] bg-white dark:bg-[#0B1628] p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('info');
                setSearchParams({});
              }}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeTab === 'info'
                  ? 'border-[#009FE3] bg-[#EBF5FF]/80 dark:bg-[#0055B8]/25 dark:border-[#36B3FF]'
                  : 'border-slate-200 dark:border-[#182A46] hover:bg-[#F4FAFF] dark:hover:bg-[#102038]'
              }`}
            >
              <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                ✓
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Bước 1 · Thiết lập đề</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {exam.duration}p · {assignedClass ? assignedClass.name : 'Công khai'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('questions');
                setSearchParams({ tab: 'questions' });
              }}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeTab === 'questions'
                  ? 'border-[#009FE3] bg-[#EBF5FF]/80 dark:bg-[#0055B8]/25 dark:border-[#36B3FF]'
                  : 'border-slate-200 dark:border-[#182A46] hover:bg-[#F4FAFF] dark:hover:bg-[#102038]'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${
                  questions.length > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0055B8] text-white'
                }`}
              >
                {questions.length > 0 ? '✓' : '2'}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Bước 2 · Soạn câu hỏi</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {questions.length > 0 ? `Đã có ${questions.length} câu hỏi` : 'Cần thêm ít nhất 1 câu hỏi'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (questions.length > 0) {
                  setShowPublishModal(true);
                } else {
                  setActiveTab('questions');
                  setSearchParams({ tab: 'questions' });
                  showToast('Hãy thêm ít nhất 1 câu hỏi trước khi xuất bản đề thi.', 'error');
                }
              }}
              className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                questions.length > 0
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                  : 'border-slate-200 dark:border-slate-800 opacity-75 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${
                  questions.length > 0
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                3
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Bước 3 · Xuất bản đề</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {questions.length > 0 ? 'Sẵn sàng mở cho sinh viên →' : 'Chờ hoàn tất bước 2'}
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {isEditLocked && (
        <div className="mb-5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/40 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs sm:text-sm text-rose-900 dark:text-rose-200 leading-relaxed flex-1 min-w-[240px]">
            <strong>Đang khóa chỉnh sửa:</strong> {lockBannerText}
          </p>
          <button
            type="button"
            onClick={() => setShowCloneExamModal(true)}
            className="btn-primary btn-sm flex-shrink-0"
          >
            Dùng lại đề này cho ca thi mới
          </button>
        </div>
      )}

      <nav className="mb-6 flex gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-[#182A46]" aria-label="Mục chi tiết đề thi">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setSearchParams(tab.id === 'info' ? {} : { tab: tab.id });
            }}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === 'info' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: 'Số lượng câu hỏi', value: questions.length },
            { label: 'Tổng điểm đề thi', value: questions.reduce((sum, question) => sum + (question.points || 1), 0).toFixed(1) },
            { label: 'Trạng thái phát hành', value: isDraft ? 'Bản nháp (Đang soạn)' : 'Đã xuất bản chính thức' },
          ].map((stat) => (
            <div key={stat.label} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center shadow-sm">
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{stat.value}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">{stat.label}</div>
            </div>
          ))}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:col-span-3 shadow-sm">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100 text-sm uppercase tracking-wide">Chi tiết thiết lập kỳ thi</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">Mã kỳ thi</dt><dd className="font-mono font-semibold text-slate-900">{exam.exam_code}</dd></div>
              <div><dt className="text-slate-500">Thời lượng làm bài</dt><dd className="font-medium">{exam.duration} phút</dd></div>
              <div>
                <dt className="text-slate-500">Phạm vi / Lớp học</dt>
                <dd className="font-medium">
                  {assignedClass
                    ? `${assignedClass.name} (${assignedClass.code})`
                    : exam.classroom_id
                    ? `Lớp #${exam.classroom_id}`
                    : 'Công khai cho tất cả sinh viên'}
                </dd>
              </div>
              <div><dt className="text-slate-500">Thời điểm mở đề</dt><dd>{new Date(exam.start_time).toLocaleString('vi-VN')}</dd></div>
              <div><dt className="text-slate-500">Thời điểm đóng đề</dt><dd>{new Date(exam.end_time).toLocaleString('vi-VN')}</dd></div>
              {exam.description && (
                <div className="sm:col-span-2"><dt className="text-slate-500">Mô tả kỳ thi</dt><dd className="text-slate-800 whitespace-pre-wrap">{exam.description}</dd></div>
              )}
              {exam.published_at && (
                <div><dt className="text-slate-500">Thời điểm xuất bản</dt><dd>{new Date(exam.published_at).toLocaleString('vi-VN')}</dd></div>
              )}
            </dl>
          </div>
        </div>
      )}

      {activeTab === 'questions' && (
        <>
          {!isDraft && (
            <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 flex-wrap">
              <span>
                Đề thi đang ở trạng thái <strong>Đã xuất bản</strong> nên không thể thêm, sửa hoặc xóa câu hỏi trực tiếp.
                {!isEditLocked
                  ? ' Nếu ca thi chưa bắt đầu, bạn có thể bấm "Sửa đề thi" và bỏ tích Xuất bản để quay về bản nháp.'
                  : ' Bạn vẫn có thể lưu câu hỏi vào Ngân hàng câu hỏi hoặc Tạo bản sao để dùng cho ca thi mới.'}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">Danh sách câu hỏi ({questions.length})</h3>
            <div className="flex gap-2 flex-wrap items-center">
              {isDraft && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowForm(!showForm)}
                    className="btn-primary btn-sm"
                  >
                    {showForm ? 'Đóng khung nhập câu hỏi' : '+ Thêm câu hỏi'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReuseModal(true)}
                    className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    Lấy từ Kho / Đề cũ
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkModal(true)}
                    className="btn-secondary btn-sm"
                  >
                    Dán nhanh nhiều câu
                  </button>
                </>
              )}

              {!isDraft && questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSaveToBank([])}
                  disabled={savingToBankId === 'all'}
                  className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                >
                  {savingToBankId === 'all' ? 'Đang lưu...' : 'Lưu tất cả vào Kho'}
                </button>
              )}

              {questions.length > 0 && (
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setShowQuestionToolsMenu((prev) => !prev)}
                    className="btn-secondary btn-sm px-2.5"
                    aria-label="Công cụ khác"
                    title="Công cụ khác"
                  >
                    ⋯
                  </button>
                  {showQuestionToolsMenu && (
                    <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-30 text-xs">
                      {isDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowQuestionToolsMenu(false);
                            handleSaveToBank([]);
                          }}
                          disabled={savingToBankId === 'all'}
                          className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 font-medium"
                        >
                          {savingToBankId === 'all' ? 'Đang lưu vào Kho...' : 'Lưu tất cả vào Kho câu hỏi'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuestionToolsMenu(false);
                          handleCopyQuestionsJSON();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium"
                      >
                        Sao chép dữ liệu JSON (nâng cao)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Inline Add Question Form placed at TOP so it's immediately visible */}
          {isDraft && showForm && (
            <div className="mb-4">
              <QuestionForm onSave={handleAddQuestion} onCancel={() => setShowForm(false)} saving={saving} />
            </div>
          )}

          <div className="mb-4 space-y-3">
            {questions.length === 0 && !showForm && (
              isDraft ? (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 sm:p-8 text-center space-y-5">
                  <div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Đề thi chưa có câu hỏi nào — chọn 1 trong 3 cách để bắt đầu
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Bạn cần thêm ít nhất 1 câu hỏi trước khi bấm &ldquo;Xuất bản đề&rdquo; cho sinh viên vào thi.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left max-w-3xl mx-auto">
                    <button
                      type="button"
                      onClick={() => setShowReuseModal(true)}
                      className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-4 hover:border-indigo-400 dark:hover:border-indigo-600 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600 text-white uppercase">
                        Nhanh nhất
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Lấy từ Kho / Đề cũ</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Tích chọn câu hỏi có sẵn trong Kho câu hỏi hoặc các đề thi trước đây.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowForm(true)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 uppercase">
                        Trực quan
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Tự nhập từng câu</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Điền nội dung câu hỏi, 4 đáp án A–D và chọn đáp án đúng ngay trên màn hình.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBulkModal(true)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 hover:border-slate-400 dark:hover:border-slate-500 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 uppercase">
                        Hàng loạt
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">Dán nhanh nhiều câu</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Dán danh sách câu hỏi soạn sẵn từ Word/Text theo mẫu để nhập cùng lúc.
                      </p>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-12 text-center">
                  <p className="text-slate-500">Đề thi chưa có câu hỏi nào.</p>
                </div>
              )
            )}
            {questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                q={question}
                index={index}
                isDraft={isDraft}
                onEdit={(q) => setEditingQuestion(q)}
                onDelete={handleDelete}
                onSaveToBank={(qId) => handleSaveToBank([qId])}
                savingToBank={savingToBankId === question.id}
              />
            ))}
          </div>
        </>
      )}

      {activeTab === 'scores' && (() => {
        const allResults = scoreData?.results || [];
        const completedResults = allResults.filter((r) => r.status === 'completed');
        const inProgressCount = allResults.length - completedResults.length;
        const statsObj = scoreData?.statistics || {};
        const totalStudents = statsObj.total_students ?? allResults.length;
        const avgScoreVal = completedResults.length > 0 && typeof statsObj.avg_score === 'number' ? statsObj.avg_score.toFixed(2) : '—';
        const maxScoreVal = completedResults.length > 0 && typeof statsObj.max_score === 'number' ? statsObj.max_score.toFixed(2) : '—';
        const minScoreVal = completedResults.length > 0 && typeof statsObj.min_score === 'number' ? statsObj.min_score.toFixed(2) : '—';

        const qScore = scoreSearch.trim().toLowerCase();
        const filteredResults = allResults.filter((r) => {
          if (scoreStatusFilter === 'completed' && r.status !== 'completed') return false;
          if (scoreStatusFilter === 'in_progress' && r.status === 'completed') return false;
          if (scoreStatusFilter === 'violated' && Number(r.violation_count || 0) <= 0) return false;
          if (qScore) {
            const matchName = (r.full_name || '').toLowerCase().includes(qScore);
            const matchEmail = (r.email || '').toLowerCase().includes(qScore);
            if (!matchName && !matchEmail) return false;
          }
          return true;
        });

        return (
          <div className="space-y-4">
            {/* Inline Summary Stats Strip */}
            {!scoreLoading && !scoreError && scoreData && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Lượt tham gia
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {totalStudents}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {completedResults.length} đã nộp{inProgressCount > 0 ? ` · ${inProgressCount} đang làm` : ''}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Điểm trung bình
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {avgScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Thang tối đa {totalExamPoints.toFixed(1)} điểm
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Điểm cao nhất
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {maxScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Trong các bài đã nộp
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Điểm thấp nhất
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {minScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Trong các bài đã nộp
                  </div>
                </div>
              </div>
            )}

            <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Bảng điểm thi sinh viên</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Xem chi tiết bài làm, hiệu chỉnh điểm số hoặc cho phép sinh viên thi lại nếu gặp sự cố.
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={handleExportCSV}
                    disabled={exportingCSV || allResults.length === 0}
                    className="btn-secondary btn-sm"
                  >
                    {exportingCSV ? 'Đang xuất CSV...' : 'Xuất bảng điểm (CSV)'}
                  </button>
                  <button
                    onClick={() => setShowAuditModal(true)}
                    className="btn-secondary btn-sm"
                  >
                    Nhật ký can thiệp
                  </button>
                  <button onClick={fetchScores} className="btn-secondary btn-sm">Làm mới</button>
                </div>
              </div>

              {allResults.length > 0 && (
                <div className="mb-4 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { id: 'all', label: `Tất cả (${allResults.length})` },
                      { id: 'completed', label: `Đã nộp (${completedResults.length})` },
                      { id: 'in_progress', label: `Đang làm (${inProgressCount})` },
                      { id: 'violated', label: `Có vi phạm (${allResults.filter((r) => Number(r.violation_count || 0) > 0).length})` },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScoreStatusFilter(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          scoreStatusFilter === opt.id
                            ? 'bg-[#0055B8] text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#0055B8] dark:hover:bg-[#182F52]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative sm:w-64">
                    <svg
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                    <input
                      type="text"
                      value={scoreSearch}
                      onChange={(e) => setScoreSearch(e.target.value)}
                      placeholder="Tìm theo tên hoặc email SV..."
                      className="input pl-8 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}

              {scoreLoading ? (
                <div className="flex justify-center py-10"><Spinner size="lg" /></div>
              ) : scoreError ? (
                <p role="alert" className="text-sm text-red-600">{scoreError}</p>
              ) : !allResults.length ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Chưa có sinh viên nào tham gia làm bài thi này.
                </p>
              ) : filteredResults.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Không tìm thấy sinh viên nào khớp bộ lọc hiện tại.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3 whitespace-nowrap">Thí sinh</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Điểm</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Trạng thái</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Vi phạm</th>
                        <th className="py-2.5 px-2.5 whitespace-nowrap">Nộp lúc</th>
                        <th className="py-2.5 px-2.5 whitespace-nowrap">Ghi chú</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredResults.map((result) => (
                        <tr key={result.attempt_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3 px-3 min-w-[155px]">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">{result.full_name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">{result.email}</p>
                          </td>
                          <td className="py-3 px-2.5 text-center font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                            {result.status === 'completed' ? Number(result.score).toFixed(2) : '—'}
                          </td>
                          <td className="py-3 px-2.5 text-center whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                              result.status === 'completed'
                                ? 'bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50'
                                : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                            }`}>
                              {result.status === 'completed' ? 'Đã nộp' : 'Đang làm'}
                            </span>
                          </td>
                          <td className="py-3 px-2.5 text-center whitespace-nowrap">
                            {result.violation_count >= 3 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
                                {result.violation_count} (Đình chỉ)
                              </span>
                            ) : result.violation_count > 0 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                                {result.violation_count}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">0</span>
                            )}
                          </td>
                          <td className="py-3 px-2.5 text-slate-500 dark:text-slate-400 text-xs tabular-nums whitespace-nowrap">
                            {result.submitted_at ? new Date(result.submitted_at).toLocaleString('vi-VN') : '—'}
                          </td>
                          <td className="py-3 px-2.5 text-xs text-slate-500 dark:text-slate-400 max-w-[140px] truncate" title={result.teacher_note || ''}>
                            {result.teacher_note || '—'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => setViewingAttemptId(result.attempt_id)}
                                className="btn-secondary btn-sm text-xs py-1 px-2 text-[#0055B8] dark:text-[#56C8FF]"
                              >
                                Xem bài
                              </button>
                              {result.status === 'completed' && (
                                <button
                                  onClick={() => setEditingAttempt(result)}
                                  className="btn-secondary btn-sm text-xs py-1 px-2"
                                >
                                  Sửa điểm
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setResetError('');
                                  setResettingAttempt(result);
                                }}
                                disabled={isEnded}
                                title={isEnded ? 'Kỳ thi đã kết thúc, không thể xóa lượt thi' : 'Xóa lượt thi để cho sinh viên thi lại'}
                                className="btn-danger-outline btn-sm text-xs py-1 px-2 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Cho thi lại
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {activeTab === 'appeals' && <ExamAppealsTab examId={id} />}

      {/* Modal: Clone / Reuse Exam */}
      {showCloneExamModal && (
        <CreateExamModal
          initialSourceExam={exam}
          classes={classes}
          onClose={() => setShowCloneExamModal(false)}
          onCreated={(cloned) => {
            setShowCloneExamModal(false);
            navigate(`/teacher/exams/${cloned.id}?tab=questions`);
          }}
        />
      )}

      {/* Modal: Publish Confirmation */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Xác nhận xuất bản đề thi</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Kiểm tra nhanh thông tin trước khi mở đề cho sinh viên:
            </p>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Tên đề:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">{exam.title}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Mã đề:</span>
                <code className="font-mono font-bold text-indigo-700 dark:text-indigo-300">{exam.exam_code}</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Số câu / Tổng điểm:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {questions.length} câu ({totalExamPoints.toFixed(1)} điểm)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Đối tượng:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {assignedClass ? `${assignedClass.name} (${assignedClass.code})` : 'Công khai tất cả sinh viên'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Thời lượng:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{exam.duration} phút</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Khung giờ mở:</span>
                <span className="text-slate-800 dark:text-slate-200 text-right">
                  {new Date(exam.start_time).toLocaleString('vi-VN')} &rarr; {new Date(exam.end_time).toLocaleString('vi-VN')}
                </span>
              </div>
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded p-2.5">
              Lưu ý: Sau khi xuất bản, câu hỏi sẽ được khóa cố định để đảm bảo công bằng. Nếu sau này muốn sửa đổi cho ca khác, bạn chỉ cần bấm &ldquo;Dùng lại đề này&rdquo;.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                disabled={publishing}
                className="btn-secondary"
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing}
                className="btn-primary"
              >
                {publishing ? <Spinner size="sm" /> : null} Xác nhận xuất bản
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Exam */}
      {showEditExamModal && (
        <EditExamModal
          exam={exam}
          classes={classes}
          onClose={() => setShowEditExamModal(false)}
          onUpdated={(updated) => {
            setExam(updated);
            showToast('Đã cập nhật thông tin đề thi');
          }}
          onRequestClone={() => {
            setShowEditExamModal(false);
            setShowCloneExamModal(true);
          }}
        />
      )}

      {/* Modal: Delete Exam */}
      {showDeleteExamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-red-600">Xác nhận xóa đề thi</h3>
            <p className="text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa vĩnh viễn đề thi{' '}
              <span className="font-semibold text-slate-900">{exam.title}</span> (Mã: {exam.exam_code})?
            </p>
            <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded border border-red-200">
              Cảnh báo: Hành động này sẽ xóa toàn bộ câu hỏi, kết quả làm bài và đơn phúc khảo của đề thi này.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDeleteExamModal(false)}
                disabled={deleteExamLoading}
                className="btn-secondary"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleDeleteExam}
                disabled={deleteExamLoading}
                className="btn-danger"
              >
                {deleteExamLoading ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Question */}
      {editingQuestion && (
        <EditQuestionModal
          question={editingQuestion}
          onSave={handleUpdateQuestion}
          onCancel={() => setEditingQuestion(null)}
          saving={editingQuestionSaving}
        />
      )}

      {/* Modal: Bulk Import Questions with Live Preview */}
      {showBulkModal && (
        <BulkQuestionImportModal
          title="Dán nhanh nhiều câu hỏi vào đề thi"
          submitLabel="Thêm vào đề"
          onImport={handleBulkImport}
          onClose={() => setShowBulkModal(false)}
          importing={bulkImporting}
        />
      )}

      {/* Drawer: Reuse Questions from Bank or Other Exams */}
      {showReuseModal && (
        <ReuseQuestionsModal
          examId={id}
          existingPrompts={questions.map((q) => q.prompt)}
          onClose={() => setShowReuseModal(false)}
          onCopied={(copiedList, opts) => {
            setQuestions((prev) => [...prev, ...copiedList]);
            if (!opts?.keepOpen) {
              setShowReuseModal(false);
            }
            showToast(`Đã thêm ${copiedList.length} câu hỏi vào đề thi.`);
          }}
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
            showToast('Đã cập nhật điểm thi thành công');
            fetchScores();
          }}
        />
      )}

      {/* Modal: Reset Attempt */}
      {resettingAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-red-600">Xác nhận cho thi lại (Xóa lượt thi)</h3>
            <p className="text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa toàn bộ câu trả lời và kết quả lượt thi của thí sinh{' '}
              <span className="font-semibold text-slate-900">{resettingAttempt.full_name}</span>?
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded border border-slate-200 dark:border-slate-700">
              Sau khi xóa, sinh viên sẽ được làm lại bài thi từ đầu như một lượt thi hoàn toàn mới.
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

      {/* Modal: Audit Log */}
      {showAuditModal && (
        <AuditLogModal onClose={() => setShowAuditModal(false)} />
      )}
    </div>
  );
}
