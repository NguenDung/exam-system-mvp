export const LANGUAGE_STORAGE_KEY = 'app_lang';

export function getStoredLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
  return 'vi';
}

export function setStoredLanguage(lang) {
  if (lang !== 'en' && lang !== 'vi') return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage write errors.
  }
}
