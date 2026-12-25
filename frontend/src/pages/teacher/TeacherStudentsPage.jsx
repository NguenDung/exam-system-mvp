import { useState, useEffect, useCallback } from 'react';
import { teacherAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import ExcelImportModal from '../../components/ExcelImportModal';
import { PageBannerHeader } from '../../components/CmcBrand';

export default function TeacherStudentsPage() {
  const { isEn, locale, tr } = useLanguage();
  const [students, setStudents] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [deletingStudent, setDeletingStudent] = useState(null);
  const [resettingStudent, setResettingStudent] = useState(null);
  const [resetResult, setResetResult] = useState(null);
  const [copiedTempPass, setCopiedTempPass] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [modalError, setModalError] = useState(null);

  // Form fields
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    password: '',
    student_code: '',
    department: '',
    major: '',
    cohort: '',
  });

  const fetchStudents = useCallback(async (query = activeQuery, targetPage = page, { silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const params = { page: targetPage, page_size: 20 };
      if (query) params.q = query;
      const res = await teacherAPI.listStudents(params);
      const list = res.data.students || res.data.data || [];
      setStudents(list);
      setPagination(res.data.pagination || { page: targetPage, page_size: 20, total: list.length, total_pages: 1 });
      if (silent) setError(null);
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.error || tr('Không thể tải danh sách sinh viên', 'Unable to load students list'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeQuery, page, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchStudents(activeQuery, page);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchStudents, activeQuery, page]);

  useLiveRefresh(() => fetchStudents(activeQuery, page, { silent: true }), {
    enabled: !showCreateModal && !editingStudent,
  });

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(searchQuery.trim());
  };

  const openCreateModal = () => {
    setFormData({
      full_name: '',
      email: '',
      password: '',
      student_code: '',
      department: '',
      major: '',
      cohort: '',
    });
    setModalError(null);
    setShowCreateModal(true);
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    setModalError(null);
    setActionLoading(true);
    try {
      await teacherAPI.createStudent(formData);
      setShowCreateModal(false);
      fetchStudents(activeQuery, page);
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Lỗi khi tạo tài khoản sinh viên', 'Failed to create student account'));
    } finally {
      setActionLoading(false);
    }
  };

  const openEditModal = (student) => {
    setEditingStudent(student);
    setFormData({
      full_name: student.full_name || '',
      email: student.email || '',
      password: '',
      student_code: student.student_code || '',
      department: student.department || '',
      major: student.major || '',
      cohort: student.cohort || '',
    });
    setModalError(null);
  };

  const handleUpdateStudent = async (e) => {
    e.preventDefault();
    if (!editingStudent) return;
    setModalError(null);
    setActionLoading(true);
    try {
      const payload = {
        full_name: formData.full_name,
        email: formData.email,
        student_code: formData.student_code.trim(),
        department: formData.department.trim(),
        major: formData.major.trim(),
        cohort: formData.cohort.trim(),
      };
      if (formData.password.trim()) {
        payload.password = formData.password.trim();
      }
      await teacherAPI.updateStudent(editingStudent.id, payload);
      setEditingStudent(null);
      fetchStudents(activeQuery, page);
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Lỗi khi cập nhật thông tin sinh viên', 'Failed to update student information'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!deletingStudent) return;
    setModalError(null);
    setActionLoading(true);
    try {
      await teacherAPI.deleteStudent(deletingStudent.id);
      setDeletingStudent(null);
      fetchStudents(activeQuery, page);
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Lỗi khi xóa tài khoản sinh viên', 'Failed to delete student account'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetStudentPassword = async () => {
    if (!resettingStudent) return;
    setModalError(null);
    setActionLoading(true);
    try {
      const { data } = await teacherAPI.resetStudentPassword(resettingStudent.id);
      setResetResult(data);
      setCopiedTempPass(false);
    } catch (err) {
      setModalError(
        err.response?.data?.error ||
          tr('Không thể đặt lại mật khẩu cho sinh viên này', 'Unable to reset password for this student')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!resetResult?.temporary_password) return;
    try {
      await navigator.clipboard.writeText(resetResult.temporary_password);
      setCopiedTempPass(true);
      setTimeout(() => setCopiedTempPass(false), 2500);
    } catch {
      // Clipboard access denied — teacher can still copy directly from the code box.
    }
  };

  return (
    <div className="space-y-6">
      {/* CMC Page Banner Header */}
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · HỌC VIÊN', 'CMC UNIVERSITY · STUDENTS')}
        title={tr('Quản lý sinh viên', 'Student Management')}
        description={tr(
          'Tạo tài khoản sinh viên, cập nhật thông tin học viên và theo dõi số lượt tham gia thi trực tuyến.',
          'Create student accounts, update student profiles, and monitor online exam participation.'
        )}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.999-3.199a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
          </svg>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowExcelImport(true)}
              className="btn-secondary"
            >
              {tr('Import Excel / CSV', 'Import Excel / CSV')}
            </button>
            <button onClick={openCreateModal} className="btn-primary">
              {tr('+ Thêm sinh viên', '+ Add Student')}
            </button>
          </div>
        }
      />

      {/* Search Bar */}
      <form
        onSubmit={handleSearch}
        className="bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] p-3.5 shadow-sm flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
      >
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
            placeholder={tr('Tìm nhanh theo họ tên, email hoặc mã sinh viên...', 'Search by name, email, or student ID...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input pl-9 text-sm"
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary btn-sm px-4">
            {tr('Tìm kiếm', 'Search')}
          </button>
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveQuery('');
                setPage(1);
              }}
              className="btn-secondary btn-sm"
            >
              {tr('Đặt lại', 'Reset')}
            </button>
          )}
        </div>
      </form>

      {/* Error alert */}
      {error && (
        <div className="rounded-md bg-red-50 dark:bg-rose-950/40 p-4 border border-red-200 dark:border-rose-800 text-sm text-red-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Table list */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : students.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-sm shadow-sm">
          {tr('Chưa có sinh viên nào hoặc không tìm thấy kết quả phù hợp.', 'No students yet or no matching results found.')}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-[#182A46] text-sm">
              <thead className="bg-[#F0F8FF] dark:bg-[#0E1D34]">
                <tr>
                  <th className="px-5 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">{tr('Mã SV', 'Student ID')}</th>
                  <th className="px-5 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">{tr('Sinh viên', 'Student')}</th>
                  <th className="px-5 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF] hidden md:table-cell">{tr('Khoa · Ngành · Khóa', 'Faculty · Major · Cohort')}</th>
                  <th className="px-5 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">{tr('Lượt thi', 'Attempts')}</th>
                  <th className="px-5 py-3.5 text-left text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF] hidden lg:table-cell">{tr('Ngày tạo', 'Created')}</th>
                  <th className="px-5 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#182A46]">
                {students.map((student) => {
                  const initial = (student.full_name || 'S').charAt(0).toUpperCase();
                  return (
                    <tr key={student.id} className="hover:bg-[#F7FBFF] dark:hover:bg-[#102038]/60 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs font-bold text-[#0055B8] dark:text-[#7CC9FF] whitespace-nowrap">
                        {student.student_code || `#${student.id}`}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {student.avatar_url ? (
                            <img
                              src={student.avatar_url}
                              alt={student.full_name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-[#24436F] shadow-sm flex-shrink-0 bg-slate-100 dark:bg-slate-800"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-bold text-xs shadow-sm flex-shrink-0">
                              {initial}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{student.full_name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">{student.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300 hidden md:table-cell">
                        {student.department || student.major || student.cohort ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {student.cohort && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                                  {student.cohort}
                                </span>
                              )}
                              {student.major && (
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {student.major}
                                </span>
                              )}
                            </div>
                            {student.department && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {student.department}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/25 dark:text-[#7CC9FF] dark:border-[#0072CE]/40">
                          {tr(`${student.exams_taken ?? 0} bài thi`, `${student.exams_taken ?? 0} exams`)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap hidden lg:table-cell">
                        {student.created_at ? new Date(student.created_at).toLocaleDateString(locale) : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => {
                            setResettingStudent(student);
                            setResetResult(null);
                            setCopiedTempPass(false);
                            setModalError(null);
                          }}
                          title={tr('Cấp mật khẩu tạm 1-click & thu hồi phiên cũ', 'Generate one-time temp password & revoke active sessions')}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 dark:text-amber-300 transition-colors"
                        >
                          {tr('Đặt lại MK', 'Reset PW')}
                        </button>
                        <button
                          onClick={() => openEditModal(student)}
                          className="btn-secondary btn-sm"
                        >
                          {tr('Sửa', 'Edit')}
                        </button>
                        <button
                          onClick={() => {
                            setDeletingStudent(student);
                            setModalError(null);
                          }}
                          className="btn-danger-outline btn-sm"
                        >
                          {tr('Xóa', 'Delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('sinh viên', 'students')} loading={loading} />
        </div>
      )}

      {/* Modal: Create Student */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{tr('Thêm tài khoản sinh viên', 'Add Student Account')}</h3>
            {modalError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {modalError}
              </div>
            )}
            <form onSubmit={handleCreateStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">{tr('Họ và tên', 'Full Name')}</label>
                <input
                  type="text"
                  required
                  value={formData.full_name}
                  onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                  placeholder={tr('Ví dụ: Nguyễn Văn A', 'e.g. John Doe')}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="student@university.edu.vn"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">{tr('Mật khẩu ban đầu', 'Initial Password')}</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={tr('Tối thiểu 6 ký tự', 'Minimum 6 characters')}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">{tr('Mã sinh viên', 'Student ID')}</label>
                  <input
                    type="text"
                    value={formData.student_code}
                    onChange={(e) => setFormData({ ...formData, student_code: e.target.value })}
                    placeholder="SV2026011"
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="label">{tr('Niên khóa', 'Cohort')}</label>
                  <input
                    type="text"
                    value={formData.cohort}
                    onChange={(e) => setFormData({ ...formData, cohort: e.target.value.toUpperCase() })}
                    placeholder="K69"
                    className="input font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">{tr('Khoa / Đơn vị', 'Faculty')}</label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    placeholder={tr('Khoa Công nghệ thông tin', 'Faculty of IT')}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">{tr('Chuyên ngành', 'Major')}</label>
                  <input
                    type="text"
                    value={formData.major}
                    onChange={(e) => setFormData({ ...formData, major: e.target.value })}
                    placeholder={tr('An toàn thông tin', 'Cybersecurity')}
                    className="input"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  disabled={actionLoading}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-md text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {actionLoading ? tr('Đang tạo...', 'Creating...') : tr('Tạo tài khoản', 'Create Account')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Student */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr(`Sửa thông tin sinh viên #${editingStudent.id}`, `Edit Student #${editingStudent.id}`)}
            </h3>
            {modalError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {modalError}
              </div>
            )}
            <form onSubmit={handleUpdateStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">{tr('Họ và tên', 'Full Name')}</label>
                <input
                  type="text"
                  required
                  value={formData.full_name}
                  onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  {tr('Đổi mật khẩu mới', 'New Password')}{' '}
                  <span className="text-slate-400 dark:text-slate-500 font-normal lowercase">
                    {tr('(để trống nếu không đổi)', '(leave blank to keep current)')}
                  </span>
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={tr('Để trống nếu giữ nguyên mật khẩu cũ', 'Leave blank to keep existing password')}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">{tr('Mã sinh viên', 'Student ID')}</label>
                  <input
                    type="text"
                    value={formData.student_code}
                    onChange={(e) => setFormData({ ...formData, student_code: e.target.value })}
                    placeholder="SV2026011"
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="label">{tr('Niên khóa', 'Cohort')}</label>
                  <input
                    type="text"
                    value={formData.cohort}
                    onChange={(e) => setFormData({ ...formData, cohort: e.target.value.toUpperCase() })}
                    placeholder="K69"
                    className="input font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">{tr('Khoa / Đơn vị', 'Faculty')}</label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    placeholder={tr('Khoa Công nghệ thông tin', 'Faculty of IT')}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">{tr('Chuyên ngành', 'Major')}</label>
                  <input
                    type="text"
                    value={formData.major}
                    onChange={(e) => setFormData({ ...formData, major: e.target.value })}
                    placeholder={tr('An toàn thông tin', 'Cybersecurity')}
                    className="input"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-md text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {actionLoading ? tr('Đang lưu...', 'Saving...') : tr('Lưu thay đổi', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: 1-Click Reset Student Password */}
      {resettingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            {!resetResult ? (
              <>
                <h3 className="text-lg font-bold text-amber-700 dark:text-amber-400">
                  {tr('Đặt lại mật khẩu sinh viên (1-Click)', '1-Click Student Password Reset')}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tr(
                    `Hệ thống sẽ sinh một mật khẩu tạm thời ngẫu nhiên cho ${resettingStudent.full_name} (${resettingStudent.email}) và tự động đăng xuất toàn bộ thiết bị sinh viên đang đăng nhập.`,
                    `This generates a secure temporary password for ${resettingStudent.full_name} (${resettingStudent.email}) and immediately revokes all active login sessions.`
                  )}
                </p>
                {modalError && (
                  <div className="rounded-lg bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                    {modalError}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setResettingStudent(null)}
                    disabled={actionLoading}
                    className="btn-secondary btn-sm"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetStudentPassword}
                    disabled={actionLoading}
                    className="btn-primary btn-sm"
                  >
                    {actionLoading ? tr('Đang cấp mật khẩu...', 'Generating...') : tr('Xác nhận đặt lại mật khẩu', 'Generate Temp Password')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <span className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center font-black">✓</span>
                  <h3 className="text-base font-extrabold">
                    {tr('Đã cấp mật khẩu tạm thời mới', 'Temporary Password Generated')}
                  </h3>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {resetResult.full_name} · <span className="font-mono">{resetResult.email}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-700 px-3.5 py-2.5">
                    <code className="font-mono text-lg font-extrabold tracking-widest text-slate-900 dark:text-amber-300 select-all">
                      {resetResult.temporary_password}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyTempPassword}
                      className="px-3 py-1 rounded-lg text-xs font-bold bg-[#0055B8] hover:bg-[#004496] text-white transition-colors"
                    >
                      {copiedTempPass ? tr('Đã sao chép ✓', 'Copied ✓') : tr('Sao chép', 'Copy')}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-3 leading-relaxed">
                  {tr(
                    'Lưu ý bảo mật: Mật khẩu tạm thời này chỉ hiển thị duy nhất một lần và không được lưu dạng văn bản gốc. Mọi phiên đăng nhập trước đó của sinh viên đã bị đăng xuất tự động.',
                    'Security note: This temporary password is shown only once. All previous active sessions for this student have been revoked immediately.'
                  )}
                </p>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResettingStudent(null);
                      setResetResult(null);
                    }}
                    className="btn-primary btn-sm"
                  >
                    {tr('Đã lưu mật khẩu & Đóng', 'Done')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete */}
      {deletingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-red-600 dark:text-rose-400">{tr('Xác nhận xóa tài khoản sinh viên', 'Confirm Delete Student Account')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isEn ? (
                <>
                  Are you sure you want to delete student{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingStudent.full_name}</span> ({deletingStudent.email})?
                </>
              ) : (
                <>
                  Bạn có chắc chắn muốn xóa sinh viên{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{deletingStudent.full_name}</span> ({deletingStudent.email})?
                </>
              )}
            </p>
            <p className="text-xs text-red-600 dark:text-rose-300 bg-red-50 dark:bg-rose-950/40 p-2.5 rounded border border-red-200 dark:border-rose-800">
              {tr(
                'Lưu ý: Toàn bộ lượt thi, câu trả lời và khiếu nại của sinh viên này sẽ bị xóa vĩnh viễn theo cơ chế toàn vẹn dữ liệu.',
                'Warning: All exam attempts, answers, and grade appeals of this student will be permanently deleted.'
              )}
            </p>
            {modalError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {modalError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingStudent(null)}
                disabled={actionLoading}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-md text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {tr('Hủy bỏ', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleDeleteStudent}
                disabled={actionLoading}
                className="px-4 py-2 bg-red-600 dark:bg-rose-600 text-white rounded-md text-sm font-medium hover:bg-red-700 dark:hover:bg-rose-700 transition-colors disabled:opacity-50"
              >
                {actionLoading ? tr('Đang xóa...', 'Deleting...') : tr('Xóa tài khoản', 'Delete Account')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ExcelImportModal
        isOpen={showExcelImport}
        onClose={() => setShowExcelImport(false)}
        mode="students"
        title={tr('Import danh sách sinh viên từ Excel / CSV', 'Bulk Import Students (Excel / CSV)')}
        onImported={() => fetchStudents(activeQuery, 1)}
      />
    </div>
  );
}
