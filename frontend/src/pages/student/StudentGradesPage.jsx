import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { studentAPI, fetchAllPages } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import { PageBannerHeader } from '../../components/CmcBrand';

// Map 10-point score to Vietnamese university credit letter grade and 4.0 GPA scale.
function calculateScale(score10, tr) {
  if (score10 === null || score10 === undefined || isNaN(score10)) {
    return {
      letter: '—',
      scale4: null,
      status: tr('Chưa có điểm', 'Not graded'),
      badge: 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  const s = Number(score10);
  if (s >= 8.5) return { letter: 'A', scale4: 4.0, status: tr('Đạt (Xuất sắc)', 'Pass (Excellent)'), badge: 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' };
  if (s >= 8.0) return { letter: 'B+', scale4: 3.5, status: tr('Đạt (Giỏi)', 'Pass (Very Good)'), badge: 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800' };
  if (s >= 7.0) return { letter: 'B', scale4: 3.0, status: tr('Đạt (Khá)', 'Pass (Good)'), badge: 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800' };
  if (s >= 6.5) return { letter: 'C+', scale4: 2.5, status: tr('Đạt (Trung bình khá)', 'Pass (Fair)'), badge: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' };
  if (s >= 5.5) return { letter: 'C', scale4: 2.0, status: tr('Đạt (Trung bình)', 'Pass (Average)'), badge: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' };
  if (s >= 5.0) return { letter: 'D+', scale4: 1.5, status: tr('Đạt (Trung bình yếu)', 'Pass (Below Average)'), badge: 'bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800' };
  if (s >= 4.0) return { letter: 'D', scale4: 1.0, status: tr('Đạt (Yếu)', 'Pass (Weak)'), badge: 'bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800' };
  return { letter: 'F', scale4: 0.0, status: tr('Không đạt (Thi lại)', 'Fail (Retake)'), badge: 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' };
}

export default function StudentGradesPage() {
  const navigate = useNavigate();
  const { tr } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState([]);
  const [availableExams, setAvailableExams] = useState([]);
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [chartView, setChartView] = useState('subjects');
  const [chartScope, setChartScope] = useState('graded'); // 'graded' | 'all'
  const [chartSort, setChartSort] = useState('highest'); // 'highest' | 'lowest' | 'default'
  const [showAllChartRows, setShowAllChartRows] = useState(false);
  const [tableFilter, setTableFilter] = useState('all'); // 'all' | 'graded' | 'pending'
  const [tableSearch, setTableSearch] = useState('');

  const [simCredits, setSimCredits] = useState(12);
  const [simTargetGrade, setSimTargetGrade] = useState('3.5');

  const loadAcademicData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [attRes, exRes] = await Promise.allSettled([
        fetchAllPages(studentAPI.listAttempts, 'attempts'),
        fetchAllPages(studentAPI.getAvailableExams, 'exams'),
      ]);

      if (attRes.status === 'fulfilled') {
        setAttempts(attRes.value || []);
      }
      if (exRes.status === 'fulfilled') {
        setAvailableExams(exRes.value || []);
      }
      setLoadedAt(Date.now());
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAcademicData();
    });
    return () => {
      active = false;
    };
  }, [loadAcademicData]);

  useLiveRefresh(() => loadAcademicData({ silent: true }));

  const processedCourses = useMemo(() => {
    const now = new Date(loadedAt);
    const map = new Map();

    const scaleToTen = (rawScore, maxPoints) => {
      if (rawScore === null || rawScore === undefined || Number.isNaN(Number(rawScore))) return null;
      const raw = Number(rawScore);
      const max = Number(maxPoints);
      if (max > 0) {
        return Math.round(((raw / max) * 10) * 100) / 100;
      }
      return Math.round(raw * 100) / 100;
    };

    availableExams.forEach((ex) => {
      const isPastDeadline = new Date(ex.end_time) < now;
      const att = ex.attempt || null;
      const rawScore = att?.score !== undefined && att?.score !== null ? att.score : ex.score;
      const isCompleted = ex.attempt_status === 'submitted' || att?.status === 'completed';
      const isInProgress = ex.attempt_status === 'in_progress' || ex.attempt_status === 'time_up';
      const isClosedUnattempted = isPastDeadline && (ex.attempt_status === 'not_attempted' || !ex.attempt_status);

      map.set(ex.id, {
        examId: ex.id,
        code: ex.exam_code || `EX-${ex.id}`,
        title: ex.title,
        duration: ex.duration,
        totalPoints: Number(ex.total_points) || 0,
        endTime: ex.end_time,
        credits: 3,
        attemptStatus: ex.attempt_status || 'not_attempted',
        score10: isCompleted ? scaleToTen(rawScore, ex.total_points) : null,
        attemptId: att?.id || ex.attempt_id || null,
        isClosedUnattempted,
        isInProgress,
        isCompleted,
      });
    });

    attempts.forEach((att) => {
      const existing = map.get(att.exam_id) || {
        examId: att.exam_id,
        code: att.exam_code || `EX-${att.exam_id}`,
        title: att.exam_title || tr(`Đề thi #${att.exam_id}`, `Exam #${att.exam_id}`),
        credits: 3,
        duration: att.exam_duration || 45,
        totalPoints: Number(att.total_points) || 0,
      };

      const resolvedTotalPoints = Number(att.total_points) || existing.totalPoints || 0;
      const isCompleted = att.status === 'completed';
      const rawScore = isCompleted ? att.score : null;
      const scaled = isCompleted ? scaleToTen(rawScore, resolvedTotalPoints) : existing.score10;

      map.set(att.exam_id, {
        ...existing,
        totalPoints: resolvedTotalPoints,
        attemptId: att.id,
        score10: scaled,
        isCompleted,
        isInProgress: !isCompleted,
        isClosedUnattempted: false,
        attemptStatus: isCompleted ? 'submitted' : 'in_progress',
      });
    });

    return Array.from(map.values()).map((course) => {
      const finalScore = course.isCompleted ? course.score10 : null;
      const gradeInfo = course.isClosedUnattempted
        ? {
          letter: '—',
          scale4: null,
          status: tr('Đã đóng (Chưa dự thi)', 'Closed (Not Attempted)'),
          badge: 'bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
        }
        : course.isInProgress
          ? {
            letter: '—',
            scale4: null,
            status: tr('Đang làm bài', 'In Progress'),
            badge: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
          }
          : calculateScale(finalScore, tr);
      const isFailed = finalScore !== null && finalScore < 4.0;

      return {
        ...course,
        finalScore,
        isMissed: false,
        ...gradeInfo,
        isFailed,
      };
    });
  }, [availableExams, attempts, loadedAt, tr]);

  const stats = useMemo(() => {
    const evaluatedCourses = processedCourses.filter((c) => c.isCompleted && c.finalScore !== null);
    const completedPassed = evaluatedCourses.filter((c) => c.finalScore >= 4.0);
    const failedCourses = evaluatedCourses.filter((c) => c.isFailed);

    const totalCredits = evaluatedCourses.reduce((acc, c) => acc + c.credits, 0);
    const earnedCredits = completedPassed.reduce((acc, c) => acc + c.credits, 0);

    const totalWeightedPoints4 = evaluatedCourses.reduce((acc, c) => acc + ((c.scale4 ?? 0) * c.credits), 0);
    const cpa4 = totalCredits > 0 ? (totalWeightedPoints4 / totalCredits).toFixed(2) : '0.00';

    const totalWeightedPoints10 = evaluatedCourses.reduce((acc, c) => acc + ((c.finalScore ?? 0) * c.credits), 0);
    const cpa10 = totalCredits > 0 ? (totalWeightedPoints10 / totalCredits).toFixed(2) : '0.00';

    let graduationRank = tr('Chưa đủ điều kiện', 'Not Yet Eligible');
    let rankBadge = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    const cpaNum = Number(cpa4);

    if (totalCredits > 0) {
      if (cpaNum >= 3.6) {
        graduationRank = tr('Bằng Xuất sắc', 'Excellent Degree');
        rankBadge = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
      } else if (cpaNum >= 3.2) {
        graduationRank = tr('Bằng Giỏi', 'Very Good Degree');
        rankBadge = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
      } else if (cpaNum >= 2.5) {
        graduationRank = tr('Bằng Khá', 'Good Degree');
        rankBadge = 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800';
      } else if (cpaNum >= 2.0) {
        graduationRank = tr('Bằng Trung bình', 'Average Degree');
        rankBadge = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
      } else {
        graduationRank = tr('Cảnh báo: Dưới chuẩn 2.0', 'Warning: Below 2.0');
        rankBadge = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
      }
    }

    let warningLevel = 0;
    let warningText = tr('Tình trạng học vụ: Bình thường', 'Academic Standing: Good Standing');

    const failCount = failedCourses.length;

    if (totalCredits > 0) {
      if (failCount >= 3 || cpaNum < 1.2) {
        warningLevel = 3;
        warningText = tr(
          'CẢNH BÁO HỌC VỤ MỨC 3 (Nguy cơ buộc thôi học)',
          'ACADEMIC WARNING LEVEL 3 (Risk of Academic Dismissal)'
        );
      } else if (failCount === 2 || cpaNum < 1.6) {
        warningLevel = 2;
        warningText = tr(
          'Cảnh báo học vụ Mức 2 (Nguy cơ đình chỉ học phần)',
          'Academic Warning Level 2 (Risk of Course Suspension)'
        );
      } else if (failCount === 1 || cpaNum < 2.0) {
        warningLevel = 1;
        warningText = tr(
          'Cảnh báo học vụ Mức 1 (Cần cải thiện điểm)',
          'Academic Warning Level 1 (Grade Improvement Needed)'
        );
      }
    }

    const distribution = [
      { key: 'A', tier: tr('Xuất sắc (A)', 'Excellent (A)'), letter: 'A', scale4: '4.0', count: processedCourses.filter((c) => c.letter === 'A').length, color: 'bg-emerald-500' },
      { key: 'B+', tier: tr('Giỏi (B+)', 'Very Good (B+)'), letter: 'B+', scale4: '3.5', count: processedCourses.filter((c) => c.letter === 'B+').length, color: 'bg-blue-500' },
      { key: 'B', tier: tr('Khá (B)', 'Good (B)'), letter: 'B', scale4: '3.0', count: processedCourses.filter((c) => c.letter === 'B').length, color: 'bg-indigo-500' },
      { key: 'C+', tier: tr('TB Khá (C+)', 'Fair (C+)'), letter: 'C+', scale4: '2.5', count: processedCourses.filter((c) => c.letter === 'C+').length, color: 'bg-amber-500' },
      { key: 'C', tier: tr('Trung bình (C)', 'Average (C)'), letter: 'C', scale4: '2.0', count: processedCourses.filter((c) => c.letter === 'C').length, color: 'bg-amber-600' },
      { key: 'D', tier: tr('Yếu (D/D+)', 'Weak (D/D+)'), letter: 'D/D+', scale4: '1.0-1.5', count: processedCourses.filter((c) => c.letter === 'D' || c.letter === 'D+').length, color: 'bg-orange-500' },
      { key: 'F', tier: tr('Không đạt / Bỏ lỡ (F)', 'Fail / Missed (F)'), letter: 'F', scale4: '0.0', count: failedCourses.length, color: 'bg-rose-500' },
      { key: 'pending', tier: tr('Chưa có điểm / Đang học', 'Ungraded / In Progress'), letter: '—', scale4: '—', count: processedCourses.filter((c) => c.finalScore === null).length, color: 'bg-slate-400' },
    ];

    return {
      cpa4,
      cpa10,
      totalCredits,
      earnedCredits,
      failedCourses,
      failCount,
      graduationRank,
      rankBadge,
      warningLevel,
      warningText,
      evaluatedCount: evaluatedCourses.length,
      evaluatedCourses,
      distribution,
    };
  }, [processedCourses, tr]);

  const simulatedCPA = useMemo(() => {
    const currentCredits = stats.totalCredits;
    const currentPoints = Number(stats.cpa4) * currentCredits;
    const newCredits = Number(simCredits) || 0;
    const targetScale = Number(simTargetGrade) || 0;

    const totalSimCredits = currentCredits + newCredits;
    if (totalSimCredits === 0) return '0.00';

    return ((currentPoints + targetScale * newCredits) / totalSimCredits).toFixed(2);
  }, [stats.totalCredits, stats.cpa4, simCredits, simTargetGrade]);

  const pendingCount = useMemo(
    () => processedCourses.filter((c) => c.finalScore === null || c.finalScore === undefined).length,
    [processedCourses]
  );

  const chartCourses = useMemo(() => {
    const base =
      chartScope === 'graded'
        ? processedCourses.filter((c) => c.finalScore !== null && c.finalScore !== undefined)
        : [...processedCourses];

    if (chartSort === 'highest') {
      return [...base].sort((a, b) => {
        const aVal = a.finalScore === null || a.finalScore === undefined ? -1 : Number(a.scale4 ?? 0) * 100 + Number(a.finalScore ?? 0);
        const bVal = b.finalScore === null || b.finalScore === undefined ? -1 : Number(b.scale4 ?? 0) * 100 + Number(b.finalScore ?? 0);
        return bVal - aVal;
      });
    }
    if (chartSort === 'lowest') {
      return [...base].sort((a, b) => {
        const aVal = a.finalScore === null || a.finalScore === undefined ? 9999 : Number(a.scale4 ?? 0) * 100 + Number(a.finalScore ?? 0);
        const bVal = b.finalScore === null || b.finalScore === undefined ? 9999 : Number(b.scale4 ?? 0) * 100 + Number(b.finalScore ?? 0);
        return aVal - bVal;
      });
    }
    return base;
  }, [processedCourses, chartScope, chartSort]);

  const visibleChartCourses = showAllChartRows ? chartCourses : chartCourses.slice(0, 8);

  const filteredTableCourses = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return processedCourses.filter((c) => {
      if (tableFilter === 'graded' && (c.finalScore === null || c.finalScore === undefined)) return false;
      if (tableFilter === 'pending' && c.finalScore !== null && c.finalScore !== undefined) return false;
      if (q) {
        return (
          String(c.code || '').toLowerCase().includes(q) ||
          String(c.title || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [processedCourses, tableFilter, tableSearch]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* CMC Branded Page Banner Header */}
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · HỌC BẠ & TÍCH LŨY', 'CMC UNIVERSITY · TRANSCRIPT & GPA')}
        title={tr('Bảng Điểm & Học Bạ Sinh Viên', 'Student Grades & Academic Transcript')}
        description={tr(
          'Dữ liệu kết quả khảo thí thực tế từ cơ sở dữ liệu hệ thống · Quy đổi tự động thang điểm 4 và thang điểm 10.',
          'Live exam records from the university database · Automatically converted between 4.0 GPA and 10-point scales.'
        )}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
          </svg>
        }
        actions={
          <button
            onClick={handlePrint}
            className="btn-secondary btn-sm flex items-center gap-1.5"
            title={tr('In bảng điểm học vụ', 'Print academic transcript')}
          >
            <svg className="w-4 h-4 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
            </svg>
            <span>{tr('In bảng điểm', 'Print Transcript')}</span>
          </button>
        }
      />

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : (
        <>
          {/* Academic Warning Notification Banner */}
          {stats.warningLevel > 0 ? (
            <div className={`p-4 rounded-xl border flex items-start justify-between gap-3 shadow-sm ${stats.warningLevel === 3
              ? 'bg-rose-50 border-rose-300 dark:bg-rose-950/60 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              : stats.warningLevel === 2
                ? 'bg-orange-50 border-orange-200 dark:bg-orange-950/50 dark:border-orange-800 text-orange-900 dark:text-orange-200'
                : 'bg-amber-50 border-amber-200 dark:bg-amber-950/50 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              }`}>
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div>
                  <h4 className="font-bold text-sm">{stats.warningText}</h4>
                  <p className="text-xs mt-1 leading-relaxed opacity-90">
                    {tr('Bạn hiện có', 'You currently have')}{' '}
                    <strong>
                      {stats.failCount} {tr('bài thi', stats.failCount === 1 ? 'exam' : 'exams')}
                    </strong>{' '}
                    {tr(
                      'chưa đạt (< 4.0 điểm hoặc đã bỏ lỡ kỳ thi). Theo quy chế đào tạo tín chỉ, sinh viên cần sớm đăng ký thi lại hoặc liên hệ giảng viên học phần để gỡ điểm.',
                      'not passed (< 4.0 points or missed). Under credit-based academic regulations, please register for a retake or contact your instructor promptly to improve your grade.'
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="font-semibold">{tr('Tình trạng học vụ: Bình thường', 'Academic Standing: Good Standing')}</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  &mdash; {tr('Bạn đang duy trì tiến độ học tập tốt và không nợ môn thi nào.', 'You are maintaining strong academic progress with no failed exams.')}
                </span>
              </div>
            </div>
          )}

          {/* Top 4 Performance Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Card 1: CPA */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                {tr('Điểm tích lũy (CPA)', 'Cumulative GPA (CPA)')}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-blue-600 dark:text-blue-400">
                  {stats.cpa4}
                </span>
                <span className="text-xs text-slate-400 font-medium">/ 4.0</span>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 ml-auto">
                  ({stats.cpa10} / 10)
                </span>
              </div>
              <div className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Dựa trên', 'Based on')}{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {stats.evaluatedCount} {tr('môn thi', stats.evaluatedCount === 1 ? 'exam' : 'exams')}
                </strong>{' '}
                {tr('trong hệ thống', 'in the system')}
              </div>
            </div>

            {/* Card 2: Tự động Xếp loại Học Lực */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                {tr('Xếp loại học lực dự kiến', 'Projected Classification')}
              </div>
              <div className="mt-2">
                <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold border ${stats.rankBadge}`}>
                  {stats.graduationRank}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {tr('Xếp hạng tự động theo Quy chế tín chỉ Bộ GD&ĐT', 'Automatically calculated under MOET credit regulations')}
              </p>
            </div>

            {/* Card 3: Tín chỉ tích lũy */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                {tr('Tín chỉ tích lũy (Đạt)', 'Credits Earned (Passed)')}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                  {stats.earnedCredits}
                </span>
                <span className="text-xs text-slate-400 font-medium">/ {stats.totalCredits || 120} {tr('TC', 'cr')}</span>
              </div>
              <div className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Môn đạt:', 'Pass rate:')}{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {stats.totalCredits > 0 ? Math.round((stats.earnedCredits / stats.totalCredits) * 100) : 100}%
                </strong>
              </div>
            </div>

            {/* Card 4: Số môn trượt / cần thi lại */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                {tr('Môn nợ / Cần thi lại', 'Failed / Retake Needed')}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`text-3xl font-extrabold ${stats.failCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {stats.failCount}
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  {tr('học phần', stats.failCount === 1 ? 'course' : 'courses')}
                </span>
              </div>
              <div className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                {stats.failCount > 0
                  ? tr('Cần cải thiện / thi lại', 'Retake / improvement needed')
                  : tr('Không có môn nào trượt', 'No failed courses')}
              </div>
            </div>
          </div>

          {/* Biểu đồ trực quan GPA & Điểm Học Phần (Interactive SVG Chart & Distribution) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                  <span>{tr('Biểu Đồ Xu Hướng Điểm & Học Lực Khảo Thí', 'Score Trend & Academic Performance Chart')}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    {tr('Thang 4.0 & Hệ 10', '4.0 & 10-Point Scales')}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Dữ liệu trực tiếp từ cơ sở dữ liệu các bài thi đã làm và bài thi được phân quyền',
                    'Live data from completed and assigned exams in the database'
                  )}
                </p>
              </div>

              {/* View Mode Switcher */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setChartView('subjects')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${chartView === 'subjects'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                >
                  {tr('Từng môn học', 'By Course')}
                </button>
                <button
                  type="button"
                  onClick={() => setChartView('distribution')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${chartView === 'distribution'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                >
                  {tr('Phân bố học lực', 'Grade Distribution')}
                </button>
              </div>
            </div>

            {chartView === 'subjects' ? (
              <div className="space-y-4">
                {/* Filter, Sort & Legend Strip */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => {
                          setChartScope('graded');
                          setShowAllChartRows(false);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          chartScope === 'graded'
                            ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tr(`Đã có điểm (${stats.evaluatedCount})`, `Graded (${stats.evaluatedCount})`)}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChartScope('all');
                          setShowAllChartRows(false);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          chartScope === 'all'
                            ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tr(`Tất cả (${processedCourses.length})`, `All (${processedCourses.length})`)}
                      </button>
                    </div>

                    <select
                      value={chartSort}
                      onChange={(e) => setChartSort(e.target.value)}
                      aria-label={tr('Sắp xếp biểu đồ', 'Sort chart')}
                      className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    >
                      <option value="highest">{tr('Sắp xếp: Điểm cao → thấp', 'Sort: Highest → Lowest')}</option>
                      <option value="lowest">{tr('Sắp xếp: Điểm thấp → cao', 'Sort: Lowest → Highest')}</option>
                      <option value="default">{tr('Sắp xếp: Theo danh sách môn', 'Sort: Default order')}</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-medium flex-wrap text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                      {tr('Giỏi/XS (≥3.5)', 'Excellent (≥3.5)')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 inline-block" />
                      {tr('Khá/TB (≥2.0)', 'Good/Avg (≥2.0)')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                      {tr('Yếu (1.0–1.5)', 'Weak (1.0–1.5)')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                      {tr('Chưa đạt (<1.0)', 'Fail (<1.0)')}
                    </span>
                  </div>
                </div>

                {/* Scalable Responsive Horizontal Bar Chart */}
                {chartCourses.length === 0 ? (
                  <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 space-y-2">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {chartScope === 'graded'
                        ? tr('Bạn chưa có bài thi nào hoàn thành để vẽ biểu đồ điểm.', 'No completed exams with grades yet.')
                        : tr('Chưa có môn thi nào trong hệ thống.', 'No exams available yet.')}
                    </p>
                    {chartScope === 'graded' && pendingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setChartScope('all')}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {tr(`Xem ${pendingCount} môn đang chờ điểm / mở thi`, `View ${pendingCount} pending / available exams`)}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Scale Legend Header for md+ screens */}
                    <div className="hidden md:grid md:grid-cols-12 gap-3 px-3 text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500">
                      <div className="col-span-4">{tr('MÔN HỌC / ĐỀ THI', 'COURSE / EXAM')}</div>
                      <div className="col-span-5 relative flex justify-between">
                        <span>0.0</span>
                        <span className="text-rose-400">1.0</span>
                        <span className="text-amber-500">2.0</span>
                        <span className="text-emerald-500">3.2</span>
                        <span>4.0</span>
                      </div>
                      <div className="col-span-3 text-right">{tr('HỆ 4 · HỆ 10', '4.0 · 10-PT')}</div>
                    </div>

                    <div className={`space-y-2 ${showAllChartRows && chartCourses.length > 10 ? 'max-h-[480px] overflow-y-auto pr-1' : ''}`}>
                      {visibleChartCourses.map((c) => {
                        const isPending = c.finalScore === null || c.finalScore === undefined;
                        const val4 = isPending ? 0 : Math.max(0, Math.min(4, Number(c.scale4 ?? 0)));
                        const pct = isPending ? 0 : Math.max(4, Math.round((val4 / 4.0) * 100));
                        const barGradient = isPending
                          ? 'bg-slate-300 dark:bg-slate-700'
                          : c.isMissed || c.isFailed
                            ? 'bg-gradient-to-r from-rose-500 to-rose-400'
                            : val4 >= 3.5
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                              : val4 >= 2.0
                                ? 'bg-gradient-to-r from-[#0055B8] to-[#009FE3]'
                                : 'bg-gradient-to-r from-amber-500 to-orange-400';

                        const clickable = (c.isCompleted && c.attemptId) || c.isInProgress;
                        const handleRowClick = () => {
                          if (c.isCompleted && c.attemptId) {
                            navigate(`/student/attempts/${c.attemptId}/result`);
                          } else if (c.isInProgress) {
                            navigate(`/student/exam/${c.examId}/take`);
                          }
                        };

                        return (
                          <div
                            key={c.examId}
                            onClick={clickable ? handleRowClick : undefined}
                            role={clickable ? 'button' : undefined}
                            tabIndex={clickable ? 0 : undefined}
                            onKeyDown={
                              clickable
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleRowClick();
                                    }
                                  }
                                : undefined
                            }
                            title={`${c.code} · ${c.title}`}
                            className={`grid grid-cols-1 md:grid-cols-12 items-center gap-2 md:gap-3 px-3 py-2.5 rounded-xl border transition-all ${
                              isPending
                                ? 'border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/30'
                                : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0D1A30] hover:border-blue-300 dark:hover:border-blue-700/80'
                            } ${clickable ? 'cursor-pointer hover:shadow-sm' : ''}`}
                          >
                            {/* Course Code + Readable Full Title */}
                            <div className="md:col-span-4 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex-shrink-0">
                                  {c.code}
                                </span>
                                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {c.title}
                                </span>
                              </div>
                            </div>

                            {/* Horizontal Bar Track with 1.0 / 2.0 / 3.2 Threshold Markers */}
                            <div className="md:col-span-5">
                              <div className="relative h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden border border-slate-200/60 dark:border-slate-700/60">
                                {/* Reference tick markers: 1.0 (25%), 2.0 (50%), 3.2 (80%) */}
                                <span aria-hidden="true" className="absolute top-0 bottom-0 left-[25%] w-px bg-rose-400/35 z-10" />
                                <span aria-hidden="true" className="absolute top-0 bottom-0 left-[50%] w-px bg-amber-400/45 z-10" />
                                <span aria-hidden="true" className="absolute top-0 bottom-0 left-[80%] w-px bg-emerald-400/50 z-10" />
                                {!isPending && (
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${barGradient}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                )}
                              </div>
                            </div>

                            {/* Score Readout */}
                            <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-2 text-xs">
                              {isPending ? (
                                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${c.badge}`}>
                                  {c.status}
                                </span>
                              ) : (
                                <>
                                  <span className="font-mono font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                    {val4.toFixed(1)}{' '}
                                    <span className="text-blue-600 dark:text-sky-400">({c.letter})</span>
                                  </span>
                                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                    {Number(c.finalScore).toFixed(2)}/10
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Pagination / Pending summary strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div className="text-slate-500 dark:text-slate-400">
                        {chartScope === 'graded' && pendingCount > 0 ? (
                          <span>
                            {tr(
                              `Đang ẩn ${pendingCount} môn chưa có điểm / đang chờ thi để biểu đồ gọn gàng.`,
                              `Hiding ${pendingCount} ungraded / pending exams to keep the chart readable.`
                            )}{' '}
                            <button
                              type="button"
                              onClick={() => setChartScope('all')}
                              className="font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                            >
                              {tr('Hiện tất cả', 'Show all')}
                            </button>
                          </span>
                        ) : (
                          <span>
                            {tr(
                              `Đang hiển thị ${visibleChartCourses.length}/${chartCourses.length} môn.`,
                              `Showing ${visibleChartCourses.length} of ${chartCourses.length} exams.`
                            )}
                          </span>
                        )}
                      </div>
                      {chartCourses.length > 8 && (
                        <button
                          type="button"
                          onClick={() => setShowAllChartRows((v) => !v)}
                          className="btn-secondary btn-sm text-xs"
                        >
                          {showAllChartRows
                            ? tr('Thu gọn (Top 8)', 'Show less (Top 8)')
                            : tr(`Xem thêm ${chartCourses.length - 8} môn nữa`, `Show ${chartCourses.length - 8} more`)}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Grade Tier Distribution View */
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {stats.distribution.map((tier) => {
                    const percent = processedCourses.length > 0
                      ? Math.round((tier.count / processedCourses.length) * 100)
                      : 0;

                    return (
                      <div
                        key={tier.key}
                        className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${tier.color}`}></span>
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                {tier.tier}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                              {tr('Hệ 4:', '4.0 scale:')} {tier.scale4}
                            </span>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                              {tier.count}
                            </span>
                            <span className="text-[11px] text-slate-400 block font-mono">
                              {percent}%
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
                          <div className={`h-full rounded-full ${tier.color}`} style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Action Required: Failed & Missed Exams List */}
          {stats.failedCourses.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-900/60 p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <svg className="w-5 h-5 text-rose-600 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400">
                  {tr('Danh Sách Môn Thi Cần Đăng Ký Thi Lại Hoặc Phúc Khảo', 'Exams Requiring Retake or Grade Appeal')}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-rose-100 dark:border-rose-900/40 text-left font-semibold text-rose-800 dark:text-rose-300">
                      <th className="py-2 px-3 whitespace-nowrap">{tr('Mã đề', 'Exam Code')}</th>
                      <th className="py-2 px-3">{tr('Tên môn thi', 'Exam Title')}</th>
                      <th className="py-2 px-3 text-center whitespace-nowrap">{tr('Tình trạng', 'Status')}</th>
                      <th className="py-2 px-3 text-center whitespace-nowrap">{tr('Điểm số', 'Score')}</th>
                      <th className="py-2 px-3 text-right whitespace-nowrap">{tr('Thao tác', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-50 dark:divide-rose-950/60">
                    {stats.failedCourses.map((c) => (
                      <tr key={c.examId}>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">{c.code}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{c.title}</td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {c.isMissed ? (
                            <span className="inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 whitespace-nowrap">
                              {tr('Bỏ lỡ kỳ thi (Quá hạn)', 'Missed Exam (Expired)')}
                            </span>
                          ) : (
                            <span className="inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 whitespace-nowrap">
                              {tr('Không đạt (< 4.0 điểm)', 'Failed (< 4.0 pts)')}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-rose-600 dark:text-rose-400 font-mono whitespace-nowrap">
                          {c.finalScore !== null ? Number(c.finalScore).toFixed(2) : '0.00'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {c.attemptId ? (
                            <Link
                              to={`/student/attempts/${c.attemptId}/result`}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {tr('Xem bài làm & Phúc khảo', 'Review & Appeal')} &rarr;
                            </Link>
                          ) : (
                            <span className="text-slate-400 text-xs">{tr('Liên hệ phòng Đào tạo', 'Contact Academic Affairs')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Interactive GPA Simulator (Dự Báo Kéo Điểm) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('Công Cụ Dự Báo Kéo Điểm & Nâng Hạng Tốt Nghiệp (GPA Simulator)', 'GPA Projection & Graduation Rank Simulator')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Thử tính xem nếu kỳ tới bạn đạt mức điểm mục tiêu thì CPA tích lũy sẽ tăng lên bao nhiêu',
                    'Estimate how your cumulative CPA will improve if you reach your target grade next semester'
                  )}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-center">
                <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">{tr('CPA Dự kiến:', 'Projected CPA:')} </span>
                <span className="text-base font-extrabold text-blue-700 dark:text-blue-300 ml-1">
                  {simulatedCPA} / 4.0
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-lg border border-slate-100 dark:border-slate-800">
              <div>
                <label className="label">{tr('Số tín chỉ dự kiến học kỳ tới', 'Planned Credits Next Semester')}</label>
                <input
                  type="number"
                  min="3"
                  max="30"
                  value={simCredits}
                  onChange={(e) => setSimCredits(parseInt(e.target.value, 10) || 0)}
                  className="input h-9 text-xs"
                />
              </div>
              <div>
                <label className="label">{tr('Điểm trung bình kỳ vọng kỳ tới', 'Target Average Grade Next Semester')}</label>
                <select
                  value={simTargetGrade}
                  onChange={(e) => setSimTargetGrade(e.target.value)}
                  className="input h-9 text-xs"
                >
                  <option value="4.0">{tr('Điểm A (4.0 - Xuất sắc / 8.5 - 10)', 'Grade A (4.0 - Excellent / 8.5 - 10)')}</option>
                  <option value="3.5">{tr('Điểm B+ (3.5 - Giỏi / 8.0 - 8.4)', 'Grade B+ (3.5 - Very Good / 8.0 - 8.4)')}</option>
                  <option value="3.0">{tr('Điểm B (3.0 - Khá / 7.0 - 7.9)', 'Grade B (3.0 - Good / 7.0 - 7.9)')}</option>
                  <option value="2.5">{tr('Điểm C+ (2.5 - Trung bình khá / 6.5 - 6.9)', 'Grade C+ (2.5 - Fair / 6.5 - 6.9)')}</option>
                  <option value="2.0">{tr('Điểm C (2.0 - Trung bình / 5.5 - 6.4)', 'Grade C (2.0 - Average / 5.5 - 6.4)')}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Full Academic Transcript Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('Bảng Điểm Chi Tiết Tất Cả Các Môn Khảo Thí', 'Detailed Academic Transcript')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr(
                    `Hiển thị ${filteredTableCourses.length}/${processedCourses.length} môn · Bấm vào dòng đã nộp để xem chi tiết điểm`,
                    `Showing ${filteredTableCourses.length} of ${processedCourses.length} exams · Click a submitted row to review`
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                  {[
                    { id: 'all', label: tr(`Tất cả (${processedCourses.length})`, `All (${processedCourses.length})`) },
                    { id: 'graded', label: tr(`Có điểm (${stats.evaluatedCount})`, `Graded (${stats.evaluatedCount})`) },
                    { id: 'pending', label: tr(`Chờ thi (${pendingCount})`, `Pending (${pendingCount})`) },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTableFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        tableFilter === tab.id
                          ? 'bg-[#0055B8] text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder={tr('Tìm mã đề hoặc tên môn...', 'Search code or title...')}
                  className="input h-8 w-full sm:w-48 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-100/60 dark:bg-slate-800/30 text-left text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <th className="px-4 py-2.5 whitespace-nowrap">{tr('Mã đề', 'Exam Code')}</th>
                    <th className="px-4 py-2.5">{tr('Tên môn học / kỳ thi', 'Course / Exam Title')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">{tr('Số TC', 'Credits')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">{tr('Thời lượng', 'Duration')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">{tr('Điểm hệ 10', '10-Pt Score')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">{tr('Điểm chữ', 'Letter')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">{tr('Hệ 4', '4.0 Scale')}</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap min-w-[160px]">{tr('Trạng thái', 'Status')}</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">{tr('Chi tiết', 'Details')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTableCourses.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-slate-500">
                        {tr('Không có môn học nào khớp bộ lọc hiện tại.', 'No exams match the current filter.')}
                      </td>
                    </tr>
                  ) : (
                    filteredTableCourses.map((c) => (
                      <tr key={c.examId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {c.code}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {c.title}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {c.credits}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {c.duration} {tr('phút', 'min')}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                          {c.finalScore !== null ? Number(c.finalScore).toFixed(2) : '—'}
                        </td>
                        <td className="px-4 py-3 text-center font-bold whitespace-nowrap">
                          {c.letter}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {c.scale4 !== null && c.scale4 !== undefined ? Number(c.scale4).toFixed(1) : '—'}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap min-w-[160px]">
                          <span className={`inline-flex items-center justify-center px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap leading-none ${c.badge}`}>
                            {c.isMissed ? tr('Bỏ lỡ kỳ thi', 'Missed Exam') : c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {c.isCompleted && c.attemptId ? (
                            <Link
                              to={`/student/attempts/${c.attemptId}/result`}
                              className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                            >
                              {tr('Xem điểm', 'View Score')}
                            </Link>
                          ) : c.isInProgress ? (
                            <Link
                              to={`/student/exam/${c.examId}/take`}
                              className="text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                            >
                              {tr('Làm tiếp', 'Resume')}
                            </Link>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
