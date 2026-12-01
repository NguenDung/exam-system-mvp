import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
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

function CreateExamModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    duration: 30,
    start_time: '',
    end_time: '',
    classroom_id: '',
  });
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(classroomAPI.list, 'classes').then(setClasses).catch(() => {});
  }, []);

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
      const payload = {
        ...form,
        duration: parseInt(form.duration, 10),
        start_time: new Date(form.start_time).toISOString(),
        end_time: new Date(form.end_time).toISOString(),
        classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : null,
      };
      const { data } = await teacherAPI.createExam(payload);
      onCreated(data.exam);
    } catch (err) {
      setError(err.response?.data?.error || 'Tạo đề thi không thành công');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-lg border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Tạo đề thi mới</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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
              max="300"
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
              {loading ? <Spinner size="sm" /> : null} Tạo đề thi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditExamModal({ exam, onClose, onUpdated }) {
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
    if (form.start_time && form.end_time && new Date(form.end_time) <= new Date(form.start_time)) {
      setError('Thời gian kết thúc phải sau thời gian bắt đầu');
      return;
    }
    setLoading(true);
    setError('');
    try {
      // Only send structural/schedule fields when modified so editing title/description
      // on an exam with existing student attempts (Rule 1A) does not trigger 409 lock.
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
          <div>
            <label className="label">Tên đề thi / môn thi *</label>
            <input
              name="title"
              value={form.title}
              onChange={handleChange}
              className="input"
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
              max="300"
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
          <div className="flex items-center gap-2 pt-1">
            <input
              id="is_published"
              name="is_published"
              type="checkbox"
              checked={form.is_published}
              onChange={handleChange}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <label htmlFor="is_published" className="text-sm font-medium text-slate-700">
              Xuất bản đề thi (Cho phép sinh viên bắt đầu thi)
            </label>
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Hủy bỏ</button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Spinner size="sm" /> : null} Lưu thay đổi
            </button>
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
  const [editingExam, setEditingExam] = useState(null);
  const [deletingExam, setDeletingExam] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const navigate = useNavigate();

  const fetchExams = useCallback(async (targetPage = page) => {
    setFetchError('');
    setLoading(true);
    try {
      const { data } = await teacherAPI.listExams({ page: targetPage, page_size: 20 });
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
          {exams.map((exam) => (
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
                <div className="flex items-center gap-2 flex-shrink-0">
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
                    onClick={() => setEditingExam(exam)}
                    className="btn-secondary btn-sm text-slate-700 hover:bg-slate-100"
                  >
                    Sửa
                  </button>
                  <button
                    onClick={() => {
                      setDeletingExam(exam);
                      setDeleteError('');
                    }}
                    className="btn-secondary btn-sm text-red-600 hover:bg-red-50 hover:border-red-200"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="đề thi" loading={loading} />
        </>
      )}

      {showCreateModal && (
        <CreateExamModal onClose={() => setShowCreateModal(false)} onCreated={handleCreated} />
      )}

      {editingExam && (
        <EditExamModal
          exam={editingExam}
          onClose={() => setEditingExam(null)}
          onUpdated={handleUpdated}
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
