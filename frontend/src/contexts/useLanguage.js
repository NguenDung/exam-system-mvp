import { createContext, useContext } from 'react';

export const LanguageContext = createContext({
  lang: 'vi',
  isEn: false,
  isVi: true,
  locale: 'vi-VN',
  setLang: () => {},
  toggleLang: () => {},
  tr: (vi) => vi,
});

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
