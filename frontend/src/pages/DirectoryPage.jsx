import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { directoryAPI, teacherAPI } from '../api/endpoints';
import PaginationBar from '../components/PaginationBar';

export default function DirectoryPage() {
  const { user: currentUser } = useAuth();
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
      setError(err.response?.data?.error || 'Không thể tải danh bạ người dùng');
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
      setError('Bạn không thể tự thay đổi vai trò của chính mình');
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
      setSuccess(`Đã cập nhật vai trò cho ${targetUser.full_name}`);
      await fetchDirectory(true);
    } catch (err) {
      setConfirmRoleChange(null);
      setError(err.response?.data?.error || 'Không thể cập nhật vai trò');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Danh bạ người dùng</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Tra cứu thông tin giảng viên, sinh viên và đơn vị đào tạo trong toàn hệ thống.
          </p>
        </div>
      </div>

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

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <input
            type="text"
            placeholder="Tìm theo họ tên, email, mã số SV/GV, khoa bộ môn..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="w-full text-sm px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
          />
        </div>
        <div className="w-full sm:w-48">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-blue-500 focus:outline-none bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="">Tất cả vai trò</option>
            <option value="teacher">Giảng viên</option>
            <option value="student">Sinh viên</option>
          </select>
        </div>
      </div>

      {/* User Cards Grid */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 text-sm">
          Đang tải danh sách người dùng...
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm">
          Không tìm thấy tài khoản nào khớp với điều kiện tìm kiếm.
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
                            Tôi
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
                          {isTeacher ? 'Giảng viên' : 'Sinh viên'}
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
                      <span className="font-semibold text-slate-500 dark:text-slate-400">Khoa / Đơn vị: </span>
                      {item.department}
                    </div>
                  )}

                  {item.bio && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                      {item.bio}
                    </p>
                  )}
                </div>

                {/* Role Switcher for Teachers */}
                {currentUser?.role === 'teacher' && !isSelf && (
                  <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Phân quyền:</span>
                    {item.email === 'teacher@test.com' ? (
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Tài khoản giảng viên gốc
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => requestRoleChange(item, isTeacher ? 'student' : 'teacher')}
                        className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-medium hover:underline disabled:opacity-50"
                      >
                        {updatingId === item.id
                          ? 'Đang đổi...'
                          : isTeacher
                          ? 'Chuyển sang Sinh viên'
                          : 'Nâng lên Giảng viên'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="người dùng" loading={loading} />
        </>
      )}

      {confirmRoleChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Xác nhận thay đổi vai trò
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Chuyển vai trò của{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {confirmRoleChange.user.full_name}
              </span>{' '}
              ({confirmRoleChange.user.email}) thành{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {confirmRoleChange.newRole === 'teacher' ? 'Giảng viên' : 'Sinh viên'}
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
                Hủy
              </button>
              <button
                type="button"
                disabled={updatingId === confirmRoleChange.user.id}
                onClick={handleConfirmRoleChange}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-50"
              >
                {updatingId === confirmRoleChange.user.id ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
