const USER_PREFS_PREFIX = 'cuni_user_prefs_v1_';
const VALID_FONT_SIZES = ['normal', 'large', 'xlarge'];

function getPrefsKey(userId) {
  return `${USER_PREFS_PREFIX}${userId || 'default'}`;
}

export function readExamFontSize(userId) {
  try {
    const raw = localStorage.getItem(getPrefsKey(userId));
    if (!raw) return 'normal';
    const parsed = JSON.parse(raw);
    return VALID_FONT_SIZES.includes(parsed?.examFontSize) ? parsed.examFontSize : 'normal';
  } catch {
    return 'normal';
  }
}

export function saveExamFontSize(userId, size) {
  const safeSize = VALID_FONT_SIZES.includes(size) ? size : 'normal';
  try {
    localStorage.setItem(getPrefsKey(userId), JSON.stringify({ examFontSize: safeSize }));
  } catch {
    // Ignore storage write errors in restricted browser contexts.
  }
  return safeSize;
}
