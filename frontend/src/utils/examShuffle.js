import { normalizeQuestionType } from './questionParser';

const DISPLAY_LABELS = ['A', 'B', 'C', 'D'];
const ORIGINAL_OPTIONS = ['A', 'B', 'C', 'D'];
const OPTION_FIELDS = {
  A: 'option_a',
  B: 'option_b',
  C: 'option_c',
  D: 'option_d',
};

function fnv1a32(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically shuffle options A/B/C/D for a given attempt and question.
 * True/False questions keep fixed 2-option order (A/B) without shuffling.
 */
export function getShuffledOptions(attemptId, questionId, questionType = 'single') {
  if (normalizeQuestionType(questionType) === 'true_false') {
    return [
      { displayLabel: 'A', originalKey: 'A', field: OPTION_FIELDS.A },
      { displayLabel: 'B', originalKey: 'B', field: OPTION_FIELDS.B },
    ];
  }

  const seedInput = `${attemptId ?? '0'}:${questionId ?? '0'}`;
  const rng = mulberry32(fnv1a32(seedInput));
  const keys = [...ORIGINAL_OPTIONS];

  for (let i = keys.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }

  return keys.map((originalKey, index) => ({
    displayLabel: DISPLAY_LABELS[index],
    originalKey,
    field: OPTION_FIELDS[originalKey],
  }));
}
