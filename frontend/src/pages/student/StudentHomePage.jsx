import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { studentAPI, scheduleAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import { CmcHeroBanner, CmcBannerCarousel, CmcQuickPortalStrip } from '../../components/CmcBrand';
import { getTimeGreeting, CMC_SHOWCASE_SLIDES } from '../../utils/classTheme';

const STATUS_LABELS = {
  not_attempted: { label: 'Chưa thi', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  open: { label: 'Đang mở', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' },
  in_progress: { label: 'Đang làm dở', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' },
  submitted: { label: 'Đã nộp bài', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800' },
  not_started_yet: { label: 'Chưa bắt đầu', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800' },
  expired: { label: 'Đã kết thúc', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
  time_up: { label: 'Hết giờ', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
};

function resolveLiveExamStatus(examObj, fallbackStatus, nowMs) {
  // Never downgrade a server-confirmed expired exam back to open.
  if (fallbackStatus === 'expired') return 'expired';
  const startMs = examObj?.start_time ? new Date(examObj.start_time).getTime() : NaN;
  const endMs = examObj?.end_time ? new Date(examObj.end_time).getTime() : NaN;
  if (!Number.isNaN(startMs) && nowMs < startMs) return 'not_started_yet';
  if (!Number.isNaN(endMs) && nowMs > endMs) return 'expired';
  if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) return 'open';
  return fallbackStatus || 'open';
}

function resolveEffectiveAttemptStatus(rawAttemptStatus, attemptObj, examObj, liveExamStatus, nowMs) {
  if (rawAttemptStatus === 'submitted' || attemptObj?.status === 'completed') {
    return 'submitted';
  }
  if (rawAttemptStatus === 'time_up') {
    return 'time_up';
  }
  if (rawAttemptStatus === 'in_progress') {
    if (liveExamStatus === 'expired') return 'time_up';
    if (attemptObj?.started_at && examObj?.duration) {
      const deadlineMs = new Date(attemptObj.started_at).getTime() + Number(examObj.duration) * 60 * 1000;
      if (!Number.isNaN(deadlineMs) && nowMs >= deadlineMs) return 'time_up';
    }
    return 'in_progress';
  }
  return 'not_attempted';
}

export default function StudentHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [quickMode, setQuickMode] = useState('exam'); // 'exam' | 'class'
  const [code, setCode] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const [classCode, setClassCode] = useState('');
  const [joinClassLoading, setJoinClassLoading] = useState(false);
  const [joinClassError, setJoinClassError] = useState('');
  const [joinClassSuccess, setJoinClassSuccess] = useState(null);

  const [availableExams, setAvailableExams] = useState([]);
  const [examPage, setExamPage] = useState(1);
  const [examPagination, setExamPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [availableLoading, setAvailableLoading] = useState(true);
  const [availableError, setAvailableError] = useState('');

  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [attempts, setAttempts] = useState([]);
  const [attemptsLoading, setAttemptsLoading] = useState(true);

  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [classes, setClasses] = useState([]);

  const [startingExam, setStartingExam] = useState(null);
  const [startingLoading, setStartingLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [nowMs, setNowMs] = useState(() => getServerNowMs());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(getServerNowMs());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchAvailable = useCallback(async (targetPage = examPage) => {
    setAvailableLoading(true);
    setAvailableError('');
    try {
      const { data } = await studentAPI.getAvailableExams({ page: targetPage, page_size: 20 });
      setNowMs(getServerNowMs());
      setAvailableExams(data.exams || []);
      setExamPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.exams || []).length, total_pages: 1 });
    } catch (err) {
      setAvailableError(err.response?.data?.error || 'Không thể tải danh sách bài thi đang mở.');
    } finally {
      setAvailableLoading(false);
    }
  }, [examPage]);

  const fetchSidebarWidgets = useCallback(async () => {
    setAttemptsLoading(true);
    try {
      const allAttempts = await fetchAllPages(studentAPI.listAttempts, 'attempts');
      setAttempts(allAttempts);
    } catch {
      setAttempts([]);
    } finally {
      setAttemptsLoading(false);
    }

    try {
      const { data } = await scheduleAPI.getSchedule();
      const ongoing = Array.isArray(data.ongoing) ? data.ongoing : [];
      const upcoming = Array.isArray(data.upcoming) ? data.upcoming : [];
      const items = [...ongoing, ...upcoming];
      setUpcomingEvents(items.slice(0, 3));
    } catch {
      setUpcomingEvents([]);
    }

    try {
      const { data } = await classroomAPI.list({ page: 1, page_size: 5 });
      const list = data.classrooms || data.classes || [];
      setClasses(Array.isArray(list) ? list.slice(0, 3) : []);
    } catch {
      setClasses([]);
    }
  }, []);

  const fetchDashboardData = useCallback(() => {
    fetchAvailable(examPage);
    fetchSidebarWidgets();
  }, [fetchAvailable, fetchSidebarWidgets, examPage]);

  useEffect(() => {
    fetchAvailable(examPage);
  }, [fetchAvailable, examPage]);

  useEffect(() => {
    fetchSidebarWidgets();
  }, [fetchSidebarWidgets]);

  const handleLookup = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setLookupLoading(true);
    setLookupError('');
    setLookupResult(null);
    try {
      const { data } = await studentAPI.lookupExam(code.trim().toUpperCase());
      setNowMs(getServerNowMs());
      setLookupResult(data);
    } catch (err) {
      setLookupError(err.response?.data?.error || 'Không tìm thấy đề thi với mã đã nhập');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleJoinClass = async (e) => {
    e.preventDefault();
    const cleaned = classCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoinClassLoading(true);
    setJoinClassError('');
    setJoinClassSuccess(null);
    try {
      const { data } = await classroomAPI.join(cleaned);
      setClassCode('');
      setJoinClassSuccess(data.class || { name: cleaned });
      fetchDashboardData();
    } catch (err) {
      setJoinClassError(err.response?.data?.error || 'Không tìm thấy lớp học với mã này. Kiểm tra lại mã lớp hoặc thử tab "Vào thi bằng Mã đề".');
    } finally {
      setJoinClassLoading(false);
    }
  };

  const handleStartExam = async (examId, confirmed = true) => {
    setStartingLoading(true);
    try {
      const { data } = await studentAPI.startExam(examId, { confirmed });
      if (data.auto_submitted || data.attempt?.status === 'completed') {
        navigate(`/student/attempts/${data.attempt.id}/result`, { replace: true });
        return;
      }
      navigate(`/student/exam/${examId}/take`);
    } catch (err) {
      const payload = err.response?.data;
      if (payload?.attempt?.id && payload?.attempt?.status === 'completed') {
        navigate(`/student/attempts/${payload.attempt.id}/result`, { replace: true });
        return;
      }
      setNowMs(getServerNowMs());
      fetchAvailable(examPage);
      setActionError(payload?.error || 'Không thể bắt đầu bài thi');
      setTimeout(() => setActionError(''), 6000);
    } finally {
      setStartingLoading(false);
      setStartingExam(null);
    }
  };

  const attemptsByExamId = useMemo(() => {
    const map = new Map();
    attempts.forEach((a) => {
      if (a?.exam_id) {
        map.set(a.exam_id, a);
      }
    });
    return map;
  }, [attempts]);

  // Annotated & priority-sorted exam list + live counts per tab
  const enrichedExams = useMemo(() => {
    const priorityOrder = (liveExamStatus, effectiveAttemptStatus) => {
      if (effectiveAttemptStatus === 'in_progress') return 0;
      if (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'open') return 1;
      if (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'not_started_yet') return 2;
      if (effectiveAttemptStatus === 'submitted' || effectiveAttemptStatus === 'time_up') return 3;
      return 4;
    };

    return availableExams
      .map((ex) => {
        const liveExamStatus = resolveLiveExamStatus(ex, ex.exam_status, nowMs);
        const matchedAttempt = attemptsByExamId.get(ex.id);
        const effectiveAttemptStatus = resolveEffectiveAttemptStatus(
          ex.attempt_status,
          ex.attempt || matchedAttempt,
          ex,
          liveExamStatus,
          nowMs
        );
        return {
          ex,
          liveExamStatus,
          matchedAttempt,
          effectiveAttemptStatus,
          priority: priorityOrder(liveExamStatus, effectiveAttemptStatus),
        };
      })
      .sort((a, b) => a.priority - b.priority);
  }, [availableExams, nowMs, attemptsByExamId]);

  const tabCounts = useMemo(() => {
    const counts = { all: enrichedExams.length, actionable: 0, upcoming: 0, submitted: 0, expired: 0 };
    enrichedExams.forEach(({ liveExamStatus, effectiveAttemptStatus }) => {
      if (effectiveAttemptStatus === 'in_progress' || (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'open')) {
        counts.actionable += 1;
      } else if (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'not_started_yet') {
        counts.upcoming += 1;
      } else if (effectiveAttemptStatus === 'submitted' || effectiveAttemptStatus === 'time_up') {
        counts.submitted += 1;
      } else if (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'expired') {
        counts.expired += 1;
      }
    });
    return counts;
  }, [enrichedExams]);

  // Filtered exams
  const filteredExams = useMemo(() => {
    return enrichedExams
      .filter(({ ex, liveExamStatus, effectiveAttemptStatus }) => {
        // Tab filter
        if (activeTab === 'actionable') {
          const isActionable =
            effectiveAttemptStatus === 'in_progress' ||
            (effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'open');
          if (!isActionable) return false;
        }
        if (activeTab === 'upcoming' && !(effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'not_started_yet')) return false;
        if (activeTab === 'submitted' && effectiveAttemptStatus !== 'submitted' && effectiveAttemptStatus !== 'time_up') return false;
        if (activeTab === 'expired' && !(effectiveAttemptStatus === 'not_attempted' && liveExamStatus === 'expired')) return false;

        // Text search
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchTitle = ex.title?.toLowerCase().includes(q);
          const matchCode = ex.exam_code?.toLowerCase().includes(q);
          return matchTitle || matchCode;
        }
        return true;
      })
      .map((item) => item.ex);
  }, [enrichedExams, activeTab, searchQuery]);

  // Calculations for stats widget (normalized to 10-point scale)
  const stats = useMemo(() => {
    const completed = attempts.filter((a) => a.status === 'completed');
    const totalCompleted = completed.length;
    const toTen = (a) => {
      const raw = Number(a.score) || 0;
      const maxPts = Number(a.total_points) || 0;
      return maxPts > 0 ? (raw / maxPts) * 10 : raw;
    };
    const avgScore = totalCompleted > 0
      ? (completed.reduce((acc, cur) => acc + toTen(cur), 0) / totalCompleted).toFixed(1)
      : '—';
    const passed = completed.filter((a) => toTen(a) >= 5).length;
    const passRate = totalCompleted > 0 ? Math.round((passed / totalCompleted) * 100) : 0;

    return { totalCompleted, avgScore, passRate };
  }, [attempts]);

  return (
    <div className="space-y-6">
      {/* CMC / CUni Student Hero Banner */}
      <CmcHeroBanner
        eyebrow="MÃ TRƯỜNG: CMC · CỔNG SINH VIÊN"
        title={`${getTimeGreeting()},`}
        highlightText={user?.full_name || 'Sinh viên'}
        subtitle={
          !availableLoading && tabCounts.actionable > 0
            ? `Bạn hiện có ${tabCounts.actionable} bài thi cần làm ngay. Chọn bài thi bên dưới hoặc nhập mã phòng thi để bắt đầu.`
            : 'Theo dõi các ca thi đang mở, tham gia lớp học phần bằng mã lớp và xem lại kết quả chấm điểm tức thì.'
        }
        variant="student"
        backgroundImage="/brand/cmc-student-hero.jpg"
        floatingBadge="CMC University · CUni 2026"
        quickLinks={[
          { label: 'Lịch thi tuần này', onClick: () => navigate('/schedule') },
          { label: 'Lớp học phần', onClick: () => navigate('/classes') },
          { label: 'Bảng điểm & GPA', onClick: () => navigate('/student/grades') },
          { label: 'Lịch sử làm bài', onClick: () => navigate('/student/history') },
          { label: 'Danh bạ & Liên hệ', onClick: () => navigate('/directory') },
          { label: 'Cổng Đào tạo IU ↗', href: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien' },
        ]}
        actions={
          <>
            {!availableLoading && tabCounts.actionable > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('actionable')}
                className="cmc-btn-white inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-md shadow-[#00204A]/25 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Xem {tabCounts.actionable} bài cần làm ngay</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setQuickMode('class')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white font-semibold text-xs sm:text-sm transition-all"
            >
              <span>Tham gia Lớp học</span>
            </button>
          </>
        }
        stats={[
          {
            label: 'Cần làm',
            value: tabCounts.actionable,
            sub: 'Đang mở / làm dở',
            onClick: () => setActiveTab('actionable'),
          },
          {
            label: 'Điểm TB',
            value: stats.avgScore,
            sub: `Đạt ${stats.passRate}%`,
            onClick: () => navigate('/student/grades'),
          },
          {
            label: 'Đã nộp',
            value: stats.totalCompleted,
            sub: `${classes.length} lớp học phần`,
            onClick: () => navigate('/student/history'),
          },
        ]}
      />

      {/* cmcu.edu.vn-inspired 4-Tile Quick Portal Strip */}
      <CmcQuickPortalStrip
        heading="Sẵn sàng cho kỳ thi tại Trường Đại học CMC"
        items={[
          {
            title: 'Lịch thi trực tuyến',
            desc: 'Xem đếm ngược thời gian mở đề của các ca thi sắp tới.',
            accent: 'from-[#0055B8] to-[#009FE3]',
            onClick: () => navigate('/schedule'),
            icon: (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
              </svg>
            ),
          },
          {
            title: 'Lớp học phần',
            desc: 'Vào lớp đã ghi danh hoặc nhập mã lớp mới của giảng viên.',
            accent: 'from-[#0284C7] to-[#06B6D4]',
            onClick: () => navigate('/classes'),
            icon: (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342" />
              </svg>
            ),
          },
          {
            title: 'Bảng điểm & GPA',
            desc: 'Theo dõi CPA thang 4, xếp loại học lực và giả lập điểm.',
            accent: 'from-[#059669] to-[#10B981]',
            onClick: () => navigate('/student/grades'),
            icon: (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
              </svg>
            ),
          },
          {
            title: 'Lịch sử & Phúc khảo',
            desc: 'Xem lại chi tiết từng câu hỏi và gửi đơn phúc khảo trực tuyến.',
            accent: 'from-[#EA580C] to-[#F97316]',
            onClick: () => navigate('/student/history'),
            icon: (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ),
          },
        ]}
      />

      {/* Top Banner / Alert */}
      {actionError && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3.5 text-sm text-rose-800 dark:text-rose-300 flex items-center justify-between shadow-sm">
          <span>{actionError}</span>
          <button
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-700 text-lg leading-none font-bold ml-2"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Primary Workspace (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Dual Quick Entry Card: Exam Code OR Classroom Code */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 self-start">
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('exam');
                    setJoinClassError('');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    quickMode === 'exam'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Vào thi bằng Mã đề
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('class');
                    setLookupError('');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    quickMode === 'class'
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Tham gia Lớp học
                </button>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {quickMode === 'exam'
                  ? 'Dùng khi giảng viên cho Mã phòng thi (VD: IT2026)'
                  : 'Dùng khi giảng viên cho Mã lớp học phần để nhận đề của lớp'}
              </span>
            </div>

            {quickMode === 'exam' ? (
              <>
                <form onSubmit={handleLookup} className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        setLookupResult(null);
                        setLookupError('');
                      }}
                      className="input font-mono text-sm tracking-wider uppercase placeholder:normal-case placeholder:font-sans placeholder:tracking-normal"
                      placeholder="Nhập mã đề thi (VD: IT2026)..."
                      maxLength={20}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={lookupLoading || !code.trim()}
                    className="btn-primary h-10 px-5 text-sm font-medium flex items-center gap-2"
                  >
                    {lookupLoading ? <Spinner size="sm" /> : 'Tìm đề thi'}
                  </button>
                </form>

                {lookupError && (
                  <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2 flex-wrap">
                    <span>{lookupError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickMode('class');
                        setClassCode(code);
                        setLookupError('');
                      }}
                      className="font-semibold underline text-indigo-700 dark:text-indigo-300"
                    >
                      Đây là Mã lớp học? Thử nhập ở tab Lớp học &rarr;
                    </button>
                  </div>
                )}

                {lookupResult && (() => {
              const liveLookupExamStatus = resolveLiveExamStatus(lookupResult.exam, lookupResult.exam_status, nowMs);
              const matchedLookupAttempt = attemptsByExamId.get(lookupResult.exam?.id);
              const effectiveLookupAttemptStatus = resolveEffectiveAttemptStatus(
                lookupResult.attempt_status,
                lookupResult.attempt || matchedLookupAttempt,
                lookupResult.exam,
                liveLookupExamStatus,
                nowMs
              );
              const lookupAttemptId = lookupResult.attempt?.id ?? lookupResult.attempt_id ?? matchedLookupAttempt?.id;
              const lookupStatusCfg =
                effectiveLookupAttemptStatus === 'not_attempted'
                  ? STATUS_LABELS[liveLookupExamStatus] || STATUS_LABELS.expired
                  : STATUS_LABELS[effectiveLookupAttemptStatus] || STATUS_LABELS.not_attempted;

              return (
              <div className="mt-4 p-4 bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded">
                        {lookupResult.exam?.exam_code}
                      </span>
                      <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">{lookupResult.exam?.title}</h3>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${lookupStatusCfg.badgeClass}`}>
                        {lookupStatusCfg.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 flex-wrap pt-1">
                      <span>Thời lượng: <strong>{lookupResult.exam?.duration} phút</strong></span>
                      <span>Mở đề: {new Date(lookupResult.exam?.start_time).toLocaleString('vi-VN')}</span>
                      <span>Đóng đề: {new Date(lookupResult.exam?.end_time).toLocaleString('vi-VN')}</span>
                    </div>
                  </div>

                  <div className="pt-1">
                    {effectiveLookupAttemptStatus === 'not_attempted' && liveLookupExamStatus === 'open' && (
                      <button
                        onClick={() =>
                          setStartingExam({
                            ...lookupResult.exam,
                            question_count: lookupResult.question_count ?? lookupResult.exam?.question_count,
                            total_points: lookupResult.total_points ?? lookupResult.exam?.total_points,
                          })
                        }
                        className="btn-primary btn-sm text-xs"
                      >
                        Vào thi ngay
                      </button>
                    )}
                    {effectiveLookupAttemptStatus === 'not_attempted' && liveLookupExamStatus !== 'open' && (
                      <span className="inline-block text-xs py-1.5 px-3 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium">
                        {liveLookupExamStatus === 'not_started_yet' ? 'Chưa đến giờ mở đề' : 'Đã quá hạn tham gia'}
                      </span>
                    )}
                    {effectiveLookupAttemptStatus === 'in_progress' && (
                      <button
                        onClick={() => navigate(`/student/exam/${lookupResult.exam.id}/take`)}
                        className="btn-primary btn-sm text-xs bg-amber-600 hover:bg-amber-700"
                      >
                        Tiếp tục làm bài
                      </button>
                    )}
                    {(effectiveLookupAttemptStatus === 'submitted' || effectiveLookupAttemptStatus === 'time_up') && (
                      <button
                        onClick={() => navigate(lookupAttemptId ? `/student/attempts/${lookupAttemptId}/result` : '/student/history')}
                        className="btn-secondary btn-sm text-xs"
                      >
                        Xem kết quả
                      </button>
                    )}
                  </div>
                </div>
              </div>
              );
            })()}
              </>
            ) : (
              <>
                <form onSubmit={handleJoinClass} className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      value={classCode}
                      onChange={(e) => {
                        setClassCode(e.target.value.toUpperCase());
                        setJoinClassError('');
                      }}
                      className="input font-mono text-sm tracking-wider uppercase placeholder:normal-case placeholder:font-sans placeholder:tracking-normal"
                      placeholder="Nhập mã lớp học phần do giảng viên cung cấp..."
                      maxLength={24}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={joinClassLoading || !classCode.trim()}
                    className="btn-primary h-10 px-5 text-sm font-medium flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700"
                  >
                    {joinClassLoading ? <Spinner size="sm" /> : 'Tham gia lớp'}
                  </button>
                </form>

                {joinClassError && (
                  <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs">
                    {joinClassError}
                  </div>
                )}

                {joinClassSuccess && (
                  <div className="mt-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      Đã tham gia lớp <strong>{joinClassSuccess.name}</strong>! Danh sách đề thi bên dưới đã được cập nhật.
                    </span>
                    {joinClassSuccess.id && (
                      <Link
                        to={`/classes/${joinClassSuccess.id}`}
                        className="font-semibold underline text-emerald-700 dark:text-emerald-300"
                      >
                        Mở lớp học &rarr;
                      </Link>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Exam Hub & Filter Tabs */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">Đề thi của tôi</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Danh sách các bài khảo thí phân quyền cho tài khoản của bạn</p>
              </div>

              {/* Action: Refresh */}
              <button
                onClick={fetchDashboardData}
                className="btn-secondary btn-sm self-start sm:self-auto text-xs"
              >
                Làm mới dữ liệu
              </button>
            </div>

            {/* Filter Bar: Tabs + Search input */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'all', label: 'Tất cả', count: tabCounts.all },
                  { id: 'actionable', label: 'Cần làm', count: tabCounts.actionable },
                  { id: 'upcoming', label: 'Sắp mở', count: tabCounts.upcoming },
                  { id: 'submitted', label: 'Đã hoàn thành', count: tabCounts.submitted },
                  ...(tabCounts.expired > 0 || activeTab === 'expired'
                    ? [{ id: 'expired', label: 'Quá hạn', count: tabCounts.expired }]
                    : []),
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${activeTab === tab.id
                      ? 'bg-[#0055B8] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#0055B8] hover:bg-[#F0F8FF] dark:hover:text-slate-100 dark:hover:bg-[#102038]'
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 rounded text-[10px] ${
                        activeTab === tab.id
                          ? 'bg-white/20 text-white'
                          : tab.id === 'actionable' && tab.count > 0
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-60">
                <svg
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                  placeholder="Lọc theo tên hoặc mã đề..."
                  className="input h-8 pl-8 pr-3 text-xs"
                />
              </div>
            </div>

            {/* Exam Cards Grid */}
            {availableLoading ? (
              <div className="flex justify-center py-16 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <Spinner size="lg" />
              </div>
            ) : availableError ? (
              <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
                {availableError}
              </div>
            ) : filteredExams.length === 0 ? (
              <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs shadow-sm">
                Không tìm thấy bài thi nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredExams.map((ex) => {
                  const liveExamStatus = resolveLiveExamStatus(ex, ex.exam_status, nowMs);
                  const matchedAttempt = attemptsByExamId.get(ex.id);
                  const effectiveAttemptStatus = resolveEffectiveAttemptStatus(
                    ex.attempt_status,
                    ex.attempt || matchedAttempt,
                    ex,
                    liveExamStatus,
                    nowMs
                  );
                  const isNotAttempted = effectiveAttemptStatus === 'not_attempted';
                  const isInProgress = effectiveAttemptStatus === 'in_progress';
                  const isFinished = effectiveAttemptStatus === 'submitted' || effectiveAttemptStatus === 'time_up';
                  const isExamOpen = liveExamStatus === 'open';
                  const statusCfg = isNotAttempted
                    ? STATUS_LABELS[liveExamStatus] || STATUS_LABELS.expired
                    : STATUS_LABELS[effectiveAttemptStatus] || STATUS_LABELS.not_attempted;
                  const questionCount = ex.question_count ?? ex.questions_count ?? 0;
                  const attemptId = ex.attempt?.id ?? ex.attempt_id ?? matchedAttempt?.id;
                  const attemptScore = ex.attempt?.score ?? ex.score ?? matchedAttempt?.score;

                  const cardStripe = isInProgress
                    ? 'border-l-amber-500'
                    : isNotAttempted && isExamOpen
                      ? 'border-l-emerald-500'
                      : isNotAttempted && liveExamStatus === 'not_started_yet'
                        ? 'border-l-[#009FE3]'
                        : isFinished
                          ? 'border-l-[#0055B8]'
                          : 'border-l-rose-400';

                  return (
                    <div
                      key={ex.id}
                      className={`bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200 dark:border-[#182A46] border-l-4 ${cardStripe} p-4 shadow-sm flex flex-col justify-between hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 hover:shadow-md transition-all`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${statusCfg.badgeClass}`}>
                              {statusCfg.label}
                            </span>
                            {isFinished && liveExamStatus === 'expired' && (
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${STATUS_LABELS.expired.badgeClass}`}>
                                {STATUS_LABELS.expired.label}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                            {ex.exam_code}
                          </span>
                        </div>

                        <div>
                          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm line-clamp-1">{ex.title}</h3>
                          {ex.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{ex.description}</p>
                          )}
                        </div>

                        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Thời lượng:</span>
                            <strong className="text-slate-800 dark:text-slate-200">{ex.duration} phút</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Số lượng:</span>
                            <strong className="text-slate-800 dark:text-slate-200">{questionCount} câu ({ex.total_points ?? 0} điểm)</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Mở đề:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {new Date(ex.start_time).toLocaleString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Đóng đề:</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {new Date(ex.end_time).toLocaleString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 mt-3">
                        {isNotAttempted && isExamOpen && (
                          <button
                            onClick={() => setStartingExam(ex)}
                            className="w-full btn-primary text-xs py-2"
                          >
                            Bắt đầu làm bài
                          </button>
                        )}

                        {isNotAttempted && !isExamOpen && (
                          <div className="w-full text-center text-xs py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                            {liveExamStatus === 'not_started_yet' ? 'Chưa đến giờ mở đề' : 'Đã quá hạn tham gia'}
                          </div>
                        )}

                        {isInProgress && (
                          <button
                            onClick={() => navigate(`/student/exam/${ex.id}/take`)}
                            className="w-full btn-primary text-xs py-2 bg-amber-600 hover:bg-amber-700 focus:ring-amber-500"
                          >
                            Tiếp tục làm bài
                          </button>
                        )}

                        {isFinished && (
                          <button
                            type="button"
                            onClick={() => navigate(attemptId ? `/student/attempts/${attemptId}/result` : '/student/history')}
                            className="w-full btn-secondary text-xs py-2 font-medium"
                          >
                            Xem kết quả ({attemptScore !== undefined && attemptScore !== null ? Number(attemptScore).toFixed(2) : '—'} điểm)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <PaginationBar
              pagination={examPagination}
              onPageChange={setExamPage}
              itemLabel="đề thi"
              loading={availableLoading}
            />
          </div>

          {/* Recent Attempts Quick View */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Bài thi đã làm gần đây</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Xem lại các lần làm bài và kết quả khảo thí</p>
              </div>
              <Link
                to="/student/history"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 transition-colors"
              >
                Xem tất cả lịch sử &rarr;
              </Link>
            </div>

            {attemptsLoading ? (
              <div className="py-8 flex justify-center"><Spinner size="md" /></div>
            ) : attempts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Chưa có bản ghi kết quả nào. Hãy hoàn thành bài thi đầu tiên của bạn!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400 font-semibold">
                      <th className="px-4 py-2.5">Tên đề thi</th>
                      <th className="px-4 py-2.5 text-center">Mã đề</th>
                      <th className="px-4 py-2.5 text-center">Điểm số</th>
                      <th className="px-4 py-2.5 text-center">Trạng thái</th>
                      <th className="px-4 py-2.5 text-right">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attempts.slice(0, 4).map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-[260px]">
                          <span className="line-clamp-2 leading-snug">{a.exam_title}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">
                            {a.exam_code}
                          </code>
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-slate-900 dark:text-slate-100">
                          {a.status === 'completed' ? Number(a.score).toFixed(2) : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold text-[11px] ${a.status === 'completed'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800'
                              : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800'
                              }`}
                          >
                            {a.status === 'completed' ? 'Đã nộp' : 'Đang làm'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {a.status === 'completed' ? (
                            <Link
                              to={`/student/attempts/${a.id}/result`}
                              className="text-blue-600 dark:text-blue-400 hover:text-blue-800 font-semibold"
                            >
                              Xem điểm
                            </Link>
                          ) : (
                            <Link
                              to={`/student/exam/${a.exam_id}/take`}
                              className="text-amber-600 dark:text-amber-400 hover:text-amber-800 font-semibold"
                            >
                              Làm tiếp
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Widgets (1 Col) */}
        <div className="space-y-5">
          {/* Widget 1: Personal Performance / Stats */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <h3 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">
              Tiến độ học tập
            </h3>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-center">
                <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{stats.totalCompleted}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">Bài đã hoàn thành</div>
              </div>
              <div className="p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 text-center">
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">{stats.avgScore}</div>
                <div className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-0.5">Điểm trung bình</div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Tỷ lệ đạt (&ge; 5.0):</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{stats.passRate}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-[#0055B8] to-[#009FE3] h-full rounded-full transition-all duration-500"
                  style={{ width: `${stats.passRate}%` }}
                />
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Link
                to="/student/grades"
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors border border-blue-200 dark:border-blue-800"
              >
                <span>Xem bảng điểm &amp; GPA tích lũy &rarr;</span>
              </Link>
            </div>
          </div>

          {/* Widget 2: Upcoming Schedule */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                Lịch thi sắp tới
              </h3>
              <Link to="/schedule" className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700">
                Toàn bộ &rarr;
              </Link>
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-100 dark:border-slate-800">
                Không có lịch thi nào được lên kế hoạch trong tuần này.
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingEvents.map((ev, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                      {ev.title || ev.exam_title || 'Bài thi định kỳ'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
                      <span>{ev.start_time ? new Date(ev.start_time).toLocaleDateString('vi-VN') : 'Sắp diễn ra'}</span>
                      <span className="font-mono text-[10px] bg-slate-200 dark:bg-slate-700 px-1 rounded text-slate-700 dark:text-slate-300">
                        {ev.exam_code || 'EXAM'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Widget 3: Enrolled Classes */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                Lớp học phần
              </h3>
              <Link to="/classes" className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700">
                Xem tất cả &rarr;
              </Link>
            </div>

            {classes.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-100 dark:border-slate-800 space-y-2">
                <p>Chưa tham gia lớp học phần nào.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('class');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                >
                  Nhập mã lớp để tham gia ngay &uarr;
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {classes.map((c) => (
                  <Link
                    key={c.id}
                    to={`/classes/${c.id}`}
                    className="block p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:border-slate-200 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="font-semibold text-xs text-slate-800 dark:text-slate-200 line-clamp-1">{c.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">Mã: {c.code}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
          {/* Widget 4: Animated CMC University Campus Highlights Carousel */}
          <div className="rounded-2xl border border-[#CBE6FF] dark:border-[#1A355C] bg-gradient-to-b from-[#001F4A] to-[#00337A] text-white shadow-md shadow-[#0055B8]/15 p-3 space-y-3">
            <CmcBannerCarousel
              slides={CMC_SHOWCASE_SLIDES}
              heightClass="h-36"
              intervalMs={4800}
              compact
            />
            <div className="px-1 pb-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <img
                    src="/brand/cmc-icon.png"
                    alt="CMC University"
                    className="w-5 h-5 object-contain brightness-0 invert"
                  />
                  <span className="text-[11px] font-bold tracking-wider uppercase text-[#7CD4FF]">
                    CUni Digital Exam
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-[#38BDF8] animate-pulse" />
              </div>
              <p className="text-xs text-sky-100/90 leading-relaxed">
                Hệ thống khảo thí số chuẩn đại học công nghệ CMC — lưu bài tự động, chấm điểm minh bạch và xem lại lịch sử bất cứ lúc nào.
              </p>
              <div className="pt-1 flex items-center gap-2">
                <Link
                  to="/schedule"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-semibold text-white transition-colors"
                >
                  Lịch thi tuần này &rarr;
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-transparent hover:bg-white/10 text-[11px] font-medium text-sky-200 transition-colors"
                >
                  Đổi bìa hồ sơ
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Xác nhận bắt đầu bài thi */}
      {startingExam && (() => {
        const modalLiveStatus = resolveLiveExamStatus(startingExam, startingExam.exam_status, nowMs);
        const canStartNow = modalLiveStatus === 'open';
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Xác nhận vào phòng thi</h2>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <p>Môn thi: <strong className="text-slate-900 dark:text-slate-100">{startingExam.title}</strong></p>
              <p>Thời lượng làm bài: <strong className="text-slate-900 dark:text-slate-100">{startingExam.duration} phút</strong></p>
              <p>Số lượng câu hỏi: <strong className="text-slate-900 dark:text-slate-100">{startingExam.question_count ?? startingExam.questions_count ?? 'Theo đề'} {(startingExam.question_count ?? startingExam.questions_count) !== undefined ? 'câu' : ''}</strong></p>
              {canStartNow ? (
                <p className="text-amber-800 dark:text-amber-400 font-medium pt-1 border-t border-slate-200 dark:border-slate-700">
                  Lưu ý: Đồng hồ tính giờ sẽ bắt đầu đếm ngược ngay khi bạn xác nhận vào thi. Hãy đảm bảo kết nối mạng ổn định.
                </p>
              ) : (
                <p className="text-rose-700 dark:text-rose-400 font-semibold pt-1 border-t border-slate-200 dark:border-slate-700">
                  {modalLiveStatus === 'not_started_yet'
                    ? 'Ca thi này chưa đến giờ mở đề.'
                    : 'Ca thi này đã kết thúc, không thể bắt đầu làm bài.'}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStartingExam(null)}
                disabled={startingLoading}
                className="btn-secondary text-xs"
              >
                {canStartNow ? 'Hủy bỏ' : 'Đóng'}
              </button>
              {canStartNow && (
                <button
                  type="button"
                  onClick={() => handleStartExam(startingExam.id)}
                  disabled={startingLoading}
                  className="btn-primary text-xs"
                >
                  {startingLoading ? <Spinner size="sm" /> : 'Bắt đầu làm bài'}
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
