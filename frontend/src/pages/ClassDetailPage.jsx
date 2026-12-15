import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { classroomAPI, directoryAPI } from '../api/endpoints';
import { getServerNowMs } from '../api/axios';
import CreateExamModal from '../components/CreateExamModal';
import { CmcBannerPattern } from '../components/CmcBrand';
import { getClassBannerGradient } from '../utils/classTheme';

export default function ClassDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { locale, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const navigate = useNavigate();
  const isTeacher = user?.role === 'teacher';

  const translateRank = (rank) => {
    switch (rank) {
      case 'Xuất sắc':
        return tr('Xuất sắc', 'Excellent');
      case 'Giỏi':
        return tr('Giỏi', 'Very Good');
      case 'Khá':
        return tr('Khá', 'Good');
      case 'Trung bình':
        return tr('Trung bình', 'Average');
      case 'Yếu / Cảnh báo':
        return tr('Yếu / Cảnh báo', 'Weak / At Risk');
      case 'Chưa có điểm':
        return tr('Chưa có điểm', 'Not Graded');
      default:
        return rank || tr('Chưa có điểm', 'Not Graded');
    }
  };

  const [classData, setClassData] = useState(null);
  const [teacher, setTeacher] = useState(null);
  const [members, setMembers] = useState([]);
  const [exams, setExams] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [activeTab, setActiveTab] = useState('members'); // 'members' | 'exams' | 'gradebook'

  // Gradebook State
  const [gradebookState, setGradebookState] = useState({ classId: null, data: null, error: '' });
  const [gradebookLoading, setGradebookLoading] = useState(false);
  const gradebookData = gradebookState.classId === id ? gradebookState.data : null;
  const gradebookError = gradebookState.classId === id ? gradebookState.error : '';
  const [gradebookSearch, setGradebookSearch] = useState('');
  const [gradebookRankFilter, setGradebookRankFilter] = useState('all');

  // Teacher Add Member Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addTab, setAddTab] = useState('pick'); // 'pick' | 'manual'
  const [addMode, setAddMode] = useState('email'); // 'email' | 'student_code'
  const [addInputValue, setAddInputValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [directoryStudents, setDirectoryStudents] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [addingStudentId, setAddingStudentId] = useState(null);

  // Copy code feedback & Exam Create/Reuse modal
  const [copiedCode, setCopiedCode] = useState(false);
  const [showCreateExamModal, setShowCreateExamModal] = useState(false);
  const [cloningExam, setCloningExam] = useState(null);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  const fetchClassDetail = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const { data } = await classroomAPI.get(id);
      setNowMs(getServerNowMs());
      setClassData(data.class);
      setTeacher(data.teacher);
      setMembers(data.members || []);
      setExams(data.exams || []);
    } catch (err) {
      setError(err.response?.data?.error || trRef.current('Không thể tải chi tiết lớp học', 'Failed to load class details'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchClassDetail();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchClassDetail]);

  const fetchGradebook = useCallback(async () => {
    if (!isTeacher) return;
    try {
      setGradebookLoading(true);
      setGradebookState((prev) =>
        prev.classId === id ? { ...prev, error: '' } : { classId: id, data: null, error: '' }
      );
      const { data } = await classroomAPI.getGradebook(id);
      setGradebookState({ classId: id, data, error: '' });
    } catch (err) {
      setGradebookState({
        classId: id,
        data: null,
        error: err.response?.data?.error || trRef.current('Không thể tải sổ điểm lớp học', 'Failed to load class gradebook'),
      });
    } finally {
      setGradebookLoading(false);
    }
  }, [id, isTeacher]);

  useEffect(() => {
    if (activeTab === 'gradebook' && !gradebookData && !gradebookError) {
      let active = true;
      Promise.resolve().then(() => {
        if (active) {
          fetchGradebook();
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activeTab, gradebookData, gradebookError, fetchGradebook]);

  const handleExportGradebookCSV = () => {
    if (!gradebookData) return;
    const examsList = gradebookData.exams || [];
    const studentsList = gradebookData.students || [];
    const escapeCsvCell = (val) => {
      let str = String(val ?? '');
      // Neutralize CSV Formula Injection (OWASP): prefix leading =, +, -, @, tab, CR
      // (including after leading whitespace) with a single quote.
      if (/^[\t\r=+\-@]/.test(str) || /^\s+[=+\-@]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    let csvContent = '\uFEFF'; // UTF-8 BOM for Excel
    const headers = [
      tr('STT', 'No.'),
      tr('Mã SV', 'Student ID'),
      tr('Họ và tên', 'Full Name'),
      'Email',
      tr('Khoa / Bộ môn', 'Faculty / Department'),
    ];
    examsList.forEach((ex) => headers.push(escapeCsvCell(`${ex.title} (${ex.exam_code})`)));
    headers.push(tr('Điểm trung bình (Hệ 10)', 'Average Score (10-pt)'), tr('Xếp loại', 'Classification'));
    csvContent += headers.join(',') + '\r\n';

    studentsList.forEach((st, idx) => {
      const row = [
        idx + 1,
        escapeCsvCell(st.student_code || ''),
        escapeCsvCell(st.full_name),
        escapeCsvCell(st.email),
        escapeCsvCell(st.department || ''),
      ];
      examsList.forEach((ex) => {
        const scoreEntry = st.exam_scores?.[ex.id];
        if (scoreEntry && scoreEntry.status === 'completed' && scoreEntry.score !== null && scoreEntry.score !== undefined) {
          row.push(Number(scoreEntry.score).toFixed(2));
        } else if (scoreEntry && scoreEntry.status === 'in_progress') {
          row.push(tr('Đang thi', 'In Progress'));
        } else {
          row.push(tr('Chưa thi', 'Not Taken'));
        }
      });
      row.push(st.completed_count > 0 ? Number(st.average_score).toFixed(2) : '—');
      row.push(escapeCsvCell(translateRank(st.academic_rank)));
      csvContent += row.join(',') + '\r\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `${tr('so-diem', 'gradebook')}-${gradebookData.class_code || tr('lop', 'class')}-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = () => {
    if (!classData?.code) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(classData.code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const memberIdSet = useMemo(() => new Set(members.map((m) => m.student_id)), [members]);
  const memberEmailSet = useMemo(
    () => new Set(members.map((m) => String(m.email || '').toLowerCase())),
    [members]
  );

  useEffect(() => {
    if (!showAddModal || addTab !== 'pick' || !isTeacher) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setDirectoryLoading(true);
      try {
        const params = { role: 'student', page: 1, page_size: 20 };
        if (studentSearch.trim()) params.q = studentSearch.trim();
        const { data } = await directoryAPI.getDirectory(params);
        if (active) {
          setDirectoryStudents(data.users || []);
        }
      } catch {
        if (active) {
          setDirectoryStudents([]);
        }
      } finally {
        if (active) setDirectoryLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showAddModal, addTab, studentSearch, isTeacher]);

  const handleQuickAddStudent = async (student) => {
    if (addingStudentId) return;
    setAddingStudentId(student.id);
    setModalError('');
    setModalSuccess('');
    try {
      await classroomAPI.addMember(id, { email: student.email });
      setModalSuccess(tr(`Đã thêm ${student.full_name} vào lớp học.`, `Added ${student.full_name} to the class.`));
      fetchClassDetail();
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Không thể thêm sinh viên này vào lớp', 'Failed to add this student to the class'));
    } finally {
      setAddingStudentId(null);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    const val = addInputValue.trim();
    if (!val) {
      setModalError(tr('Vui lòng nhập thông tin tìm kiếm sinh viên', 'Please enter student email or student ID'));
      return;
    }

    try {
      setAdding(true);
      setModalError('');
      setError('');
      setSuccess('');
      const payload = {};
      if (addMode === 'email') payload.email = val;
      if (addMode === 'student_code') payload.student_code = val;

      const { data } = await classroomAPI.addMember(id, payload);
      setShowAddModal(false);
      setAddInputValue('');
      const addedName = data.member?.student?.full_name || data.member?.full_name || val;
      setSuccess(tr(`Đã thêm sinh viên ${addedName} vào lớp`, `Added student ${addedName} to the class`));
      fetchClassDetail();
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setModalError(
        err.response?.data?.error ||
          tr('Không tìm thấy sinh viên hoặc sinh viên đã trong lớp', 'Student not found or already enrolled in this class')
      );
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (
      !window.confirm(
        tr(
          `Xác nhận xóa sinh viên "${member.full_name}" khỏi lớp học này?`,
          `Remove student "${member.full_name}" from this class?`
        )
      )
    ) {
      return;
    }

    try {
      setError('');
      setSuccess('');
      await classroomAPI.removeMember(id, member.student_id);
      setSuccess(tr(`Đã xóa sinh viên ${member.full_name} khỏi lớp`, `Removed student ${member.full_name} from the class`));
      setMembers((prev) => prev.filter((m) => m.student_id !== member.student_id));
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể xóa sinh viên', 'Failed to remove student'));
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-slate-500 text-sm">
        {tr('Đang tải thông tin lớp học...', 'Loading class details...')}
      </div>
    );
  }

  if (error && !classData) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => navigate('/classes')}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
        >
          {tr('Quay lại danh sách lớp học', 'Back to Classes')}
        </button>
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-md">
          {error}
        </div>
      </div>
    );
  }

  const teacherInitial = (teacher?.full_name || 'G').charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      {/* Breadcrumb / Back button */}
      <div>
        <button
          onClick={() => navigate('/classes')}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline inline-flex items-center gap-1"
        >
          <span>&larr;</span> {tr('Quay lại danh sách lớp học', 'Back to Classes')}
        </button>
      </div>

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

      {/* CMC Classroom Animated Hero Cover Banner */}
      <div
        className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${getClassBannerGradient(classData?.code || classData?.id)} animate-cmc-gradient text-white p-6 shadow-xl shadow-[#0055B8]/20 border border-white/15 space-y-4 animate-fade-in`}
      >
        <CmcBannerPattern showWatermark animated />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-white/15 pb-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-xs font-bold bg-white/20 backdrop-blur-md text-white border border-white/25 px-2.5 py-0.5 rounded-full">
                {classData?.code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2.5 py-0.5 rounded-md transition-colors"
                title={tr('Sao chép mã lớp', 'Copy class code')}
              >
                {copiedCode ? tr('✓ Đã chép mã lớp', '✓ Class code copied') : tr('Sao chép mã lớp', 'Copy class code')}
              </button>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-2.5">
              {classData?.name}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/90 mt-1.5 max-w-2xl leading-relaxed">
              {classData?.description || tr('Chưa có mô tả cho lớp học phần này.', 'No description provided for this course class.')}
            </p>
          </div>

          {/* Glass Teacher Info Card */}
          {teacher && (
            <div className="bg-white/15 backdrop-blur-md p-3.5 rounded-xl border border-white/20 flex items-center gap-3 min-w-[240px]">
              {teacher.avatar_url ? (
                <img
                  src={teacher.avatar_url}
                  alt={teacher.full_name}
                  className="w-10 h-10 rounded-full object-cover border border-white/40"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-white/25 border border-white/30 text-white flex items-center justify-center font-bold text-sm">
                  {teacherInitial}
                </div>
              )}
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider text-sky-200">
                  {tr('Giảng viên phụ trách', 'Course Lecturer')}
                </span>
                <h4 className="text-xs font-bold text-white truncate">{teacher.full_name}</h4>
                <p className="text-[11px] text-sky-100/80 truncate">{teacher.email}</p>
              </div>
            </div>
          )}
        </div>

        {/* Glass Stats Strip */}
        <div className="relative z-10 flex items-center gap-6 text-xs text-sky-100/90 flex-wrap">
          <div>
            {tr('Sinh viên:', 'Students:')} <span className="font-extrabold text-white">{members.length}</span>
          </div>
          <div>
            {tr('Đề thi phân bổ:', 'Assigned Exams:')} <span className="font-extrabold text-white">{exams.length}</span>
          </div>
          <div className="text-sky-200/80">
            {tr('Ngày thành lập:', 'Created:')} {new Date(classData?.created_at).toLocaleDateString(locale)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('members')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'members'
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tr('Danh sách thành viên', 'Members')} ({members.length})
          </button>
          <button
            onClick={() => setActiveTab('exams')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'exams'
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tr('Đề thi lớp học', 'Class Exams')} ({exams.length})
          </button>
          {isTeacher && (
            <button
              onClick={() => setActiveTab('gradebook')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'gradebook'
                  ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tr('Sổ điểm tổng hợp', 'Gradebook')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isTeacher && activeTab === 'gradebook' && gradebookData && (
            <button
              type="button"
              onClick={handleExportGradebookCSV}
              className="btn-secondary text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {tr('Xuất Excel (CSV)', 'Export CSV')}
            </button>
          )}
          {isTeacher && activeTab === 'members' && (
            <button
              onClick={() => {
                setModalError('');
                setModalSuccess('');
                setAddTab('pick');
                setShowAddModal(true);
              }}
              className="btn-primary btn-sm"
            >
              {tr('+ Thêm sinh viên', '+ Add Student')}
            </button>
          )}
          {isTeacher && activeTab === 'exams' && (
            <button
              type="button"
              onClick={() => setShowCreateExamModal(true)}
              className="btn-primary btn-sm"
            >
              {tr('+ Tạo đề cho lớp này', '+ Create Exam for Class')}
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Members */}
      {activeTab === 'members' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          {members.length === 0 ? (
            <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              {tr('Lớp học hiện chưa có sinh viên nào ghi danh.', 'No students have enrolled in this class yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Sinh viên', 'Student')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Mã sinh viên', 'Student ID')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Khoa / Bộ môn', 'Faculty / Department')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Ngày tham gia', 'Joined')}</th>
                    {isTeacher && <th className="px-4 py-3 font-semibold text-right">{tr('Thao tác', 'Actions')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {members.map((m) => {
                    const initial = (m.full_name || 'S').charAt(0).toUpperCase();
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {m.avatar_url ? (
                              <img
                                src={m.avatar_url}
                                alt={m.full_name}
                                className="w-8 h-8 rounded-full object-cover border border-slate-200"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                                {initial}
                              </div>
                            )}
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{m.full_name}</div>
                              <div className="text-xs text-slate-500">{m.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {m.student_code || tr('Chưa cập nhật', 'Not updated')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {m.department || tr('Chưa cập nhật', 'Not updated')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(m.joined_at).toLocaleDateString(locale)}
                        </td>
                        {isTeacher && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m)}
                              className="text-xs text-red-600 hover:text-red-800 font-medium hover:underline"
                            >
                              {tr('Xóa khỏi lớp', 'Remove')}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Exams */}
      {activeTab === 'exams' && (
        <div className="space-y-4">
          {exams.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3 shadow-sm">
              <p className="text-slate-600 dark:text-slate-300 text-sm font-medium">
                {tr('Chưa có đề thi nào được gán cho lớp học này.', 'No exams have been assigned to this class yet.')}
              </p>
              {isTeacher && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowCreateExamModal(true)}
                    className="btn-primary btn-sm"
                  >
                    {tr('+ Tạo đề thi cho lớp này', '+ Create Exam for This Class')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {exams.map((exam) => {
                const startMs = exam.start_time ? new Date(exam.start_time).getTime() : NaN;
                const endMs = exam.end_time ? new Date(exam.end_time).getTime() : NaN;
                const isExpired = exam.status === 'published' && !Number.isNaN(endMs) && nowMs > endMs;
                const isUpcoming = exam.status === 'published' && !Number.isNaN(startMs) && nowMs < startMs;
                return (
                <div
                  key={exam.id}
                  className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {exam.title}
                      </h3>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap ${
                          exam.status !== 'published'
                            ? 'bg-slate-100 text-slate-600 border border-slate-200'
                            : isExpired
                              ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                              : isUpcoming
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        }`}
                      >
                        {exam.status !== 'published'
                          ? tr('Bản nháp', 'Draft')
                          : isExpired
                            ? tr('Đã kết thúc', 'Ended')
                            : isUpcoming
                              ? tr('Chưa mở', 'Upcoming')
                              : tr('Đang mở', 'Open')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 mb-3">
                      {exam.description || tr('Không có mô tả cho đề thi này.', 'No description provided for this exam.')}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-slate-600 flex-wrap">
                      <div>
                        {tr('Thời gian:', 'Duration:')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {exam.duration} {tr('phút', 'min')}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded">
                        {tr('Mã:', 'Code:')} {exam.exam_code}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                    {isTeacher ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setCloningExam(exam)}
                          className="btn-secondary text-xs font-semibold px-3 py-1.5 text-indigo-700 dark:text-indigo-300"
                        >
                          {tr('Dùng lại đề', 'Reuse Exam')}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/teacher/exams/${exam.id}?tab=${exam.status === 'draft' ? 'questions' : 'scores'}`)}
                          className="btn-primary text-xs font-semibold px-3 py-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                        >
                          {exam.status === 'draft' ? tr('Tiếp tục soạn', 'Continue Editing') : tr('Xem chi tiết đề', 'View Exam Details')}
                        </button>
                      </>
                    ) : isExpired ? (
                      <button
                        type="button"
                        onClick={() => navigate('/student')}
                        className="btn-secondary text-xs font-semibold px-3 py-1.5"
                      >
                        {tr('Xem kết quả / Cổng thi', 'View Results / Exam Portal')}
                      </button>
                    ) : isUpcoming ? (
                      <span className="text-xs text-slate-500 font-medium py-1">{tr('Chưa đến giờ mở đề', 'Not open yet')}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate('/student')}
                        className="btn-primary text-xs font-semibold px-3 py-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                      >
                        {tr('Đi đến cổng thi', 'Go to Exam Portal')}
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Gradebook */}
      {isTeacher && activeTab === 'gradebook' && (
        <div className="space-y-5">
          {gradebookLoading ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              {tr('Đang tải sổ điểm lớp học...', 'Loading class gradebook...')}
            </div>
          ) : gradebookError ? (
            <div className="p-4 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-sm rounded-lg">
              {gradebookError}
            </div>
          ) : !gradebookData || (gradebookData.students?.length === 0 && gradebookData.exams?.length === 0) ? (
            <div className="bg-white dark:bg-slate-900 p-12 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm">
              {tr(
                'Lớp học hiện chưa có đủ dữ liệu (Cần có ít nhất 1 sinh viên và 1 đề thi).',
                'Not enough data yet (requires at least 1 student and 1 exam).'
              )}
            </div>
          ) : (
            <>
              {/* Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Điểm trung bình lớp', 'Class Average')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 font-mono">
                      {gradebookData.summary?.class_average !== undefined
                        ? Number(gradebookData.summary.class_average).toFixed(2)
                        : '0.00'}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">/ 10.0</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Thang điểm hệ 10', '10-point scale')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Biên độ điểm số', 'Score Range')}
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2 flex-wrap">
                    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                        {Number(gradebookData.summary?.highest_average || 0).toFixed(2)}
                      </span>
                      <span className="text-[11px] text-slate-400">{tr('cao nhất', 'highest')}</span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                      {tr('Thấp:', 'Low:')} {Number(gradebookData.summary?.lowest_average || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Chênh lệch:', 'Spread:')}{' '}
                    {(Number(gradebookData.summary?.highest_average || 0) - Number(gradebookData.summary?.lowest_average || 0)).toFixed(2)}{' '}
                    {tr('điểm', 'pts')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Cảnh báo học vụ', 'Academic Warning')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-2xl font-extrabold font-mono ${
                      gradebookData.summary?.at_risk_count > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'
                    }`}>
                      {gradebookData.summary?.at_risk_count || 0}
                    </span>
                    <span className="text-xs text-slate-400">
                      {tr('sinh viên', (gradebookData.summary?.at_risk_count || 0) === 1 ? 'student' : 'students')}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {tr('Điểm TB < 4.0 (nguy cơ thi lại)', 'Avg < 4.0 (at risk of failing)')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Quy mô khảo thí', 'Assessment Scope')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                      {gradebookData.summary?.total_students || 0}
                    </span>
                    <span className="text-xs text-slate-400">
                      {tr('SV', 'students')} / {gradebookData.summary?.total_exams || 0}{' '}
                      {tr('đề thi', (gradebookData.summary?.total_exams || 0) === 1 ? 'exam' : 'exams')}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Tổng lượt tham gia lớp', 'Total class enrollment')}
                  </div>
                </div>
              </div>

              {/* Toolbar */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      placeholder={tr('Tìm theo tên, email hoặc mã số sinh viên...', 'Search by name, email, or student ID...')}
                      value={gradebookSearch}
                      onChange={(e) => setGradebookSearch(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <select
                    value={gradebookRankFilter}
                    onChange={(e) => setGradebookRankFilter(e.target.value)}
                    className="input sm:w-52 text-xs py-2"
                  >
                    <option value="all">{tr('Tất cả xếp loại', 'All Classifications')}</option>
                    <option value="Xuất sắc">{tr('Xuất sắc (>= 8.5)', 'Excellent (>= 8.5)')}</option>
                    <option value="Giỏi">{tr('Giỏi (7.0 - 8.4)', 'Very Good (7.0 - 8.4)')}</option>
                    <option value="Khá">{tr('Khá (5.5 - 6.9)', 'Good (5.5 - 6.9)')}</option>
                    <option value="Trung bình">{tr('Trung bình (4.0 - 5.4)', 'Average (4.0 - 5.4)')}</option>
                    <option value="Yếu / Cảnh báo">{tr('Yếu / Cảnh báo (< 4.0)', 'Weak / At Risk (< 4.0)')}</option>
                    <option value="Chưa có điểm">{tr('Chưa có điểm', 'Not Graded')}</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleExportGradebookCSV}
                  className="btn-secondary text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg flex items-center justify-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  {tr('Tải bảng điểm CSV (Excel)', 'Download Gradebook CSV')}
                </button>
              </div>

              {/* Gradebook Matrix Table */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center w-10">{tr('STT', '#')}</th>
                        <th className="px-3 py-3 whitespace-nowrap min-w-[170px]">{tr('Sinh viên', 'Student')}</th>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center">{tr('Mã SV', 'Student ID')}</th>
                        <th className="px-2.5 py-3 whitespace-nowrap">{tr('Khoa', 'Faculty')}</th>
                        {(gradebookData.exams || []).map((ex) => (
                          <th key={ex.id} className="px-2.5 py-3 whitespace-nowrap text-center min-w-[100px]">
                            <div className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[115px] mx-auto" title={ex.title}>
                              {ex.title}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {ex.exam_code}{ex.max_points > 0 ? ` (${ex.max_points}${tr('đ', ' pts')})` : ''}
                            </div>
                          </th>
                        ))}
                        <th className="px-2.5 py-3 whitespace-nowrap text-center bg-blue-50/60 dark:bg-blue-950/30 text-blue-900 dark:text-blue-300 font-bold">
                          {tr('Điểm TB', 'Avg Score')}
                        </th>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center">
                          {tr('Xếp loại', 'Classification')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(() => {
                        const filtered = (gradebookData.students || []).filter((st) => {
                          const q = gradebookSearch.trim().toLowerCase();
                          const matchSearch =
                            !q ||
                            st.full_name?.toLowerCase().includes(q) ||
                            st.email?.toLowerCase().includes(q) ||
                            st.student_code?.toLowerCase().includes(q);
                          const matchRank =
                            gradebookRankFilter === 'all' || st.academic_rank === gradebookRankFilter;
                          return matchSearch && matchRank;
                        });

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td
                                colSpan={6 + (gradebookData.exams?.length || 0)}
                                className="py-12 text-center text-slate-500 dark:text-slate-400"
                              >
                                {tr('Không tìm thấy sinh viên nào khớp với điều kiện lọc.', 'No students match your current filter.')}
                              </td>
                            </tr>
                          );
                        }

                        return filtered.map((st, idx) => {
                          const initial = (st.full_name || 'S').charAt(0).toUpperCase();

                          let rankBadgeClass = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
                          if (st.academic_rank === 'Xuất sắc') rankBadgeClass = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800';
                          else if (st.academic_rank === 'Giỏi') rankBadgeClass = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800';
                          else if (st.academic_rank === 'Khá') rankBadgeClass = 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-300 dark:border-sky-800';
                          else if (st.academic_rank === 'Trung bình') rankBadgeClass = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800';
                          else if (st.academic_rank === 'Yếu / Cảnh báo') rankBadgeClass = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800';

                          return (
                            <tr key={st.student_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-3 py-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  {st.avatar_url ? (
                                    <img
                                      src={st.avatar_url}
                                      alt={st.full_name}
                                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-bold text-[10px]">
                                      {initial}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{st.full_name}</div>
                                    <div className="text-[11px] text-slate-400 truncate font-mono">{st.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-center font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {st.student_code || '—'}
                              </td>
                              <td className="px-3 py-3 text-slate-600 dark:text-slate-400 truncate max-w-[150px]">
                                {st.department || '—'}
                              </td>

                              {/* Exam Columns */}
                              {(gradebookData.exams || []).map((ex) => {
                                const scoreEntry = st.exam_scores?.[ex.id];
                                if (scoreEntry && scoreEntry.status === 'in_progress') {
                                  return (
                                    <td key={ex.id} className="px-4 py-3 text-center whitespace-nowrap">
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                                        {tr('Đang thi', 'In Progress')}
                                      </span>
                                    </td>
                                  );
                                }
                                if (scoreEntry && scoreEntry.status === 'completed' && scoreEntry.score !== null && scoreEntry.score !== undefined) {
                                  const sNum = Number(scoreEntry.score);
                                  const scaledNum = scoreEntry.scaled_score !== undefined && scoreEntry.scaled_score !== null ? Number(scoreEntry.scaled_score) : sNum;
                                  const isFail = scaledNum < 4.0;
                                  return (
                                    <td key={ex.id} className="px-4 py-3 text-center whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/teacher/exams/${ex.id}/results`)}
                                        className={`font-mono font-bold hover:underline ${
                                          isFail ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                                        }`}
                                        title={tr(
                                          `Xem bảng điểm chi tiết (Vi phạm: ${scoreEntry.violation_count})`,
                                          `View detailed results (Violations: ${scoreEntry.violation_count})`
                                        )}
                                      >
                                        {sNum.toFixed(2)}
                                      </button>
                                      {scoreEntry.violation_count > 0 && (
                                        <span
                                          className="ml-1 text-[10px] text-rose-500 font-bold"
                                          title={tr(
                                            `${scoreEntry.violation_count} lần vi phạm quy chế`,
                                            `${scoreEntry.violation_count} integrity violation(s)`
                                          )}
                                        >
                                          (!{scoreEntry.violation_count})
                                        </span>
                                      )}
                                    </td>
                                  );
                                }
                                return (
                                  <td key={ex.id} className="px-4 py-3 text-center text-slate-400 whitespace-nowrap">
                                    —
                                  </td>
                                );
                              })}

                              {/* Average Column */}
                              <td className="px-3 py-3 text-center font-mono font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/20 whitespace-nowrap">
                                {st.completed_count > 0 ? Number(st.average_score).toFixed(2) : '—'}
                              </td>

                              {/* Academic Rank Column */}
                              <td className="px-3 py-3 text-center whitespace-nowrap">
                                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${rankBadgeClass}`}>
                                  {translateRank(st.academic_rank)}
                                </span>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Teacher Add Member Modal (Searchable Picker + Manual Fallback) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Thêm sinh viên vào lớp', 'Add Student to Class')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Tìm nhanh theo tên/email để bấm thêm ngay, hoặc nhập mã SV thủ công.',
                    'Search quickly by name/email to add right away, or enter email/student ID manually.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setModalError('');
                  setModalSuccess('');
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none p-1"
              >
                &times;
              </button>
            </div>

            <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-4">
              <button
                type="button"
                onClick={() => {
                  setAddTab('pick');
                  setModalError('');
                }}
                className={`text-xs font-semibold pb-2.5 border-b-2 transition-colors ${
                  addTab === 'pick'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tr('Chọn từ danh sách sinh viên', 'Pick from Student Directory')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddTab('manual');
                  setModalError('');
                  setModalSuccess('');
                }}
                className={`text-xs font-semibold pb-2.5 border-b-2 transition-colors ${
                  addTab === 'manual'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tr('Nhập Email / Mã SV thủ công', 'Enter Email / Student ID')}
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {modalError && (
                <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                  {modalError}
                </div>
              )}
              {modalSuccess && (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs rounded">
                  {modalSuccess}
                </div>
              )}

              {addTab === 'pick' ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder={tr('Gõ họ tên, email hoặc mã sinh viên để tìm...', 'Type name, email, or student ID to search...')}
                    className="input text-sm"
                  />

                  {directoryLoading ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      {tr('Đang tìm sinh viên...', 'Searching students...')}
                    </div>
                  ) : directoryStudents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-700">
                      {tr('Không tìm thấy sinh viên phù hợp.', 'No matching students found.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-72 overflow-y-auto">
                      {directoryStudents.map((st) => {
                        const alreadyInClass =
                          memberIdSet.has(st.id) ||
                          memberEmailSet.has(String(st.email || '').toLowerCase());
                        const isAddingThis = addingStudentId === st.id;
                        return (
                          <div
                            key={st.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {st.full_name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-2">
                                <span>{st.email}</span>
                                {st.student_code && (
                                  <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 rounded">
                                    {st.student_code}
                                  </span>
                                )}
                              </div>
                            </div>
                            {alreadyInClass ? (
                              <span className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 flex-shrink-0">
                                {tr('✓ Đã trong lớp', '✓ Enrolled')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(addingStudentId)}
                                onClick={() => handleQuickAddStudent(st)}
                                className="btn-primary btn-sm flex-shrink-0"
                              >
                                {isAddingThis ? tr('Đang thêm...', 'Adding...') : tr('+ Thêm', '+ Add')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        setModalError('');
                        setModalSuccess('');
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Xong', 'Done')}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAddMember} className="space-y-4">
                  <div className="flex gap-4 border-b border-slate-200 dark:border-slate-800 pb-2">
                    <button
                      type="button"
                      onClick={() => setAddMode('email')}
                      className={`text-xs font-semibold pb-1 border-b-2 ${
                        addMode === 'email' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tr('Theo địa chỉ Email', 'By Email Address')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('student_code')}
                      className={`text-xs font-semibold pb-1 border-b-2 ${
                        addMode === 'student_code' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tr('Theo Mã sinh viên', 'By Student ID')}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                      {addMode === 'email' ? tr('Email sinh viên *', 'Student Email *') : tr('Mã sinh viên *', 'Student ID *')}
                    </label>
                    <input
                      type={addMode === 'email' ? 'email' : 'text'}
                      required
                      placeholder={addMode === 'email' ? 'student@test.com' : 'SV2026...'}
                      value={addInputValue}
                      onChange={(e) => setAddInputValue(e.target.value)}
                      className="input text-sm"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        setModalError('');
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={adding}
                      className="btn-primary btn-sm"
                    >
                      {adding ? tr('Đang thêm...', 'Adding...') : tr('Thêm sinh viên', 'Add Student')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Reuse Exam directly for this class */}
      {(showCreateExamModal || cloningExam) && (
        <CreateExamModal
          initialClassroomId={classData?.id}
          initialSourceExam={cloningExam}
          onClose={() => {
            setShowCreateExamModal(false);
            setCloningExam(null);
          }}
          onCreated={(created) => {
            setShowCreateExamModal(false);
            setCloningExam(null);
            navigate(`/teacher/exams/${created.id}?tab=questions`);
          }}
        />
      )}
    </div>
  );
}
