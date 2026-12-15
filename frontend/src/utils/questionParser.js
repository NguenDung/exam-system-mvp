export const OPTION_LABELS = ['A', 'B', 'C', 'D'];

export const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Dễ' },
  { value: 'medium', label: 'Trung bình' },
  { value: 'hard', label: 'Khó' },
];

export function getDifficultyMeta(difficulty) {
  const normalized = String(difficulty || 'medium').toLowerCase();
  if (normalized === 'easy') {
    return {
      value: 'easy',
      label: 'Dễ',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (normalized === 'hard') {
    return {
      value: 'hard',
      label: 'Khó',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    };
  }
  return {
    value: 'medium',
    label: 'Trung bình',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  };
}

function normalizeDifficultyInput(raw, fallback = 'medium') {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return fallback;
  if (s === 'easy' || s === 'dễ' || s === 'de') return 'easy';
  if (s === 'hard' || s === 'khó' || s === 'kho') return 'hard';
  if (s === 'medium' || s === 'trung bình' || s === 'trung binh' || s === 'tb') return 'medium';
  return fallback;
}

function parseSingleTextBlock(block, index, defaultCategory, defaultDifficulty) {
  const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let prompt = '';
  let option_a = '';
  let option_b = '';
  let option_c = '';
  let option_d = '';
  let correct_option = '';
  let points = 1;
  let category = defaultCategory;
  let difficulty = defaultDifficulty;
  let lastField = '';

  for (const line of lines) {
    if (/^(?:Câu(?:\s*\d+)?[:.]|Prompt[:.]?)\s*(.*)/i.test(line)) {
      prompt = line.replace(/^(?:Câu(?:\s*\d+)?[:.]|Prompt[:.]?)\s*/i, '').trim();
      lastField = 'prompt';
    } else if (/^[A][.:)]\s*(.*)/i.test(line)) {
      option_a = line.replace(/^[A][.:)]\s*/i, '').trim();
      lastField = 'option_a';
    } else if (/^[B][.:)]\s*(.*)/i.test(line)) {
      option_b = line.replace(/^[B][.:)]\s*/i, '').trim();
      lastField = 'option_b';
    } else if (/^[C][.:)]\s*(.*)/i.test(line)) {
      option_c = line.replace(/^[C][.:)]\s*/i, '').trim();
      lastField = 'option_c';
    } else if (/^[D][.:)]\s*(.*)/i.test(line)) {
      option_d = line.replace(/^[D][.:)]\s*/i, '').trim();
      lastField = 'option_d';
    } else if (/^(?:Đáp án|Correct)[:.]?\s*([A-D])\b/i.test(line)) {
      const match = line.match(/^(?:Đáp án|Correct)[:.]?\s*([A-D])\b/i);
      if (match) correct_option = match[1].toUpperCase();
      lastField = '';
    } else if (/^(?:Điểm|Points)[:.]?\s*(\d+(?:\.\d+)?)/i.test(line)) {
      const match = line.match(/^(?:Điểm|Points)[:.]?\s*(\d+(?:\.\d+)?)/i);
      if (match) points = parseFloat(match[1]);
      lastField = '';
    } else if (/^(?:Chủ đề|Môn|Category)[:.]?\s*(.*)/i.test(line)) {
      category = line.replace(/^(?:Chủ đề|Môn|Category)[:.]?\s*/i, '').trim() || defaultCategory;
      lastField = '';
    } else if (/^(?:Độ khó|Difficulty)[:.]?\s*(.*)/i.test(line)) {
      const rawDiff = line.replace(/^(?:Độ khó|Difficulty)[:.]?\s*/i, '').trim();
      difficulty = normalizeDifficultyInput(rawDiff, defaultDifficulty);
      lastField = '';
    } else if (lastField === 'prompt' || !prompt) {
      prompt = prompt ? `${prompt}\n${line}` : line;
      lastField = 'prompt';
    } else if (lastField === 'option_a') {
      option_a = `${option_a} ${line}`;
    } else if (lastField === 'option_b') {
      option_b = `${option_b} ${line}`;
    } else if (lastField === 'option_c') {
      option_c = `${option_c} ${line}`;
    } else if (lastField === 'option_d') {
      option_d = `${option_d} ${line}`;
    }
  }

  const missingParts = [];
  if (!prompt) missingParts.push('nội dung câu hỏi');
  if (!option_a) missingParts.push('đáp án A');
  if (!option_b) missingParts.push('đáp án B');
  if (!option_c) missingParts.push('đáp án C');
  if (!option_d) missingParts.push('đáp án D');

  if (missingParts.length > 0) {
    return {
      index: index + 1,
      ok: false,
      error: `Khối câu hỏi số ${index + 1} thiếu ${missingParts.join(', ')}.`,
      raw: block,
    };
  }
  if (!OPTION_LABELS.includes(correct_option)) {
    return {
      index: index + 1,
      ok: false,
      error: `Khối câu hỏi số ${index + 1} thiếu dòng "Đáp án: A/B/C/D" hợp lệ.`,
      raw: block,
    };
  }

  return {
    index: index + 1,
    ok: true,
    question: {
      prompt,
      option_a,
      option_b,
      option_c,
      option_d,
      correct_option,
      points: points > 0 ? points : 1,
      category,
      difficulty,
    },
    raw: block,
  };
}

