import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { scheduleAPI, teacherAPI } from '../api/endpoints';
import { getServerNowMs } from '../api/axios';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { PageBannerHeader } from '../components/CmcBrand';

function formatCountdown(totalSeconds, tr) {
  if (totalSeconds <= 0) return '00:00:00';
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    const dayUnit = days === 1 ? tr('ngày', 'day') : tr('ngày', 'days');
    return `${days} ${dayUnit} ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function formatDateTime(isoString, locale) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function ExamSchedulePage() {
  const { user } = useAuth();
  const { locale, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const navigate = useNavigate();
  const [data, setData] = useState({ ongoing: [], upcoming: [], past: [], summary: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cloningExamId, setCloningExamId] = useState(null);
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [now, setNow] = useState(() => getServerNowMs());

  const fetchSchedule = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      const res = await scheduleAPI.getSchedule();
      setNow(getServerNowMs());
      setData(res.data);
      if (silent) setError('');
    } catch {
      if (!silent) {
        setError(trRef.current('Không thể tải lịch thi. Vui lòng thử lại sau.', 'Failed to load exam schedule. Please try again later.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchSchedule();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchSchedule]);

  useLiveRefresh(() => fetchSchedule({ silent: true }), { pollIntervalMs: 30000 });

  // Tick every second to update countdowns smoothly (synced with backend server clock)
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(getServerNowMs());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const isTeacher = user?.role === 'teacher';

  const handleQuickClone = async (examId) => {
    if (cloningExamId) return;
    setCloningExamId(examId);
    setError('');
    try {
      const { data: resData } = await teacherAPI.cloneExam(examId, {});
      navigate(`/teacher/exams/${resData.exam.id}`);
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể tạo bản sao đề thi.', 'Failed to clone the exam.'));
    } finally {
      setCloningExamId(null);
    }
  };

  const filterList = useCallback((list) => {
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.exam_code.toLowerCase().includes(q) ||
        (item.classroom_name && item.classroom_name.toLowerCase().includes(q)) ||
        (item.teacher_name && item.teacher_name.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const { allOngoing, allUpcoming, allPast, totalAll } = useMemo(() => {
    const merged = [...(data.ongoing || []), ...(data.upcoming || []), ...(data.past || [])];
    const ongoing = [];
    const upcoming = [];
    const past = [];
    merged.forEach((item) => {
      const startMs = new Date(item.start_time).getTime();
      const endMs = new Date(item.end_time).getTime();
      const liveStatus = now < startMs ? 'upcoming' : now > endMs ? 'past' : 'ongoing';
      const normalized = { ...item, time_status: liveStatus };
      if (liveStatus === 'ongoing') ongoing.push(normalized);
      else if (liveStatus === 'upcoming') upcoming.push(normalized);
      else past.push(normalized);
    });
    return {
      allOngoing: ongoing,
      allUpcoming: upcoming,
      allPast: past,
      totalAll: merged.length,
    };
  }, [data.ongoing, data.upcoming, data.past, now]);

  const ongoingList = useMemo(() => filterList(allOngoing), [allOngoing, filterList]);
  const upcomingList = useMemo(() => filterList(allUpcoming), [allUpcoming, filterList]);
  const pastList = useMemo(() => filterList(allPast), [allPast, filterList]);

  const renderCountdown = (item) => {
    if (item.time_status === 'upcoming') {
      const remainingSec = Math.max(0, Math.floor((new Date(item.start_time).getTime() - now) / 1000));
      return (
        <span className="font-mono text-[#0055B8] bg-[#EBF5FF] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50 px-2.5 py-0.5 rounded-full font-semibold text-xs whitespace-nowrap">
          {tr('Mở sau:', 'Opens in:')} {formatCountdown(remainingSec, tr)}
        </span>
      );
    }
    if (item.time_status === 'ongoing') {
      const remainingSec = Math.max(0, Math.floor((new Date(item.end_time).getTime() - now) / 1000));
      return (
        <span className="font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60 px-2.5 py-0.5 rounded-full font-semibold text-xs whitespace-nowrap">
          {tr('Còn lại:', 'Time left:')} {formatCountdown(remainingSec, tr)}
        </span>
      );
    }
    return (
      <span className="text-slate-600 bg-slate-100 border border-slate-200 dark:bg-[#13223A] dark:text-slate-300 dark:border-[#243B5E] px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap">
        {tr('Đã kết thúc', 'Ended')}
      </span>
    );
  };

  const renderCard = (item) => {
    return (
      <div
        key={item.id}
        className={`group bg-white dark:bg-[#0B1628] rounded-2xl border border-slate-200/90 dark:border-[#182A46] border-l-4 p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#0055B8]/[0.08] hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60 flex flex-col justify-between ${item.time_status === 'ongoing'
          ? 'border-l-emerald-500 ring-1 ring-emerald-500/15'
          : item.time_status === 'upcoming'
            ? 'border-l-[#009FE3]'
            : 'border-l-slate-400 dark:border-l-slate-600 opacity-95'
          }`}
      >
        <div>
          <div className="flex items-start justify-between gap-2.5 mb-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0F264A] dark:text-[#7CD4FF] dark:border-[#1E3F73] rounded-lg">
                {item.exam_code}
              </span>
              {item.requires_password && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                  {tr('Có mật khẩu', 'Password')}
                </span>
              )}
            </div>
            {renderCountdown(item)}
          </div>

          <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 leading-snug mb-1 group-hover:text-[#0055B8] dark:group-hover:text-[#56C8FF] transition-colors">
            {item.title}
          </h3>

          {item.description && (
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mb-3 leading-relaxed">
              {item.description}
            </p>
          )}

          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 mt-3 border-t border-slate-100 dark:border-[#182A46] pt-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Phạm vi:', 'Scope:')}</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 text-right truncate" title={`${item.classroom_name} ${item.classroom_code ? `(${item.classroom_code})` : ''}`}>
                {item.classroom_name} {item.classroom_code && `(${item.classroom_code})`}
              </span>
            </div>
            {!isTeacher && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Giảng viên:', 'Lecturer:')}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200 text-right truncate">{item.teacher_name}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Thời lượng:', 'Duration:')}</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">{item.duration} {tr('phút', 'min')}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Quy mô:', 'Size:')}</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                {item.question_count} {tr('câu', item.question_count === 1 ? 'question' : 'questions')} ({item.total_points} {tr('điểm', 'pts')})
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Thời gian mở:', 'Opens at:')}</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 text-[11px] whitespace-nowrap tabular-nums">
                {formatDateTime(item.start_time, locale)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap flex-shrink-0">{tr('Thời gian đóng:', 'Closes at:')}</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 text-[11px] whitespace-nowrap tabular-nums">
                {formatDateTime(item.end_time, locale)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#182A46]">
          {isTeacher ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to={`/teacher/exams/${item.id}`}
                  className="btn-secondary btn-sm whitespace-nowrap text-center"
                >
                  {tr('Chi tiết đề', 'Exam Details')}
                </Link>
                <Link
                  to={`/teacher/exams/${item.id}/results`}
                  className="btn-primary btn-sm whitespace-nowrap text-center"
                >
                  {tr('Kết quả', 'Results')} ({item.total_attempts})
                </Link>
              </div>
              <button
                type="button"
                onClick={() => handleQuickClone(item.id)}
                disabled={cloningExamId === item.id}
                className="w-full text-center text-xs font-semibold px-3 py-1.5 rounded-xl border border-[#CBE6FF] dark:border-[#1E3F73] text-[#0055B8] dark:text-[#56C8FF] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {cloningExamId === item.id ? tr('Đang sao chép...', 'Cloning...') : tr('Dùng lại đề cho ca thi mới', 'Reuse Exam for New Session')}
              </button>
            </div>
          ) : (
            <div>
              {item.time_status === 'ongoing' && (
                <>
                  {item.attempt_status === 'submitted' ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                        {tr('Đã nộp bài', 'Submitted')} ({tr('Điểm:', 'Score:')} {item.score ?? 'N/A'})
                      </span>
                      {item.attempt_id && (
                        <Link
                          to={`/student/attempts/${item.attempt_id}/result`}
                          className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline whitespace-nowrap"
                        >
                          {tr('Xem chi tiết', 'View Details')}
                        </Link>
                      )}
                    </div>
                  ) : item.attempt_status === 'in_progress' ? (
                    <Link
                      to={`/student/exam/${item.id}/take`}
                      className="btn-success btn-sm w-full font-bold animate-pulse"
                    >
                      {tr('Tiếp tục làm bài', 'Resume Exam')}
                    </Link>
                  ) : item.attempt_status === 'time_up' ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                        {tr('Hết thời gian làm bài', 'Time Expired')}
                      </span>
                      {item.attempt_id && (
                        <Link
                          to={`/student/attempts/${item.attempt_id}/result`}
                          className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline whitespace-nowrap"
                        >
                          {tr('Xem kết quả', 'View Result')}
                        </Link>
                      )}
                    </div>
                  ) : (
                    <Link
                      to={`/student/exam/${item.id}/take`}
                      state={{ requiresPassword: Boolean(item.requires_password), examTitle: item.title }}
                      className="btn-primary btn-sm w-full font-bold"
                    >
                      {tr('Vào phòng thi ngay', 'Enter Exam Room')}
                    </Link>
                  )}
                </>
              )}

              {item.time_status === 'upcoming' && (
                <div className="text-center text-xs text-slate-500 dark:text-slate-400 font-medium py-1.5 bg-slate-50 dark:bg-[#0F1E36] rounded-xl border border-dashed border-slate-200 dark:border-[#243B5E]">
                  {tr('Chưa tới giờ thi', 'Not open yet')}
                </div>
              )}

              {item.time_status === 'past' && (
                <>
                  {(item.attempt_status === 'submitted' || item.attempt_status === 'time_up' || item.attempt_status === 'in_progress') && item.attempt_id ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-700 dark:text-slate-200 font-semibold">
                        {tr('Điểm:', 'Score:')} {item.score !== undefined && item.score !== null ? Number(item.score).toFixed(2) : tr('Đã hết giờ', 'Time expired')}
                      </span>
                      <Link
                        to={`/student/attempts/${item.attempt_id}/result`}
                        className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline whitespace-nowrap"
                      >
                        {tr('Xem bài làm', 'Review Attempt')}
                      </Link>
                    </div>
                  ) : (
                    <div className="text-center text-xs text-slate-400 font-medium py-1">
                      {tr('Không tham gia ca thi này', 'Did not attend this session')}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · LỊCH KHẢO THÍ', 'CMC UNIVERSITY · EXAM SCHEDULE')}
        title={tr('Lịch thi & Thời khóa biểu', 'Exam Schedule & Timetable')}
        description={tr('Theo dõi danh sách ca thi đang mở, sắp diễn ra và lịch sử các kỳ thi của lớp học phần.', 'Track live, upcoming, and past exam sessions across your courses.')}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
          </svg>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr('Tìm theo tên, mã đề, lớp...', 'Search by title, code, class...')}
              className="input text-xs py-1.5 w-52"
            />
            <button
              type="button"
              onClick={fetchSchedule}
              className="btn-secondary btn-sm"
            >
              {tr('Làm mới', 'Refresh')}
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs rounded-xl">
          {error}
        </div>
      )}

      {/* cmcu.edu.vn-inspired Live Schedule Metrics Ribbon (clickable filters) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#003E8A] via-[#006CC4] to-[#009FE3] dark:from-[#071A3F] dark:via-[#0B2D69] dark:to-[#0066B3] text-white p-4 shadow-lg shadow-[#0055B8]/15 border border-white/15">
        <div className="pointer-events-none absolute inset-0 cmc-circuit-grid opacity-60" aria-hidden="true" />
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {[
            { id: 'all', label: tr('Tổng ca thi', 'Total Sessions'), value: totalAll, sub: tr('Tất cả lịch thi', 'All exam sessions'), dot: 'bg-[#FFE84D]' },
            { id: 'ongoing', label: tr('Đang diễn ra', 'Ongoing'), value: allOngoing.length, sub: tr('Đang mở phòng thi', 'Exam room is open'), dot: 'bg-emerald-400 animate-pulse' },
            { id: 'upcoming', label: tr('Sắp diễn ra', 'Upcoming'), value: allUpcoming.length, sub: tr('Chờ tới giờ mở', 'Waiting to open'), dot: 'bg-[#7DD3FC]' },
            { id: 'past', label: tr('Đã kết thúc', 'Ended'), value: allPast.length, sub: tr('Lưu trữ kết quả', 'Archived results'), dot: 'bg-slate-300' },
          ].map((m) => {
            const active = activeTab === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveTab(m.id)}
                className={`rounded-xl px-3.5 py-3 text-left transition-all border ${
                  active
                    ? 'bg-white/22 border-[#FFE84D]/80 shadow-md ring-1 ring-[#FFE84D]/40'
                    : 'bg-white/10 hover:bg-white/16 border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/90">
                    {m.label}
                  </span>
                  <span className={`w-2 h-2 rounded-full ${m.dot}`} />
                </div>
                <div className="mt-1 text-2xl sm:text-[26px] font-extrabold tabular-nums leading-none text-white">
                  {m.value}
                </div>
                <div className="mt-1 text-[10px] text-sky-100/80 truncate">{m.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabs / Filter Badges */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-[#182A46] pb-3 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors ${activeTab === 'all'
            ? 'bg-[#0055B8] text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:bg-[#F0F8FF] hover:text-[#0055B8] dark:hover:bg-[#102038] dark:hover:text-slate-100'
            }`}
        >
          {tr('Tất cả', 'All')} ({totalAll})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ongoing')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${activeTab === 'ongoing'
            ? 'bg-emerald-600 text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300'
            }`}
        >
          <span>{tr('Đang diễn ra', 'Ongoing')}</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeTab === 'ongoing'
            ? 'bg-white/20 text-white'
            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
            }`}>
            {allOngoing.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('upcoming')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${activeTab === 'upcoming'
            ? 'bg-[#0077C8] text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:bg-[#F0F8FF] dark:hover:bg-[#102038] hover:text-[#0055B8] dark:hover:text-[#7CD4FF]'
            }`}
        >
          <span>{tr('Sắp diễn ra', 'Upcoming')}</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeTab === 'upcoming'
            ? 'bg-white/20 text-white'
            : 'bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0F264A] dark:text-[#7CD4FF]'
            }`}>
            {allUpcoming.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('past')}
          className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 ${activeTab === 'past'
            ? 'bg-slate-700 dark:bg-slate-600 text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#102038]'
            }`}
        >
          <span>{tr('Đã kết thúc', 'Ended')}</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${activeTab === 'past'
            ? 'bg-white/20 text-white'
            : 'bg-slate-200 text-slate-700 dark:bg-[#13223A] dark:text-slate-300'
            }`}>
            {allPast.length}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
          {tr('Đang tải lịch thi...', 'Loading exam schedule...')}
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {(activeTab === 'all' || activeTab === 'ongoing') && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
                <h2 className="text-sm font-extrabold text-[#002B5C] dark:text-slate-100 uppercase tracking-wide">
                  {tr('Ca thi đang diễn ra', 'Ongoing Exam Sessions')} ({ongoingList.length})
                </h2>
              </div>
              {ongoingList.length === 0 ? (
                <div className="p-6 bg-white dark:bg-[#0B1628] rounded-2xl border border-dashed border-slate-200 dark:border-[#1E3557] text-center text-xs text-slate-500 dark:text-slate-400 shadow-sm">
                  {tr('Hiện tại không có ca thi nào đang diễn ra.', 'There are currently no ongoing exam sessions.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {ongoingList.map(renderCard)}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'upcoming') && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2.5 h-2.5 rounded-full bg-[#009FE3]" />
                <h2 className="text-sm font-extrabold text-[#002B5C] dark:text-slate-100 uppercase tracking-wide">
                  {tr('Ca thi sắp diễn ra', 'Upcoming Exam Sessions')} ({upcomingList.length})
                </h2>
              </div>
              {upcomingList.length === 0 ? (
                <div className="p-6 bg-white dark:bg-[#0B1628] rounded-2xl border border-dashed border-slate-200 dark:border-[#1E3557] text-center text-xs text-slate-500 dark:text-slate-400 shadow-sm">
                  {tr('Không có ca thi nào sắp diễn ra trong danh sách.', 'No upcoming exam sessions found.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {upcomingList.map(renderCard)}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'past') && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                <h2 className="text-sm font-extrabold text-[#002B5C] dark:text-slate-100 uppercase tracking-wide">
                  {tr('Ca thi đã kết thúc', 'Ended Exam Sessions')} ({pastList.length})
                </h2>
              </div>
              {pastList.length === 0 ? (
                <div className="p-6 bg-white dark:bg-[#0B1628] rounded-2xl border border-dashed border-slate-200 dark:border-[#1E3557] text-center text-xs text-slate-500 dark:text-slate-400 shadow-sm">
                  {tr('Chưa có ca thi nào trong danh sách kết thúc.', 'No ended exam sessions yet.')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {pastList.map(renderCard)}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
