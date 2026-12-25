import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { getServerNowMs } from '../../api/axios';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import LanguageToggle from '../../components/LanguageToggle';
import QuestionMediaView from '../../components/QuestionMediaView';
import RichQuestionText from '../../components/RichQuestionText';
import { getShuffledOptions } from '../../utils/examShuffle';
import {
  getQuestionTypeMeta,
  isOptionSelected,
  normalizeQuestionType,
  toggleChoiceValue,
} from '../../utils/questionParser';
import { readExamFontSize, saveExamFontSize } from '../../utils/userPreferences';

const inFlightStarts = new Map();
const BLUR_VIOLATION_GRACE_MS = 1500;

function getFullscreenElement() {
  if (typeof document === 'undefined') return null;
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

const SUPPORTS_FULLSCREEN =
  typeof document !== 'undefined' &&
  Boolean(document.documentElement?.requestFullscreen || document.documentElement?.webkitRequestFullscreen);

function isMobileOrStandaloneEnv() {
  if (typeof window === 'undefined') return false;
  const standalone = Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      window.navigator?.standalone === true
  );
  const mobileScreen = window.innerWidth < 768;
  return standalone || mobileScreen;
}

async function requestBrowserFullscreen() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  try {
    if (el?.requestFullscreen) {
      await el.requestFullscreen();
      return true;
    }
    if (el?.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function exitBrowserFullscreen() {
  if (typeof document === 'undefined') return;
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }
}

function CountdownTimer({ seconds, deadlineMs, onExpire, onWarning }) {
  const { tr } = useLanguage();
  const [remaining, setRemaining] = useState(Math.max(0, seconds));
  const deadlineRef = useRef(null);
  const expiredRef = useRef(false);
  const warnedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  const onWarningRef = useRef(onWarning);

  useEffect(() => {
    onExpireRef.current = onExpire;
    onWarningRef.current = onWarning;
  }, [onExpire, onWarning]);

  useEffect(() => {
    const safeSec = Math.max(0, seconds);
    const computedDeadline =
      typeof deadlineMs === 'number' && !Number.isNaN(deadlineMs)
        ? deadlineMs
        : getServerNowMs() + safeSec * 1000;
    deadlineRef.current = computedDeadline;
    expiredRef.current = false;
    warnedRef.current = false;

    const syncRemaining = () => {
      if (deadlineRef.current === null) return;
      const next = Math.max(0, Math.ceil((deadlineRef.current - getServerNowMs()) / 1000));
      setRemaining(next);
      if (next > 0 && next <= 60 && !warnedRef.current) {
        warnedRef.current = true;
        onWarningRef.current(true);
      }
      if (next <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onWarningRef.current(false);
        onExpireRef.current();
      }
    };

    syncRemaining();
    const id = setInterval(syncRemaining, 500);
    document.addEventListener('visibilitychange', syncRemaining);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', syncRemaining);
    };
  }, [seconds, deadlineMs]);

  const h = Math.floor(remaining / 3600);
  const m = Math.floor((remaining % 3600) / 60);
  const s = remaining % 60;
  const isUrgent = remaining <= 300;
  const isWarning = remaining <= 60;

  return (
    <div
      className={`flex items-center gap-2 px-3 py-1.5 rounded font-mono font-bold text-sm sm:text-base transition-colors ${isWarning
        ? 'bg-red-100 text-red-800 border border-red-300'
        : isUrgent
          ? 'bg-amber-100 text-amber-800 border border-amber-300'
          : 'bg-slate-100 text-slate-800 border border-slate-200'
        }`}
    >
      <span className="text-xs uppercase font-sans font-medium text-slate-500 hidden sm:inline">
        {tr('Thời gian:', 'Time left:')}
      </span>
      <span>
        {h > 0 ? `${String(h).padStart(2, '0')}:` : ''}
        {String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
      </span>
    </div>
  );
}

function OneMinuteWarningModal({ onDismiss }) {
  const { tr } = useLanguage();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="time-warning-title"
        className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 p-6 text-center shadow-xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
      >
        <h2 id="time-warning-title" className="text-lg font-bold text-red-700 dark:text-red-400">
          {tr('Thông báo sắp hết giờ', 'Less Than 1 Minute Remaining')}
        </h2>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {tr(
            'Thời gian làm bài còn dưới 1 phút. Hệ thống sẽ tự động khóa và thu bài khi đồng hồ về 00:00.',
            'Less than 1 minute remains. The system will automatically lock and submit your exam when the timer reaches 00:00.'
          )}
        </p>
        <button onClick={onDismiss} className="btn-primary mt-5 w-full">
          {tr('Tiếp tục làm bài', 'Continue Exam')}
        </button>
      </div>
    </div>
  );
}

function ViolationWarningModal({ count, maxViolations = 3, reason = '', requiresFullscreen = false, onDismiss }) {
  const { tr } = useLanguage();
  const isFullscreenExit = reason === 'fullscreen_exit';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 p-6 text-center shadow-xl border border-red-300 dark:border-rose-900 space-y-4 text-slate-900 dark:text-slate-100"
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-red-100 dark:bg-rose-950 text-red-700 dark:text-rose-300 font-bold text-lg mb-1">
          !
        </div>
        <h2 className="text-lg font-bold text-red-700 dark:text-red-400">
          {tr('Cảnh báo vi phạm quy chế thi', 'Exam Proctoring Violation Warning')}
        </h2>
        <div className="text-sm text-slate-700 dark:text-slate-300 space-y-2 text-left bg-red-50 dark:bg-rose-950/40 p-3.5 rounded-lg border border-red-200 dark:border-rose-800">
          <p>
            {isFullscreenExit
              ? tr(
                  'Hệ thống phát hiện bạn đã thoát khỏi chế độ Toàn màn hình (Fullscreen) trong lúc làm bài thi.',
                  'The system detected that you exited Fullscreen mode during the exam.'
                )
              : tr(
                  'Hệ thống phát hiện bạn vừa rời khỏi màn hình làm bài thi (Chuyển tab, Alt+Tab hoặc thu nhỏ trình duyệt).',
                  'The system detected that you left the exam screen (switched tabs, Alt+Tab, or minimized the browser).'
                )}
          </p>
          <p className="font-semibold text-red-800 dark:text-red-300">
            {tr(
              `Số lần vi phạm đã ghi nhận: ${count} / ${maxViolations} lần.`,
              `Recorded violations: ${count} / ${maxViolations}.`
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              `Lưu ý: Nếu vi phạm đạt ${maxViolations} lần, bài thi sẽ bị hệ thống tự động khóa và thu bài ngay lập tức.`,
              `Note: Reaching ${maxViolations} violations will immediately lock and auto-submit your exam.`
            )}
          </p>
        </div>
        <button onClick={onDismiss} className="btn-primary w-full py-2.5">
          {requiresFullscreen
            ? tr('Tôi đã hiểu và quay lại Toàn màn hình', 'I Understand, Return to Fullscreen')
            : tr('Tôi đã hiểu và tiếp tục làm bài', 'I Understand, Resume Exam')}
        </button>
      </div>
    </div>
  );
}