/**
 * Non-throwing block-by-block parser for Live Preview UI.
 * Returns { validQuestions, items, fatalError }.
 */
export function previewBulkQuestionsText(text, defaults = {}) {
  const defaultCategory = String(defaults.category || '').trim();
  const defaultDifficulty = normalizeDifficultyInput(defaults.difficulty, 'medium');
  const trimmed = String(text || '').trim();

  if (!trimmed) {
    return { validQuestions: [], items: [], fatalError: '' };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      return {
        validQuestions: [],
        items: [],
        fatalError: 'Định dạng JSON không hợp lệ: ' + e.message,
      };
    }
    const rawItems = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
      ? parsed.questions
      : [parsed];
    if (rawItems.length === 0) {
      return {
        validQuestions: [],
        items: [],
        fatalError: 'Danh sách câu hỏi JSON không được để trống.',
      };
    }

    const items = rawItems.map((item, idx) => {
      const correct = String(item?.correct_option || '').trim().toUpperCase();
      if (!item?.prompt || !item?.option_a || !item?.option_b || !item?.option_c || !item?.option_d) {
        return {
          index: idx + 1,
          ok: false,
          error: `Câu hỏi JSON số ${idx + 1} thiếu prompt hoặc thiếu 4 phương án A, B, C, D.`,
          raw: JSON.stringify(item),
        };
      }
      if (!OPTION_LABELS.includes(correct)) {
        return {
          index: idx + 1,
          ok: false,
          error: `Câu hỏi JSON số ${idx + 1} có đáp án đúng không hợp lệ (cần A, B, C hoặc D).`,
          raw: JSON.stringify(item),
        };
      }
      return {
        index: idx + 1,
        ok: true,
        question: {
          prompt: String(item.prompt).trim(),
          option_a: String(item.option_a).trim(),
          option_b: String(item.option_b).trim(),
          option_c: String(item.option_c).trim(),
          option_d: String(item.option_d).trim(),
          correct_option: correct,
          points: Number(item.points) > 0 ? Number(item.points) : 1,
          category: String(item.category || defaultCategory).trim(),
          difficulty: normalizeDifficultyInput(item.difficulty, defaultDifficulty),
        },
        raw: JSON.stringify(item),
      };
    });

    return {
      validQuestions: items.filter((it) => it.ok).map((it) => it.question),
      items,
      fatalError: '',
    };
  }

  const rawBlocks = /^\s*---+\s*$/m.test(trimmed)
    ? trimmed.split(/^\s*---+\s*$/m)
    : trimmed.split(/(?:\r?\n){2,}/);
  const blocks = rawBlocks.map((b) => b.trim()).filter(Boolean);
  const items = blocks.map((block, idx) =>
    parseSingleTextBlock(block, idx, defaultCategory, defaultDifficulty)
  );

  return {
    validQuestions: items.filter((it) => it.ok).map((it) => it.question),
    items,
    fatalError: '',
  };
}

export function parseBulkQuestionsText(text, defaults = {}) {
  const result = previewBulkQuestionsText(text, defaults);
  if (result.fatalError) {
    throw new Error(result.fatalError);
  }
  const firstInvalid = result.items.find((it) => !it.ok);
  if (firstInvalid) {
    throw new Error(firstInvalid.error);
  }
  if (result.validQuestions.length === 0) {
    throw new Error('Không tìm thấy câu hỏi hợp lệ trong nội dung đã nhập.');
  }
  return result.validQuestions;
}

export function formatQuestionsAsJSON(questions) {
  const clean = (questions || []).map((q) => ({
    prompt: q.prompt,
    option_a: q.option_a,
    option_b: q.option_b,
    option_c: q.option_c,
    option_d: q.option_d,
    correct_option: q.correct_option,
    points: Number(q.points) || 1,
    ...(q.category ? { category: q.category } : {}),
    ...(q.difficulty ? { difficulty: q.difficulty } : {}),
  }));
  return JSON.stringify(clean, null, 2);
}
