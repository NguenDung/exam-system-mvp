import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { directoryAPI, teacherAPI } from '../api/endpoints';
import PaginationBar from '../components/PaginationBar';
import { PageBannerHeader } from '../components/CmcBrand';
import { CmcCampusMapModal } from '../components/CmcUniversityFooter';

export default function DirectoryPage() {
  const { user: currentUser } = useAuth();
  const { tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [cohortFilter, setCohortFilter] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const [confirmRoleChange, setConfirmRoleChange] = useState(null);
  const [mapOpen, setMapOpen] = useState(false);

  const fetchDirectory = useCallback(async (silent = false, targetPage = page) => {
    try {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      const params = { page: targetPage, page_size: 20 };
      if (searchQuery.trim()) params.q = searchQuery.trim();
      if (roleFilter) params.role = roleFilter;
      if (cohortFilter) params.cohort = cohortFilter;

      const { data } = await directoryAPI.getDirectory(params);
      const list = data.users || [];
      setUsers(list);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: list.length, total_pages: 1 });
    } catch (err) {
      setError(err.response?.data?.error || trRef.current('Không thể tải danh bạ người dùng', 'Failed to load user directory'));
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [searchQuery, roleFilter, cohortFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDirectory(false, page);
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchDirectory, page]);

  useLiveRefresh(() => fetchDirectory(true, page));

  const requestRoleChange = (targetUser, newRole) => {
    if (targetUser.id === currentUser?.id) {
      setError(tr('Bạn không thể tự thay đổi vai trò của chính mình', 'You cannot change your own role'));
      return;
    }
    setError('');
    setSuccess('');
    setConfirmRoleChange({ user: targetUser, newRole });
  };

  const handleConfirmRoleChange = async () => {
    if (!confirmRoleChange) return;
    const { user: targetUser, newRole } = confirmRoleChange;

    try {
      setUpdatingId(targetUser.id);
      setError('');
      setSuccess('');
      await teacherAPI.updateUserRole(targetUser.id, newRole);
      setConfirmRoleChange(null);
      setSuccess(tr(`Đã cập nhật vai trò cho ${targetUser.full_name}`, `Updated role for ${targetUser.full_name}`));
      await fetchDirectory(true);
    } catch (err) {
      setConfirmRoleChange(null);
      setError(err.response?.data?.error || tr('Không thể cập nhật vai trò', 'Failed to update role'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · DANH BẠ', 'CMC UNIVERSITY · DIRECTORY')}
        title={tr('Danh bạ trường', 'University Directory')}
        description={tr(
          'Tra cứu thông tin giảng viên, sinh viên và đơn vị đào tạo trong toàn hệ thống CUni.',
          'Look up lecturers, students, and academic departments across the CUni system.'
        )}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
          </svg>
        }
      />

      {error && (
        <div className="p-3 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-sm rounded-md">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm rounded-md">
          {success}
        </div>
      )}

      {/* Sleek 1-Row Official Contact Strip */}
      <div className="rounded-2xl bg-gradient-to-r from-[#F0F8FF] via-white to-[#F4FAFF] dark:from-[#0B1E3B] dark:via-[#0B1628] dark:to-[#0B1E3B] border border-[#CBE6FF] dark:border-[#1B355B] px-4 py-3 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-xs text-slate-700 dark:text-slate-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
            {tr('Hỗ trợ CMC:', 'CMC Support:')}
          </span>
          <a href="tel:02471019999" className="hover:underline">
            {tr('Tổng đài', 'Hotline')}:{' '}
            <strong className="font-mono text-[#0055B8] dark:text-[#7CC9FF]">024 7101 9999</strong>
          </a>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
          <a href="mailto:osa@cmcu.edu.vn" className="hover:underline">
            {tr('CTSV', 'OSA')}:{' '}
            <strong className="font-mono text-slate-800 dark:text-slate-100">osa@cmcu.edu.vn</strong>
          </a>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
          <a href="tel:02471029999" className="hover:underline">
            {tr('Tuyển sinh', 'Admissions')}:{' '}
            <strong className="font-mono text-slate-800 dark:text-slate-100">024 7102 9999</strong>
          </a>
        </div>
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          className="btn-primary btn-sm whitespace-nowrap self-start lg:self-auto"
        >
          {tr('Xem bản đồ 5 cơ sở CMC', 'View 5 CMC Campuses')}
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <input
            type="text"
            placeholder={tr('Tìm theo họ tên, email, mã SV/GV, khoa, chuyên ngành hoặc khóa...', 'Search by name, email, ID, faculty, major, or cohort...')}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="input"
          />
        </div>
        <div className="w-full sm:w-44">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              if (e.target.value === 'teacher') setCohortFilter('');
              setPage(1);
            }}
            className="input"
          >
            <option value="">{tr('Tất cả vai trò', 'All Roles')}</option>
            <option value="teacher">{tr('Giảng viên', 'Lecturer')}</option>
            <option value="student">{tr('Sinh viên', 'Student')}</option>
          </select>
        </div>
        <div className="w-full sm:w-36">
          <select
            value={cohortFilter}
            onChange={(e) => {
              setCohortFilter(e.target.value);
              setPage(1);
            }}
            disabled={roleFilter === 'teacher'}
            className="input disabled:opacity-50"
            aria-label={tr('Lọc theo niên khóa', 'Filter by cohort')}
          >
            <option value="">{tr('Mọi niên khóa', 'All Cohorts')}</option>
            <option value="K68">K68</option>
            <option value="K69">K69</option>
            <option value="K70">K70</option>
          </select>
        </div>
      </div>

      {/* User Cards Grid (Cleanly grouped: Lecturers first, Students below) */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 text-sm">
          {tr('Đang tải danh sách người dùng...', 'Loading directory...')}
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm">
          {tr('Không tìm thấy tài khoản nào khớp với điều kiện tìm kiếm.', 'No accounts match your search criteria.')}
        </div>
      ) : (
        (() => {
          const renderUserCard = (item) => {
            const initial = (item.full_name || 'U').charAt(0).toUpperCase();
            const isTeacher = item.role === 'teacher';
            const isSelf = item.id === currentUser?.id;

            return (
              <div
                key={item.id}
                className="h-full bg-white dark:bg-[#0B1628] p-5 rounded-2xl border border-slate-200/90 dark:border-[#182A46] shadow-sm flex flex-col justify-between hover:border-[#009FE3] dark:hover:border-[#36B3FF] hover:shadow-md transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    {item.avatar_url ? (
                      <img
                        src={item.avatar_url}
                        alt={item.full_name}
                        className="w-12 h-12 rounded-2xl object-cover border-2 border-[#CBE6FF] dark:border-[#24436F] bg-slate-100 dark:bg-slate-800 flex-shrink-0 shadow-sm"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-bold text-lg flex-shrink-0 shadow-sm">
                        {initial}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {item.full_name}
                        </h3>
                        {isSelf && (
                          <span className="text-[10px] bg-[#EBF5FF] dark:bg-[#0055B8]/30 text-[#0055B8] dark:text-[#7CC9FF] px-1.5 py-0.5 rounded font-bold flex-shrink-0">
                            {tr('Tôi', 'You')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">{item.email}</p>
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            isTeacher
                              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              : 'bg-[#EBF5FF] text-[#0055B8] border-[#CBE6FF] dark:bg-[#0055B8]/25 dark:text-[#7CC9FF] dark:border-[#0072CE]/40'
                          }`}
                        >
                          {isTeacher ? tr('Giảng viên', 'Lecturer') : tr('Sinh viên', 'Student')}
                        </span>
                        {item.student_code && (
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono font-semibold bg-slate-100 dark:bg-[#102038] px-2 py-0.5 rounded-full border border-slate-200/70 dark:border-[#1E3557]">
                            {item.student_code}
                          </span>
                        )}
                        {item.cohort && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                            {item.cohort}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0F1E36] px-3 py-2 rounded-xl border border-slate-100 dark:border-[#1C3357] space-y-1">
                    <div className="truncate">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">{tr('Khoa:', 'Faculty:')} </span>
                      {item.department || tr('Trường Đại học CMC', 'CMC University')}
                    </div>
                    {item.major && (
                      <div className="truncate">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          {isTeacher ? tr('Bộ môn:', 'Division:') : tr('Ngành:', 'Major:')}{' '}
                        </span>
                        <span className="text-[#0055B8] dark:text-[#7CC9FF] font-medium">{item.major}</span>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 min-h-[2.25rem] leading-relaxed">
                    {item.bio || (isTeacher
                      ? tr('Giảng viên giảng dạy và khảo thí tại Trường Đại học CMC.', 'Lecturer & examiner at CMC University.')
                      : tr('Sinh viên đang theo học hệ chính quy tại Trường Đại học CMC.', 'Undergraduate student at CMC University.'))}
                  </p>
                </div>

                {/* Role Switcher for Admin Teachers */}
                {currentUser?.is_admin === true && !isSelf && (
                  <div className="pt-3 mt-3 border-t border-slate-100 dark:border-[#182A46] flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Phân quyền:', 'Role access:')}</span>
                    {item.is_admin ? (
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        {tr('Tài khoản quản trị gốc', 'Root administrator account')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => requestRoleChange(item, isTeacher ? 'student' : 'teacher')}
                        className="text-xs text-[#0055B8] dark:text-[#56C8FF] hover:underline font-semibold disabled:opacity-50"
                      >
                        {updatingId === item.id
                          ? tr('Đang đổi...', 'Updating...')
                          : isTeacher
                          ? tr('Chuyển sang Sinh viên', 'Demote to Student')
                          : tr('Nâng lên Giảng viên', 'Promote to Lecturer')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          };

          const teachers = users.filter((u) => u.role === 'teacher');
          const students = users.filter((u) => u.role !== 'teacher');
          const showGrouped = !roleFilter && teachers.length > 0 && students.length > 0;

          return (
            <div className="space-y-6">
              {showGrouped ? (
                <>
                  <section className="space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-[#182A46] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          {tr('Đội ngũ Giảng viên', 'Faculty & Lecturers')}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                          {teachers.length}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {teachers.map(renderUserCard)}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-[#182A46] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#009FE3]" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          {tr('Danh sách Sinh viên', 'Students')}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                          {students.length}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                      {students.map(renderUserCard)}
                    </div>
                  </section>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {users.map(renderUserCard)}
                </div>
              )}
              <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('người dùng', 'users')} loading={loading} />
            </div>
          );
        })()
      )}

      {confirmRoleChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr('Xác nhận thay đổi vai trò', 'Confirm Role Change')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr('Chuyển vai trò của', 'Change the role of')}{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {confirmRoleChange.user.full_name}
              </span>{' '}
              ({confirmRoleChange.user.email}) {tr('thành', 'to')}{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {confirmRoleChange.newRole === 'teacher' ? tr('Giảng viên', 'Lecturer') : tr('Sinh viên', 'Student')}
              </span>
              ?
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg px-3 py-2">
              {tr(
                'Phiên đăng nhập hiện tại của người dùng này sẽ bị thu hồi ngay lập tức để áp dụng giao diện và quyền hạn mới khi đăng nhập lại.',
                'This user’s active session will be revoked immediately so the new role and workspace apply on next sign-in.'
              )}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={updatingId === confirmRoleChange.user.id}
                onClick={() => setConfirmRoleChange(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={updatingId === confirmRoleChange.user.id}
                onClick={handleConfirmRoleChange}
                className="btn-primary btn-sm disabled:opacity-50"
              >
                {updatingId === confirmRoleChange.user.id ? tr('Đang xử lý...', 'Processing...') : tr('Xác nhận', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
    </div>
  );
}
