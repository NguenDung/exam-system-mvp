import { useCallback, useEffect, useMemo, useState } from 'react';
import { LanguageContext } from './useLanguage';
import { getStoredLanguage, setStoredLanguage } from '../i18n/storage';

const DOCUMENT_TITLES = {
  vi: 'CUni Exam – Cổng Khảo Thí Trực Tuyến | Trường Đại học CMC',
  en: 'CUni Exam – Online Examination Portal | CMC University',
};

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => getStoredLanguage());

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = DOCUMENT_TITLES[lang] || DOCUMENT_TITLES.vi;
    setStoredLanguage(lang);
  }, [lang]);

  const setLang = useCallback((next) => {
    if (next === 'en' || next === 'vi') {
      setLangState(next);
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'en' ? 'vi' : 'en'));
  }, []);

  const tr = useCallback(
    (viText, enText) => (lang === 'en' ? enText : viText),
    [lang]
  );

  const resolveMessage = useCallback(
    (msg) => (msg && typeof msg === 'object' ? (lang === 'en' ? msg.en : msg.vi) : msg),
    [lang]
  );

  const value = useMemo(
    () => ({
      lang,
      isEn: lang === 'en',
      isVi: lang === 'vi',
      locale: lang === 'en' ? 'en-US' : 'vi-VN',
      setLang,
      toggleLang,
      tr,
      resolveMessage,
    }),
    [lang, setLang, toggleLang, tr, resolveMessage]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}