function SubmitConfirmModal({
  answeredCount,
  totalCount,
  flaggedCount,
  isOnline = true,
  onJumpToUnanswered,
  onConfirm,
  onCancel,
  submitting,
}) {
  const { tr } = useLanguage();
  const unanswered = totalCount - answeredCount;
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-sm p-6 text-center border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">
          {tr('Xác nhận nộp bài thi', 'Confirm Exam Submission')}
        </h3>
        <div className="space-y-1.5 text-sm mb-4 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-100 dark:border-slate-700 text-left">
          <p className="text-slate-600 dark:text-slate-400">
            {tr('Tổng số câu hỏi:', 'Total questions:')}{' '}
            <span className="font-bold text-slate-900 dark:text-slate-100">{totalCount}</span>
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            {tr('Số câu đã làm:', 'Answered:')}{' '}
            <span className="font-bold text-emerald-700 dark:text-emerald-400">{answeredCount}</span>
          </p>
          {flaggedCount > 0 && (
            <p className="text-amber-700 dark:text-amber-400">
              {tr('Số câu đang đặt cờ:', 'Flagged for review:')}{' '}
              <span className="font-bold">{flaggedCount}</span>
            </p>
          )}
          {unanswered > 0 && (
            <p className="text-red-700 dark:text-rose-400 font-medium">
              {tr(
                `Lưu ý: Còn ${unanswered} câu chưa chọn đáp án.`,
                `Note: ${unanswered} ${unanswered === 1 ? 'question is' : 'questions are'} still unanswered.`
              )}
            </p>
          )}
        </div>
        {unanswered > 0 && onJumpToUnanswered && (
          <button
            type="button"
            onClick={onJumpToUnanswered}
            disabled={submitting}
            className="w-full mb-3 py-2 px-3 rounded-lg text-xs font-semibold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors"
          >
            {tr('Đi tới câu chưa làm đầu tiên →', 'Jump to first unanswered question →')}
          </button>
        )}
        {!isOnline && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-left text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
          >
            <strong>{tr('Đang mất kết nối Internet:', 'No Internet Connection:')}</strong>{' '}
            {tr(
              'Không thể nộp bài khi ngoại tuyến. Đáp án của bạn vẫn được lưu an toàn trên máy — vui lòng đợi có mạng trở lại rồi bấm xác nhận.',
              'You cannot submit while offline. Your answers are safely saved on this device — please wait for your connection to return, then confirm.'
            )}
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={onCancel} disabled={submitting} className="btn-secondary flex-1">
            {tr('Quay lại làm tiếp', 'Return to Exam')}
          </button>
          <button
            onClick={onConfirm}
            disabled={submitting || !isOnline}
            className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting
              ? <Spinner size="sm" />
              : !isOnline
                ? tr('Đang ngoại tuyến', 'Offline')
                : tr('Xác nhận nộp bài', 'Submit Exam')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ExamTakingPage() {
  const { exam_id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { lang, tr, resolveMessage } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(() => Boolean(location.state?.requiresPassword));
  const [examPassword, setExamPassword] = useState('');
  const [showExamPassword, setShowExamPassword] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [attempt, setAttempt] = useState(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [partialCredit, setPartialCredit] = useState(false);
  const [examMode, setExamMode] = useState('official');
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);

  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [serverDeadlineMs, setServerDeadlineMs] = useState(null);
  const [saveStatus, setSaveStatus] = useState('');
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showTimeWarning, setShowTimeWarning] = useState(false);
  const [violationCount, setViolationCount] = useState(0);
  const [maxViolations, setMaxViolations] = useState(3);
  const [showViolationWarning, setShowViolationWarning] = useState(false);
  const [lastViolationReason, setLastViolationReason] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));
  const [enforceFullscreen] = useState(() => SUPPORTS_FULLSCREEN && !isMobileOrStandaloneEnv());
  const [copyNotice, setCopyNotice] = useState('');
  const [proctorNotice, setProctorNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [examFontSize, setExamFontSize] = useState(() => readExamFontSize(user?.id));

  const handleExamFontChange = (size) => {
    setExamFontSize(saveExamFontSize(user?.id, size));
  };

  const saveStatusTimerRef = useRef(null);
  const copyNoticeTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const dirtyAnswersRef = useRef(new Map());
  const isFlushingRef = useRef(false);
  const isFlushingViolationsRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptRef = useRef(attempt);
  const submittingRef = useRef(submitting);
  const answersRef = useRef(answers);
  const autoSubmittedRef = useRef(false);
  const lastViolationReportRef = useRef(0);
  const hasEnteredFullscreenRef = useRef(Boolean(getFullscreenElement()));
  const saveSeqRef = useRef(0);
  const extraMinutesRef = useRef(0);

  useEffect(() => {
    attemptRef.current = attempt;
  }, [attempt]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const getAnswerCacheKey = useCallback(
    (attemptId) => `exam_attempt_${user?.id || 'anon'}_${attemptId}_answers`,
    [user?.id]
  );
  const getFlagCacheKey = useCallback(
    (attemptId) => `exam_attempt_${user?.id || 'anon'}_${attemptId}_flagged`,
    [user?.id]
  );
  const getPendingViolationsKey = useCallback(
    (attemptId) => `exam_attempt_${user?.id || 'anon'}_${attemptId}_pending_violations`,
    [user?.id]
  );
  const clearAttemptCache = useCallback(
    (attemptId) => {
      if (!attemptId) return;
      try {
        localStorage.removeItem(getAnswerCacheKey(attemptId));
        localStorage.removeItem(`exam_attempt_${attemptId}_answers`);
        localStorage.removeItem(getFlagCacheKey(attemptId));
        localStorage.removeItem(getPendingViolationsKey(attemptId));
      } catch { }
    },
    [getAnswerCacheKey, getFlagCacheKey, getPendingViolationsKey]
  );

  const loadExam = useCallback(async (confirmed = false, accessPassword = '') => {
    const trimmedPwd = (accessPassword || '').trim();
    const startKey = `${user?.id || 'anon'}:${exam_id}:${confirmed}:${trimmedPwd}`;
    try {
      setLoadError('');
      setConfirmError('');
      setNeedsConfirmation(false);
      let reqPromise = inFlightStarts.get(startKey);
      if (!reqPromise) {
        const body = confirmed
          ? { confirmed: true, ...(trimmedPwd ? { access_password: trimmedPwd } : {}) }
          : {};
        reqPromise = studentAPI.startExam(exam_id, body);
        inFlightStarts.set(startKey, reqPromise);
        reqPromise.finally(() => {
          if (inFlightStarts.get(startKey) === reqPromise) {
            inFlightStarts.delete(startKey);
          }
        });
      }
      const { data } = await reqPromise;

      if (
        data.auto_submitted ||
        data.attempt?.status === 'completed' ||
        (data.remaining_seconds === 0 && data.attempt?.id && !data.questions?.length)
      ) {
        clearAttemptCache(data.attempt?.id);
        exitBrowserFullscreen();
        navigate(`/student/attempts/${data.attempt.id}/result`, { replace: true });
        return;
      }

      attemptRef.current = data.attempt;
      setAttempt(data.attempt);
      setShuffleQuestions(data.shuffle_questions !== false);
      setShuffleOptions(Boolean(data.shuffle_options));
      setPartialCredit(Boolean(data.partial_credit));
      setExamMode(data.exam_mode || 'official');
      setViolationCount(data.attempt?.violation_count || 0);
      const currentlyFullscreen = Boolean(getFullscreenElement());
      setIsFullscreen(currentlyFullscreen);
      if (currentlyFullscreen) {
        hasEnteredFullscreenRef.current = true;
      }
      setQuestions(data.questions || []);
      const safeRemaining = Math.max(0, data.remaining_seconds || 0);
      setRemainingSeconds(safeRemaining);
      const initialExtra = Number(data.attempt?.extra_minutes || 0);
      extraMinutesRef.current = initialExtra;
      const startedMs = Date.parse(data.attempt?.started_at);
      const endMs = Date.parse(data.end_time);
      const durationMs = Number(data.duration || 0) * 60 * 1000;
      const extraMs = initialExtra * 60 * 1000;
      if (!Number.isNaN(startedMs) && !Number.isNaN(endMs) && durationMs > 0) {
        setServerDeadlineMs(Math.min(startedMs + durationMs, endMs) + extraMs);
      } else {
        setServerDeadlineMs(getServerNowMs() + safeRemaining * 1000);
      }

      const serverMap = {};
      (data.saved_answers || []).forEach((a) => {
        if (a.chosen_option) serverMap[a.question_id] = a.chosen_option;
      });
      const savedMap = { ...serverMap };
      dirtyAnswersRef.current.clear();

      // Reconcile server answers with local offline cache in case previous requests failed.
      if (data.attempt?.id) {
        try {
          const localRaw =
            localStorage.getItem(getAnswerCacheKey(data.attempt.id)) ||
            localStorage.getItem(`exam_attempt_${data.attempt.id}_answers`);
          if (localRaw) {
            const localParsed = JSON.parse(localRaw);
            Object.entries(localParsed).forEach(([qId, opt]) => {
              if (!opt) return;
              savedMap[qId] = opt;
              if (serverMap[qId] !== opt) {
                const numericId = parseInt(qId, 10);
                if (!Number.isNaN(numericId)) {
                  dirtyAnswersRef.current.set(numericId, opt);
                }
              }
            });
          }
          const flagRaw = localStorage.getItem(getFlagCacheKey(data.attempt.id));
          if (flagRaw) {
            setFlagged(JSON.parse(flagRaw));
          }
        } catch {
          // Ignore unavailable or corrupted localStorage cache.
        }
      }

      answersRef.current = savedMap;
      setAnswers(savedMap);
      setUnsyncedCount(dirtyAnswersRef.current.size);
    } catch (err) {
      if (err.response?.status === 428) {
        setNeedsConfirmation(true);
        return;
      }
      const payload = err.response?.data;
      if (err.response?.status === 403 && payload?.code === 'EXAM_INVALID_PASSWORD') {
        setNeedsConfirmation(true);
        setNeedsPassword(true);
        setConfirmError(
          payload?.error || {
            vi: 'Mật khẩu phòng thi không chính xác. Vui lòng kiểm tra lại.',
            en: 'Incorrect exam room password. Please try again.',
          }
        );
        return;
      }
      if (payload?.attempt?.id && payload?.attempt?.status === 'completed') {
        clearAttemptCache(payload.attempt.id);
        exitBrowserFullscreen();
        navigate(`/student/attempts/${payload.attempt.id}/result`, { replace: true });
        return;
      }
      setLoadError(
        payload?.error || {
          vi: 'Không thể tải đề thi hoặc chưa được cấp quyền truy cập.',
          en: 'Unable to load the exam or you do not have access.',
        }
      );
    } finally {
      setLoading(false);
    }
  }, [exam_id, user?.id, navigate, clearAttemptCache, getAnswerCacheKey, getFlagCacheKey]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadExam(false);
      }
    });
    return () => {
      active = false;
    };
  }, [loadExam]);

  const flushDirtyAnswers = useCallback(async () => {
    if (isFlushingRef.current) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    isFlushingRef.current = true;
    let didSend = false;
    try {
      while (
        mountedRef.current &&
        attemptRef.current?.id &&
        !submittingRef.current &&
        !autoSubmittedRef.current &&
        dirtyAnswersRef.current.size > 0
      ) {
        const currentAttemptId = attemptRef.current.id;
        const snapshot = Array.from(dirtyAnswersRef.current.entries());
        for (const [qId, opt] of snapshot) {
          if (dirtyAnswersRef.current.get(qId) === opt) {
            dirtyAnswersRef.current.delete(qId);
          }
        }
        if (mountedRef.current) {
          setUnsyncedCount(dirtyAnswersRef.current.size);
        }

        const batch = snapshot.map(([qId, opt]) => ({
          question_id: Number(qId),
          chosen_option: opt,
        }));
        if (batch.length === 0) break;

        didSend = true;
        const seq = ++saveSeqRef.current;
        setSaveStatus('saving');

        try {
          await studentAPI.saveAnswers(currentAttemptId, { answers: batch });
          if (mountedRef.current) {
            setUnsyncedCount(dirtyAnswersRef.current.size);
            if (seq === saveSeqRef.current && dirtyAnswersRef.current.size === 0) {
              setSaveStatus('saved');
            }
          }
        } catch (err) {
          // If the page already unmounted or doSubmit already submitted the exam,
          // ignore stale in-flight save errors so we never overwrite result navigation state.
          if (!mountedRef.current || autoSubmittedRef.current) {
            return;
          }
          const payload = err.response?.data;
          const alreadySubmitted =
            payload?.auto_submitted ||
            payload?.attempt?.status === 'completed' ||
            (err.response?.status === 409 &&
              (payload?.code === 'EXAM_ALREADY_SUBMITTED' || payload?.code === 'EXAM_SUBMISSION_WINDOW_CLOSED'));
          if (alreadySubmitted) {
            autoSubmittedRef.current = true;
            dirtyAnswersRef.current.clear();
            setUnsyncedCount(0);
            clearAttemptCache(payload?.attempt?.id || currentAttemptId);
            navigate(`/student/attempts/${payload?.attempt?.id || currentAttemptId}/result`, { replace: true });
            return;
          }
          // Re-queue only entries not superseded by newer clicks during the failed request.
          for (const [qId, opt] of snapshot) {
            if (!dirtyAnswersRef.current.has(qId)) {
              dirtyAnswersRef.current.set(qId, opt);
            }
          }
          if (mountedRef.current) {
            setUnsyncedCount(dirtyAnswersRef.current.size);
            if (seq === saveSeqRef.current) {
              setSaveStatus('error');
            }
          }
          break;
        }
      }
    } finally {
      isFlushingRef.current = false;
      if (mountedRef.current) {
        setUnsyncedCount(dirtyAnswersRef.current.size);
      }
      if (didSend) {
        if (saveStatusTimerRef.current) clearTimeout(saveStatusTimerRef.current);
        saveStatusTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setSaveStatus('');
        }, 2500);
      }
    }
  }, [navigate, clearAttemptCache]);

  const scheduleFlush = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      flushDirtyAnswers();
    }, 250);
  }, [flushDirtyAnswers]);

  const flushPendingViolations = useCallback(async () => {
    const currentAttemptId = attemptRef.current?.id;
    if (!currentAttemptId || isFlushingViolationsRef.current || submittingRef.current || autoSubmittedRef.current) {
      return;
    }
    const key = getPendingViolationsKey(currentAttemptId);
    let queue = [];
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) queue = parsed;
      }
    } catch {
      return;
    }
    if (queue.length === 0) return;

    isFlushingViolationsRef.current = true;
    try {
      while (queue.length > 0 && mountedRef.current && !submittingRef.current && !autoSubmittedRef.current) {
        const nextItem = queue[0];
        try {
          const { data } = await studentAPI.recordViolation(currentAttemptId, {
            reason: nextItem?.reason || 'offline_violation',
          });
          queue.shift();
          try {
            if (queue.length === 0) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(queue));
          } catch { }

          const effectiveLimit = data.max_violations || maxViolations;
          if (data.max_violations) setMaxViolations(data.max_violations);
          if (data.violation_count !== undefined) setViolationCount(data.violation_count);

          if (data.auto_submitted || (data.violation_count !== undefined && data.violation_count >= effectiveLimit)) {
            autoSubmittedRef.current = true;
            clearAttemptCache(currentAttemptId);
            exitBrowserFullscreen();
            navigate(`/student/attempts/${currentAttemptId}/result`, {
              replace: true,
              state: {
                violationNotice: {
                  vi: `Bài thi đã tự động khóa và thu bài do thí sinh vi phạm quy chế rời màn hình làm bài ${effectiveLimit} lần.`,
                  en: `The exam was automatically locked and submitted after leaving the exam screen ${effectiveLimit} times.`,
                },
              },
            });
            return;
          }
        } catch (err) {
          if (err.response?.status === 409 && err.response?.data?.code === 'EXAM_ALREADY_SUBMITTED') {
            autoSubmittedRef.current = true;
            clearAttemptCache(currentAttemptId);
            exitBrowserFullscreen();
            navigate(`/student/attempts/${currentAttemptId}/result`, { replace: true });
            return;
          }
          // Still offline or server temporarily unreachable; keep remaining queued violations for next reconnect.
          break;
        }
      }
    } finally {
      isFlushingViolationsRef.current = false;
    }
  }, [getPendingViolationsKey, maxViolations, clearAttemptCache, navigate]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveStatusTimerRef.current) {
        clearTimeout(saveStatusTimerRef.current);
      }
      if (copyNoticeTimerRef.current) {
        clearTimeout(copyNoticeTimerRef.current);
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      exitBrowserFullscreen();
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (attemptRef.current?.id && dirtyAnswersRef.current.size > 0) {
        flushDirtyAnswers();
      }
      flushPendingViolations();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushDirtyAnswers, flushPendingViolations]);

  useEffect(() => {
    if (!attempt?.id) return;
    // Flush any unsynced answers or queued violations restored from localStorage after reload.
    if (dirtyAnswersRef.current.size > 0) {
      flushDirtyAnswers();
    }
    flushPendingViolations();
    autoSaveTimerRef.current = setInterval(() => {
      if (dirtyAnswersRef.current.size > 0) {
        flushDirtyAnswers();
      }
    }, 30000);
    return () => {
      clearInterval(autoSaveTimerRef.current);
    };
  }, [attempt?.id, flushDirtyAnswers, flushPendingViolations]);

  const handleSelectAnswer = (questionId, option, questionType = 'single') => {
    const numericId = Number(questionId);
    const nextOption = toggleChoiceValue(answersRef.current[questionId], option, questionType);
    const currentOption = answersRef.current[questionId] || '';
    const unchanged = currentOption === nextOption && !dirtyAnswersRef.current.has(numericId);
    if (unchanged) return;

    const newAnswers = { ...answersRef.current };
    if (nextOption) {
      newAnswers[questionId] = nextOption;
    } else {
      delete newAnswers[questionId];
    }
    answersRef.current = newAnswers;
    setAnswers(newAnswers);
    if (attempt?.id) {
      try {
        localStorage.setItem(getAnswerCacheKey(attempt.id), JSON.stringify(newAnswers));
      } catch {
        // Ignore storage quota or private-mode localStorage errors.
      }
    }
    dirtyAnswersRef.current.set(numericId, nextOption || null);
    setUnsyncedCount(dirtyAnswersRef.current.size);
    scheduleFlush();
  };

  const handleTextAnswerChange = (questionId, rawValue) => {
    const numericId = Number(questionId);
    const bounded = String(rawValue || '').slice(0, 500);
    const hasContent = bounded.trim() !== '';

    const newAnswers = { ...answersRef.current };
    if (bounded) {
      newAnswers[questionId] = bounded;
    } else {
      delete newAnswers[questionId];
    }
    answersRef.current = newAnswers;
    setAnswers(newAnswers);
    if (attempt?.id) {
      try {
        localStorage.setItem(getAnswerCacheKey(attempt.id), JSON.stringify(newAnswers));
      } catch {
        // Ignore storage quota or private-mode localStorage errors.
      }
    }
    dirtyAnswersRef.current.set(numericId, hasContent ? bounded.trim() : null);
    setUnsyncedCount(dirtyAnswersRef.current.size);
    scheduleFlush();
  };

  const toggleFlag = (questionId) => {
    setFlagged((prev) => {
      const next = {
        ...prev,
        [questionId]: !prev[questionId],
      };
      if (attempt?.id) {
        try {
          localStorage.setItem(getFlagCacheKey(attempt.id), JSON.stringify(next));
        } catch { }
      }
      return next;
    });
  };

  const reportViolation = useCallback(async (reason) => {
    const now = Date.now();
    // Throttle repeated triggers within 2 seconds so Alt+Tab + Fullscreen exit count as 1 strike
    if (now - lastViolationReportRef.current < 2000) return;
    lastViolationReportRef.current = now;

    if (!attempt || submitting || autoSubmittedRef.current) return;
    setLastViolationReason(reason);

    try {
      const { data } = await studentAPI.recordViolation(attempt.id, { reason });
      const currentViolations = data.violation_count !== undefined ? data.violation_count : (violationCount + 1);
      const effectiveLimit = data.max_violations || maxViolations;
      if (data.max_violations) {
        setMaxViolations(data.max_violations);
      }
      setViolationCount(currentViolations);

      if (data.auto_submitted || currentViolations >= effectiveLimit) {
        autoSubmittedRef.current = true;
        clearAttemptCache(attempt.id);
        exitBrowserFullscreen();
        navigate(`/student/attempts/${attempt.id}/result`, {
          replace: true,
          state: {
            violationNotice: {
              vi: `Bài thi đã tự động khóa và thu bài do thí sinh vi phạm quy chế rời màn hình làm bài ${effectiveLimit} lần.`,
              en: `The exam was automatically locked and submitted after leaving the exam screen ${effectiveLimit} times.`,
            },
          },
        });
        return;
      }

      setShowViolationWarning(true);
    } catch (err) {
      const payload = err.response?.data;
      if (err.response?.status === 409 && payload?.code === 'EXAM_ALREADY_SUBMITTED') {
        autoSubmittedRef.current = true;
        clearAttemptCache(attempt.id);
        exitBrowserFullscreen();
        navigate(`/student/attempts/${attempt.id}/result`, { replace: true });
        return;
      }
      // Queue offline violation locally so disconnecting Wi-Fi cannot bypass proctoring
      try {
        const key = getPendingViolationsKey(attempt.id);
        const raw = localStorage.getItem(key);
        const existing = raw ? JSON.parse(raw) : [];
        const nextQueue = Array.isArray(existing) ? [...existing, { reason, ts: now }].slice(-10) : [{ reason, ts: now }];
        localStorage.setItem(key, JSON.stringify(nextQueue));
      } catch { }
      setViolationCount((v) => Math.min(maxViolations, v + 1));
      setShowViolationWarning(true);
    }
  }, [attempt, submitting, violationCount, maxViolations, navigate, clearAttemptCache, getPendingViolationsKey]);

  const showCopyBlockedToast = useCallback(() => {
    setCopyNotice({
      vi: 'Sao chép nội dung, chuột phải và công cụ kiểm tra bị vô hiệu hóa trong phòng thi.',
      en: 'Copying, right-click menu, and inspect shortcuts are disabled in the exam room.',
    });
    if (copyNoticeTimerRef.current) clearTimeout(copyNoticeTimerRef.current);
    copyNoticeTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setCopyNotice('');
    }, 3000);
  }, []);

  useEffect(() => {
    if (!attempt || attempt.status === 'completed') return;

    let blurTimer = null;
    const clearBlurTimer = () => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearBlurTimer();
        reportViolation('visibilitychange');
      }
    };

    const handleBlur = () => {
      // Wait briefly before flagging blur so transient OS notifications or
      // accidental clicks back to the exam window do not cause false strikes.
      clearBlurTimer();
      blurTimer = setTimeout(() => {
        blurTimer = null;
        if (!document.hidden && !document.hasFocus()) {
          reportViolation('blur');
        }
      }, BLUR_VIOLATION_GRACE_MS);
    };

    const handleFocus = () => {
      clearBlurTimer();
    };

    const handleFullscreenChange = () => {
      const activeFs = Boolean(getFullscreenElement());
      setIsFullscreen(activeFs);
      if (activeFs) {
        hasEnteredFullscreenRef.current = true;
      } else if (hasEnteredFullscreenRef.current && !submittingRef.current && !autoSubmittedRef.current) {
        reportViolation('fullscreen_exit');
      }
    };

    const handleBlockedClipboard = (e) => {
      e.preventDefault();
      showCopyBlockedToast();
    };

    const handleKeyDown = (e) => {
      const keyLower = (e.key || '').toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevTools =
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && (keyLower === 'i' || keyLower === 'j' || keyLower === 'c')) ||
        (ctrlOrMeta && keyLower === 'u');
      const isCopyCut = ctrlOrMeta && (keyLower === 'c' || keyLower === 'x');
      if (isDevTools || isCopyCut) {
        e.preventDefault();
        showCopyBlockedToast();
        return;
      }

      // Keyboard navigation between questions (ignored when modals/gates open or typing)
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (showConfirm || showViolationWarning || showTimeWarning) return;
      if (SUPPORTS_FULLSCREEN && !getFullscreenElement()) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIndex((idx) => Math.min(Math.max(0, questions.length - 1), idx + 1));
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleBlockedClipboard);
    document.addEventListener('cut', handleBlockedClipboard);
    document.addEventListener('contextmenu', handleBlockedClipboard);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearBlurTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('copy', handleBlockedClipboard);
      document.removeEventListener('cut', handleBlockedClipboard);
      document.removeEventListener('contextmenu', handleBlockedClipboard);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [attempt, reportViolation, showCopyBlockedToast, showConfirm, showViolationWarning, showTimeWarning, questions.length]);

  const doSubmit = useCallback(async (finalAnswers) => {
    if (!attempt || submitting || autoSubmittedRef.current) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    autoSubmittedRef.current = true;
    submittingRef.current = true;
    setSubmitting(true);
    setShowConfirm(false);
    setShowTimeWarning(false);

    let answersToSubmit = finalAnswers || answersRef.current;
    if (attempt?.id) {
      try {
        const localRaw =
          localStorage.getItem(getAnswerCacheKey(attempt.id)) ||
          localStorage.getItem(`exam_attempt_${attempt.id}_answers`);
        if (localRaw) {
          answersToSubmit = { ...JSON.parse(localRaw), ...answersToSubmit };
        }
      } catch {
        // Ignore malformed local cache; submit in-memory answers directly.
      }
    }

    const answersMapForSubmit = { ...answersToSubmit };
    for (const [qId, opt] of dirtyAnswersRef.current.entries()) {
      if (opt === null && !(qId in answersMapForSubmit)) {
        answersMapForSubmit[qId] = null;
      }
    }
    const answersArray = Object.entries(answersMapForSubmit).map(([qId, opt]) => {
      const cleaned = typeof opt === 'string' ? opt.trim() : '';
      return {
        question_id: parseInt(qId, 10),
        chosen_option: cleaned || null,
      };
    });
    try {
      const { data } = await studentAPI.submitExam(attempt.id, { answers: answersArray });
      dirtyAnswersRef.current.clear();
      setUnsyncedCount(0);
      clearAttemptCache(attempt.id);
      exitBrowserFullscreen();
      const resultId = data?.attempt?.id || attempt.id;
      const navState = data?.submitted_after_grace
        ? {
            lateSubmissionNotice:
              data.message || {
                vi: 'Đã quá thời gian nộp bài cho phép; bài thi đã được chấm theo các đáp án đã lưu trước khi hết giờ.',
                en: 'The allowed submission window has closed; your exam was graded using answers saved before time expired.',
              },
            unappliedAnswersCount: data.unapplied_answers_count || 0,
          }
        : undefined;
      navigate(`/student/attempts/${resultId}/result`, { replace: true, state: navState });
    } catch (err) {
      const payload = err.response?.data;
      const alreadyDone =
        payload?.attempt?.status === 'completed' ||
        payload?.auto_submitted ||
        (err.response?.status === 409 &&
          (payload?.code === 'EXAM_ALREADY_SUBMITTED' || payload?.code === 'EXAM_SUBMISSION_WINDOW_CLOSED'));
      if (alreadyDone) {
        dirtyAnswersRef.current.clear();
        setUnsyncedCount(0);
        clearAttemptCache(payload?.attempt?.id || attempt.id);
        exitBrowserFullscreen();
        navigate(`/student/attempts/${payload?.attempt?.id || attempt.id}/result`, { replace: true });
        return;
      }
      setSubmitError(
        payload?.error || {
          vi: 'Nộp bài không thành công. Dữ liệu đã được giữ lại, vui lòng thử lại.',
          en: 'Submission failed. Your answers have been preserved — please try again.',
        }
      );
      setTimeout(() => setSubmitError(''), 6000);
      autoSubmittedRef.current = false;
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [attempt, submitting, navigate, clearAttemptCache, getAnswerCacheKey]);

  const handleOneMinuteWarning = useCallback((show = true) => {
    setShowTimeWarning(show);
  }, []);

  const handleTimerExpire = useCallback(() => {
    if (autoSubmittedRef.current) return;
    doSubmit(answersRef.current);
  }, [doSubmit]);

  // Live proctoring heartbeat: polls every 10s so teacher time extensions (+5/+10m)
  // and force-submit commands take effect immediately on the student's exam screen.
  useEffect(() => {
    const attemptId = attempt?.id;
    if (!attemptId || attempt?.status === 'completed') return undefined;

    let cancelled = false;
    const applyForceSubmitted = () => {
      if (cancelled || !mountedRef.current || autoSubmittedRef.current) return;
      autoSubmittedRef.current = true;
      clearAttemptCache(attemptId);
      exitBrowserFullscreen();
      navigate(`/student/attempts/${attemptId}/result`, {
        replace: true,
        state: {
          violationNotice: {
            vi: 'Bài thi của bạn đã được giảng viên thu bài và chấm điểm tự động.',
            en: 'Your exam has been collected and automatically graded by the instructor.',
          },
        },
      });
    };

    const applyExtended = (nextExtra, deadlineRaw, remainingRaw) => {
      if (cancelled || !mountedRef.current) return;
      const numericExtra = Number(nextExtra || 0);
      if (numericExtra > extraMinutesRef.current) {
        const delta = numericExtra - extraMinutesRef.current;
        extraMinutesRef.current = numericExtra;
        const nextDeadlineMs = Date.parse(deadlineRaw);
        if (!Number.isNaN(nextDeadlineMs)) {
          setServerDeadlineMs(nextDeadlineMs);
        }
        if (typeof remainingRaw === 'number') {
          setRemainingSeconds(Math.max(0, remainingRaw));
        }
        setProctorNotice({
          vi: `Giảng viên vừa gia hạn thêm +${delta} phút (tổng +${numericExtra} phút) cho bài làm của bạn.`,
          en: `Your instructor just extended your exam time by +${delta} min (total +${numericExtra} min).`,
        });
        setTimeout(() => {
          if (mountedRef.current) setProctorNotice('');
        }, 8000);
      }
    };

    const handleSSE = (event) => {
      const detail = event?.detail;
      if (!detail || submittingRef.current || autoSubmittedRef.current) return;
      const payload = detail.data || {};
      if (Number(payload.attempt_id) !== Number(attemptId)) return;
      if (detail.type === 'attempt_force_submitted') {
        applyForceSubmitted();
      } else if (detail.type === 'attempt_extended') {
        applyExtended(payload.extra_minutes, payload.deadline, payload.remaining_seconds);
      }
    };

    const pollStatus = async () => {
      if (cancelled || submittingRef.current || autoSubmittedRef.current) return;
      try {
        const { data } = await studentAPI.getAttemptStatus(attemptId);
        if (cancelled || !mountedRef.current) return;

        if (data.status === 'completed') {
          applyForceSubmitted();
          return;
        }
        applyExtended(data.extra_minutes, data.deadline, data.remaining_seconds);
      } catch {
        // Ignore transient network hiccups during heartbeat; offline banner handles connectivity.
      }
    };

    window.addEventListener('app:sse', handleSSE);
    const timer = setInterval(pollStatus, 10000);
    return () => {
      cancelled = true;
      window.removeEventListener('app:sse', handleSSE);
      clearInterval(timer);
    };
  }, [attempt?.id, attempt?.status, navigate, clearAttemptCache]);

  const answeredCount = Object.values(answers).filter((v) => String(v || '').trim() !== '').length;
  const totalCount = questions.length;
  const flaggedCount = Object.values(flagged).filter(Boolean).length;
  const currentQuestion = questions[currentIndex];

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-slate-500 dark:text-slate-400 text-sm">
          {tr('Đang kết nối vào phòng thi...', 'Connecting to the exam room...')}
        </p>
      </div>
    );
  }

  if (needsConfirmation) {
    const confirmSubmitDisabled = needsPassword && !examPassword.trim();
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (confirmSubmitDisabled) return;
            if (!needsPassword && enforceFullscreen) {
              const ok = await requestBrowserFullscreen();
              if (ok) {
                hasEnteredFullscreenRef.current = true;
                setIsFullscreen(true);
              }
            }
            setLoading(true);
            loadExam(true, examPassword);
          }}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-md w-full space-y-4 shadow-lg text-slate-900 dark:text-slate-100"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{tr('Xác nhận vào phòng thi', 'Confirm Entering Exam Room')}</h2>
            <LanguageToggle variant="surface" />
          </div>
          {location.state?.examTitle && (
            <p className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] bg-[#EBF5FF] dark:bg-[#0F264A] border border-[#CBE6FF] dark:border-[#1E3F73] rounded-lg px-3 py-2">
              {location.state.examTitle}
            </p>
          )}
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {enforceFullscreen
              ? tr(
                  'Phòng thi sẽ bật chế độ Toàn màn hình (Fullscreen) và đếm ngược ngay khi bạn bấm xác nhận. Thoát toàn màn hình, chuyển tab hoặc rời cửa sổ sẽ bị ghi nhận vi phạm quy chế.',
                  'The exam room enforces Fullscreen mode and starts the countdown immediately once you confirm. Exiting fullscreen, switching tabs, or leaving the window will be logged as a violation.'
                )
              : tr(
                  'Đồng hồ làm bài sẽ bắt đầu đếm ngược ngay khi bạn bấm xác nhận. Chuyển ứng dụng, chuyển tab hoặc rời khỏi màn hình thi sẽ bị ghi nhận vi phạm quy chế.',
                  'Your exam timer starts immediately once you confirm. Switching apps, changing tabs, or leaving the exam screen will be logged as a violation.'
                )}
          </p>

          {needsPassword && (
            <div className="space-y-1.5">
              <label htmlFor="confirm-exam-password" className="label">
                {tr('Mật khẩu phòng thi *', 'Exam Room Password *')}
              </label>
              <div className="relative">
                <input
                  id="confirm-exam-password"
                  type={showExamPassword ? 'text' : 'password'}
                  value={examPassword}
                  onChange={(e) => {
                    setExamPassword(e.target.value);
                    if (confirmError) setConfirmError('');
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
              {confirmError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {resolveMessage(confirmError)}
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => navigate('/schedule')} className="btn-secondary text-sm">
              {tr('Quay lại', 'Go Back')}
            </button>
            <button
              type="submit"
              disabled={confirmSubmitDisabled}
              className="btn-primary text-sm disabled:opacity-50"
            >
              {enforceFullscreen
                ? tr('Bắt đầu làm bài (Toàn màn hình)', 'Start Exam (Fullscreen)')
                : tr('Bắt đầu làm bài ngay', 'Start Exam Now')}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-rose-900/60 p-6 max-w-md w-full text-center shadow-sm space-y-4">
          <h2 className="text-base font-bold text-red-700 dark:text-red-400">
            {tr('Thông báo từ phòng thi', 'Exam Room Notice')}
          </h2>
          <p className="text-sm text-slate-700 dark:text-slate-300">{resolveMessage(loadError)}</p>
          <button onClick={() => navigate('/student')} className="btn-primary w-full">
            {tr('Quay lại trang chủ sinh viên', 'Back to Student Portal')}
          </button>
        </div>
      </div>
    );
  }

  if (!currentQuestion) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-4">
        <p className="text-slate-600 dark:text-slate-300">
          {tr('Đề thi chưa có câu hỏi nào để hiển thị.', 'This exam has no questions to display yet.')}
        </p>
        <button onClick={() => navigate('/student')} className="btn-secondary btn-sm">
          {tr('Quay lại trang chủ', 'Back to Home')}
        </button>
      </div>
    );
  }

  const chosenOption = answers[currentQuestion.id];
  const currentQType = normalizeQuestionType(currentQuestion.question_type);
  const currentTypeMeta = getQuestionTypeMeta(currentQType, lang);
  const isCurrentFlagged = !!flagged[currentQuestion.id];
  const shuffledOptions = getShuffledOptions(attempt?.id, currentQuestion.id, currentQType, {
    optionOrder: currentQuestion.option_order,
    shuffleOptions,
  });
  const selectedDisplayLabels = shuffledOptions
    .filter((opt) => isOptionSelected(chosenOption, opt.originalKey))
    .map((opt) => opt.displayLabel);
  const selectedDisplayLabel = selectedDisplayLabels.join(', ');
  const showSyncBanner = !isOnline || saveStatus === 'error' || (unsyncedCount > 0 && saveStatus !== 'saving');

  const promptFontClass =
    examFontSize === 'xlarge'
      ? 'text-xl sm:text-2xl'
      : examFontSize === 'large'
        ? 'text-lg sm:text-xl'
        : 'text-base sm:text-lg';
  const optionFontClass =
    examFontSize === 'xlarge'
      ? 'text-base sm:text-lg'
      : examFontSize === 'large'
        ? 'text-base sm:text-lg'
        : 'text-sm sm:text-base';

  const showFullscreenGate =
    enforceFullscreen &&
    !isFullscreen &&
    Boolean(attempt) &&
    attempt.status !== 'completed' &&
    !submitting &&
    !showViolationWarning;

  const handleJumpToFirstUnanswered = () => {
    const firstUnansweredIdx = questions.findIndex((q) => !String(answers[q.id] || '').trim());
    if (firstUnansweredIdx >= 0) {
      setCurrentIndex(firstUnansweredIdx);
    }
    setShowConfirm(false);
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 lg:pb-12 select-none">
      {submitError && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2.5 rounded-md shadow-lg text-white text-sm font-medium bg-red-700">
          {resolveMessage(submitError)}
        </div>
      )}
      {copyNotice && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl shadow-lg bg-slate-900/95 text-amber-300 border border-amber-400/40 text-xs font-semibold text-center max-w-md"
        >
          {resolveMessage(copyNotice)}
        </div>
      )}

      {/* Mandatory Fullscreen Gate Overlay (obscures questions without false strikes on initial entry/F5) */}
      {showFullscreenGate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EBF5FF] dark:bg-[#0F264A] border border-[#CBE6FF] dark:border-[#1E3F73] flex items-center justify-center text-[#0055B8] dark:text-[#56C8FF]">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr('Yêu cầu chế độ Toàn màn hình', 'Fullscreen Mode Required')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                'Để đảm bảo tính nghiêm túc của kỳ thi, đề thi chỉ hiển thị ở chế độ Toàn màn hình (Fullscreen). Đồng hồ làm bài vẫn đang tiếp tục đếm ngược.',
                'To maintain exam integrity, questions are only visible in Fullscreen mode. Your exam timer is still running.'
              )}
            </p>
            <button
              type="button"
              onClick={async () => {
                const ok = await requestBrowserFullscreen();
                if (ok) {
                  hasEnteredFullscreenRef.current = true;
                  setIsFullscreen(true);
                }
              }}
              className="btn-primary w-full py-2.5 text-sm font-bold"
            >
              {tr('Bật Toàn màn hình để làm bài', 'Enter Fullscreen to Continue')}
            </button>
          </div>
        </div>
      )}

      {/* Top CMC Exam Room Header (distraction-free, compact on phones) */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#001A45] via-[#00367A] to-[#0055B8] text-white border-b border-white/15 shadow-md safe-pt">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white/15 border border-white/25 p-1 sm:p-1.5 flex items-center justify-center flex-shrink-0">
              <img src="/brand/cmc-icon.png" alt="CMC" className="w-full h-full object-contain brightness-0 invert" />
            </div>
            <div className="min-w-0">
              <div className="hidden sm:block text-[10px] font-bold uppercase tracking-wider text-[#FFE84D] leading-none">
                {tr('CMC UNIVERSITY · PHÒNG THI TRỰC TUYẾN', 'CMC UNIVERSITY · ONLINE EXAM ROOM')}
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 sm:mt-0.5 flex-wrap">
                <div className="font-bold text-xs sm:text-sm tracking-tight text-white truncate">
                  {tr('Phiên', 'Attempt')} <span className="font-mono text-sky-200">#{attempt?.id}</span>
                  {attempt?.attempt_number > 1 && (
                    <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-400/25 text-sky-100 border border-sky-300/30">
                      {tr(`Lượt ${attempt.attempt_number}`, `Try #${attempt.attempt_number}`)}
                    </span>
                  )}
                </div>
                {examMode === 'practice' && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-400/25 text-violet-100 border border-violet-300/40 whitespace-nowrap">
                    {tr('Luyện tập', 'Practice')}
                  </span>
                )}
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-sky-100 border border-white/20 whitespace-nowrap">
                  {shuffleQuestions
                    ? shuffleOptions
                      ? tr('Đảo câu & đáp án', 'Shuffled Q&A')
                      : tr('Đảo thứ tự câu hỏi', 'Shuffled Questions')
                    : shuffleOptions
                      ? tr('Đảo đáp án', 'Shuffled Options')
                      : tr('Thứ tự cố định', 'Fixed Order')}
                </span>
                {SUPPORTS_FULLSCREEN && isFullscreen && (
                  <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                    {tr('Giám sát toàn màn hình', 'Fullscreen Proctored')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap">
            {violationCount > 0 && (
              <span className="text-[11px] sm:text-xs px-2 sm:px-2.5 py-1 rounded-full font-bold bg-rose-500/25 text-rose-100 border border-rose-300/40 whitespace-nowrap">
                {tr('VP:', 'V:')} {violationCount}/{maxViolations}
              </span>
            )}
            {saveStatus === 'saving' && <span className="hidden sm:inline text-xs text-sky-200">{tr('Đang lưu...', 'Saving...')}</span>}
            {saveStatus === 'saved' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-emerald-300 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {tr('Đã lưu tự động', 'Auto-saved')}
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="text-[11px] sm:text-xs text-rose-300 font-semibold">{tr('Lỗi mạng', 'Sync err')}</span>
            )}

            <div className="hidden sm:block">
              <LanguageToggle variant="topbar" />
            </div>

            {attempt && (
              <CountdownTimer
                seconds={remainingSeconds}
                deadlineMs={serverDeadlineMs}
                onExpire={handleTimerExpire}
                onWarning={handleOneMinuteWarning}
              />
            )}

            <button
              onClick={() => setShowConfirm(true)}
              disabled={submitting}
              className="px-3 sm:px-4 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-colors whitespace-nowrap"
            >
              {submitting ? <Spinner size="sm" /> : tr('Nộp bài', 'Submit')}
            </button>
          </div>
        </div>
        {/* Slim mobile answer-progress indicator */}
        <div className="h-1 w-full bg-white/15 lg:hidden">
          <div
            className="h-full bg-emerald-400 transition-all duration-300"
            style={{ width: `${Math.round((answeredCount / (totalCount || 1)) * 100)}%` }}
          />
        </div>
      </header>

      {/* Main Content: 2 Columns */}
      <main className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Column: Current Question View (3 cols on lg) */}
          <section className="lg:col-span-3 space-y-4">
            {proctorNotice && (
              <div
                role="status"
                className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2 shadow-sm animate-fade-in"
              >
                <span>⏱️ {tr(proctorNotice.vi, proctorNotice.en)}</span>
                <button
                  type="button"
                  onClick={() => setProctorNotice('')}
                  className="text-emerald-700 dark:text-emerald-300 hover:underline text-xs"
                >
                  {tr('Đóng', 'Dismiss')}
                </button>
              </div>
            )}
            {showSyncBanner && (
              <div
                role="status"
                className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 flex-wrap shadow-sm ${
                  !isOnline
                    ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                    : saveStatus === 'error'
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                      : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${
                      !isOnline || saveStatus === 'error' ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'
                    }`}
                  />
                  <div className="text-xs sm:text-sm leading-snug">
                    {!isOnline ? (
                      <>
                        <p className="font-bold">
                          {tr(
                            'Mất kết nối Internet — Đáp án vẫn được lưu tạm an toàn trên trình duyệt',
                            'Internet Disconnected — Your answers are safely cached locally'
                          )}
                        </p>
                        <p className="text-xs opacity-90 mt-0.5">
                          {unsyncedCount > 0
                            ? tr(
                                `Hiện có ${unsyncedCount} đáp án chờ đồng bộ. Hệ thống sẽ tự động đồng bộ khi có mạng trở lại (vui lòng đợi kết nối lại trước khi nộp bài).`,
                                `${unsyncedCount} ${unsyncedCount === 1 ? 'answer is' : 'answers are'} waiting to sync. They will sync automatically once your connection returns (please wait before submitting).`
                              )
                            : tr(
                                'Các đáp án mới chọn sẽ được lưu trong bộ nhớ cục bộ và tự động đồng bộ khi mạng phục hồi.',
                                'Any newly selected answers will be saved locally and synced automatically once your connection is restored.'
                              )}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-bold">
                          {saveStatus === 'error'
                            ? tr('Đồng bộ đáp án lên máy chủ gặp lỗi', 'Failed to sync answers to the server')
                            : tr('Có đáp án đang chờ đồng bộ lên máy chủ', 'Answers pending sync with the server')}
                        </p>
                        <p className="text-xs opacity-90 mt-0.5">
                          {unsyncedCount > 0
                            ? tr(
                                `Còn ${unsyncedCount} đáp án đang lưu tạm trên trình duyệt chưa xác nhận trên máy chủ.`,
                                `${unsyncedCount} locally cached ${unsyncedCount === 1 ? 'answer has' : 'answers have'} not yet been confirmed by the server.`
                              )
                            : tr(
                                'Kết nối vừa gặp gián đoạn trong lần lưu gần nhất.',
                                'The connection was interrupted during the last save attempt.'
                              )}
                        </p>
                      </>
                    )}
                  </div>
                </div>
                {isOnline && (
                  <button
                    type="button"
                    onClick={flushDirtyAnswers}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors flex-shrink-0 ${
                      saveStatus === 'error'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {tr('Đồng bộ ngay', 'Sync Now')}
                  </button>
                )}
              </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-sm">
              {/* Question Header */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 mb-4 gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
                    {tr('Câu', 'Question')} {currentIndex + 1} / {totalCount}
                  </span>
                  {currentQType !== 'single' && (
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${currentTypeMeta.badgeClass}`}>
                      {currentTypeMeta.label}
                    </span>
                  )}
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {tr('Điểm số:', 'Points:')}{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {currentQuestion.points} {tr('điểm', 'pts')}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* In-room Font Size Quick Toggle (synced with Profile preferences) */}
                  <div
                    role="group"
                    aria-label={tr('Cỡ chữ câu hỏi', 'Question font size')}
                    className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800/80"
                  >
                    {[
                      { id: 'normal', label: 'A' },
                      { id: 'large', label: 'A+' },
                      { id: 'xlarge', label: 'A++' },
                    ].map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => handleExamFontChange(sz.id)}
                        className={`px-2 py-1 text-[11px] font-bold transition-colors ${
                          examFontSize === sz.id
                            ? 'bg-[#0055B8] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                        }`}
                        title={tr('Điều chỉnh cỡ chữ đề thi', 'Adjust exam text size')}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>

                  {/* Flag Question Toggle */}
                  <button
                    onClick={() => toggleFlag(currentQuestion.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium border transition-colors ${isCurrentFlagged
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                  >
                    <span className={`inline-block w-2 h-2 rounded-full ${isCurrentFlagged ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                    {isCurrentFlagged ? tr('Đã đặt cờ xem lại', 'Flagged for Review') : tr('Đặt cờ câu này', 'Flag Question')}
                  </button>
                </div>
              </div>

              {/* Shared Passage / Clustered Scenario */}
              {(currentQuestion.group_key || currentQuestion.passage_text) && (
                <div className="mb-4 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      {tr('Đoạn văn / Tình huống chung', 'Shared Reading Passage')}
                    </span>
                    {currentQuestion.group_key && (() => {
                      const siblings = questions.filter((q) => q.group_key === currentQuestion.group_key);
                      const pos = siblings.findIndex((q) => q.id === currentQuestion.id);
                      return (
                        <span className="text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                          {siblings.length > 1
                            ? tr(`Nhóm ${currentQuestion.group_key} · Câu ${pos + 1}/${siblings.length}`, `Group ${currentQuestion.group_key} · Q${pos + 1}/${siblings.length}`)
                            : currentQuestion.group_key}
                        </span>
                      );
                    })()}
                  </div>
                  {currentQuestion.passage_text && (
                    <div className={`text-slate-800 dark:text-slate-100 leading-relaxed ${optionFontClass}`}>
                      <RichQuestionText text={currentQuestion.passage_text} />
                    </div>
                  )}
                </div>
              )}

              {/* Question Prompt */}
              <div className="py-2 mb-5 space-y-3">
                <div className={`text-slate-900 dark:text-slate-100 font-medium leading-relaxed ${promptFontClass}`}>
                  <RichQuestionText text={currentQuestion.prompt} />
                </div>
                {currentQType === 'multiple' && (
                  <p className="text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50/80 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/70 rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                    <span>☑</span>
                    <span>
                      {partialCredit
                        ? tr(
                            'Câu chọn nhiều đáp án — tích chọn tất cả phương án đúng (có chấm điểm từng phần cân bằng).',
                            'Multiple-select question — check all correct options (balanced partial credit enabled).'
                          )
                        : tr(
                            'Câu chọn nhiều đáp án — tích chọn tất cả các phương án đúng (chấm đúng tuyệt đối).',
                            'Multiple-select question — check all correct options (all-or-nothing grading).'
                          )}
                    </span>
                  </p>
                )}
                {currentQType === 'short_answer' && (
                  <p className="text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/70 rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                    <span>✎</span>
                    <span>
                      {tr(
                        'Câu điền đáp án ngắn — không phân biệt chữ hoa/thường và khoảng trắng thừa.',
                        'Short answer question — case- and extra-whitespace-insensitive auto-grading.'
                      )}
                    </span>
                  </p>
                )}
                {currentQuestion.media_url && (
                  <QuestionMediaView
                    mediaUrl={currentQuestion.media_url}
                    mediaType={currentQuestion.media_type}
                    className="pt-1"
                  />
                )}
              </div>

              {/* Options List or Short Answer Input */}
              {currentQType === 'short_answer' ? (
                <div className="space-y-2">
                  <label className="label text-xs text-slate-600 dark:text-slate-300">
                    {tr('Nhập câu trả lời của bạn:', 'Type your answer:')}
                  </label>
                  <input
                    type="text"
                    value={chosenOption || ''}
                    onChange={(e) => handleTextAnswerChange(currentQuestion.id, e.target.value)}
                    disabled={submitting}
                    maxLength={500}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={tr('Nhập từ khóa, số hoặc cụm từ đáp án tại đây...', 'Enter keyword, number, or short phrase here...')}
                    className={`input font-mono select-text ${optionFontClass} py-3.5 px-4 border-2 border-slate-300 dark:border-[#24436F] focus:border-[#0077C8] dark:focus:border-[#36B3FF]`}
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{tr('Tự động đồng bộ với máy chủ khi bạn nhập xong.', 'Automatically synced with the server as you type.')}</span>
                    <span className="tabular-nums">{(chosenOption || '').length}/500</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {shuffledOptions.map((opt) => {
                    const isSelected = isOptionSelected(chosenOption, opt.originalKey);
                    const isMulti = currentQType === 'multiple';
                    return (
                      <button
                        key={opt.originalKey}
                        type="button"
                        onClick={() => handleSelectAnswer(currentQuestion.id, opt.originalKey, currentQType)}
                        disabled={submitting}
                        aria-pressed={isSelected}
                        className={`w-full flex items-start gap-3 p-3.5 sm:p-4 min-h-[52px] rounded-xl border text-left transition-all active:scale-[0.99] ${optionFontClass} ${isSelected
                          ? 'border-[#0077C8] dark:border-[#36B3FF] bg-[#EBF5FF] dark:bg-[#0F2A52] text-[#002B5C] dark:text-sky-100 font-semibold shadow-sm'
                          : 'border-slate-200 dark:border-[#1E3557] bg-white dark:bg-[#0D1B33] text-slate-700 dark:text-slate-200 hover:border-[#7CC9FF] dark:hover:border-[#009FE3] hover:bg-[#F7FBFF] dark:hover:bg-[#112442]'
                          }`}
                      >
                        {isMulti && (
                          <span
                            aria-hidden="true"
                            className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 mt-1 border transition-colors ${isSelected
                              ? 'bg-[#0055B8] border-[#0055B8] text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent'
                              }`}
                          >
                            ✓
                          </span>
                        )}
                        <span
                          className={`w-7 h-7 ${isMulti ? 'rounded-md' : 'rounded-lg'} flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${isSelected ? 'bg-[#0055B8] text-white shadow-sm' : 'bg-slate-100 dark:bg-[#152B4F] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#24436F]'
                            }`}
                        >
                          {opt.displayLabel}
                        </span>
                        <span className="flex-1 leading-snug">
                          <RichQuestionText text={currentQuestion[opt.field]} inline />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Question Navigation Controls (Desktop inline; mobile uses thumb-friendly sticky bottom bar) */}
              <div className="hidden lg:flex items-center justify-between pt-6 mt-6 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
                  disabled={currentIndex === 0}
                  className="btn-secondary text-sm disabled:opacity-40"
                >
                  &larr; {tr('Câu trước', 'Previous')}
                </button>

                <div className="text-xs text-slate-500 dark:text-slate-400 hidden sm:flex flex-col items-center">
                  {String(chosenOption || '').trim() ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium truncate max-w-[260px]">
                      {currentQType === 'short_answer'
                        ? `${tr('Đã nhập:', 'Entered:')} ${String(chosenOption).trim()}`
                        : `${tr('Đã lưu phương án:', 'Selected option:')} ${selectedDisplayLabel || chosenOption}`}
                    </span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">{tr('Chưa chọn đáp án', 'Not answered yet')}</span>
                  )}
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                    {tr('Dùng phím ← / → để chuyển nhanh câu hỏi', 'Use ← / → arrow keys to navigate')}
                  </span>
                </div>

                {currentIndex < totalCount - 1 ? (
                  <button
                    onClick={() => setCurrentIndex((idx) => Math.min(totalCount - 1, idx + 1))}
                    className="btn-primary text-sm"
                  >
                    {tr('Câu tiếp theo', 'Next Question')} &rarr;
                  </button>
                ) : (
                  <button
                    onClick={() => setShowConfirm(true)}
                    className="btn-primary text-sm bg-emerald-600 hover:bg-emerald-700"
                  >
                    {tr('Nộp bài thi', 'Submit Exam')}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Right Column: Question Palette (Desktop only; mobile uses slide-up drawer) */}
          <aside className="hidden lg:block lg:col-span-1 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm sticky top-20">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm mb-3">
                {tr('Bảng câu hỏi', 'Question Navigator')} ({totalCount})
              </h3>

              {/* Legend */}
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block flex-shrink-0" />
                  <span>{tr('Đã trả lời', 'Answered')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 inline-block flex-shrink-0" />
                  <span>{tr('Chưa làm', 'Unanswered')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="relative w-3.5 h-3.5 rounded bg-slate-100 dark:bg-slate-800 border border-amber-400 inline-block flex-shrink-0">
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400" />
                  </span>
                  <span>{tr('Đặt cờ xem lại', 'Flagged')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded border-2 border-[#0055B8] dark:border-[#36B3FF] bg-white dark:bg-slate-800 inline-block flex-shrink-0" />
                  <span>{tr('Đang xem', 'Current')}</span>
                </div>
              </div>

              {/* Question Buttons Grid */}
              <div className="grid grid-cols-5 gap-2 mb-5">
                {questions.map((q, idx) => {
                  const isAnswered = String(answers[q.id] || '').trim() !== '';
                  const isQFlagged = !!flagged[q.id];
                  const isCurrent = idx === currentIndex;

                  const colorClass = isAnswered
                    ? 'bg-emerald-600 text-white font-bold border border-emerald-700 hover:bg-emerald-700'
                    : isQFlagged
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold border border-amber-400 dark:border-amber-600 hover:bg-amber-100 dark:hover:bg-amber-950/70'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700';

                  const activeRing = isCurrent ? 'ring-2 ring-[#0055B8] dark:ring-[#36B3FF] ring-offset-1 dark:ring-offset-slate-900 font-extrabold' : '';

                  return (
                    <button
                      key={q.id}
                      onClick={() => setCurrentIndex(idx)}
                      className={`relative h-9 rounded text-xs flex items-center justify-center transition-all ${colorClass} ${activeRing}`}
                      title={tr(
                        `Câu ${idx + 1}: ${isAnswered ? 'Đã trả lời' : 'Chưa trả lời'}${isQFlagged ? ' (Đã đặt cờ)' : ''}`,
                        `Question ${idx + 1}: ${isAnswered ? 'Answered' : 'Unanswered'}${isQFlagged ? ' (Flagged)' : ''}`
                      )}
                    >
                      {idx + 1}
                      {isQFlagged && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900 shadow-sm"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Summary Stats */}
              <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700 p-3 rounded mb-4">
                <div className="flex justify-between">
                  <span>{tr('Tiến độ:', 'Progress:')}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{answeredCount} / {totalCount} ({Math.round((answeredCount / (totalCount || 1)) * 100)}%)</span>
                </div>
                <div className="flex justify-between">
                  <span>{tr('Số câu đặt cờ:', 'Flagged:')}</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">{flaggedCount}</span>
                </div>
              </div>

              {/* Big Submit Button */}
              <button
                onClick={() => setShowConfirm(true)}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium text-sm transition-colors shadow-sm"
              >
                {tr('Hoàn thành & Nộp bài', 'Finish & Submit Exam')}
              </button>
            </div>
          </aside>
        </div>
      </main>

      {/* Sticky Thumb-Friendly Mobile Bottom Action Bar (< lg) */}
      <div className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 px-3 py-2.5 safe-pb shadow-[0_-6px_22px_rgba(0,0,0,0.08)]">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
            disabled={currentIndex === 0}
            className="btn-secondary px-3 py-2 text-xs font-bold min-h-[44px] disabled:opacity-40 whitespace-nowrap"
          >
            &larr; {tr('Trước', 'Prev')}
          </button>

          <button
            type="button"
            onClick={() => setMobilePaletteOpen(true)}
            className="flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] text-[#002B5C] dark:text-sky-100 flex flex-col items-center justify-center active:scale-[0.98] transition-transform"
          >
            <span className="text-xs font-extrabold leading-tight flex items-center gap-1.5">
              <span>{tr('Câu', 'Q')} {currentIndex + 1}/{totalCount}</span>
              <span className="text-[10px] text-[#0077C8] dark:text-[#56C8FF]">▲</span>
            </span>
            <span className="text-[10px] text-slate-600 dark:text-slate-300 leading-tight flex items-center gap-1.5 mt-0.5">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {answeredCount}/{totalCount} ✓
              </span>
              {flaggedCount > 0 && (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  · ⚑ {flaggedCount}
                </span>
              )}
            </span>
          </button>

          {currentIndex < totalCount - 1 ? (
            <button
              type="button"
              onClick={() => setCurrentIndex((idx) => Math.min(totalCount - 1, idx + 1))}
              className="btn-primary px-3.5 py-2 text-xs font-bold min-h-[44px] whitespace-nowrap"
            >
              {tr('Tiếp', 'Next')} &rarr;
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowConfirm(true)}
              disabled={submitting}
              className="btn-success px-3.5 py-2 text-xs font-bold min-h-[44px] whitespace-nowrap"
            >
              {tr('Nộp bài', 'Submit')}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Slide-Up Question Navigator Bottom Sheet (< lg) */}
      {mobilePaletteOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/55 backdrop-blur-sm flex items-end justify-center animate-fade-in"
          onClick={() => setMobilePaletteOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-700 shadow-2xl p-5 max-h-[80dvh] flex flex-col safe-pb animate-scale-in"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3 flex-shrink-0" />
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {tr('Bảng chọn nhanh câu hỏi', 'Quick Question Navigator')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr('Đã làm:', 'Answered:')} <strong className="text-emerald-700 dark:text-emerald-400">{answeredCount}/{totalCount}</strong>
                  {flaggedCount > 0 && (
                    <>
                      {' · '}
                      {tr('Đặt cờ:', 'Flagged:')} <strong className="text-amber-700 dark:text-amber-400">{flaggedCount}</strong>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                aria-label={tr('Đóng bảng câu hỏi', 'Close question navigator')}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-lg leading-none"
              >
                &times;
              </button>
            </div>

            <div className="overflow-y-auto py-4 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-600 inline-block" />
                  {tr('Đã làm', 'Answered')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 inline-block" />
                  {tr('Chưa làm', 'Unanswered')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-amber-400 inline-block" />
                  {tr('Đặt cờ', 'Flagged')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded border-2 border-[#0055B8] dark:border-[#36B3FF] inline-block" />
                  {tr('Đang xem', 'Current')}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2.5">
                {questions.map((q, idx) => {
                  const isAnswered = String(answers[q.id] || '').trim() !== '';
                  const isQFlagged = !!flagged[q.id];
                  const isCurrent = idx === currentIndex;
                  const colorClass = isAnswered
                    ? 'bg-emerald-600 text-white font-bold border border-emerald-700'
                    : isQFlagged
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold border border-amber-400 dark:border-amber-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700';
                  const activeRing = isCurrent
                    ? 'ring-2 ring-[#0055B8] dark:ring-[#36B3FF] ring-offset-2 dark:ring-offset-slate-900 font-extrabold'
                    : '';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setMobilePaletteOpen(false);
                      }}
                      className={`relative h-11 rounded-xl text-sm flex items-center justify-center transition-all active:scale-95 ${colorClass} ${activeRing}`}
                    >
                      {idx + 1}
                      {isQFlagged && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobilePaletteOpen(false);
                  setShowConfirm(true);
                }}
                disabled={submitting}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm transition-colors shadow-sm"
              >
                {tr('Hoàn thành & Nộp bài', 'Finish & Submit Exam')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirm && (
        <SubmitConfirmModal
          answeredCount={answeredCount}
          totalCount={totalCount}
          flaggedCount={flaggedCount}
          isOnline={isOnline}
          onJumpToUnanswered={handleJumpToFirstUnanswered}
          onConfirm={() => doSubmit(answers)}
          onCancel={() => setShowConfirm(false)}
          submitting={submitting}
        />
      )}

      {/* 1-Minute Warning Modal */}
      {showTimeWarning && !submitting && (
        <OneMinuteWarningModal onDismiss={() => setShowTimeWarning(false)} />
      )}

      {/* Violation Warning Modal */}
      {showViolationWarning && !submitting && (
        <ViolationWarningModal
          count={violationCount}
          maxViolations={maxViolations}
          reason={lastViolationReason}
          requiresFullscreen={enforceFullscreen && !isFullscreen}
          onDismiss={async () => {
            if (enforceFullscreen && !getFullscreenElement()) {
              const ok = await requestBrowserFullscreen();
              if (ok) {
                hasEnteredFullscreenRef.current = true;
                setIsFullscreen(true);
              }
            }
            setShowViolationWarning(false);
          }}
        />
      )}
    </div>
  );
}
