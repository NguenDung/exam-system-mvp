export const OPTION_LABELS = ['A', 'B', 'C', 'D'];
export const TRUE_FALSE_LABELS = ['A', 'B'];

export function normalizeQuestionType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (
    s === 'multiple' ||
    s === 'multi' ||
    s === 'multiple_choice' ||
    s === 'multi_choice' ||
    s === 'nhiều đáp án' ||
    s === 'nhieu dap an' ||
    s === 'nhiều đa'
  ) {
    return 'multiple';
  }
  if (
    s === 'true_false' ||
    s === 'true/false' ||
    s === 'true / false' ||
    s === 'tf' ||
    s === 'boolean' ||
    s === 'đúng/sai' ||
    s === 'đúng / sai' ||
    s === 'dung/sai' ||
    s === 'dung / sai' ||
    s === 'đ/s'
  ) {
    return 'true_false';
  }
  if (
    s === 'short_answer' ||
    s === 'short' ||
    s === 'fill_in_blank' ||
    s === 'điền ngắn' ||
    s === 'dien ngan' ||
    s === 'điền đáp án' ||
    s === 'dien dap an' ||
    s === 'trả lời ngắn' ||
    s === 'tra loi ngan'
  ) {
    return 'short_answer';
  }
  return 'single';
}

export function getQuestionTypeOptions(lang = 'vi') {
  if (lang === 'en') {
    return [
      { value: 'single', label: 'Single Choice (1 answer)' },
      { value: 'multiple', label: 'Multiple Choice (1+ answers)' },
      { value: 'true_false', label: 'True / False' },
      { value: 'short_answer', label: 'Short Answer (auto-graded)' },
    ];
  }
  return [
    { value: 'single', label: 'Trắc nghiệm 1 đáp án' },
    { value: 'multiple', label: 'Chọn nhiều đáp án' },
    { value: 'true_false', label: 'Đúng / Sai' },
    { value: 'short_answer', label: 'Điền đáp án ngắn' },
  ];
}

