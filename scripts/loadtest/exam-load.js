// k6 Production Load Test for CUni Exam v2.0.0
// Simulates up to 500 concurrent students logging in, viewing available exams,
// starting a practice exam, saving answers periodically, and submitting concurrently.
//
// Usage:
//   k6 run scripts/loadtest/exam-load.js
//   BASE_URL=http://localhost:8081 TARGET_VUS=500 k6 run scripts/loadtest/exam-load.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8081';
const TARGET_VUS = Number(__ENV.TARGET_VUS || 100);
const STUDENT_PASSWORD = __ENV.STUDENT_PASSWORD || '123456';

const errorRate = new Rate('exam_flow_errors');
const loginLatency = new Trend('cuni_login_ms');
const saveLatency = new Trend('cuni_save_answer_ms');
const submitLatency = new Trend('cuni_submit_exam_ms');

export const options = {
  stages: [
    { duration: '15s', target: Math.max(10, Math.floor(TARGET_VUS * 0.25)) },
    { duration: '30s', target: TARGET_VUS },
    { duration: '20s', target: TARGET_VUS },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1200'],
    exam_flow_errors: ['rate<0.02'],
    cuni_save_answer_ms: ['p(95)<350'],
    cuni_submit_exam_ms: ['p(95)<600'],
  },
};

function studentEmailForVU(vu) {
  const idx = ((vu - 1) % 23) + 1;
  return idx === 1 ? 'student@test.com' : `student${idx}@test.com`;
}

export default function () {
  const email = studentEmailForVU(__VU);
  const headers = { 'Content-Type': 'application/json' };

  // 1. Login
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password: STUDENT_PASSWORD }),
    { headers, tags: { name: 'POST /api/auth/login' } }
  );
  loginLatency.add(loginRes.timings.duration);

  const loginOK = check(loginRes, {
    'login status 200': (r) => r.status === 200,
    'login returns jwt': (r) => Boolean(r.json('token')),
  });
  if (!loginOK) {
    errorRate.add(1);
    sleep(1);
    return;
  }

  const token = loginRes.json('token');
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 2. Fetch available exams + notifications + schedule
  const availRes = http.get(`${BASE_URL}/api/student/exams/available?page=1&page_size=20`, {
    headers: authHeaders,
    tags: { name: 'GET /api/student/exams/available' },
  });
  check(availRes, { 'available exams 200': (r) => r.status === 200 });

  const notifRes = http.get(`${BASE_URL}/api/notifications?page=1&page_size=20`, {
    headers: authHeaders,
    tags: { name: 'GET /api/notifications' },
  });
  check(notifRes, { 'notifications 200': (r) => r.status === 200 });

  const exams = availRes.json('exams') || [];
  const practiceExam = exams.find(
    (e) => e.exam_mode === 'practice' && e.exam_status === 'open' && !e.requires_password
  );

  if (practiceExam) {
    // 3. Start practice exam
    const startRes = http.post(
      `${BASE_URL}/api/student/exams/${practiceExam.id}/start`,
      JSON.stringify({ confirmed: true }),
      { headers: authHeaders, tags: { name: 'POST /api/student/exams/:id/start' } }
    );

    if (startRes.status === 200 && startRes.json('attempt.id')) {
      const attemptId = startRes.json('attempt.id');
      const questions = startRes.json('questions') || [];

      if (questions.length > 0) {
        // 4. Auto-save answers
        const sampleAnswers = questions.slice(0, 3).map((q) => ({
          question_id: q.id,
          chosen_option: 'A',
        }));
        const saveRes = http.post(
          `${BASE_URL}/api/student/attempts/${attemptId}/save`,
          JSON.stringify({ answers: sampleAnswers }),
          { headers: authHeaders, tags: { name: 'POST /api/student/attempts/:id/save' } }
        );
        saveLatency.add(saveRes.timings.duration);
        check(saveRes, { 'save answers 200': (r) => r.status === 200 });

        sleep(0.5);

        // 5. Submit exam
        const submitRes = http.post(
          `${BASE_URL}/api/student/attempts/${attemptId}/submit`,
          JSON.stringify({ answers: sampleAnswers }),
          { headers: authHeaders, tags: { name: 'POST /api/student/attempts/:id/submit' } }
        );
        submitLatency.add(submitRes.timings.duration);
        const submitOK = check(submitRes, {
          'submit 200 or already submitted': (r) => r.status === 200 || r.status === 409,
        });
        errorRate.add(submitOK ? 0 : 1);
      }
    }
  } else {
    errorRate.add(0);
  }

  sleep(1);
}
