import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';

function toLocalDatetimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function StatusBadge({ status }) {
  return (
    <span
      className={`px-2.5 py-0.5 rounded-md text-xs font-medium border ${
        status === 'published'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-amber-50 text-amber-700 border-amber-200'
      }`}
    >
      {status === 'published' ? 'Đã xuất bản' : 'Bản nháp'}
    </span>
  );
}

function defaultFutureRange(srcExam) {
  const nowMs = getServerNowMs();
  const srcStartMs = srcExam?.start_time ? new Date(srcExam.start_time).getTime() : NaN;
  const srcEndMs = srcExam?.end_time ? new Date(srcExam.end_time).getTime() : NaN;
  if (!Number.isNaN(srcStartMs) && !Number.isNaN(srcEndMs) && srcStartMs > nowMs && srcEndMs > srcStartMs) {
    return {
      start_time: toLocalDatetimeInputValue(new Date(srcStartMs).toISOString()),
      end_time: toLocalDatetimeInputValue(new Date(srcEndMs).toISOString()),
    };
  }
  const durationMs = Math.max(Number(srcExam?.duration || 30), 15) * 60 * 1000;
  const srcWindowMs = !Number.isNaN(srcStartMs) && !Number.isNaN(srcEndMs) ? srcEndMs - srcStartMs : 0;
  const windowMs = srcWindowMs >= Math.max(durationMs, 60 * 60 * 1000) ? srcWindowMs : 7 * 24 * 60 * 60 * 1000;
  const start = new Date(nowMs + 10 * 60 * 1000);
  const end = new Date(start.getTime() + windowMs);
  return {
    start_time: toLocalDatetimeInputValue(start.toISOString()),
    end_time: toLocalDatetimeInputValue(end.toISOString()),
  };
}

