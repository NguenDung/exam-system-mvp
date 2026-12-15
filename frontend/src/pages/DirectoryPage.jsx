import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { directoryAPI, teacherAPI } from '../api/endpoints';
import PaginationBar from '../components/PaginationBar';
import { PageBannerHeader } from '../components/CmcBrand';
import { CmcCampusMapModal } from '../components/CmcUniversityFooter';
import { getCmcUniversityData } from '../data/cmcUniversityInfo';

export default function DirectoryPage() {
  const { user: currentUser } = useAuth();
  const { lang, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const { departments: cmcDepartments } = getCmcUniversityData(lang);
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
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
  }, [searchQuery, roleFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDirectory(false, page);
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchDirectory, page]);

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

      {/* Official CMC University Contact & 5-Campus Quick Strip */}
      <div className="rounded-2xl bg-gradient-to-r from-[#F0F8FF] via-white to-[#F4FAFF] dark:from-[#0B1E3B] dark:via-[#0B1628] dark:to-[#0B1E3B] border border-[#CBE6FF] dark:border-[#1B355B] p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#0072CE] dark:text-[#56C8FF]">
              {tr('Đầu mối hỗ trợ chính thức · Trường Đại học CMC', 'Official Support Contacts · CMC University')}
            </div>
            <div className="text-sm font-bold text-[#002B5C] dark:text-slate-100">
              {tr('Liên hệ phòng ban & Tra cứu 5 cơ sở Hà Nội · TP. HCM', 'Department Contacts & 5 Campuses in Hanoi · Ho Chi Minh City')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMapOpen(true)}
            className="btn-primary btn-sm whitespace-nowrap self-start sm:self-auto"
          >
            {tr('Xem bản đồ 5 cơ sở CMC', 'View Map of 5 CMC Campuses')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {cmcDepartments.map((dept) => (
            <div
              key={dept.id}
              className="rounded-xl bg-white/90 dark:bg-[#0D1E38] border border-slate-200/80 dark:border-[#1E3557] px-3.5 py-2.5 text-xs space-y-1"
            >
              <div className="font-bold text-[#002B5C] dark:text-slate-100">{dept.title}</div>
              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                {dept.phones.map((p) => (
                  <a
                    key={p.number}
                    href={`tel:${p.number.replace(/\s+/g, '')}`}
                    className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                  >
                    {p.label}: {p.number}
                  </a>
                ))}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                {dept.email}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <input
            type="text"
            placeholder={tr('Tìm theo họ tên, email, mã số SV/GV, khoa bộ môn...', 'Search by name, email, student/lecturer ID, department...')}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="input"
          />
        </div>
        <div className="w-full sm:w-48">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="input"
          >
            <option value="">{tr('Tất cả vai trò', 'All Roles')}</option>
            <option value="teacher">{tr('Giảng viên', 'Lecturer')}</option>
            <option value="student">{tr('Sinh viên', 'Student')}</option>
          </select>
        </div>
      </div>

      {/* User Cards Grid */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 text-sm">
          {tr('Đang tải danh sách người dùng...', 'Loading directory...')}
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm">
          {tr('Không tìm thấy tài khoản nào khớp với điều kiện tìm kiếm.', 'No accounts match your search criteria.')}
        </div>
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {users.map((item) => {
            const initial = (item.full_name || 'U').charAt(0).toUpperCase();
            const isTeacher = item.role === 'teacher';
            const isSelf = item.id === currentUser?.id;

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
              >
                <div>
                  <div className="flex items-start gap-3.5 mb-3">
                    {item.avatar_url ? (
                      <img
                        src={item.avatar_url}
                        alt={item.full_name}
                        className="w-12 h-12 rounded-full object-cover border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-bold text-lg border border-slate-300 dark:border-slate-600 flex-shrink-0">
                        {initial}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {item.full_name}
                        </h3>
                        {isSelf && (
                          <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-medium">
                            {tr('Tôi', 'You')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">{item.email}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            isTeacher
                              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                          }`}
                        >
                          {isTeacher ? tr('Giảng viên', 'Lecturer') : tr('Sinh viên', 'Student')}
                        </span>
                        {item.student_code && (
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                            {item.student_code}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.department && (
                    <div className="text-xs text-slate-700 dark:text-slate-300 mt-2 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">{tr('Khoa / Đơn vị:', 'Faculty / Dept:')} </span>
                      {item.department}
                    </div>
                  )}

                  {item.bio && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                      {item.bio}
                    </p>
                  )}
                </div>

                {/* Role Switcher for Admin Teachers */}
                {currentUser?.is_admin === true && !isSelf && (
                  <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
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
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-medium hover:underline disabled:opacity-50"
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
          })}
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('người dùng', 'users')} loading={loading} />
        </>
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
