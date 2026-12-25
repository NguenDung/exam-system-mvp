import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import { useToast } from '../../hooks/useToast';
import { getExamPhase, getExamLockState, useServerNow } from '../../utils/examTime';
import Spinner from '../../components/Spinner';
import ToastBanner from '../../components/ToastBanner';
import EditExamModal from '../../components/EditExamModal';
import PaginationBar from '../../components/PaginationBar';
import CreateExamModal from '../../components/CreateExamModal';
import { CmcHeroBanner } from '../../components/CmcBrand';
import { getTimeGreeting } from '../../utils/classTheme';

export default function TeacherExamsPage() {
  const { user } = useAuth();
  const { lang, isEn, locale, tr } = useLanguage();
  const [exams, setExams] = useState([]);
  const [allExamsForFilter, setAllExamsForFilter] = useState(null);
  const [classes, setClasses] = useState([]);
  const [scope, setScope] = useState('mine'); // 'mine' | 'department'
  const [department, setDepartment] = useState(user?.department || '');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [togglingShareId, setTogglingShareId] = useState(null);
  const { toast, showToast } = useToast(3500);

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
  const [nowMs, setNowMs] = useServerNow(5000);
  const navigate = useNavigate();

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

  const userDepartment = user?.department || '';

  const fetchExams = useCallback(async (targetPage = page, targetScope = scope, { silent = false } = {}) => {
    if (!silent) {
      setFetchError('');
      setLoading(true);
    }
    try {
      const { data } = await teacherAPI.listExams({ page: targetPage, page_size: 20, scope: targetScope });
      setNowMs(getServerNowMs());
      setExams(data.exams || []);
      setDepartment(data.department || userDepartment);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.exams || []).length, total_pages: 1 });
      if (silent) setFetchError('');
    } catch (err) {
      if (!silent) {
        setFetchError(err.response?.data?.error || tr('Không thể tải danh sách đề thi', 'Unable to load exams list'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, scope, setNowMs, tr, userDepartment]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchExams(page, scope);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchExams, page, scope]);

  useLiveRefresh(
    () => {
      fetchExams(page, scope, { silent: true });
      if (allExamsForFilter !== null) {
        fetchAllPages(teacherAPI.listExams, 'exams', { scope }).then(setAllExamsForFilter).catch(() => {});
      }
    },
    { pollIntervalMs: 30000 }
  );

  const isDepartmentScope = scope === 'department';
  const isFiltering = (!isDepartmentScope && (statusFilter !== 'all' || classFilter !== '')) || searchQuery.trim() !== '';

  useEffect(() => {
    if (isFiltering && pagination.total_pages > 1 && allExamsForFilter === null) {
      fetchAllPages(teacherAPI.listExams, 'exams', { scope })
        .then((list) => setAllExamsForFilter(list))
        .catch(() => {});
    }
  }, [isFiltering, pagination.total_pages, allExamsForFilter, scope]);

  const handleSwitchScope = (nextScope) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setPage(1);
    setAllExamsForFilter(null);
    setStatusFilter('all');
    setClassFilter('');
    setSearchQuery('');
    setOpenMenuId(null);
  };

  const handleToggleShare = async (exam) => {
    setTogglingShareId(exam.id);
    setOpenMenuId(null);
    try {
      const { data } = await teacherAPI.setExamShared(exam.id, !exam.is_shared);
      const updated = data.exam;
      setExams((prev) => prev.map((e) => (e.id === updated.id ? { ...e, is_shared: updated.is_shared } : e)));
      setAllExamsForFilter((prev) =>
        prev ? prev.map((e) => (e.id === updated.id ? { ...e, is_shared: updated.is_shared } : e)) : prev
      );
      showToast(
        data.message ||
          (updated.is_shared
            ? tr('Đã bật chia sẻ mẫu đề cho giảng viên cùng Khoa', 'Shared exam template with Faculty colleagues')
            : tr('Đã tắt chia sẻ mẫu đề', 'Disabled exam sharing'))
      );
    } catch (err) {
      showToast(err.response?.data?.error || tr('Không thể thay đổi trạng thái chia sẻ', 'Unable to update sharing status'), 'error');
    } finally {
      setTogglingShareId(null);
    }
  };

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
      if (!isDepartmentScope) {
        if (statusFilter !== 'all' && getExamPhase(ex, nowMs) !== statusFilter) return false;
        if (classFilter === 'public' && ex.classroom_id) return false;
        if (classFilter && classFilter !== 'public' && String(ex.classroom_id || '') !== classFilter) return false;
      }
      if (q) {
        const matchTitle = (ex.title || '').toLowerCase().includes(q);
        const matchCode = (ex.exam_code || '').toLowerCase().includes(q);
        const matchOwner = (ex.owner_name || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCode && !matchOwner) return false;
      }
      return true;
    });
  }, [sourceList, isDepartmentScope, statusFilter, classFilter, searchQuery, nowMs]);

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
      <ToastBanner toast={toast} />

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
        actions={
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
        }
        stats={[
          {
            label: isDepartmentScope ? tr('Mẫu đề cùng Khoa', 'Faculty Templates') : tr('Tổng đề thi', 'Total Exams'),
            value: isFiltering ? phaseCounts.all : pagination.total || phaseCounts.all,
            sub: isDepartmentScope
              ? department || tr('Kho đề chung', 'Shared library')
              : tr(`${classes.length} lớp học phần`, `${classes.length} classes`),
            onClick: () => {
              if (isDepartmentScope) handleSwitchScope('mine');
              setStatusFilter('all');
            },
          },
          {
            label: tr('Đang diễn ra', 'Live Now'),
            value: isDepartmentScope ? '—' : phaseCounts.live,
            sub: tr('Ca thi đang mở', 'Active sessions'),
            onClick: () => {
              if (isDepartmentScope) handleSwitchScope('mine');
              setStatusFilter('live');
            },
          },
          {
            label: tr('Bản nháp', 'Drafts'),
            value: isDepartmentScope ? '—' : phaseCounts.draft,
            sub: tr('Chờ soạn & xuất bản', 'Pending publishing'),
            onClick: () => {
              if (isDepartmentScope) handleSwitchScope('mine');
              setStatusFilter('draft');
            },
          },
        ]}
      />

      {/* Scope Switcher + Filter & Search Bar */}
      <div className="bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-[#182A46]">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#102038] p-1 gap-1">
            <button
              type="button"
              onClick={() => handleSwitchScope('mine')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                !isDepartmentScope
                  ? 'bg-white dark:bg-[#0055B8] text-[#0055B8] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('Đề thi của tôi', 'My Exams')}
            </button>
            <button
              type="button"
              onClick={() => handleSwitchScope('department')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                isDepartmentScope
                  ? 'bg-white dark:bg-[#0055B8] text-[#0055B8] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{tr('Kho đề chung cùng Khoa', 'Faculty Shared Templates')}</span>
            </button>
          </div>
          {department && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0E2444] dark:text-[#7CC9FF] dark:border-[#1E3B68]">
              <span>{department}</span>
            </span>
          )}
        </div>

        {isDepartmentScope ? (
          <div className="rounded-xl bg-sky-50/70 dark:bg-[#0E203C] border border-sky-200/80 dark:border-[#1B355B] px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
            {department
              ? tr(
                  `Các mẫu đề do giảng viên cùng ${department} bật chia sẻ. Bấm "Nhân bản về đề của tôi" để tạo bản nháp độc lập — mật khẩu phòng thi và điểm sinh viên của đồng nghiệp luôn được bảo mật.`,
                  `Exam templates shared by colleagues in ${department}. Click "Clone to My Exams" to create an independent draft — colleagues' room passwords and student grades remain strictly private.`
                )
              : tr(
                  'Tài khoản của bạn chưa khai báo Khoa / Bộ môn. Hãy cập nhật mục Khoa trong Hồ sơ cá nhân để dùng Kho đề chung cùng Khoa.',
                  'Your profile does not have a Faculty set yet. Update your Faculty in Profile to browse shared templates.'
                )}
          </div>
        ) : (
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
        )}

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
              placeholder={
                isDepartmentScope
                  ? tr('Tìm theo tên đề thi, mã đề hoặc tên giảng viên...', 'Search by exam title, code, or colleague name...')
                  : tr('Tìm nhanh theo tên đề thi hoặc mã đề...', 'Quick search by exam title or code...')
              }
              className="input pl-9 text-xs py-2"
            />
          </div>
          {!isDepartmentScope && (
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
          )}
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
              : isDepartmentScope
                ? department
                  ? tr(`Chưa có mẫu đề nào được chia sẻ trong ${department}`, `No shared templates in ${department} yet`)
                  : tr('Chưa thiết lập Khoa / Bộ môn', 'Faculty not configured')
                : tr('Chưa có đề thi nào', 'No exams yet')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isFiltering
              ? tr(
                  'Thử đổi trạng thái, chọn lại lớp học hoặc xóa từ khóa tìm kiếm.',
                  'Try switching status tabs, selecting a different class, or clearing your search.'
                )
              : isDepartmentScope
                ? department
                  ? tr(
                      'Khi giảng viên cùng Khoa bật "Chia sẻ cùng Khoa" trên một đề thi, mẫu đề đó sẽ xuất hiện tại đây để bạn nhân bản sử dụng.',
                      'When colleagues in your Faculty enable "Share with Faculty" on an exam, it will appear here for you to clone.'
                    )
                  : tr(
                      'Vào Hồ sơ cá nhân để điền Khoa / Bộ môn của bạn để kết nối Kho đề chung.',
                      'Update your Faculty / Department in your Profile to connect with your Faculty template library.'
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
            ) : isDepartmentScope ? (
              <button type="button" onClick={() => handleSwitchScope('mine')} className="btn-secondary">
                {tr('Quay về Đề thi của tôi', 'Back to My Exams')}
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
              if (isDepartmentScope) {
                return (
                  <div
                    key={exam.id}
                    className="relative z-0 bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] border-l-4 border-l-teal-500 p-5 hover:border-teal-400 dark:hover:border-teal-500/70 hover:shadow-lg hover:shadow-teal-600/[0.08] shadow-sm transition-all duration-200"
                  >
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-base truncate">
                            {exam.title}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold border bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800">
                            {tr('Mẫu chia sẻ cùng Khoa', 'Faculty Template')}
                          </span>
                          {exam.owner_name && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-sky-50 text-[#0055B8] dark:bg-[#102647] dark:text-[#7CC9FF]">
                              {tr(`GV: ${exam.owner_name}`, `Instructor: ${exam.owner_name}`)}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {tr(`${exam.question_count || 0} câu hỏi`, `${exam.question_count || 0} questions`)}
                          </span>
                        </div>
                        {exam.description && (
                          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1 line-clamp-2">{exam.description}</p>
                        )}
                        <div className="flex items-center gap-4 mt-2.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span>
                            {tr('Mã gốc:', 'Template code:')}{' '}
                            <code className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded font-mono font-bold text-slate-800 dark:text-slate-200">
                              {exam.exam_code}
                            </code>
                          </span>
                          <span>
                            {tr('Thời lượng gợi ý:', 'Suggested duration:')}{' '}
                            <strong>{tr(`${exam.duration} phút`, `${exam.duration} min`)}</strong>
                          </span>
                          {exam.owner_department && (
                            <span>{exam.owner_department}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => setCloningExam(exam)}
                          className="btn-primary btn-sm"
                        >
                          {tr('Nhân bản về đề của tôi', 'Clone to My Exams')}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              const { isDraft, hasAttempts, isEnded, isLiveNow, isUpcoming, isEditLocked, isDeleteLocked } = getExamLockState(exam, nowMs);
              const assignedClass = exam.classroom_id ? classMap.get(exam.classroom_id) : null;
              const isMenuOpen = openMenuId === exam.id;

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
                  className={`relative ${isMenuOpen ? 'z-30' : 'z-0 hover:-translate-y-0.5'} bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] border-l-4 ${stripeClass} p-5 hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 hover:shadow-lg hover:shadow-[#0055B8]/[0.08] shadow-sm transition-all duration-200`}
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
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                            isDraft
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              : isLiveNow
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : isUpcoming
                                  ? 'bg-sky-50 text-[#0055B8] border-[#CBE6FF] dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                          }`}
                        >
                          {isDraft
                            ? tr('Bản nháp', 'Draft')
                            : isLiveNow
                              ? tr('Đang diễn ra', 'Live Now')
                              : isUpcoming
                                ? tr('Sắp mở', 'Upcoming')
                                : tr('Đã kết thúc', 'Ended')}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {assignedClass
                            ? tr(`Lớp: ${assignedClass.name}`, `Class: ${assignedClass.name}`)
                            : exam.classroom_id
                              ? tr(`Lớp #${exam.classroom_id}`, `Class #${exam.classroom_id}`)
                              : tr('Công khai', 'Public')}
                        </span>
                        {exam.is_shared && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800">
                            {tr('Chia sẻ Khoa', 'Shared w/ Faculty')}
                          </span>
                        )}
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
                        {Number(exam.question_count || 0) > 0 && (
                          <span>
                            <strong>{exam.question_count}</strong> {tr('câu hỏi', 'Qs')}
                          </span>
                        )}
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
                        {isMenuOpen && (
                          <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-[#0D1E38] border border-slate-200 dark:border-[#243B5E] shadow-2xl py-1.5 z-50 text-xs">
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
                            <button
                              type="button"
                              disabled={togglingShareId === exam.id}
                              onClick={() => handleToggleShare(exam)}
                              className="w-full text-left px-3.5 py-2 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-teal-700 dark:text-teal-300 font-medium disabled:opacity-60"
                            >
                              {exam.is_shared
                                ? tr('Tắt chia sẻ cùng Khoa', 'Disable Faculty sharing')
                                : tr('Chia sẻ mẫu cho GV cùng Khoa', 'Share template w/ Faculty')}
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
