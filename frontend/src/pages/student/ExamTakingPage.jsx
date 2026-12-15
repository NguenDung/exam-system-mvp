import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { getServerNowMs } from '../../api/axios';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import LanguageToggle from '../../components/LanguageToggle';
import { getShuffledOptions } from '../../utils/examShuffle';

const inFlightStarts = new Map();
const BLUR_VIOLATION_GRACE_MS = 1500;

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

function ViolationWarningModal({ count, maxViolations = 3, onDismiss }) {
  const { tr } = useLanguage();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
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
            {tr(
              'Hệ thống phát hiện bạn vừa rời khỏi màn hình làm bài thi (Chuyển tab hoặc thu nhỏ trình duyệt).',
              'The system detected that you left the exam screen (switched tabs or minimized the browser).'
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
          {tr('Tôi đã hiểu và tiếp tục làm bài', 'I Understand, Resume Exam')}
        </button>
      </div>
    </div>
  );
}

function SubmitConfirmModal({ answeredCount, totalCount, flaggedCount, isOnline = true, onConfirm, onCancel, submitting }) {
  const { tr } = useLanguage();
  const unanswered = totalCount - answeredCount;
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-sm p-6 text-center border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">
          {tr('Xác nhận nộp bài thi', 'Confirm Exam Submission')}
        </h3>
        <div className="space-y-1.5 text-sm mb-5 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-100 dark:border-slate-700 text-left">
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
        {!isOnline && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-left text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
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
  const { user } = useAuth();
  const { tr } = useLanguage();

  const resolveMessage = (msg) => (msg && typeof msg === 'object' ? tr(msg.vi, msg.en) : msg);

  const [loading, setLoading] = useState(true);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [attempt, setAttempt] = useState(null);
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
  const [submitting, setSubmitting] = useState(false);
  const [showTimeWarning, setShowTimeWarning] = useState(false);
  const [violationCount, setViolationCount] = useState(0);
  const [maxViolations, setMaxViolations] = useState(3);
  const [showViolationWarning, setShowViolationWarning] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');

  const saveStatusTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const dirtyAnswersRef = useRef(new Map());
  const isFlushingRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptRef = useRef(attempt);
  const submittingRef = useRef(submitting);
  const answersRef = useRef(answers);
  const autoSubmittedRef = useRef(false);
  const lastViolationReportRef = useRef(0);
  const saveSeqRef = useRef(0);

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
  const clearAttemptCache = useCallback(
    (attemptId) => {
      if (!attemptId) return;
      try {
        localStorage.removeItem(getAnswerCacheKey(attemptId));
        localStorage.removeItem(`exam_attempt_${attemptId}_answers`);
        localStorage.removeItem(getFlagCacheKey(attemptId));
      } catch { }
    },
    [getAnswerCacheKey, getFlagCacheKey]
  );

  const loadExam = useCallback(async (confirmed = false) => {
    const startKey = `${user?.id || 'anon'}:${exam_id}:${confirmed}`;
    try {
      setLoadError('');
      setNeedsConfirmation(false);
      let reqPromise = inFlightStarts.get(startKey);
      if (!reqPromise) {
        reqPromise = studentAPI.startExam(exam_id, confirmed ? { confirmed: true } : {});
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
        navigate(`/student/attempts/${data.attempt.id}/result`, { replace: true });
        return;
      }

      attemptRef.current = data.attempt;
      setAttempt(data.attempt);
      setViolationCount(data.attempt?.violation_count || 0);
      setQuestions(data.questions || []);
      const safeRemaining = Math.max(0, data.remaining_seconds || 0);
      setRemainingSeconds(safeRemaining);
      const startedMs = Date.parse(data.attempt?.started_at);
      const endMs = Date.parse(data.end_time);
      const durationMs = Number(data.duration || 0) * 60 * 1000;
      if (!Number.isNaN(startedMs) && !Number.isNaN(endMs) && durationMs > 0) {
        setServerDeadlineMs(Math.min(startedMs + durationMs, endMs));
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
        } catch (e) {
          console.warn('Không thể đọc localStorage cache:', e);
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
      if (payload?.attempt?.id && payload?.attempt?.status === 'completed') {
        clearAttemptCache(payload.attempt.id);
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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveStatusTimerRef.current) {
        clearTimeout(saveStatusTimerRef.current);
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (attemptRef.current?.id && dirtyAnswersRef.current.size > 0) {
        flushDirtyAnswers();
      }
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
  }, [flushDirtyAnswers]);

  useEffect(() => {
    if (!attempt?.id) return;
    // Flush any unsynced answers restored from localStorage after reload.
    if (dirtyAnswersRef.current.size > 0) {
      flushDirtyAnswers();
    }
    autoSaveTimerRef.current = setInterval(() => {
      if (dirtyAnswersRef.current.size > 0) {
        flushDirtyAnswers();
      }
    }, 30000);
    return () => {
      clearInterval(autoSaveTimerRef.current);
    };
  }, [attempt?.id, flushDirtyAnswers]);

  const handleSelectAnswer = (questionId, option) => {
    const numericId = Number(questionId);
    const unchanged = answersRef.current[questionId] === option && !dirtyAnswersRef.current.has(numericId);
    if (unchanged) return;

    const newAnswers = { ...answersRef.current, [questionId]: option };
    answersRef.current = newAnswers;
    setAnswers(newAnswers);
    if (attempt?.id) {
      try {
        localStorage.setItem(getAnswerCacheKey(attempt.id), JSON.stringify(newAnswers));
      } catch (e) {
        console.warn('Không thể ghi localStorage cache:', e);
      }
    }
    dirtyAnswersRef.current.set(numericId, option);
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
    // Throttle repeated triggers within 2 seconds
    if (now - lastViolationReportRef.current < 2000) return;
    lastViolationReportRef.current = now;

    if (!attempt || submitting || autoSubmittedRef.current) return;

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
        navigate(`/student/attempts/${attempt.id}/result`, { replace: true });
        return;
      }
      console.error('Không thể ghi nhận vi phạm:', err);
    }
  }, [attempt, submitting, violationCount, maxViolations, navigate, clearAttemptCache]);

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

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      clearBlurTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [attempt, reportViolation]);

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
      } catch (e) {
        console.warn('Lỗi đọc cache khi nộp bài:', e);
      }
    }

    const answersArray = Object.entries(answersToSubmit).map(([qId, opt]) => ({
      question_id: parseInt(qId, 10),
      chosen_option: opt,
    }));
    try {
      const { data } = await studentAPI.submitExam(attempt.id, { answers: answersArray });
      dirtyAnswersRef.current.clear();
      setUnsyncedCount(0);
      clearAttemptCache(attempt.id);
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

  const answeredCount = Object.keys(answers).length;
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
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 max-w-md w-full space-y-4 shadow-lg text-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{tr('Xác nhận vào phòng thi', 'Confirm Entering Exam Room')}</h2>
            <LanguageToggle variant="surface" />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {tr(
              'Đồng hồ đếm ngược sẽ bắt đầu tính giờ ngay khi bạn bấm xác nhận. Hãy đảm bảo đường truyền ổn định và không rời khỏi màn hình thi.',
              'The countdown timer will start immediately once you confirm. Please ensure a stable internet connection and do not leave the exam screen.'
            )}
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button onClick={() => navigate('/schedule')} className="btn-secondary text-sm">
              {tr('Quay lại', 'Go Back')}
            </button>
            <button
              onClick={() => {
                setLoading(true);
                loadExam(true);
              }}
              className="btn-primary text-sm"
            >
              {tr('Bắt đầu làm bài', 'Start Exam')}
            </button>
          </div>
        </div>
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
  const isCurrentFlagged = !!flagged[currentQuestion.id];
  const shuffledOptions = getShuffledOptions(attempt?.id, currentQuestion.id);
  const selectedDisplayLabel = shuffledOptions.find((opt) => opt.originalKey === chosenOption)?.displayLabel;
  const showSyncBanner = !isOnline || saveStatus === 'error' || (unsyncedCount > 0 && saveStatus !== 'saving');

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-12">
      {submitError && (
        <div className="fixed top-4 right-4 z-50 px-4 py-2.5 rounded-md shadow-lg text-white text-sm font-medium bg-red-700">
          {resolveMessage(submitError)}
        </div>
      )}

      {/* Top CMC Exam Room Header (distraction-free) */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#001A45] via-[#00367A] to-[#0055B8] text-white border-b border-white/15 shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 p-1.5 flex items-center justify-center flex-shrink-0">
              <img src="/brand/cmc-icon.png" alt="CMC" className="w-full h-full object-contain brightness-0 invert" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFE84D] leading-none">
                {tr('CMC UNIVERSITY · PHÒNG THI TRỰC TUYẾN', 'CMC UNIVERSITY · ONLINE EXAM ROOM')}
              </div>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <div className="font-bold text-xs sm:text-sm tracking-tight text-white truncate">
                  {tr('Phiên làm bài', 'Attempt')} <span className="font-mono text-sky-200">#{attempt?.id}</span>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-sky-100 border border-white/20 whitespace-nowrap">
                  {tr('Đảo câu & đáp án', 'Shuffled Q&A')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap">
            {violationCount > 0 && (
              <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-rose-500/25 text-rose-100 border border-rose-300/40 whitespace-nowrap">
                {tr('Vi phạm:', 'Violations:')} {violationCount}/{maxViolations}
              </span>
            )}
            {saveStatus === 'saving' && <span className="text-xs text-sky-200">{tr('Đang lưu...', 'Saving...')}</span>}
            {saveStatus === 'saved' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-emerald-300 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {tr('Đã lưu tự động', 'Auto-saved')}
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="text-xs text-rose-300 font-semibold">{tr('Lưu lỗi mạng', 'Network save error')}</span>
            )}

            <LanguageToggle variant="topbar" />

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
              className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-colors"
            >
              {submitting ? <Spinner size="sm" /> : tr('Nộp bài', 'Submit')}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content: 2 Columns */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Column: Current Question View (3 cols on lg) */}
          <section className="lg:col-span-3 space-y-4">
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

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
              {/* Question Header */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 mb-4 gap-2 flex-wrap">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
                    {tr('Câu', 'Question')} {currentIndex + 1} / {totalCount}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {tr('Điểm số:', 'Points:')}{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {currentQuestion.points} {tr('điểm', 'pts')}
                    </strong>
                  </span>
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

              {/* Question Prompt */}
              <div className="py-2 mb-6">
                <p className="text-slate-900 dark:text-slate-100 text-base sm:text-lg font-medium leading-relaxed whitespace-pre-wrap">
                  {currentQuestion.prompt}
                </p>
              </div>

              {/* Options List */}
              <div className="space-y-3">
                {shuffledOptions.map((opt) => {
                  const isSelected = chosenOption === opt.originalKey;
                  return (
                    <button
                      key={opt.originalKey}
                      onClick={() => handleSelectAnswer(currentQuestion.id, opt.originalKey)}
                      disabled={submitting}
                      className={`w-full flex items-start gap-3 p-4 rounded-xl border text-left text-sm sm:text-base transition-all ${isSelected
                        ? 'border-[#0077C8] dark:border-[#36B3FF] bg-[#EBF5FF] dark:bg-[#0F2A52] text-[#002B5C] dark:text-sky-100 font-semibold shadow-sm'
                        : 'border-slate-200 dark:border-[#1E3557] bg-white dark:bg-[#0D1B33] text-slate-700 dark:text-slate-200 hover:border-[#7CC9FF] dark:hover:border-[#009FE3] hover:bg-[#F7FBFF] dark:hover:bg-[#112442]'
                        }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${isSelected ? 'bg-[#0055B8] text-white shadow-sm' : 'bg-slate-100 dark:bg-[#152B4F] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#24436F]'
                          }`}
                      >
                        {opt.displayLabel}
                      </span>
                      <span className="flex-1 leading-snug">{currentQuestion[opt.field]}</span>
                    </button>
                  );
                })}
              </div>

              {/* Question Navigation Controls */}
              <div className="flex items-center justify-between pt-6 mt-6 border-t border-slate-100 dark:border-slate-800">
                <button
                  onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
                  disabled={currentIndex === 0}
                  className="btn-secondary text-sm disabled:opacity-40"
                >
                  &larr; {tr('Câu trước', 'Previous')}
                </button>

                <div className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                  {chosenOption ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {tr('Đã lưu phương án:', 'Selected option:')} {selectedDisplayLabel || chosenOption}
                    </span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">{tr('Chưa chọn đáp án', 'Not answered yet')}</span>
                  )}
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

          {/* Right Column: Question Palette (1 col on lg) */}
          <aside className="lg:col-span-1 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm sticky top-20">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm mb-3">
                {tr('Bảng câu hỏi', 'Question Navigator')} ({totalCount})
              </h3>

              {/* Legend */}
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-emerald-600 inline-block" />
                  <span>{tr('Đã trả lời', 'Answered')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-amber-500 inline-block" />
                  <span>{tr('Đặt cờ', 'Flagged')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 inline-block" />
                  <span>{tr('Chưa làm', 'Unanswered')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded border-2 border-[#0055B8] dark:border-[#36B3FF] bg-white dark:bg-slate-800 inline-block" />
                  <span>{tr('Đang xem', 'Current')}</span>
                </div>
              </div>

              {/* Question Buttons Grid */}
              <div className="grid grid-cols-5 gap-2 mb-5">
                {questions.map((q, idx) => {
                  const isAnswered = !!answers[q.id];
                  const isQFlagged = !!flagged[q.id];
                  const isCurrent = idx === currentIndex;

                  let colorClass = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700';
                  if (isQFlagged) {
                    colorClass = 'bg-amber-500 text-white font-bold border-amber-600';
                  } else if (isAnswered) {
                    colorClass = 'bg-emerald-600 text-white font-bold border-emerald-700';
                  }

                  const activeRing = isCurrent ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 font-extrabold' : '';

                  return (
                    <button
                      key={q.id}
                      onClick={() => setCurrentIndex(idx)}
                      className={`h-9 rounded text-xs flex items-center justify-center transition-all ${colorClass} ${activeRing}`}
                      title={tr(
                        `Câu ${idx + 1}: ${isAnswered ? 'Đã trả lời' : 'Chưa trả lời'}${isQFlagged ? ' (Đã đặt cờ)' : ''}`,
                        `Question ${idx + 1}: ${isAnswered ? 'Answered' : 'Unanswered'}${isQFlagged ? ' (Flagged)' : ''}`
                      )}
                    >
                      {idx + 1}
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

      {/* Confirmation Modal */}
      {showConfirm && (
        <SubmitConfirmModal
          answeredCount={answeredCount}
          totalCount={totalCount}
          flaggedCount={flaggedCount}
          isOnline={isOnline}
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
          onDismiss={() => setShowViolationWarning(false)}
        />
      )}
    </div>
  );
}