function CreateExamModal({ onClose, onCreated, initialSourceExam = null }) {
  const initialTimes = initialSourceExam ? defaultFutureRange(initialSourceExam) : { start_time: '', end_time: '' };
  const initialAutoFilled = initialSourceExam
    ? {
        title: `[Bản sao] ${initialSourceExam.title || ''}`.slice(0, 200),
        description: initialSourceExam.description || '',
        duration: initialSourceExam.duration || 30,
        start_time: initialTimes.start_time,
        end_time: initialTimes.end_time,
        classroom_id: initialSourceExam.classroom_id ? String(initialSourceExam.classroom_id) : '',
      }
    : null;

  const autoFilledRef = useRef(initialAutoFilled);
  const [sourceExamId, setSourceExamId] = useState(initialSourceExam ? String(initialSourceExam.id) : '');
  const [existingExams, setExistingExams] = useState([]);
  const [form, setForm] = useState({
    title: initialAutoFilled?.title || '',
    description: initialAutoFilled?.description || '',
    duration: initialAutoFilled?.duration || 30,
    start_time: initialAutoFilled?.start_time || '',
    end_time: initialAutoFilled?.end_time || '',
    classroom_id: initialAutoFilled?.classroom_id || '',
  });
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(classroomAPI.list, 'classes').then(setClasses).catch(() => {});
    fetchAllPages(teacherAPI.listExams, 'exams').then(setExistingExams).catch(() => {});
  }, []);

  const handleSourceExamChange = (e) => {
    const selectedId = e.target.value;
    setSourceExamId(selectedId);
    const prevAuto = autoFilledRef.current;

    if (!selectedId) {
      setForm((prev) => ({
        title: !prevAuto || prev.title === prevAuto.title ? '' : prev.title,
        description: !prevAuto || prev.description === prevAuto.description ? '' : prev.description,
        duration: !prevAuto || String(prev.duration) === String(prevAuto.duration) ? 30 : prev.duration,
        classroom_id: !prevAuto || String(prev.classroom_id) === String(prevAuto.classroom_id) ? '' : prev.classroom_id,
        start_time: !prevAuto || prev.start_time === prevAuto.start_time ? '' : prev.start_time,
        end_time: !prevAuto || prev.end_time === prevAuto.end_time ? '' : prev.end_time,
      }));
      autoFilledRef.current = null;
      return;
    }

    const src = existingExams.find((item) => String(item.id) === selectedId);
    if (!src) return;
    const times = defaultFutureRange(src);
    const nextAuto = {
      title: `[Bản sao] ${src.title || ''}`.slice(0, 200),
      description: src.description || '',
      duration: src.duration || 30,
      classroom_id: src.classroom_id ? String(src.classroom_id) : '',
      start_time: times.start_time,
      end_time: times.end_time,
    };
    setForm((prev) => ({
      title: !prev.title.trim() || (prevAuto && prev.title === prevAuto.title) ? nextAuto.title : prev.title,
      description: !prev.description.trim() || (prevAuto && prev.description === prevAuto.description) ? nextAuto.description : prev.description,
      duration: !prevAuto || String(prev.duration) === String(prevAuto.duration) ? nextAuto.duration : prev.duration,
      classroom_id: !prevAuto || String(prev.classroom_id) === String(prevAuto.classroom_id) ? nextAuto.classroom_id : prev.classroom_id,
      start_time: !prev.start_time || (prevAuto && prev.start_time === prevAuto.start_time) ? nextAuto.start_time : prev.start_time,
      end_time: !prev.end_time || (prevAuto && prev.end_time === prevAuto.end_time) ? nextAuto.end_time : prev.end_time,
    }));
    autoFilledRef.current = nextAuto;
  };

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (new Date(form.end_time) <= new Date(form.start_time)) {
      setError('Thời gian kết thúc phải sau thời gian bắt đầu');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const parsedDuration = parseInt(form.duration, 10);
      if (sourceExamId) {
        const clonePayload = {
          title: form.title,
          description: form.description,
          duration: parsedDuration,
          start_time: new Date(form.start_time).toISOString(),
          end_time: new Date(form.end_time).toISOString(),
          classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : 0,
        };
        const { data } = await teacherAPI.cloneExam(parseInt(sourceExamId, 10), clonePayload);
        onCreated(data.exam);
      } else {
        const payload = {
          ...form,
          duration: parsedDuration,
          start_time: new Date(form.start_time).toISOString(),
          end_time: new Date(form.end_time).toISOString(),
          classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : null,
        };
        const { data } = await teacherAPI.createExam(payload);
        onCreated(data.exam);
      }
    } catch (err) {
      setError(err.response?.data?.error || (sourceExamId ? 'Tạo bản sao đề thi không thành công' : 'Tạo đề thi không thành công'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {initialSourceExam ? `Tạo bản sao từ đề #${initialSourceExam.id}` : 'Tạo đề thi mới'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="label">Sao chép câu hỏi từ đề có sẵn (tùy chọn)</label>
            <select
              value={sourceExamId}
              onChange={handleSourceExamChange}
              className="input"
            >
              <option value="">— Tạo đề trống mới hoàn toàn —</option>
              {existingExams.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.exam_code}] {item.title} ({item.duration} phút)
                </option>
              ))}
            </select>
            {sourceExamId && (
              <p className="mt-1.5 text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded px-2.5 py-1.5">
                Toàn bộ câu hỏi của đề nguồn sẽ được sao chép sang bản nháp mới (mã đề mới) để bạn tự do chỉnh sửa trước khi xuất bản.
              </p>
            )}
          </div>
          <div>
            <label className="label">Tên đề thi / môn thi *</label>
            <input
              name="title"
              value={form.title}
              onChange={handleChange}
              className="input"
              placeholder="Ví dụ: Kiểm tra giữa kỳ Cơ sở dữ liệu"
              required
            />
          </div>
          <div>
            <label className="label">Mô tả kỳ thi</label>
            <textarea
              name="description"
              rows={2}
              value={form.description}
              onChange={handleChange}
              className="input resize-none"
              placeholder="Ví dụ: Đề thi 40 câu trắc nghiệm kiến thức SQL, chuẩn hóa dữ liệu..."
            />
          </div>
          <div>
            <label className="label">Gán cho Lớp học (tùy chọn)</label>
            <select
              name="classroom_id"
              value={form.classroom_id || ''}
              onChange={handleChange}
              className="input"
            >
              <option value="">Công khai cho tất cả sinh viên</option>
              {classes.map((c) => (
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
              className="input"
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
                className="input"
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
                className="input"
                required
              />
            </div>
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Hủy bỏ</button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Spinner size="sm" /> : null} {sourceExamId ? 'Tạo bản sao đề thi' : 'Tạo đề thi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditExamModal({ exam, onClose, onUpdated, onRequestClone }) {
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
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(classroomAPI.list, 'classes').then(setClasses).catch(() => {});
  }, []);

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
    } catch (err) {
      setError(err.response?.data?.error || 'Cập nhật đề thi không thành công');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Chỉnh sửa đề thi #{exam.id}</h3>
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
            <label className="label">Mô tả kỳ thi</label>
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
              {classes.map((c) => (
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
              Xuất bản đề thi (Cho phép sinh viên bắt đầu thi)
            </label>
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Đóng</button>
            {isEditLocked ? (
              onRequestClone ? (
                <button type="button" onClick={() => onRequestClone(exam)} className="btn-primary">
                  Tạo bản sao đề thi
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

export default function TeacherExamsPage() {
  const [exams, setExams] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [cloningExam, setCloningExam] = useState(null);
  const [editingExam, setEditingExam] = useState(null);
  const [deletingExam, setDeletingExam] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  const fetchExams = useCallback(async (targetPage = page) => {
    setFetchError('');
    setLoading(true);
    try {
      const { data } = await teacherAPI.listExams({ page: targetPage, page_size: 20 });
      setNowMs(getServerNowMs());
      setExams(data.exams || []);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.exams || []).length, total_pages: 1 });
    } catch (err) {
      setFetchError(err.response?.data?.error || 'Không thể tải danh sách đề thi');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchExams(page);
  }, [fetchExams, page]);

  const handleCreated = (exam) => {
    setShowCreateModal(false);
    setCloningExam(null);
    navigate(`/teacher/exams/${exam.id}`);
  };

  const handleUpdated = (updatedExam) => {
    setEditingExam(null);
    setExams((prev) => prev.map((e) => (e.id === updatedExam.id ? updatedExam : e)));
  };

  const handleDelete = async () => {
    if (!deletingExam) return;
    setDeleteLoading(true);
    setDeleteError('');
    try {
      await teacherAPI.deleteExam(deletingExam.id);
      setDeletingExam(null);
      setExams((prev) => prev.filter((e) => e.id !== deletingExam.id));
    } catch (err) {
      setDeleteError(err.response?.data?.error || 'Lỗi khi xóa bài thi');
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Danh mục đề thi</h1>
        </div>
        <button onClick={() => setShowCreateModal(true)} className="btn-primary">
          Tạo đề thi
        </button>
      </div>

      {fetchError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex items-center justify-between gap-2">
          <span>{fetchError}</span>
          <button onClick={() => fetchExams(page)} className="btn-secondary btn-sm">Thử lại</button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : exams.length === 0 ? (
        <div className="card text-center py-16 border border-slate-200">
          <p className="text-slate-600 font-medium mb-4">Chưa có đề thi nào</p>
          <button onClick={() => setShowCreateModal(true)} className="btn-primary mx-auto">Tạo đề thi</button>
        </div>
      ) : (
        <>
        <div className="grid gap-3.5">
          {exams.map((exam) => {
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
            return (
            <div
              key={exam.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-5 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm transition-all"
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={() => navigate(`/teacher/exams/${exam.id}`)}
                >
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-base hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors truncate">
                      {exam.title}
                    </h3>
                    <StatusBadge status={exam.status} />
                    {isEnded && (
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                        Đã kết thúc
                      </span>
                    )}
                    {isLiveNow && (
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                        Đang diễn ra
                      </span>
                    )}
                    {Number(exam.attempt_count || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {exam.attempt_count} lượt thi
                      </span>
                    )}
                  </div>
                  {exam.description && (
                    <p className="text-slate-600 dark:text-slate-400 text-sm mt-1 line-clamp-2">{exam.description}</p>
                  )}
                  <div className="flex items-center gap-5 mt-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                    <span>
                      Mã đề: <code className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded font-mono font-bold text-slate-800 dark:text-slate-200">{exam.exam_code}</code>
                    </span>
                    <span>Thời lượng: <strong>{exam.duration} phút</strong></span>
                    <span>Bắt đầu: {new Date(exam.start_time).toLocaleString('vi-VN')}</span>
                    <span>Kết thúc: {new Date(exam.end_time).toLocaleString('vi-VN')}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                  <button
                    onClick={() => navigate(`/teacher/exams/${exam.id}`)}
                    className="btn-secondary btn-sm"
                  >
                    Chi tiết & Soạn đề
                  </button>
                  <button
                    onClick={() => navigate(`/teacher/exams/${exam.id}/results`)}
                    className="btn-secondary btn-sm"
                  >
                    Bảng điểm
                  </button>
                  <button
                    onClick={() => setCloningExam(exam)}
                    className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    title="Tạo bản sao nháp mới từ đề thi này để chỉnh sửa và tái sử dụng"
                  >
                    Tạo bản sao
                  </button>
                  <span title={editLockTooltip} className="inline-flex">
                    <button
                      onClick={() => setEditingExam(exam)}
                      disabled={isEditLocked}
                      className="btn-secondary btn-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isEditLocked ? 'Đã khóa sửa' : 'Sửa'}
                    </button>
                  </span>
                  <span title={deleteLockTooltip} className="inline-flex">
                    <button
                      onClick={() => {
                        setDeletingExam(exam);
                        setDeleteError('');
                      }}
                      disabled={isDeleteLocked}
                      className="btn-secondary btn-sm text-red-600 hover:bg-red-50 hover:border-red-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Xóa
                    </button>
                  </span>
                </div>
              </div>
            </div>
            );
          })}
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="đề thi" loading={loading} />
        </>
      )}

      {(showCreateModal || cloningExam) && (
        <CreateExamModal
          initialSourceExam={cloningExam}
          onClose={() => {
            setShowCreateModal(false);
            setCloningExam(null);
          }}
          onCreated={handleCreated}
        />
      )}

      {editingExam && (
        <EditExamModal
          exam={editingExam}
          onClose={() => setEditingExam(null)}
          onUpdated={handleUpdated}
          onRequestClone={(target) => {
            setEditingExam(null);
            setCloningExam(target);
          }}
        />
      )}

      {deletingExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-red-600 dark:text-red-400">Xác nhận xóa đề thi</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Bạn có chắc chắn muốn xóa vĩnh viễn đề thi{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingExam.title}</span> (Mã: {deletingExam.exam_code})?
            </p>
            <p className="text-xs text-red-600 dark:text-rose-400 bg-red-50 dark:bg-rose-950/40 p-2.5 rounded border border-red-200 dark:border-rose-800">
              Cảnh báo: Hành động này sẽ xóa toàn bộ câu hỏi, lịch sử làm bài, điểm số và khiếu nại của sinh viên thuộc đề thi này trong DB.
            </p>
            {deleteError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingExam(null)}
                disabled={deleteLoading}
                className="px-4 py-2 border border-slate-300 rounded-md text-sm text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleteLoading}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {deleteLoading ? 'Đang xóa...' : 'Xóa đề thi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
