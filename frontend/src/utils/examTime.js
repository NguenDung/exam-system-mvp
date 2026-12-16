import { useEffect, useState } from 'react';
import { getServerNowMs } from '../api/axios';

export function toLocalDatetimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getExamPhase(exam, nowMs = getServerNowMs()) {
  if (!exam || exam.status !== 'published') return 'draft';
  const startMs = exam.start_time ? new Date(exam.start_time).getTime() : NaN;
  const endMs = exam.end_time ? new Date(exam.end_time).getTime() : NaN;
  if (!Number.isNaN(endMs) && nowMs > endMs) return 'ended';
  if (!Number.isNaN(startMs) && nowMs < startMs) return 'upcoming';
  return 'live';
}

export function getExamLockState(exam, nowMs = getServerNowMs()) {
  const hasAttempts = Number(exam?.attempt_count || 0) > 0;
  const phase = getExamPhase(exam, nowMs);
  const isDraft = phase === 'draft';
  const isLiveNow = phase === 'live';
  const isUpcoming = phase === 'upcoming';
  const isEnded = phase === 'ended';
  const isEditLocked = hasAttempts || isLiveNow || isEnded;
  const isDeleteLocked = hasAttempts || isLiveNow;

  return {
    phase,
    hasAttempts,
    isDraft,
    isLiveNow,
    isUpcoming,
    isEnded,
    isEditLocked,
    isDeleteLocked,
  };
}

export function useServerNow(intervalMs = 5000) {
  const [nowMs, setNowMs] = useState(() => getServerNowMs());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return [nowMs, setNowMs];
}
