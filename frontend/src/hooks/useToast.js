import { useCallback, useEffect, useRef, useState } from 'react';

export function useToast(defaultDuration = 3500) {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  const clearToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (msg, type = 'success', action = null) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      setToast({ msg, type, action });
      const duration = action ? Math.max(defaultDuration, 6000) : defaultDuration;
      timerRef.current = setTimeout(() => {
        setToast(null);
        timerRef.current = null;
      }, duration);
    },
    [defaultDuration]
  );

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    },
    []
  );

  return { toast, showToast, clearToast };
}