export function getQuestionTypeMeta(rawType, lang = 'vi') {
  const isEn = lang === 'en';
  const type = normalizeQuestionType(rawType);
  if (type === 'short_answer') {
    return {
      value: 'short_answer',
      label: isEn ? 'Short answer' : 'Điền ngắn',
      shortLabel: isEn ? 'Short' : 'Điền ĐA',
      badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    };
  }
  if (type === 'multiple') {
    return {
      value: 'multiple',
      label: isEn ? 'Multi-select' : 'Nhiều đáp án',
      shortLabel: isEn ? 'Multi' : 'Nhiều ĐA',
      badgeClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800',
    };
  }
  if (type === 'true_false') {
    return {
      value: 'true_false',
      label: isEn ? 'True / False' : 'Đúng / Sai',
      shortLabel: isEn ? 'T/F' : 'Đ/S',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    };
  }
  return {
    value: 'single',
    label: isEn ? 'Single choice' : '1 đáp án',
    shortLabel: isEn ? 'Single' : '1 ĐA',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

export function getVisibleOptionLabels(questionOrType) {
  const qType =
    typeof questionOrType === 'string'
      ? normalizeQuestionType(questionOrType)
      : normalizeQuestionType(questionOrType?.question_type);
  if (qType === 'short_answer') return [];
  return qType === 'true_false' ? TRUE_FALSE_LABELS : OPTION_LABELS;
}

export function parseShortAnswerCandidates(raw) {
  return String(raw || '')
    .split('|')
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

export function parseChoiceList(raw) {
  if (!raw) return [];
  const tokens = String(raw)
    .toUpperCase()
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => OPTION_LABELS.includes(t));
  return OPTION_LABELS.filter((opt) => tokens.includes(opt));
}

export function isOptionSelected(raw, opt) {
  return parseChoiceList(raw).includes(String(opt || '').toUpperCase());
}

export function toggleChoiceValue(currentRaw, opt, questionType = 'single') {
  const upperOpt = String(opt || '').toUpperCase();
  const type = normalizeQuestionType(questionType);
  if (type !== 'multiple') {
    return upperOpt;
  }
  const current = parseChoiceList(currentRaw);
  const exists = current.includes(upperOpt);
  const next = exists ? current.filter((item) => item !== upperOpt) : [...current, upperOpt];
  return OPTION_LABELS.filter((label) => next.includes(label)).join(',');
}

export function formatFileSize(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function extractYouTubeId(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    let id = '';
    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
          id = parts[1];
        }
      }
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Dễ' },
  { value: 'medium', label: 'Trung bình' },
  { value: 'hard', label: 'Khó' },
];

export function getDifficultyOptions(lang = 'vi') {
  if (lang === 'en') {
    return [
      { value: 'easy', label: 'Easy' },
      { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard' },
    ];
  }
  return DIFFICULTY_OPTIONS;
}

export function getDifficultyMeta(difficulty, lang = 'vi') {
  const isEn = lang === 'en';
  const normalized = String(difficulty || 'medium').toLowerCase();
  if (normalized === 'easy') {
    return {
      value: 'easy',
      label: isEn ? 'Easy' : 'Dễ',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (normalized === 'hard') {
    return {
      value: 'hard',
      label: isEn ? 'Hard' : 'Khó',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    };
  }
  return {
    value: 'medium',
    label: isEn ? 'Medium' : 'Trung bình',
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

function parseSingleTextBlock(block, index, defaultCategory, defaultDifficulty, lang = 'vi') {
  const isEn = lang === 'en';
  const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let prompt = '';
  let question_type = '';
  let option_a = '';
  let option_b = '';
  let option_c = '';
  let option_d = '';
  let correct_option = '';
  let raw_correct = '';
  let explanation = '';
  let media_url = '';
  let media_type = '';
  let points = 1;
  let category = defaultCategory;
  let difficulty = defaultDifficulty;
  let group_key = '';
  let passage_text = '';
  let lastField = '';

  for (const line of lines) {
    if (/^(?:Câu(?:\s*\d+)?[:.]|Question(?:\s*\d+)?[:.]|Prompt[:.]?)\s*(.*)/i.test(line)) {
      prompt = line.replace(/^(?:Câu(?:\s*\d+)?[:.]|Question(?:\s*\d+)?[:.]|Prompt[:.]?)\s*/i, '').trim();
      lastField = 'prompt';
    } else if (/^(?:Nhóm|Mã nhóm|Group(?:\s*key)?)[:.]?\s*(.*)/i.test(line)) {
      group_key = line.replace(/^(?:Nhóm|Mã nhóm|Group(?:\s*key)?)[:.]?\s*/i, '').trim();
      lastField = '';
    } else if (/^(?:Đoạn văn|Bài đọc|Ngữ cảnh|Passage(?:\s*text)?)[:.]?\s*(.*)/i.test(line)) {
      passage_text = line.replace(/^(?:Đoạn văn|Bài đọc|Ngữ cảnh|Passage(?:\s*text)?)[:.]?\s*/i, '').trim();
      lastField = 'passage_text';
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
    } else if (/^(?:Đáp án|Correct|Answer)[:.]?\s*(.+)$/i.test(line)) {
      const val = line.replace(/^(?:Đáp án|Correct|Answer)[:.]?\s*/i, '').trim();
      raw_correct = val;
      if (/^[A-D](?:[\s,;]+[A-D])*$/i.test(val)) {
        correct_option = parseChoiceList(val).join(',');
      } else {
        correct_option = '';
      }
      lastField = '';
    } else if (/^(?:Loại|Type)[:.]?\s*(.*)/i.test(line)) {
      const rawType = line.replace(/^(?:Loại|Type)[:.]?\s*/i, '').trim();
      question_type = normalizeQuestionType(rawType);
      lastField = '';
    } else if (/^(?:Giải thích|Explanation)[:.]?\s*(.*)/i.test(line)) {
      explanation = line.replace(/^(?:Giải thích|Explanation)[:.]?\s*/i, '').trim();
      lastField = 'explanation';
    } else if (/^(?:Ảnh|Hình ảnh|Image)[:.]?\s*(.*)/i.test(line)) {
      media_url = line.replace(/^(?:Ảnh|Hình ảnh|Image)[:.]?\s*/i, '').trim();
      media_type = media_url ? 'image' : '';
      lastField = '';
    } else if (/^(?:Âm thanh|Audio)[:.]?\s*(.*)/i.test(line)) {
      media_url = line.replace(/^(?:Âm thanh|Audio)[:.]?\s*/i, '').trim();
      media_type = media_url ? 'audio' : '';
      lastField = '';
    } else if (/^(?:Điểm|Points?)[:.]?\s*(\d+(?:\.\d+)?)/i.test(line)) {
      const match = line.match(/^(?:Điểm|Points?)[:.]?\s*(\d+(?:\.\d+)?)/i);
      if (match) points = parseFloat(match[1]);
      lastField = '';
    } else if (/^(?:Chủ đề|Môn|Category|Topic)[:.]?\s*(.*)/i.test(line)) {
      category = line.replace(/^(?:Chủ đề|Môn|Category|Topic)[:.]?\s*/i, '').trim() || defaultCategory;
      lastField = '';
    } else if (/^(?:Độ khó|Difficulty)[:.]?\s*(.*)/i.test(line)) {
      const rawDiff = line.replace(/^(?:Độ khó|Difficulty)[:.]?\s*/i, '').trim();
      difficulty = normalizeDifficultyInput(rawDiff, defaultDifficulty);
      lastField = '';
    } else if (lastField === 'passage_text') {
      passage_text = passage_text ? `${passage_text}\n${line}` : line;
    } else if (lastField === 'explanation') {
      explanation = `${explanation} ${line}`.trim();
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

  const chosenList = parseChoiceList(correct_option);
  if (!question_type) {
    if (!option_a && !option_b && !option_c && !option_d && raw_correct) {
      question_type = 'short_answer';
    } else if (chosenList.length > 1) {
      question_type = 'multiple';
    } else if (!option_c && !option_d && option_a && option_b) {
      question_type = 'true_false';
    } else {
      question_type = 'single';
    }
  }
  if (question_type === 'true_false') {
    if (!option_a) option_a = isEn ? 'True' : 'Đúng';
    if (!option_b) option_b = isEn ? 'False' : 'Sai';
    option_c = '';
    option_d = '';
  }

  if (question_type === 'short_answer') {
    const accepted = parseShortAnswerCandidates(raw_correct);
    if (!prompt || accepted.length === 0) {
      return {
        index: index + 1,
        ok: false,
        error: isEn
          ? `Short-answer question #${index + 1} requires a prompt and an "Answer:" value (use | for alternatives).`
          : `Câu điền ngắn số ${index + 1} cần nội dung câu hỏi và dòng "Đáp án:" (dùng | nếu có nhiều đáp án đúng).`,
        raw: block,
      };
    }
    return {
      index: index + 1,
      ok: true,
      question: {
        question_type: 'short_answer',
        prompt,
        option_a: '',
        option_b: '',
        option_c: '',
        option_d: '',
        correct_option: accepted.join(' | '),
        explanation,
        ...(media_url ? { media_url, media_type } : {}),
        points: points > 0 ? points : 1,
        category,
        difficulty,
        ...(group_key ? { group_key } : {}),
        ...(passage_text ? { passage_text } : {}),
      },
      raw: block,
    };
  }

  const missingParts = [];
  if (!prompt) missingParts.push(isEn ? 'question prompt' : 'nội dung câu hỏi');
  if (!option_a) missingParts.push(isEn ? 'option A' : 'đáp án A');
  if (!option_b) missingParts.push(isEn ? 'option B' : 'đáp án B');
  if (question_type !== 'true_false') {
    if (!option_c) missingParts.push(isEn ? 'option C' : 'đáp án C');
    if (!option_d) missingParts.push(isEn ? 'option D' : 'đáp án D');
  }

  if (missingParts.length > 0) {
    return {
      index: index + 1,
      ok: false,
      error: isEn
        ? `Question block #${index + 1} is missing ${missingParts.join(', ')}.`
        : `Khối câu hỏi số ${index + 1} thiếu ${missingParts.join(', ')}.`,
      raw: block,
    };
  }
  const validCorrect =
    chosenList.length > 0 &&
    (question_type === 'multiple' ||
      (question_type === 'true_false' && chosenList.length === 1 && TRUE_FALSE_LABELS.includes(chosenList[0])) ||
      (question_type === 'single' && chosenList.length === 1));
  if (!validCorrect) {
    return {
      index: index + 1,
      ok: false,
      error: isEn
        ? `Question block #${index + 1} is missing a valid "Answer: A/B/C/D" line.`
        : `Khối câu hỏi số ${index + 1} thiếu dòng "Đáp án: A/B/C/D" hợp lệ.`,
      raw: block,
    };
  }

  return {
    index: index + 1,
    ok: true,
    question: {
      question_type,
      prompt,
      option_a,
      option_b,
      option_c,
      option_d,
      correct_option: chosenList.join(','),
      explanation,
      ...(media_url ? { media_url, media_type } : {}),
      points: points > 0 ? points : 1,
      category,
      difficulty,
      ...(group_key ? { group_key } : {}),
      ...(passage_text ? { passage_text } : {}),
    },
    raw: block,
  };
}

/**
 * Non-throwing block-by-block parser for Live Preview UI.
 * Returns { validQuestions, items, fatalError }.
 */
export function previewBulkQuestionsText(text, defaults = {}, lang = defaults?.lang || 'vi') {
  const isEn = lang === 'en';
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
        fatalError: (isEn ? 'Invalid JSON format: ' : 'Định dạng JSON không hợp lệ: ') + e.message,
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
        fatalError: isEn ? 'JSON question list cannot be empty.' : 'Danh sách câu hỏi JSON không được để trống.',
      };
    }

    const items = rawItems.map((item, idx) => {
      const chosenList = parseChoiceList(item?.correct_option);
      const qType = item?.question_type
        ? normalizeQuestionType(item.question_type)
        : !item?.option_a && !item?.option_b && String(item?.correct_option || '').trim()
          ? 'short_answer'
          : chosenList.length > 1
            ? 'multiple'
            : !item?.option_c && !item?.option_d && item?.option_a && item?.option_b
              ? 'true_false'
              : 'single';
      const groupKey = String(item?.group_key || '').trim();
      const passageText = String(item?.passage_text || '').trim();

      if (qType === 'short_answer') {
        const accepted = parseShortAnswerCandidates(item?.correct_option);
        if (!item?.prompt || accepted.length === 0) {
          return {
            index: idx + 1,
            ok: false,
            error: isEn
              ? `JSON short-answer question #${idx + 1} requires a prompt and correct_option.`
              : `Câu điền ngắn JSON số ${idx + 1} thiếu nội dung hoặc correct_option.`,
            raw: JSON.stringify(item),
          };
        }
        return {
          index: idx + 1,
          ok: true,
          question: {
            question_type: 'short_answer',
            prompt: String(item.prompt).trim(),
            option_a: '',
            option_b: '',
            option_c: '',
            option_d: '',
            correct_option: accepted.join(' | '),
            explanation: String(item.explanation || '').trim(),
            media_url: String(item.media_url || '').trim(),
            media_type: String(item.media_type || '').trim(),
            points: Number(item.points) > 0 ? Number(item.points) : 1,
            category: String(item.category || defaultCategory).trim(),
            difficulty: normalizeDifficultyInput(item.difficulty, defaultDifficulty),
            ...(groupKey ? { group_key: groupKey } : {}),
            ...(passageText ? { passage_text: passageText } : {}),
          },
          raw: JSON.stringify(item),
        };
      }

      const optA = String(item?.option_a || (qType === 'true_false' ? (isEn ? 'True' : 'Đúng') : '')).trim();
      const optB = String(item?.option_b || (qType === 'true_false' ? (isEn ? 'False' : 'Sai') : '')).trim();
      const optC = qType === 'true_false' ? '' : String(item?.option_c || '').trim();
      const optD = qType === 'true_false' ? '' : String(item?.option_d || '').trim();
      if (!item?.prompt || !optA || !optB || (qType !== 'true_false' && (!optC || !optD))) {
        return {
          index: idx + 1,
          ok: false,
          error: isEn
            ? `JSON question #${idx + 1} is missing a prompt or required options.`
            : `Câu hỏi JSON số ${idx + 1} thiếu prompt hoặc các phương án bắt buộc.`,
          raw: JSON.stringify(item),
        };
      }
      const validCorrect =
        chosenList.length > 0 &&
        (qType === 'multiple' ||
          (qType === 'true_false' && chosenList.length === 1 && TRUE_FALSE_LABELS.includes(chosenList[0])) ||
          (qType === 'single' && chosenList.length === 1));
      if (!validCorrect) {
        return {
          index: idx + 1,
          ok: false,
          error: isEn
            ? `JSON question #${idx + 1} has an invalid correct answer.`
            : `Câu hỏi JSON số ${idx + 1} có đáp án đúng không hợp lệ.`,
          raw: JSON.stringify(item),
        };
      }
      return {
        index: idx + 1,
        ok: true,
        question: {
          question_type: qType,
          prompt: String(item.prompt).trim(),
          option_a: optA,
          option_b: optB,
          option_c: optC,
          option_d: optD,
          correct_option: chosenList.join(','),
          explanation: String(item.explanation || '').trim(),
          media_url: String(item.media_url || '').trim(),
          media_type: String(item.media_type || '').trim(),
          points: Number(item.points) > 0 ? Number(item.points) : 1,
          category: String(item.category || defaultCategory).trim(),
          difficulty: normalizeDifficultyInput(item.difficulty, defaultDifficulty),
          ...(groupKey ? { group_key: groupKey } : {}),
          ...(passageText ? { passage_text: passageText } : {}),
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
    parseSingleTextBlock(block, idx, defaultCategory, defaultDifficulty, lang)
  );

  return {
    validQuestions: items.filter((it) => it.ok).map((it) => it.question),
    items,
    fatalError: '',
  };
}

export function formatQuestionsAsJSON(questions) {
  const clean = (questions || []).map((q) => {
    const qType = normalizeQuestionType(q.question_type);
    return {
      question_type: qType,
      prompt: q.prompt,
      ...(qType === 'short_answer'
        ? {}
        : {
            option_a: q.option_a,
            option_b: q.option_b,
            ...(qType !== 'true_false' ? { option_c: q.option_c, option_d: q.option_d } : {}),
          }),
      correct_option: q.correct_option,
      points: Number(q.points) || 1,
      ...(q.explanation ? { explanation: q.explanation } : {}),
      ...(q.media_url ? { media_url: q.media_url, media_type: q.media_type } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.difficulty ? { difficulty: q.difficulty } : {}),
      ...(q.group_key ? { group_key: q.group_key } : {}),
      ...(q.passage_text ? { passage_text: q.passage_text } : {}),
    };
  });
  return JSON.stringify(clean, null, 2);
}
