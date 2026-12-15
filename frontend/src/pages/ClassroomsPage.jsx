import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { classroomAPI } from '../api/endpoints';
import PaginationBar from '../components/PaginationBar';
import { PageBannerHeader, CmcBannerPattern } from '../components/CmcBrand';
import { getClassBannerGradient } from '../utils/classTheme';

export default function ClassroomsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isTeacher = user?.role === 'teacher';

  const [classes, setClasses] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Teacher Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [creating, setCreating] = useState(false);

  // Teacher Edit Modal
  const [editingClass, setEditingClass] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [updating, setUpdating] = useState(false);

  // Student Join Modal
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Copy code feedback
  const [copiedCode, setCopiedCode] = useState('');
  const [modalError, setModalError] = useState('');

  const fetchClasses = useCallback(async (targetPage = page) => {
    try {
      setLoading(true);
      setError('');
      const { data } = await classroomAPI.list({ page: targetPage, page_size: 20 });
      const list = data.classes || [];
      setClasses(list);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: list.length, total_pages: 1 });
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể tải danh sách lớp học');
    } finally {
      setLoading(false);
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

  const handleCopyCode = (code) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => { });
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 2000);
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      setModalError('Tên lớp học không được để trống');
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
      });
      setShowCreateModal(false);
      setNewClassName('');
      setNewClassDesc('');
      setSuccess(`Đã tạo lớp học "${data.class.name}" với mã tham gia: ${data.class.code}`);
      fetchClasses();
    } catch (err) {
      setModalError(err.response?.data?.error || 'Không thể tạo lớp học');
    } finally {
      setCreating(false);
    }
  };

  const handleEditClass = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      setModalError('Tên lớp học không được để trống');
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
      });
      setEditingClass(null);
      setSuccess('Cập nhật thông tin lớp học thành công');
      fetchClasses();
    } catch (err) {
      setModalError(err.response?.data?.error || 'Không thể cập nhật lớp học');
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteClass = async (cls) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa lớp học "${cls.name}"? Toàn bộ danh sách thành viên sẽ bị giải tán.`)) {
      return;
    }
    try {
      setError('');
      setSuccess('');
      await classroomAPI.delete(cls.id);
      setSuccess(`Đã xóa lớp học "${cls.name}"`);
      setClasses((prev) => prev.filter((c) => c.id !== cls.id));
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể xóa lớp học');
    }
  };

  const handleJoinClass = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setModalError('Vui lòng nhập mã lớp học');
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
      setSuccess(`Đã tham gia lớp học "${data.class.name}" thành công`);
      fetchClasses();
    } catch (err) {
      setModalError(err.response?.data?.error || 'Không thể tham gia lớp học. Kiểm tra lại mã lớp.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* CMC Page Banner Header */}
      <PageBannerHeader
        eyebrow="CMC UNIVERSITY · HỌC PHẦN"
        title={isTeacher ? 'Lớp học phần' : 'Lớp học của tôi'}
        description={
          isTeacher
            ? 'Tổ chức sinh viên theo lớp học phần, cấp phát mã tham gia và gán đề thi theo từng lớp.'
            : 'Danh sách các lớp học phần bạn đã tham gia để làm bài kiểm tra và theo dõi đề thi.'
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
              + Tạo lớp học mới
            </button>
          ) : (
            <button
              onClick={() => {
                setModalError('');
                setShowJoinModal(true);
              }}
              className="btn-primary"
            >
              + Tham gia lớp học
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
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-md">
          {success}
        </div>
      )}

      {/* Class List */}
      {loading ? (
        <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
          Đang tải danh sách lớp học...
        </div>
      ) : classes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm shadow-sm">
          {isTeacher
            ? 'Bạn chưa tạo lớp học nào. Hãy nhấn "Tạo lớp học mới" để bắt đầu.'
            : 'Bạn chưa tham gia lớp học nào. Nhập mã lớp do giảng viên cung cấp để tham gia.'}
        </div>
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {classes.map((cls) => {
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
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold bg-white/20 backdrop-blur-md text-white border border-white/25 px-2.5 py-0.5 rounded-full">
                        {cls.code}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyCode(cls.code);
                        }}
                        className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2 py-0.5 rounded-md transition-colors"
                        title="Sao chép mã lớp"
                      >
                        {copiedCode === cls.code ? '✓ Đã chép' : 'Chép mã'}
                      </button>
                    </div>
                    <div className="relative z-10">
                      <h3 className="text-base font-extrabold text-white leading-snug line-clamp-2 group-hover:underline drop-shadow-sm">
                        {cls.name}
                      </h3>
                      {!isTeacher && cls.teacher_name && (
                        <p className="text-[11px] text-sky-100/90 font-medium truncate mt-0.5">
                          GV: {cls.teacher_name}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-4 pb-3">
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 min-h-[32px]">
                      {cls.description || 'Chưa có mô tả cho lớp học phần này.'}
                    </p>

                    <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 pt-3 mt-3 border-t border-slate-100 dark:border-[#182A46]">
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-[#0055B8] dark:text-[#56C8FF]">{cls.member_count}</span> sinh viên
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-bold text-[#0055B8] dark:text-[#56C8FF]">{cls.exam_count}</span> đề thi
                      </div>
                      <div className="text-slate-400 text-[11px] ml-auto">
                        {new Date(cls.created_at).toLocaleDateString('vi-VN')}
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
                    Vào lớp học &rarr;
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
                        }}
                        className="text-xs text-slate-600 dark:text-slate-300 hover:text-[#0055B8] dark:hover:text-[#56C8FF] font-semibold"
                      >
                        Sửa
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                      >
                        Xóa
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
                {isTeacher ? 'Tạo lớp học phần mới' : 'Tham gia lớp học bằng mã'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[220px] leading-relaxed">
                {isTeacher
                  ? 'Khởi tạo không gian lớp mới để quản lý sinh viên, giao đề thi và sổ điểm.'
                  : 'Nhập mã lớp do giảng viên cung cấp để đồng bộ đề thi và lịch thi ngay.'}
              </p>
            </div>
          </button>
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="lớp học" loading={loading} />
        </>
      )}

      {/* Teacher Create Class Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tạo lớp học mới</h2>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleCreateClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Tên lớp học *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Lập trình Go chuyên sâu - K18"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Mô tả lớp học
                </label>
                <textarea
                  rows={3}
                  placeholder="Mô tả nội dung học phần, ca học hoặc yêu cầu..."
                  value={newClassDesc}
                  onChange={(e) => setNewClassDesc(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {creating ? 'Đang tạo...' : 'Tạo lớp'}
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
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Chỉnh sửa lớp học</h2>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleEditClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Tên lớp học *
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
                  Mô tả lớp học
                </label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {updating ? 'Đang lưu...' : 'Lưu thay đổi'}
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
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tham gia lớp học</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nhập mã gồm 6 ký tự được giảng viên phụ trách cung cấp để ghi danh vào lớp.
            </p>
            {modalError && (
              <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                {modalError}
              </div>
            )}
            <form onSubmit={handleJoinClass} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Mã lớp học (6 ký tự) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="Ví dụ: K8M2P4"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="w-full text-center tracking-widest font-mono text-lg uppercase px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="btn-primary text-xs px-4 py-2"
                >
                  {joining ? 'Đang tham gia...' : 'Tham gia'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
