#!/usr/bin/env node
import assert from 'node:assert/strict';

const API_BASE_URL = (process.env.API_BASE_URL || 'http://localhost:8081').replace(/\/+$/, '');
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
const CHECK_FRONTEND = process.env.CHECK_FRONTEND !== 'false';
const TEACHER_EMAIL = process.env.TEACHER_EMAIL || 'teacher@test.com';
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || '123456';

function pass(step, detail = '') {
  const suffix = detail ? ` — ${detail}` : '';
  console.log(`[PASS] ${step}${suffix}`);
}

function fail(step, err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[FAIL] ${step} — ${msg}`);
}

async function request(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let json = null;
  if (rawText) {
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }
  }
  return { status: res.status, text: rawText, json };
}

function assertStatus(res, expected, context) {
  if (res.status !== expected) {
    const errBody = res.json ? JSON.stringify(res.json) : res.text;
    throw new Error(`${context}: expected HTTP ${expected}, got ${res.status} (${errBody})`);
  }
}

async function main() {
  const ts = Date.now();
  let teacherToken = null;
  let examId = null;
  let examCode = null;
  let clonedExamId = null;
  let studentId = null;
  let studentToken = null;
  let attemptId = null;
  const studentEmail = `e2e.smoke.${ts}@test.com`;
  const studentPassword = process.env.SMOKE_STUDENT_PASSWORD || 'SmokeTest123!';

  console.log(`Running E2E smoke test against API=${API_BASE_URL}${CHECK_FRONTEND ? ` FRONTEND=${FRONTEND_URL}` : ''}`);

  // 1. Health checks
  {
    const apiHealth = await request(API_BASE_URL, '/health');
    assertStatus(apiHealth, 200, 'Backend /health');
    assert.equal(apiHealth.json?.status, 'ok', 'Backend /health status must be "ok"');
    pass('1a. Backend health check', `${API_BASE_URL}/health -> 200 ok`);

    if (CHECK_FRONTEND) {
      const feHealth = await request(FRONTEND_URL, '/health');
      assertStatus(feHealth, 200, 'Frontend /health');
      assert.ok(feHealth.text.toLowerCase().includes('healthy'), 'Frontend /health must return healthy');
      pass('1b. Frontend health check', `${FRONTEND_URL}/health -> 200 healthy`);
    }
  }

  // 2. Teacher login
  {
    const res = await request(API_BASE_URL, '/api/auth/login', {
      method: 'POST',
      body: { email: TEACHER_EMAIL, password: TEACHER_PASSWORD },
    });
    assertStatus(res, 200, 'Teacher login');
    assert.ok(res.json?.token, 'Teacher login response missing token');
    assert.equal(res.json?.user?.role, 'teacher', 'Logged in user role must be teacher');
    teacherToken = res.json.token;
    pass('2. Teacher login', `authenticated as ${res.json.user.email}`);
  }

  // 3. Create draft exam (start = now - 1m, end = now + 30m, duration = 15)
  {
    const now = Date.now();
    const res = await request(API_BASE_URL, '/api/teacher/exams', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: `[E2E-SMOKE] Kiểm tra tự động ${ts}`,
        description: 'Automated E2E smoke verification exam',
        duration: 15,
        start_time: new Date(now - 60_000).toISOString(),
        end_time: new Date(now + 30 * 60_000).toISOString(),
      },
    });
    assertStatus(res, 201, 'Create draft exam');
    assert.ok(res.json?.exam?.id, 'Created exam missing id');
    assert.ok(res.json?.exam?.exam_code, 'Created exam missing exam_code');
    assert.equal(res.json?.exam?.status, 'draft', 'New exam status must be draft');
    examId = res.json.exam.id;
    examCode = res.json.exam.exam_code;
    pass('3. Create draft exam', `id=${examId}, code=${examCode}`);
  }

  // 4. Add 2 questions with known answers (A, B, 5 points each)
  const expectedAnswersByPromptKey = new Map();
  {
    const q1Prompt = `[E2E-SMOKE ${ts}] Câu 1: Kết quả của 2 + 2 là?`;
    const q2Prompt = `[E2E-SMOKE ${ts}] Câu 2: Thủ đô của Việt Nam là?`;
    expectedAnswersByPromptKey.set(q1Prompt, 'A');
    expectedAnswersByPromptKey.set(q2Prompt, 'B');

    const res = await request(API_BASE_URL, `/api/teacher/exams/${examId}/questions`, {
      method: 'POST',
      token: teacherToken,
      body: {
        questions: [
          {
            prompt: q1Prompt,
            option_a: '4',
            option_b: '3',
            option_c: '5',
            option_d: '6',
            correct_option: 'A',
            points: 5,
          },
          {
            prompt: q2Prompt,
            option_a: 'TP. Hồ Chí Minh',
            option_b: 'Hà Nội',
            option_c: 'Đà Nẵng',
            option_d: 'Cần Thơ',
            correct_option: 'B',
            points: 5,
          },
        ],
      },
    });
    assertStatus(res, 201, 'Add questions');
    assert.equal(res.json?.questions?.length, 2, 'Expected 2 created questions');
    pass('4. Add 2 questions', '2 questions x 5 points = 10 total points');
  }

  // 5. Publish exam
  {
    const res = await request(API_BASE_URL, `/api/teacher/exams/${examId}`, {
      method: 'PUT',
      token: teacherToken,
      body: { status: 'published' },
    });
    assertStatus(res, 200, 'Publish exam');
    assert.equal(res.json?.exam?.status, 'published', 'Exam status must be published');
    pass('5. Publish exam', `exam id=${examId} published`);
  }

  // 6. Assert live exam lock (updating title while live fails with 409)
  {
    const res = await request(API_BASE_URL, `/api/teacher/exams/${examId}`, {
      method: 'PUT',
      token: teacherToken,
      body: { title: `[E2E-SMOKE] Should Be Locked ${ts}` },
    });
    assertStatus(res, 409, 'Live exam update lock');
    pass('6. Assert live exam lock', 'PUT while live rejected with HTTP 409');
  }

  // 7. Clone exam into a draft, then delete the un-attempted cloned draft
  {
    const cloneRes = await request(API_BASE_URL, `/api/teacher/exams/${examId}/clone`, {
      method: 'POST',
      token: teacherToken,
      body: {},
    });
    assertStatus(cloneRes, 201, 'Clone exam');
    assert.ok(cloneRes.json?.exam?.id && cloneRes.json.exam.id !== examId, 'Cloned exam must have a new ID');
    assert.equal(cloneRes.json?.exam?.status, 'draft', 'Cloned exam must start as draft');
    clonedExamId = cloneRes.json.exam.id;

    const delRes = await request(API_BASE_URL, `/api/teacher/exams/${clonedExamId}`, {
      method: 'DELETE',
      token: teacherToken,
    });
    assertStatus(delRes, 200, 'Delete cloned draft exam');
    pass('7. Clone exam & clean up cloned draft', `cloned id=${clonedExamId} deleted`);
    clonedExamId = null;
  }

  // 8. Register and log in as a fresh disposable student
  {
    const regRes = await request(API_BASE_URL, '/api/auth/register', {
      method: 'POST',
      body: {
        full_name: `E2E Smoke Student ${ts}`,
        email: studentEmail,
        password: studentPassword,
      },
    });
    assertStatus(regRes, 201, 'Register disposable student');
    assert.equal(regRes.json?.user?.role, 'student', 'Registered user must have student role');
    studentId = regRes.json.user.id;

    const loginRes = await request(API_BASE_URL, '/api/auth/login', {
      method: 'POST',
      body: { email: studentEmail, password: studentPassword },
    });
    assertStatus(loginRes, 200, 'Student login');
    assert.ok(loginRes.json?.token, 'Student login response missing token');
    studentToken = loginRes.json.token;
    pass('8. Register & login disposable student', `${studentEmail} (id=${studentId})`);
  }

  // 9. Lookup, start (verify no correct_option leak), save answers, and submit
  {
    const lookupRes = await request(
      API_BASE_URL,
      `/api/student/exams/lookup?code=${encodeURIComponent(examCode)}`,
      { token: studentToken }
    );
    assertStatus(lookupRes, 200, 'Student lookup exam');
    assert.equal(lookupRes.json?.exam?.id, examId, 'Lookup returned unexpected exam ID');
    assert.equal(lookupRes.json?.question_count, 2, 'Lookup question_count must be 2');
    assert.equal(lookupRes.json?.total_points, 10, 'Lookup total_points must be 10');
    assert.equal(lookupRes.json?.exam_status, 'open', 'Lookup exam_status must be open');

    const startRes = await request(API_BASE_URL, `/api/student/exams/${examId}/start`, {
      method: 'POST',
      token: studentToken,
      body: { confirmed: true },
    });
    assertStatus(startRes, 200, 'Student start exam');
    assert.ok(startRes.json?.attempt?.id, 'Start response missing attempt.id');
    assert.equal(startRes.json?.questions?.length, 2, 'Start response must return 2 questions');
    attemptId = startRes.json.attempt.id;

    const answersPayload = [];
    for (const q of startRes.json.questions) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(q, 'correct_option'),
        false,
        `Question ${q.id} leaked correct_option during active exam`
      );
      const chosen = expectedAnswersByPromptKey.get(q.prompt);
      assert.ok(chosen, `Unexpected question prompt in start response: ${q.prompt}`);
      answersPayload.push({ question_id: q.id, chosen_option: chosen });
    }

    const saveRes = await request(API_BASE_URL, `/api/student/attempts/${attemptId}/save`, {
      method: 'POST',
      token: studentToken,
      body: { answers: answersPayload },
    });
    assertStatus(saveRes, 200, 'Student save answers');
    assert.ok(saveRes.json?.saved_at, 'Save response missing saved_at');

    const submitRes = await request(API_BASE_URL, `/api/student/attempts/${attemptId}/submit`, {
      method: 'POST',
      token: studentToken,
      body: {},
    });
    assertStatus(submitRes, 200, 'Student submit exam');
    assert.equal(submitRes.json?.attempt?.status, 'completed', 'Attempt status must be completed');
    assert.equal(submitRes.json?.attempt?.score, 10, 'Attempt score must be exact full score 10');
    assert.equal(submitRes.json?.attempt?.correct_count, 2, 'Attempt correct_count must be 2');
    assert.equal(submitRes.json?.attempt?.wrong_count, 0, 'Attempt wrong_count must be 0');
    pass(
      '9. Student lookup, start (no answer leak), save & submit',
      `attemptId=${attemptId}, status=completed, score=10/10`
    );
  }

  // 10. Verify student history & teacher results
  {
    const attemptsRes = await request(API_BASE_URL, '/api/student/attempts?page=1&page_size=20', {
      token: studentToken,
    });
    assertStatus(attemptsRes, 200, 'Student list attempts');
    const studentAttempt = attemptsRes.json?.attempts?.find(
      (a) => a.id === attemptId && a.exam_id === examId
    );
    assert.ok(studentAttempt, `Attempt ${attemptId} not found in GET /api/student/attempts`);
    assert.equal(studentAttempt.status, 'completed', 'Student history attempt must be completed');
    assert.equal(studentAttempt.score, 10, 'Student history score must be 10');

    const resultsRes = await request(API_BASE_URL, `/api/teacher/exams/${examId}/results`, {
      token: teacherToken,
    });
    assertStatus(resultsRes, 200, 'Teacher exam results');
    const teacherResult = resultsRes.json?.results?.find((r) => r.attempt_id === attemptId);
    assert.ok(teacherResult, `Attempt ${attemptId} not found in GET /api/teacher/exams/${examId}/results`);
    assert.equal(teacherResult.status, 'completed', 'Teacher result status must be completed');
    assert.equal(teacherResult.score, 10, 'Teacher result score must be 10');

    pass(
      '10. Cross-check student history & teacher results',
      `both report attempt=${attemptId} completed with score=10`
    );
  }

  // 11. Best-effort cleanup & summary
  {
    let studentCleanup = 'skipped';
    if (teacherToken && studentId) {
      const delStudent = await request(API_BASE_URL, `/api/teacher/students/${studentId}`, {
        method: 'DELETE',
        token: teacherToken,
      });
      studentCleanup = delStudent.status === 200 ? 'soft-deleted' : `http-${delStudent.status}`;
    }
    pass(
      '11. Smoke summary & best-effort cleanup',
      `examId=${examId}, examCode=${examCode} (retained as live/attempted audit record), disposableStudent=${studentEmail} (${studentCleanup})`
    );
  }

  console.log('\nALL E2E SMOKE CHECKS PASSED');
}

main().catch((err) => {
  fail('E2E Smoke Suite', err);
  process.exit(1);
});
