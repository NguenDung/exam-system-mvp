import { useState } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import { toLocalDatetimeInputValue, getExamLockState, useServerNow } from '../utils/examTime';
import Spinner from './Spinner';

export default function EditExamModal({ exam, classes, onClose, onUpdated, onRequestClone }) {
  const { tr } = useLanguage();
  const [nowMs] = useServerNow(5000);
  const { hasAttempts, isEnded, isEditLocked } = getExamLockState(exam, nowMs);

  const lockReasonText = isEnded
    ? tr(
        'Đề thi đã kết thúc: toàn bộ thông tin đề thi đã bị khóa vĩnh viễn để bảo toàn kết quả và quyền xem lại bài thi của sinh viên. Hãy bấm "Dùng lại đề này" để mở ca thi mới.',
        'This exam has ended: all settings are permanently locked to preserve results and student review records. Click "Reuse this exam" to open a new session.'
      )
    : hasAttempts
      ? tr(
          'Đề thi đã có sinh viên làm bài: toàn bộ thông tin đề thi đã bị khóa hoàn toàn để đảm bảo công bằng. Hãy bấm "Dùng lại đề này" để tạo ca thi mới.',
          'Students have already attempted this exam: all settings are locked to ensure fairness. Click "Reuse this exam" to create a new session.'
        )
      : tr(
          'Kỳ thi đang diễn ra: toàn bộ thông tin đề thi đã bị khóa hoàn toàn. Hãy bấm "Dùng lại đề này" nếu cần tạo ca thi mới.',
          'This exam is currently live: all settings are locked. Click "Reuse this exam" if you need to create a new session.'
        );

  const [form, setForm] = useState({
    title: exam.title || '',
    description: exam.description || '',
    duration: exam.duration || 30,
    start_time: toLocalDatetimeInputValue(exam.start_time),
    end_time: toLocalDatetimeInputValue(exam.end_time),
    is_published: exam.status === 'published',
    classroom_id: exam.classroom_id || '',
    access_password: exam.access_password || '',
    shuffle_questions: exam.shuffle_questions !== false,
    shuffle_options: Boolean(exam.shuffle_options),
    partial_credit: Boolean(exam.partial_credit),
    exam_mode: exam.exam_mode === 'practice' ? 'practice' : 'official',
    max_attempts: exam.exam_mode === 'practice' ? (exam.max_attempts ?? 0) : 1,
    dynamic_question_count: exam.dynamic_question_count || 0,
    dynamic_easy_count: exam.dynamic_easy_count || 0,
    dynamic_medium_count: exam.dynamic_medium_count || 0,
    dynamic_hard_count: exam.dynamic_hard_count || 0,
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
      setError(tr('Thời gian kết thúc phải sau thời gian bắt đầu', 'End time must be after start time'));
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

      const nextPwd = form.access_password.trim();
      const prevPwd = (exam.access_password || '').trim();
      if (nextPwd !== prevPwd) {
        payload.access_password = nextPwd;
      }

      const nextShuffle = Boolean(form.shuffle_questions);
      const prevShuffle = exam.shuffle_questions !== false;
      if (nextShuffle !== prevShuffle) {
        payload.shuffle_questions = nextShuffle;
      }

      const nextShuffleOpts = Boolean(form.shuffle_options);
      if (nextShuffleOpts !== Boolean(exam.shuffle_options)) {
        payload.shuffle_options = nextShuffleOpts;
      }

      const nextMode = form.exam_mode === 'practice' ? 'practice' : 'official';
      const prevMode = exam.exam_mode === 'practice' ? 'practice' : 'official';
      if (nextMode !== prevMode) {
        payload.exam_mode = nextMode;
      }

      const nextMaxAtt = nextMode === 'practice' ? Math.max(0, parseInt(form.max_attempts, 10) || 0) : 1;
      if (nextMaxAtt !== (exam.max_attempts ?? 1)) {
        payload.max_attempts = nextMaxAtt;
      }

      const nextDynCount = Math.max(0, parseInt(form.dynamic_question_count, 10) || 0);
      if (nextDynCount !== (exam.dynamic_question_count || 0)) {
        payload.dynamic_question_count = nextDynCount;
      }

      const nextDynEasy = Math.max(0, parseInt(form.dynamic_easy_count, 10) || 0);
      if (nextDynEasy !== (exam.dynamic_easy_count || 0)) {
        payload.dynamic_easy_count = nextDynEasy;
      }
      const nextDynMedium = Math.max(0, parseInt(form.dynamic_medium_count, 10) || 0);
      if (nextDynMedium !== (exam.dynamic_medium_count || 0)) {
        payload.dynamic_medium_count = nextDynMedium;
      }
      const nextDynHard = Math.max(0, parseInt(form.dynamic_hard_count, 10) || 0);
      if (nextDynHard !== (exam.dynamic_hard_count || 0)) {
        payload.dynamic_hard_count = nextDynHard;
      }

      const nextPartial = Boolean(form.partial_credit);
      if (nextPartial !== Boolean(exam.partial_credit)) {
        payload.partial_credit = nextPartial;
      }

      const { data } = await teacherAPI.updateExam(exam.id, payload);
      onUpdated(data.exam);
    } catch (err) {
      setError(err.response?.data?.error || tr('Cập nhật đề thi không thành công', 'Failed to update exam'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr('Chỉnh sửa thông tin đề thi', 'Edit Exam Details')}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isEditLocked && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
              {lockReasonText}
            </div>
          )}
          <div>
            <label className="label">{tr('Tên đề thi / môn thi *', 'Exam / Course Title *')}</label>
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
            <label className="label">{tr('Mô tả kỳ thi', 'Exam Description')}</label>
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
            <label className="label">{tr('Áp dụng cho lớp học', 'Assign to Class')}</label>
            <select
              name="classroom_id"
              value={form.classroom_id || ''}
              onChange={handleChange}
              disabled={isEditLocked}
              className="input disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <option value="">{tr('Công khai cho tất cả sinh viên', 'Public for all students')}</option>
              {(classes || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{tr('Thời lượng làm bài (phút) *', 'Duration (minutes) *')}</label>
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
              <label className="label">{tr('Thời gian mở đề *', 'Start Time *')}</label>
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
              <label className="label">{tr('Thời gian đóng đề *', 'End Time *')}</label>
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
          <div>
            <label className="label">{tr('Mật khẩu phòng thi (tùy chọn)', 'Exam Room Password (optional)')}</label>
            <input
              name="access_password"
              type="text"
              maxLength={50}
              value={form.access_password}
              onChange={handleChange}
              disabled={isEditLocked}
              placeholder={tr('Để trống nếu không đặt / muốn gỡ mật khẩu', 'Leave empty for no password')}
              className="input font-mono disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">{tr('Chế độ thi', 'Exam Mode')}</label>
              <select
                name="exam_mode"
                value={form.exam_mode}
                onChange={handleChange}
                disabled={isEditLocked}
                className="input disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="official">{tr('Thi chính thức', 'Official Exam')}</option>
                <option value="practice">{tr('Ôn tập / Luyện tập', 'Practice Mode')}</option>
              </select>
            </div>
            <div>
              <label className="label">
                {form.exam_mode === 'practice'
                  ? tr('Số lượt tối đa (0 = Không giới hạn)', 'Max Attempts (0 = Unlimited)')
                  : tr('Số câu rút ngẫu nhiên (0 = Hết)', 'Dynamic Pool (0 = All)')}
              </label>
              {form.exam_mode === 'practice' ? (
                <input
                  name="max_attempts"
                  type="number"
                  min="0"
                  max="50"
                  value={form.max_attempts}
                  onChange={handleChange}
                  disabled={isEditLocked}
                  className="input disabled:opacity-60 disabled:cursor-not-allowed"
                />
              ) : (
                <input
                  name="dynamic_question_count"
                  type="number"
                  min="0"
                  max="500"
                  value={form.dynamic_question_count}
                  onChange={handleChange}
                  disabled={isEditLocked}
                  className="input disabled:opacity-60 disabled:cursor-not-allowed"
                />
              )}
            </div>
          </div>
          {form.exam_mode === 'practice' && (
            <div>
              <label className="label">{tr('Số câu rút ngẫu nhiên mỗi lượt (0 = Dùng tất cả)', 'Dynamic Pool per Attempt (0 = All)')}</label>
              <input
                name="dynamic_question_count"
                type="number"
                min="0"
                max="500"
                value={form.dynamic_question_count}
                onChange={handleChange}
                disabled={isEditLocked}
                className="input disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
          )}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {tr('Ma trận rút đề theo độ khó (0 = không dùng ma trận)', 'Difficulty Matrix Draw (0 = disabled)')}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 block mb-1">{tr('Dễ', 'Easy')}</label>
                <input name="dynamic_easy_count" type="number" min="0" max="200" value={form.dynamic_easy_count} onChange={handleChange} disabled={isEditLocked} className="input text-xs disabled:opacity-60" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-amber-700 dark:text-amber-300 block mb-1">{tr('Trung bình', 'Medium')}</label>
                <input name="dynamic_medium_count" type="number" min="0" max="200" value={form.dynamic_medium_count} onChange={handleChange} disabled={isEditLocked} className="input text-xs disabled:opacity-60" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-rose-700 dark:text-rose-300 block mb-1">{tr('Khó', 'Hard')}</label>
                <input name="dynamic_hard_count" type="number" min="0" max="200" value={form.dynamic_hard_count} onChange={handleChange} disabled={isEditLocked} className="input text-xs disabled:opacity-60" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              id="edit_exam_shuffle_questions"
              name="shuffle_questions"
              type="checkbox"
              checked={Boolean(form.shuffle_questions)}
              onChange={handleChange}
              disabled={isEditLocked}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <label htmlFor="edit_exam_shuffle_questions" className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {tr('Xáo trộn thứ tự câu hỏi theo từng thí sinh', 'Shuffle question order per student')}
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="edit_exam_shuffle_options"
              name="shuffle_options"
              type="checkbox"
              checked={Boolean(form.shuffle_options)}
              onChange={handleChange}
              disabled={isEditLocked}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <label htmlFor="edit_exam_shuffle_options" className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {tr('Xáo trộn thứ tự phương án A/B/C/D theo từng thí sinh', 'Shuffle answer choices A/B/C/D per student')}
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="edit_exam_partial_credit"
              name="partial_credit"
              type="checkbox"
              checked={Boolean(form.partial_credit)}
              onChange={handleChange}
              disabled={isEditLocked}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <label htmlFor="edit_exam_partial_credit" className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {tr('Chấm từng phần cân bằng cho câu Nhiều đáp án', 'Partial credit scoring for Multi-Select')}
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="edit_exam_is_published"
              name="is_published"
              type="checkbox"
              checked={form.is_published}
              onChange={handleChange}
              disabled={isEditLocked}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <label htmlFor="edit_exam_is_published" className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {tr('Xuất bản đề thi (Cho phép sinh viên thi khi đến giờ mở đề)', 'Publish exam (allow students to enter when open)')}
            </label>
          </div>
          {error && <p className="text-red-600 dark:text-rose-400 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} className="btn-secondary">
              {tr('Đóng', 'Close')}
            </button>
            {isEditLocked ? (
              onRequestClone ? (
                <button type="button" onClick={() => onRequestClone(exam)} className="btn-primary">
                  {tr('Dùng lại đề này', 'Reuse this exam')}
                </button>
              ) : null
            ) : (
              <button type="submit" disabled={loading} className="btn-primary">
                {loading ? <Spinner size="sm" /> : null} {tr('Lưu thay đổi', 'Save Changes')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
