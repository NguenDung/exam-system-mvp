import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { catalogAPI, classroomAPI } from '../api/endpoints';
import PaginationBar from '../components/PaginationBar';
import { PageBannerHeader, CmcBannerPattern } from '../components/CmcBrand';
import { getClassBannerGradient } from '../utils/classTheme';

export default function ClassroomsPage() {
  const { user } = useAuth();
  const { locale, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isTeacher = user?.role === 'teacher';
  const initialInviteCode = (searchParams.get('join') || '').trim();

  const [classes, setClasses] = useState([]);
  const [pendingClasses, setPendingClasses] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [archiveFilter, setArchiveFilter] = useState('active'); // 'active' | 'all' | 'archived'
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Teacher Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [newSemesterId, setNewSemesterId] = useState('');
  const [newRequireApproval, setNewRequireApproval] = useState(false);
  const [newLockEnrollment, setNewLockEnrollment] = useState(false);
  const [creating, setCreating] = useState(false);

  // Teacher Edit Modal
  const [editingClass, setEditingClass] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editSemesterId, setEditSemesterId] = useState('');
  const [editRequireApproval, setEditRequireApproval] = useState(false);
  const [editLockEnrollment, setEditLockEnrollment] = useState(false);
  const [updating, setUpdating] = useState(false);

  // Student Join Modal (auto-opened when arriving via invite link ?join=CODE)
  const [showJoinModal, setShowJoinModal] = useState(() => !isTeacher && Boolean(initialInviteCode));
  const [joinCode, setJoinCode] = useState(() => (!isTeacher ? initialInviteCode : ''));
  const [joining, setJoining] = useState(false);

  // Copy code / invite link feedback
  const [copiedKey, setCopiedKey] = useState('');
  const [modalError, setModalError] = useState('');

  const fetchClasses = useCallback(async (targetPage = page, { silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      const { data } = await classroomAPI.list({ page: targetPage, page_size: 20 });
      const list = data.classes || [];
      setClasses(list);
      setPendingClasses(data.pending_classes || []);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: list.length, total_pages: 1 });
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.error || trRef.current('Không thể tải danh sách lớp học', 'Failed to load classrooms'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchClasses(page);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchClasses, page]);

  useLiveRefresh(() => fetchClasses(page, { silent: true }));

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      try {
        const res = await catalogAPI.getSemesters();
        if (!active) return;
        const list = res.data?.semesters || [];
        setSemesters(list);
        const current = list.find((s) => s.is_current);
        if (current) setNewSemesterId(String(current.id));
      } catch {
        // Optional semester catalog lookup
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyText = (text, key) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => { });
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 2000);
  };

  const buildInviteUrl = (clsOrCode) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const token =
      typeof clsOrCode === 'string'
        ? clsOrCode
        : clsOrCode?.invite_token || clsOrCode?.code || '';
    return `${origin}/classes?join=${encodeURIComponent(token)}`;
  };

  const clearInviteParam = () => {
    if (searchParams.has('join')) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      setModalError(tr('Tên lớp học không được để trống', 'Class name is required'));
      return;
    }
    try {
      setCreating(true);
      setModalError('');
      setError('');
      setSuccess('');
      const { data } = await classroomAPI.create({
        name: newClassName.trim(),
        description: newClassDesc.trim(),
        semester_id: newSemesterId ? parseInt(newSemesterId, 10) : null,
        require_approval: newRequireApproval,
        is_enrollment_locked: newLockEnrollment,
      });
      setShowCreateModal(false);
      setNewClassName('');
      setNewClassDesc('');
      setNewRequireApproval(false);
      setNewLockEnrollment(false);
      setSuccess(
        tr(
          `Đã tạo lớp học "${data.class.name}" với mã tham gia: ${data.class.code}`,
          `Created class "${data.class.name}" with join code: ${data.class.code}`
        )
      );
      fetchClasses();
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Không thể tạo lớp học', 'Failed to create class'));
    } finally {
      setCreating(false);
    }
  };

  const handleEditClass = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      setModalError(tr('Tên lớp học không được để trống', 'Class name is required'));
      return;
    }
    try {
      setUpdating(true);
      setModalError('');
      setError('');
      setSuccess('');
      await classroomAPI.update(editingClass.id, {
        name: editName.trim(),
        description: editDesc.trim(),
        semester_id: editSemesterId ? parseInt(editSemesterId, 10) : 0,
        require_approval: editRequireApproval,
        is_enrollment_locked: editLockEnrollment,
      });
      setEditingClass(null);
      setSuccess(tr('Cập nhật thông tin lớp học thành công', 'Class details updated successfully'));
      fetchClasses();
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Không thể cập nhật lớp học', 'Failed to update class'));
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleArchive = async (cls) => {
    try {
      setError('');
      setSuccess('');
      await classroomAPI.archive(cls.id, !cls.is_archived);
      setSuccess(
        !cls.is_archived
          ? tr(`Đã lưu trữ lớp học "${cls.name}".`, `Archived class "${cls.name}".`)
          : tr(`Đã khôi phục lớp học "${cls.name}".`, `Restored class "${cls.name}".`)
      );
      fetchClasses(page);
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể cập nhật trạng thái lưu trữ.', 'Failed to update archive status.'));
    }
  };

  const handleDeleteClass = async (cls) => {
    if (
      !window.confirm(
        tr(
          `Bạn có chắc chắn muốn xóa lớp học "${cls.name}"? Toàn bộ danh sách thành viên sẽ bị giải tán.`,
          `Are you sure you want to delete class "${cls.name}"? All enrolled members will be removed.`
        )
      )
    ) {
      return;
    }
    try {
      setError('');
      setSuccess('');
      await classroomAPI.delete(cls.id);
      setSuccess(tr(`Đã xóa lớp học "${cls.name}"`, `Deleted class "${cls.name}"`));
      setClasses((prev) => prev.filter((c) => c.id !== cls.id));
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể xóa lớp học', 'Failed to delete class'));
    }
  };

  const handleJoinClass = async (e) => {
    e.preventDefault();
    const code = joinCode.trim();
    if (!code) {
      setModalError(tr('Vui lòng nhập mã lớp học hoặc mã UUID', 'Please enter a class code or UUID invite token'));
      return;
    }
    try {
      setJoining(true);
      setModalError('');
      setError('');
      setSuccess('');
      const { data } = await classroomAPI.join(code);
      setShowJoinModal(false);
      setJoinCode('');
      clearInviteParam();
      if (data.membership_status === 'pending') {
        setSuccess(
          tr(
            `Đã gửi yêu cầu tham gia lớp "${data.class.name}". Vui lòng chờ giảng viên duyệt.`,
            `Submitted join request for "${data.class.name}". Waiting for instructor approval.`
          )
        );
      } else {
        setSuccess(
          tr(
            `Đã tham gia lớp học "${data.class.name}" thành công`,
            `Successfully joined class "${data.class.name}"`
          )
        );
      }
      fetchClasses();
    } catch (err) {
      setModalError(
        err.response?.data?.error ||
          tr('Không thể tham gia lớp học. Kiểm tra lại mã lớp.', 'Failed to join class. Please check the class code.')
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* CMC Page Banner Header */}
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · HỌC PHẦN', 'CMC UNIVERSITY · COURSES')}
        title={isTeacher ? tr('Lớp học phần', 'Course Classes') : tr('Lớp học của tôi', 'My Classes')}
        description={
          isTeacher
            ? tr(
                'Tổ chức sinh viên theo lớp học phần, cấp phát mã tham gia và gán đề thi theo từng lớp.',
                'Organize students by course class, issue join codes, and assign exams per class.'
              )
            : tr(
                'Danh sách các lớp học phần bạn đã tham gia để làm bài kiểm tra và theo dõi đề thi.',
                'Course classes you have joined to take exams and track upcoming assessments.'
              )
        }
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342" />
          </svg>
        }
        actions={
          isTeacher ? (
            <button
              onClick={() => {
                setModalError('');
                setShowCreateModal(true);
              }}
              className="btn-primary"
            >
              {tr('+ Tạo lớp học mới', '+ Create New Class')}
            </button>
          ) : (
            <button
              onClick={() => {
                setModalError('');
                setShowJoinModal(true);
              }}
              className="btn-primary"
            >
              {tr('+ Tham gia lớp học', '+ Join Class')}
            </button>
          )
        }
      />

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-md">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm rounded-md">
          {success}
        </div>
      )}

      {/* Pending Join Requests Banner for Students */}
      {!isTeacher && pendingClasses.length > 0 && (
        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-amber-900 dark:text-amber-300">
              {tr(
                `Yêu cầu tham gia lớp đang chờ giảng viên duyệt (${pendingClasses.length})`,
                `Pending Class Join Requests (${pendingClasses.length})`
              )}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pendingClasses.map((pc) => (
              <div
                key={pc.id}
                className="rounded-xl bg-white dark:bg-[#0B1628] border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{pc.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">{pc.code}</span>
                    {pc.teacher_name ? ` · ${pc.teacher_name}` : ''}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 whitespace-nowrap">
                  {tr('Chờ duyệt', 'Pending')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Archive Status Filter (Teacher) */}
      {isTeacher && classes.some((c) => c.is_archived) && (
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
          {[
            { id: 'active', label: tr('Đang hoạt động', 'Active') },
            { id: 'all', label: tr('Tất cả', 'All') },
            { id: 'archived', label: tr('Đã lưu trữ', 'Archived') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setArchiveFilter(tab.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                archiveFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Class List */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
          {tr('Đang tải danh sách lớp học...', 'Loading classes...')}
        </div>
      ) : classes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm shadow-sm">
          {isTeacher
            ? tr(
                'Bạn chưa tạo lớp học nào. Hãy nhấn "Tạo lớp học mới" để bắt đầu.',
                'You have not created any classes yet. Click "Create New Class" to get started.'
              )
            : tr(
                'Bạn chưa tham gia lớp học nào. Nhập mã lớp do giảng viên cung cấp để tham gia.',
                'You have not joined any classes yet. Enter the class code provided by your lecturer to enroll.'
              )}
        </div>
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {classes
            .filter((cls) => {
              if (!isTeacher || archiveFilter === 'all') return true;
              if (archiveFilter === 'archived') return Boolean(cls.is_archived);
              return !cls.is_archived;
            })
            .map((cls) => {
            const coverGradient = getClassBannerGradient(cls.code || cls.id);
            return (
              <div
                key={cls.id}
                className="group bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] shadow-sm flex flex-col justify-between overflow-hidden hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 hover:shadow-xl hover:shadow-[#0055B8]/10 hover:-translate-y-1 transition-all duration-300"
              >
                {/* Google Classroom x CMC Animated Gradient Cover Banner */}
                <div>
                  <div
                    onClick={() => navigate(`/classes/${cls.id}`)}
                    className={`relative min-h-[7.75rem] bg-gradient-to-br ${coverGradient} animate-cmc-gradient p-4 flex flex-col justify-between gap-2 cursor-pointer overflow-hidden`}
                  >
                    <CmcBannerPattern showWatermark animated />
                    <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-bold bg-white/20 backdrop-blur-md text-white border border-white/25 px-2.5 py-0.5 rounded-full">
                        {cls.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyText(cls.code, `code:${cls.code}`);
                          }}
                          className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2 py-0.5 rounded-md transition-colors"
                          title={tr('Sao chép mã lớp', 'Copy class code')}
                        >
                          {copiedKey === `code:${cls.code}` ? tr('✓ Mã', '✓ Code') : tr('Chép mã', 'Code')}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyText(buildInviteUrl(cls), `link:${cls.code}`);
                          }}
                          className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2 py-0.5 rounded-md transition-colors"
                          title={tr('Sao chép link mời UUID vào lớp', 'Copy 1-click UUID invite link')}
                        >
                          {copiedKey === `link:${cls.code}` ? tr('✓ Link', '✓ Link') : tr('Chép link', 'Invite Link')}
                        </button>
                      </div>
                    </div>
                    <div className="relative z-10">
                      <h3 className="text-base font-extrabold text-white leading-snug line-clamp-2 group-hover:underline drop-shadow-sm">
                        {cls.name}
                      </h3>
                      {!isTeacher && cls.teacher_name && (
                        <p className="text-[11px] text-sky-100/90 font-medium truncate mt-0.5">
                          {tr('GV:', 'Lecturer:')} {cls.teacher_name}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-4 pb-3">
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 min-h-[32px]">
                      {cls.description || tr('Chưa có mô tả cho lớp học phần này.', 'No description provided for this course class.')}
                    </p>

                    {(cls.semester_code || cls.is_archived || cls.is_enrollment_locked || cls.require_approval || (isTeacher && cls.pending_member_count > 0)) && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                        {cls.semester_code && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                            {cls.semester_code}
                          </span>
                        )}
                        {cls.is_archived && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                            {tr('Đã lưu trữ', 'Archived')}
                          </span>
                        )}
                        {cls.is_enrollment_locked && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                            {tr('Khóa ghi danh', 'Enrollment Locked')}
                          </span>
                        )}
                        {cls.require_approval && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                            {tr('Cần duyệt SV', 'Approval Required')}
                          </span>
                        )}
                        {isTeacher && cls.pending_member_count > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                            {tr(`${cls.pending_member_count} chờ duyệt`, `${cls.pending_member_count} pending`)}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-3.5 text-xs text-slate-600 dark:text-slate-400 pt-3 mt-3 border-t border-slate-100 dark:border-[#182A46] flex-wrap">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-[#0055B8] dark:text-[#56C8FF]">{cls.member_count}</span>{' '}
                        {tr('sinh viên', cls.member_count === 1 ? 'student' : 'students')}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-[#0055B8] dark:text-[#56C8FF]">{cls.exam_count}</span>{' '}
                        {tr('đề thi', cls.exam_count === 1 ? 'exam' : 'exams')}
                      </div>
                      {cls.announcement_count > 0 && (
                        <div className="flex items-center gap-1">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{cls.announcement_count}</span>{' '}
                          {tr('thông báo', cls.announcement_count === 1 ? 'post' : 'posts')}
                        </div>
                      )}
                      <div className="text-slate-400 text-[11px] ml-auto">
                        {new Date(cls.created_at).toLocaleDateString(locale)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#091222] border-t border-slate-100 dark:border-[#182A46] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => navigate(`/classes/${cls.id}`)}
                    className="btn-primary btn-sm"
                  >
                    {tr('Vào lớp học', 'Open Class')} &rarr;
                  </button>

                  {isTeacher && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setModalError('');
                          setEditingClass(cls);
                          setEditName(cls.name);
                          setEditDesc(cls.description || '');
                          setEditSemesterId(cls.semester_id ? String(cls.semester_id) : '');
                          setEditRequireApproval(Boolean(cls.require_approval));
                          setEditLockEnrollment(Boolean(cls.is_enrollment_locked));
                        }}
                        className="text-xs text-slate-600 dark:text-slate-300 hover:text-[#0055B8] dark:hover:text-[#56C8FF] font-semibold"
                      >
                        {tr('Sửa', 'Edit')}
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(cls)}
                        className="text-xs text-amber-700 dark:text-amber-400 hover:underline font-semibold"
                      >
                        {cls.is_archived ? tr('Khôi phục', 'Restore') : tr('Lưu trữ', 'Archive')}
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                      >
                        {tr('Xóa', 'Delete')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Balanced Quick-Action Card */}
          <button
            type="button"
            onClick={() => {
              setModalError('');
              if (isTeacher) setShowCreateModal(true);
              else setShowJoinModal(true);
            }}
            className="group min-h-[240px] rounded-2xl border-2 border-dashed border-[#B6DCFF] dark:border-[#1E3A63] bg-gradient-to-br from-[#F4FAFF] to-white dark:from-[#09182E] dark:to-[#0B1628] hover:border-[#009FE3] dark:hover:border-[#36B3FF] hover:shadow-lg hover:shadow-[#0055B8]/10 hover:-translate-y-1 transition-all duration-300 p-6 flex flex-col items-center justify-center text-center gap-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#EBF5FF] dark:bg-[#13284A] border border-[#CBE6FF] dark:border-[#1E3F73] text-[#0055B8] dark:text-[#56C8FF] flex items-center justify-center group-hover:scale-110 group-hover:bg-[#0055B8] group-hover:text-white transition-all duration-300 shadow-sm">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
            </div>
            <div>
              <div className="text-sm font-bold text-[#002B5C] dark:text-slate-100 group-hover:text-[#0055B8] dark:group-hover:text-[#56C8FF] transition-colors">
                {isTeacher ? tr('Tạo lớp học phần mới', 'Create New Course Class') : tr('Tham gia lớp học bằng mã', 'Join Class with Code')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[220px] leading-relaxed">
                {isTeacher
                  ? tr(
                      'Khởi tạo không gian lớp mới để quản lý sinh viên, giao đề thi và sổ điểm.',
                      'Set up a new class workspace to manage students, assign exams, and track grades.'
                    )
                  : tr(
                      'Nhập mã lớp do giảng viên cung cấp để đồng bộ đề thi và lịch thi ngay.',
                      'Enter the join code from your lecturer to sync exams and schedules right away.'
                    )}
              </p>
            </div>
          </button>
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('lớp học', 'classes')} loading={loading} />
        </>
      )}

      {/* Teacher Create Class Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Tạo lớp học mới', 'Create New Class')}</h2>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleCreateClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Tên lớp học *', 'Class Name *')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={tr('Ví dụ: Lập trình Go chuyên sâu - K18', 'e.g., Advanced Go Programming - K18')}
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Mô tả lớp học', 'Class Description')}
                </label>
                <textarea
                  rows={3}
                  placeholder={tr('Mô tả nội dung học phần, ca học hoặc yêu cầu...', 'Describe course syllabus, schedule, or requirements...')}
                  value={newClassDesc}
                  onChange={(e) => setNewClassDesc(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              {semesters.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    {tr('Học kỳ áp dụng', 'Academic Semester')}
                  </label>
                  <select
                    value={newSemesterId}
                    onChange={(e) => setNewSemesterId(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="">{tr('Không gắn học kỳ cụ thể', 'No specific semester')}</option>
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}{s.is_current ? ` (${tr('Hiện hành', 'Current')})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={newRequireApproval}
                    onChange={(e) => setNewRequireApproval(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-slate-100">{tr('Yêu cầu giảng viên duyệt khi vào lớp', 'Require instructor approval to join')}</strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr('Sinh viên nhập mã/bấm link sẽ vào danh sách chờ duyệt trước khi thấy đề thi.', 'Students enter a pending queue until you approve them.')}
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={newLockEnrollment}
                    onChange={(e) => setNewLockEnrollment(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-slate-100">{tr('Khóa ghi danh tự do', 'Lock self-enrollment')}</strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr('Chặn sinh viên mới tự nhập mã lớp (giảng viên vẫn thêm tay được).', 'Blocks new students from self-joining with the code.')}
                    </span>
                  </span>
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {creating ? tr('Đang tạo...', 'Creating...') : tr('Tạo lớp', 'Create Class')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Teacher Edit Class Modal */}
      {editingClass && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Chỉnh sửa lớp học', 'Edit Class')}</h2>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleEditClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Tên lớp học *', 'Class Name *')}
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Mô tả lớp học', 'Class Description')}
                </label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              {semesters.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    {tr('Học kỳ áp dụng', 'Academic Semester')}
                  </label>
                  <select
                    value={editSemesterId}
                    onChange={(e) => setEditSemesterId(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="">{tr('Không gắn học kỳ cụ thể', 'No specific semester')}</option>
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}{s.is_current ? ` (${tr('Hiện hành', 'Current')})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="space-y-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={editRequireApproval}
                    onChange={(e) => setEditRequireApproval(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-slate-100">{tr('Yêu cầu giảng viên duyệt khi vào lớp', 'Require instructor approval to join')}</strong>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={editLockEnrollment}
                    onChange={(e) => setEditLockEnrollment(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>
                    <strong className="block text-slate-900 dark:text-slate-100">{tr('Khóa ghi danh tự do', 'Lock self-enrollment')}</strong>
                  </span>
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {updating ? tr('Đang lưu...', 'Saving...') : tr('Lưu thay đổi', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Join Class Modal */}
      {showJoinModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-sm w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Tham gia lớp học', 'Join Class')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Nhập mã lớp hoặc mở từ link mời do giảng viên cung cấp để ghi danh vào lớp học phần.',
                'Enter the class code or open an invite link from your lecturer to enroll in the class.'
              )}
            </p>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleJoinClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Mã lớp học hoặc UUID mời *', 'Class Code or Invite UUID *')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  placeholder={tr('VD: WEB2026 hoặc mã UUID 36 ký tự', 'e.g. WEB2026 or 36-char UUID')}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  className="w-full text-center tracking-wide font-mono text-sm px-3 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowJoinModal(false);
                    clearInviteParam();
                  }}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {joining ? tr('Đang tham gia...', 'Joining...') : tr('Tham gia', 'Join')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
