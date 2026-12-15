import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import CreateExamModal from '../../components/CreateExamModal';
import { CmcHeroBanner } from '../../components/CmcBrand';
import { getTimeGreeting } from '../../utils/classTheme';

function toLocalDatetimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function StatusBadge({ status }) {
  const { tr } = useLanguage();
  return (
    <span
      className={`px-2.5 py-0.5 rounded-md text-xs font-medium border ${
        status === 'published'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
          : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
      }`}
    >
      {status === 'published' ? tr('Đã xuất bản', 'Published') : tr('Bản nháp', 'Draft')}
    </span>
  );
}

function getExamPhase(exam, nowMs) {
  if (exam.status !== 'published') return 'draft';
  const startMs = exam.start_time ? new Date(exam.start_time).getTime() : NaN;
  const endMs = exam.end_time ? new Date(exam.end_time).getTime() : NaN;
  if (!Number.isNaN(endMs) && nowMs > endMs) return 'ended';
  if (!Number.isNaN(startMs) && nowMs < startMs) return 'upcoming';
  return 'live';
}

function EditExamModal({ exam, classes, onClose, onUpdated, onRequestClone }) {
  const { tr } = useLanguage();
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
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Chỉnh sửa thông tin đề thi', 'Edit Exam Details')}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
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
              {tr('Xuất bản đề thi (Cho phép sinh viên thi khi đến giờ mở đề)', 'Publish exam (allow students to enter when open)')}
            </label>
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">{tr('Đóng', 'Close')}</button>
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

export default function TeacherExamsPage() {
  const { user } = useAuth();
  const { lang, isEn, locale, tr } = useLanguage();
  const [exams, setExams] = useState([]);
  const [allExamsForFilter, setAllExamsForFilter] = useState(null);
  const [classes, setClasses] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'draft' | 'live' | 'upcoming' | 'ended'
  const [classFilter, setClassFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Overflow menu
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [cloningExam, setCloningExam] = useState(null);
  const [editingExam, setEditingExam] = useState(null);
  const [deletingExam, setDeletingExam] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => setOpenMenuId(null);
    if (openMenuId !== null) {
      document.addEventListener('click', handleOutsideClick);
      return () => document.removeEventListener('click', handleOutsideClick);
    }
    return undefined;
  }, [openMenuId]);

  useEffect(() => {
    fetchAllPages(classroomAPI.list, 'classes').then(setClasses).catch(() => {});
  }, []);

  const classMap = useMemo(() => {
    const map = new Map();
    classes.forEach((c) => map.set(c.id, c));
    return map;
  }, [classes]);

  const fetchExams = useCallback(async (targetPage = page) => {
    setFetchError('');
    setLoading(true);
    try {
      const { data } = await teacherAPI.listExams({ page: targetPage, page_size: 20 });
      setNowMs(getServerNowMs());
      setExams(data.exams || []);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.exams || []).length, total_pages: 1 });
    } catch (err) {
      setFetchError(err.response?.data?.error || tr('Không thể tải danh sách đề thi', 'Unable to load exams list'));
    } finally {
      setLoading(false);
    }
  }, [page, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchExams(page);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchExams, page]);

  const isFiltering = statusFilter !== 'all' || classFilter !== '' || searchQuery.trim() !== '';

  useEffect(() => {
    if (isFiltering && pagination.total_pages > 1 && allExamsForFilter === null) {
      fetchAllPages(teacherAPI.listExams, 'exams')
        .then((list) => setAllExamsForFilter(list))
        .catch(() => {});
    }
  }, [isFiltering, pagination.total_pages, allExamsForFilter]);

  const sourceList = isFiltering && allExamsForFilter ? allExamsForFilter : exams;

  const phaseCounts = useMemo(() => {
    const counts = { all: sourceList.length, draft: 0, live: 0, upcoming: 0, ended: 0 };
    sourceList.forEach((ex) => {
      const p = getExamPhase(ex, nowMs);
      counts[p] = (counts[p] || 0) + 1;
    });
    return counts;
  }, [sourceList, nowMs]);

  const displayedExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceList.filter((ex) => {
      if (statusFilter !== 'all' && getExamPhase(ex, nowMs) !== statusFilter) return false;
      if (classFilter === 'public' && ex.classroom_id) return false;
      if (classFilter && classFilter !== 'public' && String(ex.classroom_id || '') !== classFilter) return false;
      if (q) {
        const matchTitle = (ex.title || '').toLowerCase().includes(q);
        const matchCode = (ex.exam_code || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCode) return false;
      }
      return true;
    });
  }, [sourceList, statusFilter, classFilter, searchQuery, nowMs]);

  const handleCreated = (exam) => {
    setShowCreateModal(false);
    setCloningExam(null);
    setAllExamsForFilter(null);
    navigate(`/teacher/exams/${exam.id}?tab=questions`);
  };

  const handleUpdated = (updatedExam) => {
    setEditingExam(null);
    setExams((prev) => prev.map((e) => (e.id === updatedExam.id ? updatedExam : e)));
    setAllExamsForFilter((prev) => (prev ? prev.map((e) => (e.id === updatedExam.id ? updatedExam : e)) : prev));
  };

  const handleDelete = async () => {
    if (!deletingExam) return;
    setDeleteLoading(true);
    setDeleteError('');
    try {
      await teacherAPI.deleteExam(deletingExam.id);
      const removedId = deletingExam.id;
      setDeletingExam(null);
      setExams((prev) => prev.filter((e) => e.id !== removedId));
      setAllExamsForFilter((prev) => (prev ? prev.filter((e) => e.id !== removedId) : prev));
    } catch (err) {
      setDeleteError(err.response?.data?.error || tr('Lỗi khi xóa bài thi', 'Failed to delete exam'));
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* CMC / CUni Executive Teacher Hero Banner */}
      <CmcHeroBanner
        eyebrow={tr('MÃ TRƯỜNG: CMC · PHÂN HỆ GIẢNG VIÊN', 'SCHOOL CODE: CMC · FACULTY PORTAL')}
        title={`${getTimeGreeting(lang)},`}
        highlightText={user?.full_name || tr('Giảng viên', 'Instructor')}
        subtitle={tr(
          'Quản lý đề thi, soạn câu hỏi tái sử dụng từ Kho và theo dõi kết quả khảo thí các lớp học phần trong một không gian thống nhất.',
          'Manage exams, author reusable questions from your Bank, and track course assessment results in one unified workspace.'
        )}
        variant="teacher"
        backgroundImage="/brand/cmc-teacher-hero.jpg"
        floatingBadge={tr('AI University · Khảo thí số', 'AI University · Digital Testing')}
        quickLinks={[
          { label: tr('Kho câu hỏi', 'Question Bank'), onClick: () => navigate('/teacher/question-bank') },
          { label: tr('Lớp học phần', 'Classes'), onClick: () => navigate('/classes') },
          { label: tr('Lịch thi', 'Exam Schedule'), onClick: () => navigate('/schedule') },
          { label: tr('Tài khoản sinh viên', 'Student Accounts'), onClick: () => navigate('/teacher/students') },
          { label: tr('Danh bạ trường', 'Campus Directory'), onClick: () => navigate('/directory') },
          { label: tr('Cổng Đào tạo IU ↗', 'IU Academic Portal ↗'), href: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien' },
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="cmc-btn-white inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-md shadow-[#00204A]/25 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span>{tr('Tạo đề thi mới', 'Create New Exam')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/teacher/question-bank')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white font-semibold text-xs sm:text-sm transition-all"
            >
              <span>{tr('Mở Kho câu hỏi', 'Open Question Bank')}</span>
            </button>
          </>
        }
        stats={[
          {
            label: tr('Tổng đề thi', 'Total Exams'),
            value: isFiltering ? phaseCounts.all : pagination.total || phaseCounts.all,
            sub: tr(`${classes.length} lớp học phần`, `${classes.length} classes`),
            onClick: () => setStatusFilter('all'),
          },
          {
            label: tr('Đang diễn ra', 'Live Now'),
            value: phaseCounts.live,
            sub: tr('Ca thi đang mở', 'Active sessions'),
            onClick: () => setStatusFilter('live'),
          },
          {
            label: tr('Bản nháp', 'Drafts'),
            value: phaseCounts.draft,
            sub: tr('Chờ soạn & xuất bản', 'Pending publishing'),
            onClick: () => setStatusFilter('draft'),
          },
        ]}
      />

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: tr('Tất cả', 'All') },
            { id: 'draft', label: tr('Bản nháp', 'Draft') },
            { id: 'live', label: tr('Đang diễn ra', 'Live') },
            { id: 'upcoming', label: tr('Sắp mở', 'Upcoming') },
            { id: 'ended', label: tr('Đã kết thúc', 'Ended') },
          ].map((tab) => {
            const count = phaseCounts[tab.id] || 0;
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0055B8] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-[#F0F8FF] hover:text-[#0055B8] dark:hover:bg-[#102038]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-[#13223A] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <svg
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Tìm nhanh theo tên đề thi hoặc mã đề...', 'Quick search by exam title or code...')}
              className="input pl-9 text-xs py-2"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="input sm:w-56 text-xs py-2"
          >
            <option value="">{tr('Tất cả lớp học & công khai', 'All classes & public')}</option>
            <option value="public">{tr('Đề công khai (không gán lớp)', 'Public exams (unassigned)')}</option>
            {classes.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          {isFiltering && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setClassFilter('');
                setSearchQuery('');
              }}
              className="btn-secondary btn-sm"
            >
              {tr('Xóa bộ lọc', 'Clear filters')}
            </button>
          )}
        </div>
      </div>

      {fetchError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-rose-950/40 dark:border-rose-800 p-3.5 text-sm text-red-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{fetchError}</span>
          <button onClick={() => fetchExams(page)} className="btn-secondary btn-sm">{tr('Thử lại', 'Retry')}</button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : displayedExams.length === 0 ? (
        <div className="card text-center py-14 border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
          <p className="text-slate-700 dark:text-slate-200 font-semibold">
            {isFiltering
              ? tr('Không tìm thấy đề thi nào khớp bộ lọc', 'No exams match your filters')
              : tr('Chưa có đề thi nào', 'No exams yet')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isFiltering
              ? tr(
                  'Thử đổi trạng thái, chọn lại lớp học hoặc xóa từ khóa tìm kiếm.',
                  'Try switching status tabs, selecting a different class, or clearing your search.'
                )
              : tr(
                  'Bắt đầu bằng cách tạo một đề thi mới — bạn có thể tự nhập câu hỏi hoặc lấy sẵn từ Kho câu hỏi.',
                  'Start by creating a new exam — add questions manually or pull from your Question Bank.'
                )}
          </p>
          <div className="pt-1 flex justify-center gap-2">
            {isFiltering ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setClassFilter('');
                  setSearchQuery('');
                }}
                className="btn-secondary"
              >
                {tr('Hiển thị tất cả đề', 'Show all exams')}
              </button>
            ) : (
              <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary">
                {tr('+ Tạo đề thi đầu tiên', '+ Create First Exam')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-3.5">
            {displayedExams.map((exam) => {
              const isDraft = exam.status !== 'published';
              const hasAttempts = Number(exam.attempt_count || 0) > 0;
              const phase = getExamPhase(exam, nowMs);
              const isEnded = phase === 'ended';
              const isLiveNow = phase === 'live';
              const isUpcoming = phase === 'upcoming';
              const isEditLocked = hasAttempts || isLiveNow || isEnded;
              const isDeleteLocked = hasAttempts || isLiveNow;
              const assignedClass = exam.classroom_id ? classMap.get(exam.classroom_id) : null;

              const editLockReason = isEnded
                ? tr('Đề đã kết thúc', 'Exam ended')
                : hasAttempts
                  ? tr('Đã có sinh viên thi', 'Has attempts')
                  : isLiveNow
                    ? tr('Ca thi đang mở', 'Session is live')
                    : '';
              const deleteLockReason = hasAttempts
                ? tr('Đã có sinh viên thi', 'Has attempts')
                : isLiveNow
                  ? tr('Ca thi đang mở', 'Session is live')
                  : '';

              const stripeClass = isDraft
                ? 'border-l-amber-400'
                : isLiveNow
                  ? 'border-l-emerald-500'
                  : isUpcoming
                    ? 'border-l-[#009FE3]'
                    : 'border-l-rose-500';

              return (
                <div
                  key={exam.id}
                  className={`bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] border-l-4 ${stripeClass} p-5 hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 hover:shadow-lg hover:shadow-[#0055B8]/[0.08] hover:-translate-y-0.5 shadow-sm transition-all duration-200`}
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => navigate(`/teacher/exams/${exam.id}?tab=${isDraft ? 'questions' : 'scores'}`)}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-base hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors truncate">
                          {exam.title}
                        </h3>
                        <StatusBadge status={exam.status} />
                        {isLiveNow && (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                            {tr('Đang diễn ra', 'Live')}
                          </span>
                        )}
                        {isUpcoming && (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {tr('Sắp mở', 'Upcoming')}
                          </span>
                        )}
                        {isEnded && (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            {tr('Đã kết thúc', 'Ended')}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {assignedClass
                            ? tr(`Lớp: ${assignedClass.name}`, `Class: ${assignedClass.name}`)
                            : exam.classroom_id
                              ? tr(`Lớp #${exam.classroom_id}`, `Class #${exam.classroom_id}`)
                              : tr('Công khai', 'Public')}
                        </span>
                        {Number(exam.attempt_count || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {tr(`${exam.attempt_count} lượt thi`, `${exam.attempt_count} attempts`)}
                          </span>
                        )}
                      </div>
                      {exam.description && (
                        <p className="text-slate-600 dark:text-slate-400 text-sm mt-1 line-clamp-2">{exam.description}</p>
                      )}
                      <div className="flex items-center gap-4 mt-2.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span>
                          {tr('Mã đề:', 'Code:')}{' '}
                          <code className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded font-mono font-bold text-slate-800 dark:text-slate-200">
                            {exam.exam_code}
                          </code>
                        </span>
                        <span>
                          {tr('Thời lượng:', 'Duration:')}{' '}
                          <strong>{tr(`${exam.duration} phút`, `${exam.duration} min`)}</strong>
                        </span>
                        <span>{tr('Mở:', 'Opens:')} {new Date(exam.start_time).toLocaleString(locale)}</span>
                        <span>{tr('Đóng:', 'Closes:')} {new Date(exam.end_time).toLocaleString(locale)}</span>
                      </div>
                    </div>

                    {/* Clean Primary + Secondary + Overflow Menu */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {isDraft ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/teacher/exams/${exam.id}?tab=questions`)}
                          className="btn-primary btn-sm"
                        >
                          {tr('Tiếp tục soạn', 'Continue Editing')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate(`/teacher/exams/${exam.id}?tab=scores`)}
                          className="btn-primary btn-sm"
                        >
                          {tr('Xem kết quả', 'View Results')}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setCloningExam(exam)}
                        className="btn-secondary btn-sm text-[#0055B8] dark:text-[#56C8FF]"
                        title={tr(
                          'Tạo bản nháp mới chứa toàn bộ câu hỏi của đề này cho lớp hoặc ca thi khác',
                          'Create a new draft with all questions from this exam for another class or session'
                        )}
                      >
                        {tr('Dùng lại đề', 'Reuse Exam')}
                      </button>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenMenuId((prev) => (prev === exam.id ? null : exam.id))}
                          className="btn-secondary btn-sm px-2.5"
                          aria-label={tr('Thao tác khác', 'More actions')}
                          title={tr('Thao tác khác', 'More actions')}
                        >
                          ⋯
                        </button>
                        {openMenuId === exam.id && (
                          <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-[#0D1E38] border border-slate-200 dark:border-[#243B5E] shadow-xl py-1.5 z-30 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                navigate(`/teacher/exams/${exam.id}?tab=questions`);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#152B4F] text-slate-700 dark:text-slate-100 font-medium"
                            >
                              {isDraft ? tr('Soạn câu hỏi & đáp án', 'Edit questions & answers') : tr('Xem đề & câu hỏi', 'View exam & questions')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                navigate(`/teacher/exams/${exam.id}/results`);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#152B4F] text-slate-700 dark:text-slate-100 font-medium"
                            >
                              {tr('Thống kê & bảng điểm', 'Analytics & scoreboard')}
                            </button>
                            <div className="my-1 border-t border-slate-100 dark:border-[#1B3154]" />
                            <button
                              type="button"
                              disabled={isEditLocked}
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditingExam(exam);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#152B4F] text-slate-700 dark:text-slate-100 font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <div>{tr('Sửa thông tin đề', 'Edit exam details')}</div>
                              {isEditLocked && (
                                <div className="text-[10px] text-slate-400 dark:text-slate-400 mt-0.5 font-normal">
                                  {tr(`Đang khóa · ${editLockReason}`, `Locked · ${editLockReason}`)}
                                </div>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleteLocked}
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeletingExam(exam);
                                setDeleteError('');
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-300 font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <div>{tr('Xóa đề thi', 'Delete exam')}</div>
                              {isDeleteLocked && (
                                <div className="text-[10px] text-rose-400/90 dark:text-rose-300/75 mt-0.5 font-normal">
                                  {tr(`Đang khóa · ${deleteLockReason}`, `Locked · ${deleteLockReason}`)}
                                </div>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {!isFiltering && (
            <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('đề thi', 'exams')} loading={loading} />
          )}
        </>
      )}

      {(showCreateModal || cloningExam) && (
        <CreateExamModal
          initialSourceExam={cloningExam}
          classes={classes}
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
          classes={classes}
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
            <h3 className="text-lg font-bold text-red-600 dark:text-red-400">{tr('Xác nhận xóa đề thi', 'Confirm Delete Exam')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isEn ? (
                <>
                  Are you sure you want to permanently delete exam{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingExam.title}</span> (Code: {deletingExam.exam_code})?
                </>
              ) : (
                <>
                  Bạn có chắc chắn muốn xóa vĩnh viễn đề thi{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingExam.title}</span> (Mã: {deletingExam.exam_code})?
                </>
              )}
            </p>
            <p className="text-xs text-red-600 dark:text-rose-400 bg-red-50 dark:bg-rose-950/40 p-2.5 rounded border border-red-200 dark:border-rose-800">
              {tr(
                'Cảnh báo: Hành động này sẽ xóa toàn bộ câu hỏi, lịch sử làm bài, điểm số và khiếu nại của sinh viên thuộc đề thi này.',
                'Warning: This will permanently delete all questions, attempt history, scores, and grade appeals associated with this exam.'
              )}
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
                className="btn-secondary"
              >
                {tr('Hủy bỏ', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleteLoading}
                className="btn-danger"
              >
                {deleteLoading ? tr('Đang xóa...', 'Deleting...') : tr('Xóa đề thi', 'Delete Exam')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
