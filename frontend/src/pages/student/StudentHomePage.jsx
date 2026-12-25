import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { studentAPI, scheduleAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { getServerNowMs } from '../../api/axios';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import { CmcHeroBanner, CmcBannerCarousel } from '../../components/CmcBrand';
import { getTimeGreeting } from '../../utils/classTheme';
import { getCmcNewsSlides } from '../../data/cmcUniversityInfo';

const STATUS_LABELS = {
  not_attempted: { labelVi: 'Chưa thi', labelEn: 'Not attempted', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  open: { labelVi: 'Đang mở', labelEn: 'Open', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' },
  in_progress: { labelVi: 'Đang làm dở', labelEn: 'In progress', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' },
  submitted: { labelVi: 'Đã nộp bài', labelEn: 'Submitted', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800' },
  not_started_yet: { labelVi: 'Chưa bắt đầu', labelEn: 'Not started', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800' },
  expired: { labelVi: 'Đã kết thúc', labelEn: 'Ended', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
  time_up: { labelVi: 'Hết giờ', labelEn: 'Time up', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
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
      const totalMinutes = Number(examObj.duration) + Math.max(0, Number(attemptObj?.extra_minutes || 0));
      const deadlineMs = new Date(attemptObj.started_at).getTime() + totalMinutes * 60 * 1000;
      if (!Number.isNaN(deadlineMs) && nowMs >= deadlineMs) return 'time_up';
    }
    return 'in_progress';
  }
  return 'not_attempted';
}

export default function StudentHomePage() {
  const { user } = useAuth();
  const { lang, locale, tr, resolveMessage } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const retakeCode = (searchParams.get('retake') || '').trim().toUpperCase();
  const lastAutoRefreshRef = useRef(0);
  const [retakeLookup, setRetakeLookup] = useState(null);
  const [retakeLookupLoading, setRetakeLookupLoading] = useState(false);

  const newsSlides = useMemo(() => getCmcNewsSlides(lang), [lang]);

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
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'public' | 'class'
  const [searchQuery, setSearchQuery] = useState('');

  const [attempts, setAttempts] = useState([]);
  const [attemptsLoading, setAttemptsLoading] = useState(true);

  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [classes, setClasses] = useState([]);

  const [startingExam, setStartingExam] = useState(null);
  const [examPassword, setExamPassword] = useState('');
  const [showExamPassword, setShowExamPassword] = useState(false);
  const [startModalError, setStartModalError] = useState('');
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
      setAvailableError(
        err.response?.data?.error || {
          vi: 'Không thể tải danh sách bài thi đang mở.',
          en: 'Unable to load the list of available exams.',
        }
      );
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
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchAvailable(examPage);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchAvailable, examPage]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchSidebarWidgets();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchSidebarWidgets]);

  // Auto-refresh when clicking a notification targeting /student or returning to this tab
  useEffect(() => {
    const handleRefreshEvent = () => {
      lastAutoRefreshRef.current = Date.now();
      fetchDashboardData();
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAutoRefreshRef.current < 5000) return;
      lastAutoRefreshRef.current = Date.now();
      fetchDashboardData();
    };
    window.addEventListener('app:refresh-route', handleRefreshEvent);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('app:refresh-route', handleRefreshEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchDashboardData]);

  // When arriving from a "Được phép thi lại" notification (/student?retake=EXAM_CODE),
  // fetch fresh dashboard state + directly look up the target exam so it is immediately launchable in 1 click.
  useEffect(() => {
    let active = true;
    if (!retakeCode) {
      Promise.resolve().then(() => {
        if (active) {
          setRetakeLookup(null);
          setRetakeLookupLoading(false);
        }
      });
      return () => {
        active = false;
      };
    }

    (async () => {
      setRetakeLookupLoading(true);
      fetchDashboardData();
      try {
        const { data } = await studentAPI.lookupExam(retakeCode);
        if (active) {
          setNowMs(getServerNowMs());
          setRetakeLookup(data);
        }
      } catch {
        if (active) {
          setRetakeLookup(null);
        }
      } finally {
        if (active) {
          setRetakeLookupLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [retakeCode, fetchDashboardData]);

  const dismissRetakeBanner = () => {
    setRetakeLookup(null);
    const next = new URLSearchParams(searchParams);
    next.delete('retake');
    setSearchParams(next, { replace: true });
  };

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
      setLookupError(
        err.response?.data?.error || {
          vi: 'Không tìm thấy đề thi với mã đã nhập',
          en: 'No exam found with the entered code.',
        }
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleJoinClass = async (e) => {
    e.preventDefault();
    const cleaned = classCode.trim();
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
      setJoinClassError(
        err.response?.data?.error || {
          vi: 'Không tìm thấy lớp học với mã này. Kiểm tra lại mã lớp hoặc thử tab "Vào thi bằng Mã đề".',
          en: 'No class found with this code. Check the class code or try the "Join Exam by Code" tab.',
        }
      );
    } finally {
      setJoinClassLoading(false);
    }
  };

  const openStartModal = (examObj) => {
    setExamPassword('');
    setShowExamPassword(false);
    setStartModalError('');
    setStartingExam(examObj);
  };

  const closeStartModal = () => {
    setStartingExam(null);
    setExamPassword('');
    setShowExamPassword(false);
    setStartModalError('');
  };

  const handleStartExam = async (examId, confirmed = true, password = '') => {
    setStartingLoading(true);
    setStartModalError('');
    try {
      const reqPayload = { confirmed };
      if (password && password.trim()) {
        reqPayload.access_password = password.trim();
      }
      const { data } = await studentAPI.startExam(examId, reqPayload);
      if (data.auto_submitted || data.attempt?.status === 'completed') {
        closeStartModal();
        navigate(`/student/attempts/${data.attempt.id}/result`, { replace: true });
        return;
      }
      // Best-effort Fullscreen entry inside user gesture before navigating into exam room
      try {
        if (document.documentElement?.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // ExamTakingPage will display a clean Fullscreen Gate if browser blocked it
      }
      closeStartModal();
      navigate(`/student/exam/${examId}/take`);
    } catch (err) {
      const payload = err.response?.data;
      if (payload?.attempt?.id && payload?.attempt?.status === 'completed') {
        closeStartModal();
        navigate(`/student/attempts/${payload.attempt.id}/result`, { replace: true });
        return;
      }
      if (payload?.code === 'EXAM_INVALID_PASSWORD') {
        setStartModalError(
          payload?.error || tr('Mật khẩu phòng thi không chính xác. Vui lòng kiểm tra lại.', 'Incorrect exam room password. Please try again.')
        );
        return;
      }
      setNowMs(getServerNowMs());
      fetchAvailable(examPage);
      closeStartModal();
      setActionError(
        payload?.error || {
          vi: 'Không thể bắt đầu bài thi',
          en: 'Unable to start the exam.',
        }
      );
      setTimeout(() => setActionError(''), 6000);
    } finally {
      setStartingLoading(false);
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
        const isRetakeTarget = Boolean(retakeCode && ex.exam_code?.toUpperCase() === retakeCode);
        return {
          ex,
          liveExamStatus,
          matchedAttempt,
          effectiveAttemptStatus,
          isRetakeTarget,
          priority: isRetakeTarget ? -1 : priorityOrder(liveExamStatus, effectiveAttemptStatus),
        };
      })
      .sort((a, b) => a.priority - b.priority);
  }, [availableExams, nowMs, attemptsByExamId, retakeCode]);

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

  const scopeCounts = useMemo(() => {
    let pub = 0;
    let cls = 0;
    enrichedExams.forEach(({ ex }) => {
      if (ex.classroom_id) cls += 1;
      else pub += 1;
    });
    return { all: enrichedExams.length, public: pub, class: cls };
  }, [enrichedExams]);

  // Filtered exams
  const filteredExams = useMemo(() => {
    return enrichedExams
      .filter(({ ex, liveExamStatus, effectiveAttemptStatus }) => {
        // Scope filter (public school-wide vs private enrolled class exams)
        if (scopeFilter === 'public' && ex.classroom_id) return false;
        if (scopeFilter === 'class' && !ex.classroom_id) return false;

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
          const matchClass = ex.classroom_name?.toLowerCase().includes(q) || ex.classroom_code?.toLowerCase().includes(q);
          return matchTitle || matchCode || matchClass;
        }
        return true;
      })
      .map((item) => item.ex);
  }, [enrichedExams, scopeFilter, activeTab, searchQuery]);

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
        eyebrow={tr('MÃ TRƯỜNG: CMC · CỔNG SINH VIÊN', 'SCHOOL CODE: CMC · STUDENT PORTAL')}
        title={`${getTimeGreeting(lang)},`}
        highlightText={user?.full_name || tr('Sinh viên', 'Student')}
        subtitle={
          !availableLoading && tabCounts.actionable > 0
            ? tr(
                `Bạn hiện có ${tabCounts.actionable} bài thi cần làm ngay. Chọn bài thi bên dưới hoặc nhập mã phòng thi để bắt đầu.`,
                `You currently have ${tabCounts.actionable} ${tabCounts.actionable === 1 ? 'exam' : 'exams'} ready to take. Select an exam below or enter an exam code to begin.`
              )
            : tr(
                'Theo dõi các ca thi đang mở, tham gia lớp học phần bằng mã lớp và xem lại kết quả chấm điểm tức thì.',
                'Track open exam sessions, join courses using a class code, and review instant grading results.'
              )
        }
        variant="student"
        backgroundImage="/brand/cmc-student-hero.jpg"
        floatingBadge="CMC University · CUni 2026"
        actions={
          <>
            {!availableLoading && tabCounts.actionable > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('actionable')}
                className="cmc-btn-white inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-md shadow-[#00204A]/25 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  {tr(
                    `Xem ${tabCounts.actionable} bài cần làm ngay`,
                    `View ${tabCounts.actionable} due now`
                  )}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setQuickMode('class')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white font-semibold text-xs sm:text-sm transition-all"
            >
              <span>{tr('Tham gia Lớp học', 'Join a Class')}</span>
            </button>
          </>
        }
        stats={[
          {
            label: tr('Cần làm', 'To Do'),
            value: tabCounts.actionable,
            sub: tr('Đang mở / làm dở', 'Open / in progress'),
            onClick: () => setActiveTab('actionable'),
          },
          {
            label: tr('Điểm TB', 'Avg Score'),
            value: stats.avgScore,
            sub: tr(`Đạt ${stats.passRate}%`, `Pass ${stats.passRate}%`),
            onClick: () => navigate('/student/grades'),
          },
          {
            label: tr('Đã nộp', 'Submitted'),
            value: stats.totalCompleted,
            sub: tr(
              `${classes.length} lớp học phần`,
              `${classes.length} ${classes.length === 1 ? 'course' : 'courses'}`
            ),
            onClick: () => navigate('/student/history'),
          },
        ]}
      />

      {/* Retake Granted Highlight Banner (/student?retake=CODE) */}
      {retakeCode && (() => {
        const matchedInList = enrichedExams.find((item) => item.ex.exam_code?.toUpperCase() === retakeCode);
        const retakeExamObj = retakeLookup?.exam || matchedInList?.ex || null;
        const retakeLiveStatus = retakeExamObj
          ? resolveLiveExamStatus(retakeExamObj, retakeLookup?.exam_status || matchedInList?.ex?.exam_status, nowMs)
          : null;
        const retakeMatchedAttempt = retakeExamObj ? attemptsByExamId.get(retakeExamObj.id) : null;
        const retakeAttemptStatus = retakeExamObj
          ? resolveEffectiveAttemptStatus(
              retakeLookup?.attempt_status || matchedInList?.ex?.attempt_status,
              retakeLookup?.attempt || matchedInList?.ex?.attempt || retakeMatchedAttempt,
              retakeExamObj,
              retakeLiveStatus,
              nowMs
            )
          : 'not_attempted';
        const retakeAttemptId = retakeLookup?.attempt?.id ?? retakeLookup?.attempt_id ?? matchedInList?.ex?.attempt_id ?? retakeMatchedAttempt?.id;

        return (
          <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 dark:from-emerald-950/50 dark:via-teal-950/40 dark:to-cyan-950/40 border-2 border-emerald-400/70 dark:border-emerald-600/70 p-4 sm:p-5 shadow-md">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    {tr('Được phép thi lại', 'Retake Granted')}
                  </span>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/90 dark:bg-slate-900/80 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    {retakeCode}
                  </span>
                  {retakeExamObj?.requires_password && (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      {tr('Có mật khẩu phòng thi', 'Password required')}
                    </span>
                  )}
                </div>
                {retakeLookupLoading && !retakeExamObj ? (
                  <p className="text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                    <Spinner size="sm" />
                    {tr(`Đang tải lại đề thi ${retakeCode}...`, `Loading exam ${retakeCode}...`)}
                  </p>
                ) : retakeExamObj ? (
                  <>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {retakeExamObj.title}
                    </h3>
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      {tr(
                        `Giảng viên đã thiết lập lại lượt thi của bạn. Thời lượng ${retakeExamObj.duration} phút · Đóng đề lúc ${new Date(retakeExamObj.end_time).toLocaleString(locale)}.`,
                        `Your instructor reset your previous attempt. Duration: ${retakeExamObj.duration} min · Closes ${new Date(retakeExamObj.end_time).toLocaleString(locale)}.`
                      )}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    {tr(
                      `Đề thi mã ${retakeCode} đã được cấp quyền thi lại. Hãy tìm mã đề bên dưới hoặc nhập trực tiếp vào ô Vào thi bằng Mã đề.`,
                      `Exam ${retakeCode} has been reset for retake. Find it below or enter the code in the Join Exam box.`
                    )}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {retakeExamObj && retakeAttemptStatus === 'not_attempted' && retakeLiveStatus === 'open' && (
                  <button
                    type="button"
                    onClick={() =>
                      openStartModal({
                        ...retakeExamObj,
                        question_count: retakeLookup?.question_count ?? retakeExamObj.question_count,
                        total_points: retakeLookup?.total_points ?? retakeExamObj.total_points,
                      })
                    }
                    className="btn-primary bg-emerald-600 hover:bg-emerald-700 text-xs sm:text-sm px-4 py-2.5 font-bold shadow-sm"
                  >
                    {tr('Bắt đầu thi lại ngay', 'Start Retake Now')} &rarr;
                  </button>
                )}
                {retakeExamObj && retakeAttemptStatus === 'in_progress' && (
                  <button
                    type="button"
                    onClick={() => navigate(`/student/exam/${retakeExamObj.id}/take`)}
                    className="btn-primary bg-amber-600 hover:bg-amber-700 text-xs sm:text-sm px-4 py-2.5 font-bold"
                  >
                    {tr('Tiếp tục làm bài', 'Resume Exam')} &rarr;
                  </button>
                )}
                {retakeExamObj && (retakeAttemptStatus === 'submitted' || retakeAttemptStatus === 'time_up') && (
                  <button
                    type="button"
                    onClick={() => navigate(retakeAttemptId ? `/student/attempts/${retakeAttemptId}/result` : '/student/history')}
                    className="btn-secondary text-xs sm:text-sm px-3.5 py-2"
                  >
                    {tr('Xem kết quả lượt mới', 'View New Result')}
                  </button>
                )}
                {retakeExamObj && retakeAttemptStatus === 'not_attempted' && retakeLiveStatus !== 'open' && (
                  <span className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {retakeLiveStatus === 'not_started_yet'
                      ? tr('Chưa đến giờ mở đề', 'Not open yet')
                      : tr('Ca thi đã đóng', 'Exam closed')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={dismissRetakeBanner}
                  aria-label={tr('Đóng thông báo', 'Dismiss')}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/60"
                >
                  &times;
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top Banner / Alert */}
      {actionError && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3.5 text-sm text-rose-800 dark:text-rose-300 flex items-center justify-between shadow-sm">
          <span>{resolveMessage(actionError)}</span>
          <button
            onClick={() => setActionError('')}
            className="text-rose-500 hover:text-rose-700 text-lg leading-none font-bold ml-2"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Column: Primary Workspace (2 Cols) */}
        <div className="xl:col-span-2 space-y-6">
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
                  {tr('Vào thi bằng Mã đề', 'Join Exam by Code')}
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
                  {tr('Tham gia Lớp học', 'Join a Class')}
                </button>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {quickMode === 'exam'
                  ? tr('Dùng khi giảng viên cho Mã phòng thi (VD: IT2026)', 'Use when your instructor gives an Exam Code (e.g., IT2026)')
                  : tr('Dùng khi giảng viên cho Mã lớp học phần để nhận đề của lớp', 'Use when your instructor gives a Class Code to access class exams')}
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
                      placeholder={tr('Nhập mã đề thi (VD: IT2026)...', 'Enter exam code (e.g., IT2026)...')}
                      maxLength={20}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={lookupLoading || !code.trim()}
                    className="btn-primary h-10 px-5 text-sm font-medium flex items-center gap-2"
                  >
                    {lookupLoading ? <Spinner size="sm" /> : tr('Tìm đề thi', 'Find Exam')}
                  </button>
                </form>

                {lookupError && (
                  <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2 flex-wrap">
                    <span>{resolveMessage(lookupError)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickMode('class');
                        setClassCode(code);
                        setLookupError('');
                      }}
                      className="font-semibold underline text-indigo-700 dark:text-indigo-300"
                    >
                      {tr('Đây là Mã lớp học? Thử nhập ở tab Lớp học', 'Is this a Class Code? Try the Join a Class tab')} &rarr;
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
                        {tr(lookupStatusCfg.labelVi, lookupStatusCfg.labelEn)}
                      </span>
                      {lookupResult.exam?.requires_password && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                          {tr('Có mật khẩu', 'Password')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 flex-wrap pt-1">
                      <span>{tr('Thời lượng:', 'Duration:')} <strong>{lookupResult.exam?.duration} {tr('phút', 'min')}</strong></span>
                      <span>{tr('Mở đề:', 'Opens:')} {new Date(lookupResult.exam?.start_time).toLocaleString(locale)}</span>
                      <span>{tr('Đóng đề:', 'Closes:')} {new Date(lookupResult.exam?.end_time).toLocaleString(locale)}</span>
                    </div>
                  </div>

                  <div className="pt-1">
                    {effectiveLookupAttemptStatus === 'not_attempted' && liveLookupExamStatus === 'open' && (
                      <button
                        onClick={() =>
                          openStartModal({
                            ...lookupResult.exam,
                            question_count: lookupResult.question_count ?? lookupResult.exam?.question_count,
                            total_points: lookupResult.total_points ?? lookupResult.exam?.total_points,
                          })
                        }
                        className="btn-primary btn-sm text-xs"
                      >
                        {tr('Vào thi ngay', 'Start Exam Now')}
                      </button>
                    )}
                    {effectiveLookupAttemptStatus === 'not_attempted' && liveLookupExamStatus !== 'open' && (
                      <span className="inline-block text-xs py-1.5 px-3 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium">
                        {liveLookupExamStatus === 'not_started_yet'
                          ? tr('Chưa đến giờ mở đề', 'Not open yet')
                          : tr('Đã quá hạn tham gia', 'Submission closed')}
                      </span>
                    )}
                    {effectiveLookupAttemptStatus === 'in_progress' && (
                      <button
                        onClick={() => navigate(`/student/exam/${lookupResult.exam.id}/take`)}
                        className="btn-primary btn-sm text-xs bg-amber-600 hover:bg-amber-700"
                      >
                        {tr('Tiếp tục làm bài', 'Resume Exam')}
                      </button>
                    )}
                    {(effectiveLookupAttemptStatus === 'submitted' || effectiveLookupAttemptStatus === 'time_up') && (
                      <button
                        onClick={() => navigate(lookupAttemptId ? `/student/attempts/${lookupAttemptId}/result` : '/student/history')}
                        className="btn-secondary btn-sm text-xs"
                      >
                        {tr('Xem kết quả', 'View Results')}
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
                        setClassCode(e.target.value);
                        setJoinClassError('');
                      }}
                      className="input font-mono text-sm placeholder:font-sans"
                      placeholder={tr('Nhập mã lớp (8 ký tự) hoặc UUID mời do giảng viên cấp...', 'Enter class code (8 chars) or invite UUID...')}
                      maxLength={64}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={joinClassLoading || !classCode.trim()}
                    className="btn-primary h-10 px-5 text-sm font-medium flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700"
                  >
                    {joinClassLoading ? <Spinner size="sm" /> : tr('Tham gia lớp', 'Join Class')}
                  </button>
                </form>

                {joinClassError && (
                  <div className="mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs">
                    {resolveMessage(joinClassError)}
                  </div>
                )}

                {joinClassSuccess && (
                  <div className="mt-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      {tr('Đã tham gia lớp', 'Joined class')} <strong>{joinClassSuccess.name}</strong>
                      {tr('! Danh sách đề thi bên dưới đã được cập nhật.', '! Your exam list below has been updated.')}
                    </span>
                    {joinClassSuccess.id && (
                      <Link
                        to={`/classes/${joinClassSuccess.id}`}
                        className="font-semibold underline text-emerald-700 dark:text-emerald-300"
                      >
                        {tr('Mở lớp học', 'Open class')} &rarr;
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
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">{tr('Đề thi của tôi', 'My Exams')}</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{tr('Danh sách các bài khảo thí phân quyền cho tài khoản của bạn', 'List of exams assigned to your student account')}</p>
              </div>

              {/* Action: Refresh */}
              <button
                onClick={fetchDashboardData}
                className="btn-secondary btn-sm self-start sm:self-auto text-xs"
              >
                {tr('Làm mới dữ liệu', 'Refresh')}
              </button>
            </div>

            {/* Scope Switcher: All vs Public School-wide vs Enrolled Class Exams */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 gap-1 border border-slate-200/80 dark:border-slate-700/80">
                {[
                  { id: 'all', label: tr('Tất cả đề', 'All Exams'), count: scopeCounts.all },
                  { id: 'public', label: tr('Đề chung (Công khai)', 'Public Exams'), count: scopeCounts.public },
                  { id: 'class', label: tr('Đề lớp học phần của tôi', 'My Class Exams'), count: scopeCounts.class },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScopeFilter(opt.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      scopeFilter === opt.id
                        ? 'bg-white dark:bg-[#0055B8] text-[#0055B8] dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className={`px-1.5 rounded text-[10px] ${
                      scopeFilter === opt.id
                        ? 'bg-blue-50 text-[#0055B8] dark:bg-white/20 dark:text-white'
                        : 'bg-slate-200/70 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                    }`}>
                      {opt.count}
                    </span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Đề lớp học phần chỉ hiển thị với sinh viên đã được duyệt trong lớp.', 'Class exams are only visible to approved members of that class.')}
              </span>
            </div>

            {/* Filter Bar: Tabs + Search input */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'all', label: tr('Tất cả', 'All'), count: tabCounts.all },
                  { id: 'actionable', label: tr('Cần làm', 'To Do'), count: tabCounts.actionable },
                  { id: 'upcoming', label: tr('Sắp mở', 'Upcoming'), count: tabCounts.upcoming },
                  { id: 'submitted', label: tr('Đã hoàn thành', 'Completed'), count: tabCounts.submitted },
                  ...(tabCounts.expired > 0 || activeTab === 'expired'
                    ? [{ id: 'expired', label: tr('Quá hạn', 'Expired'), count: tabCounts.expired }]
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
                  placeholder={tr('Lọc theo tên hoặc mã đề...', 'Filter by title or exam code...')}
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
                {resolveMessage(availableError)}
              </div>
            ) : filteredExams.length === 0 ? (
              <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs shadow-sm">
                {tr('Không tìm thấy bài thi nào phù hợp với bộ lọc hiện tại.', 'No exams match the current filter.')}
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
                  const scoreDisplay = attemptScore !== undefined && attemptScore !== null ? Number(attemptScore).toFixed(2) : '—';

                  const cardStripe = isInProgress
                    ? 'border-l-amber-500'
                    : isNotAttempted && isExamOpen
                      ? 'border-l-emerald-500'
                      : isNotAttempted && liveExamStatus === 'not_started_yet'
                        ? 'border-l-[#009FE3]'
                        : isFinished
                          ? 'border-l-[#0055B8]'
                          : 'border-l-rose-400';

                  const isRetakeCard = Boolean(retakeCode && ex.exam_code?.toUpperCase() === retakeCode);
                  return (
                    <div
                      key={ex.id}
                      className={`bg-white dark:bg-[#0B1628] rounded-2xl border ${
                        isRetakeCard
                          ? 'border-emerald-400 ring-2 ring-emerald-400/40 dark:border-emerald-500'
                          : 'border-slate-200 dark:border-[#182A46]'
                      } border-l-4 ${cardStripe} p-4 shadow-sm flex flex-col justify-between hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 hover:shadow-md transition-all`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isRetakeCard && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-600 text-white">
                                {tr('Thi lại', 'Retake')}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${statusCfg.badgeClass}`}>
                              {tr(statusCfg.labelVi, statusCfg.labelEn)}
                            </span>
                            {isFinished && liveExamStatus === 'expired' && (
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${STATUS_LABELS.expired.badgeClass}`}>
                                {tr(STATUS_LABELS.expired.labelVi, STATUS_LABELS.expired.labelEn)}
                              </span>
                            )}
                            {ex.exam_mode === 'practice' && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800">
                                {tr('Luyện tập', 'Practice')}
                                {ex.max_attempts > 0
                                  ? ` (${ex.attempts_used || 0}/${ex.max_attempts})`
                                  : ex.attempts_used > 0
                                    ? ` (${ex.attempts_used})`
                                    : ''}
                              </span>
                            )}
                            {ex.requires_password && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                                {tr('Có mật khẩu', 'Password')}
                              </span>
                            )}
                            {ex.partial_credit && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
                                {tr('Chấm từng phần', 'Partial Credit')}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                            {ex.exam_code}
                          </span>
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center gap-1.5 flex-wrap">
                            {ex.classroom_id ? (
                              <Link
                                to={`/classes/${ex.classroom_id}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800 transition-colors"
                              >
                                <span>{tr('Lớp:', 'Class:')}</span>
                                <span className="truncate max-w-[180px]">{ex.classroom_name || `#${ex.classroom_id}`}</span>
                                {ex.classroom_code && <span className="font-mono opacity-80">({ex.classroom_code})</span>}
                              </Link>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                                {tr('Đề chung · Công khai', 'Public · School-wide')}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm line-clamp-1">{ex.title}</h3>
                          {ex.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{ex.description}</p>
                          )}
                        </div>

                        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">{tr('Thời lượng:', 'Duration:')}</span>
                            <strong className="text-slate-800 dark:text-slate-200">{ex.duration} {tr('phút', 'min')}</strong>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500 dark:text-slate-400">{tr('Số lượng:', 'Questions:')}</span>
                            <strong className="text-slate-800 dark:text-slate-200 text-right">
                              {(() => {
                                const matrixTotal =
                                  (ex.dynamic_easy_count || 0) +
                                  (ex.dynamic_medium_count || 0) +
                                  (ex.dynamic_hard_count || 0);
                                if (matrixTotal > 0) {
                                  return tr(
                                    `Rút ${Math.min(matrixTotal, questionCount)}/${questionCount} câu (${ex.dynamic_easy_count || 0}D·${ex.dynamic_medium_count || 0}TB·${ex.dynamic_hard_count || 0}K)`,
                                    `Draws ${Math.min(matrixTotal, questionCount)}/${questionCount} Qs (${ex.dynamic_easy_count || 0}E·${ex.dynamic_medium_count || 0}M·${ex.dynamic_hard_count || 0}H)`
                                  );
                                }
                                if (ex.dynamic_question_count > 0 && ex.dynamic_question_count < questionCount) {
                                  return tr(
                                    `Rút ${ex.dynamic_question_count}/${questionCount} câu ngẫu nhiên`,
                                    `Draws ${ex.dynamic_question_count}/${questionCount} random Qs`
                                  );
                                }
                                return tr(
                                  `${questionCount} câu (${ex.total_points ?? 0} điểm)`,
                                  `${questionCount} ${questionCount === 1 ? 'question' : 'questions'} (${ex.total_points ?? 0} pts)`
                                );
                              })()}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">{tr('Mở đề:', 'Opens:')}</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {new Date(ex.start_time).toLocaleString(locale, {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">{tr('Đóng đề:', 'Closes:')}</span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">
                              {new Date(ex.end_time).toLocaleString(locale, {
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
                            onClick={() => openStartModal(ex)}
                            className="w-full btn-primary text-xs py-2"
                          >
                            {tr('Bắt đầu làm bài', 'Start Exam')}
                          </button>
                        )}

                        {isNotAttempted && !isExamOpen && (
                          <div className="w-full text-center text-xs py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                            {liveExamStatus === 'not_started_yet'
                              ? tr('Chưa đến giờ mở đề', 'Not open yet')
                              : tr('Đã quá hạn tham gia', 'Exam closed')}
                          </div>
                        )}

                        {isInProgress && (
                          <button
                            onClick={() => navigate(`/student/exam/${ex.id}/take`)}
                            className="w-full btn-primary text-xs py-2 bg-amber-600 hover:bg-amber-700 focus:ring-amber-500"
                          >
                            {tr('Tiếp tục làm bài', 'Resume Exam')}
                          </button>
                        )}

                        {isFinished && (
                          <div className={ex.can_retake && isExamOpen ? 'grid grid-cols-2 gap-2' : ''}>
                            <button
                              type="button"
                              onClick={() => navigate(attemptId ? `/student/attempts/${attemptId}/result` : '/student/history')}
                              className="w-full btn-secondary text-xs py-2 font-medium"
                            >
                              {tr(`Xem kết quả (${scoreDisplay})`, `Results (${scoreDisplay})`)}
                            </button>
                            {ex.can_retake && isExamOpen && (
                              <button
                                type="button"
                                onClick={() => openStartModal(ex)}
                                className="w-full btn-primary text-xs py-2 bg-violet-600 hover:bg-violet-700 focus:ring-violet-500"
                              >
                                {tr('Làm lại lượt mới', 'Practice Again')}
                              </button>
                            )}
                          </div>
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
              itemLabel={tr('đề thi', 'exams')}
              loading={availableLoading}
            />
          </div>

          {/* Recent Attempts Quick View */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{tr('Bài thi đã làm gần đây', 'Recent Exam Attempts')}</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Xem lại các lần làm bài và kết quả khảo thí', 'Review your recent submissions and exam scores')}</p>
              </div>
              <Link
                to="/student/history"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 transition-colors"
              >
                {tr('Xem tất cả lịch sử', 'View full history')} &rarr;
              </Link>
            </div>

            {attemptsLoading ? (
              <div className="py-8 flex justify-center"><Spinner size="md" /></div>
            ) : attempts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {tr('Chưa có bản ghi kết quả nào. Hãy hoàn thành bài thi đầu tiên của bạn!', 'No exam records yet. Complete your first exam to see results here!')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-left text-slate-600 dark:text-slate-400 font-semibold">
                      <th className="px-4 py-2.5">{tr('Tên đề thi', 'Exam Title')}</th>
                      <th className="px-4 py-2.5 text-center">{tr('Mã đề', 'Code')}</th>
                      <th className="px-4 py-2.5 text-center">{tr('Điểm số', 'Score')}</th>
                      <th className="px-4 py-2.5 text-center">{tr('Trạng thái', 'Status')}</th>
                      <th className="px-4 py-2.5 text-right">{tr('Chi tiết', 'Action')}</th>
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
                            {a.status === 'completed' ? tr('Đã nộp', 'Submitted') : tr('Đang làm', 'In progress')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {a.status === 'completed' ? (
                            <Link
                              to={`/student/attempts/${a.id}/result`}
                              className="text-blue-600 dark:text-blue-400 hover:text-blue-800 font-semibold"
                            >
                              {tr('Xem điểm', 'View Score')}
                            </Link>
                          ) : (
                            <Link
                              to={`/student/exam/${a.exam_id}/take`}
                              className="text-amber-600 dark:text-amber-400 hover:text-amber-800 font-semibold"
                            >
                              {tr('Làm tiếp', 'Resume')}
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
          {/* Widget 1: Upcoming Schedule */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                {tr('Lịch thi sắp tới', 'Upcoming Schedule')}
              </h3>
              <Link to="/schedule" className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700">
                {tr('Toàn bộ', 'View all')} &rarr;
              </Link>
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-100 dark:border-slate-800">
                {tr('Không có lịch thi nào được lên kế hoạch trong tuần này.', 'No exams scheduled for this week.')}
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingEvents.map((ev, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                      {ev.title || ev.exam_title || tr('Bài thi định kỳ', 'Scheduled Exam')}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
                      <span>{ev.start_time ? new Date(ev.start_time).toLocaleDateString(locale) : tr('Sắp diễn ra', 'Coming soon')}</span>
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
                {tr('Lớp học phần', 'Enrolled Courses')}
              </h3>
              <Link to="/classes" className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700">
                {tr('Xem tất cả', 'View all')} &rarr;
              </Link>
            </div>

            {classes.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-100 dark:border-slate-800 space-y-2">
                <p>{tr('Chưa tham gia lớp học phần nào.', 'Not enrolled in any courses yet.')}</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('class');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                >
                  {tr('Nhập mã lớp để tham gia ngay', 'Enter a class code to join now')} &uarr;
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
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">{tr('Mã:', 'Code:')} {c.code}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
          {/* Widget 4: Real CMC University News & Events Bulletin */}
          <div className="rounded-2xl border border-[#CBE6FF] dark:border-[#1A355C] bg-gradient-to-b from-[#001F4A] to-[#00337A] text-white shadow-md shadow-[#0055B8]/15 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/brand/cmc-icon.png"
                  alt="CMC University"
                  className="w-4 h-4 object-contain brightness-0 invert flex-shrink-0"
                />
                <span className="text-[11px] font-bold tracking-wider uppercase text-[#7CD4FF] truncate">
                  {tr('Bản tin CMC University', 'CMC University News')}
                </span>
              </div>
              <a
                href="https://cmcu.edu.vn/tin-tuc-su-kien/"
                target="_blank"
                rel="noreferrer"
                className="text-[10px] font-semibold text-sky-200 hover:text-white whitespace-nowrap"
              >
                cmcu.edu.vn &#8599;
              </a>
            </div>

            <CmcBannerCarousel
              slides={newsSlides}
              heightClass="h-44"
              intervalMs={5600}
              compact
            />

            {/* Complementary Headlines List from cmcu.edu.vn */}
            <div className="space-y-1.5 pt-0.5">
              {newsSlides.slice(3, 6).map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="block px-2.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-white leading-snug line-clamp-2">
                    {item.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-sky-200/80">
                    <span className="truncate">{item.tag}</span>
                    <span className="font-mono flex-shrink-0">{item.date}</span>
                  </div>
                </a>
              ))}
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/10">
              <Link
                to="/schedule"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-semibold text-white transition-colors"
              >
                {tr('Lịch thi tuần này', 'Weekly schedule')} &rarr;
              </Link>
              <Link
                to="/profile"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-transparent hover:bg-white/10 text-[11px] font-medium text-sky-200 transition-colors"
              >
                {tr('Đổi bìa hồ sơ', 'Change cover')}
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Xác nhận bắt đầu bài thi */}
      {startingExam && (() => {
        const modalLiveStatus = resolveLiveExamStatus(startingExam, startingExam.exam_status, nowMs);
        const canStartNow = modalLiveStatus === 'open';
        const modalQuestionCount = startingExam.question_count ?? startingExam.questions_count;
        const requiresPassword = Boolean(startingExam.requires_password);
        const submitDisabled = startingLoading || (requiresPassword && !examPassword.trim());
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canStartNow || submitDisabled) return;
              handleStartExam(startingExam.id, true, examPassword);
            }}
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Xác nhận vào phòng thi', 'Confirm Entering Exam Room')}</h2>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <p>{tr('Môn thi:', 'Exam:')} <strong className="text-slate-900 dark:text-slate-100">{startingExam.title}</strong></p>
              <p>{tr('Thời lượng làm bài:', 'Duration:')} <strong className="text-slate-900 dark:text-slate-100">{startingExam.duration} {tr('phút', 'minutes')}</strong></p>
              <p>
                {tr('Số lượng câu hỏi:', 'Questions:')}{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {modalQuestionCount !== undefined
                    ? tr(`${modalQuestionCount} câu`, `${modalQuestionCount} ${modalQuestionCount === 1 ? 'question' : 'questions'}`)
                    : tr('Theo đề', 'As assigned')}
                </strong>
              </p>
              {canStartNow ? (
                <p className="text-amber-800 dark:text-amber-400 font-medium pt-1.5 border-t border-slate-200 dark:border-slate-700 leading-relaxed">
                  {tr(
                    'Lưu ý: Phòng thi sẽ tự động bật chế độ Toàn màn hình (Fullscreen) và đếm ngược ngay khi bạn bắt đầu. Thoát toàn màn hình hoặc chuyển tab sẽ bị ghi nhận vi phạm quy chế.',
                    'Note: The exam room enforces Fullscreen mode and starts the timer immediately. Exiting fullscreen or switching tabs will be logged as a proctoring violation.'
                  )}
                </p>
              ) : (
                <p className="text-rose-700 dark:text-rose-400 font-semibold pt-1.5 border-t border-slate-200 dark:border-slate-700">
                  {modalLiveStatus === 'not_started_yet'
                    ? tr('Ca thi này chưa đến giờ mở đề.', 'This exam session has not opened yet.')
                    : tr('Ca thi này đã kết thúc, không thể bắt đầu làm bài.', 'This exam session has ended and can no longer be started.')}
                </p>
              )}
            </div>

            {canStartNow && requiresPassword && (
              <div className="space-y-1.5">
                <label htmlFor="start-exam-password" className="label">
                  {tr('Mật khẩu phòng thi *', 'Exam Room Password *')}
                </label>
                <div className="relative">
                  <input
                    id="start-exam-password"
                    type={showExamPassword ? 'text' : 'password'}
                    value={examPassword}
                    onChange={(e) => {
                      setExamPassword(e.target.value);
                      if (startModalError) setStartModalError('');
                    }}
                    placeholder={tr('Nhập mật khẩu do giảng viên cung cấp...', 'Enter password provided by your instructor...')}
                    className="input pr-16 font-mono"
                    autoFocus
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowExamPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                  >
                    {showExamPassword ? tr('Ẩn', 'Hide') : tr('Hiện', 'Show')}
                  </button>
                </div>
                {startModalError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {startModalError}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={closeStartModal}
                disabled={startingLoading}
                className="btn-secondary text-xs"
              >
                {canStartNow ? tr('Hủy bỏ', 'Cancel') : tr('Đóng', 'Close')}
              </button>
              {canStartNow && (
                <button
                  type="submit"
                  disabled={submitDisabled}
                  className="btn-primary text-xs disabled:opacity-50"
                >
                  {startingLoading ? <Spinner size="sm" /> : tr('Vào phòng thi (Toàn màn hình)', 'Enter Exam (Fullscreen)')}
                </button>
              )}
            </div>
          </form>
        </div>
        );
      })()}
    </div>
  );
}
