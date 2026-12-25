import api from './axios';

export const authAPI = {
  login: (data) => api.post('/auth/login', data, { withCredentials: true }),
  register: (data) => api.post('/auth/register', data),
  refresh: () => api.post('/auth/refresh', {}, { withCredentials: true }),
  logout: () => api.post('/auth/logout', {}, { withCredentials: true }),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  getSSOProviders: () => api.get('/auth/sso/providers'),
  exchangeSSOCode: (code) => api.post('/auth/sso/exchange', { code }, { withCredentials: true }),
};

export const profileAPI = {
  getProfile: () => api.get('/profile'),
  updateProfile: (data) => api.put('/profile', data),
  revokeSessions: () => api.post('/profile/revoke-sessions'),
};

export const directoryAPI = {
  getDirectory: (params) => api.get('/users/directory', { params }),
};

export const classroomAPI = {
  list: (params) => api.get('/classes', { params }),
  get: (id) => api.get(`/classes/${id}`),
  create: (data) => api.post('/teacher/classes', data),
  update: (id, data) => api.put(`/teacher/classes/${id}`, data),
  archive: (id, isArchived) => api.patch(`/teacher/classes/${id}/archive`, { is_archived: isArchived }),
  rotateCode: (id) => api.post(`/teacher/classes/${id}/rotate-code`),
  delete: (id) => api.delete(`/teacher/classes/${id}`),
  addMember: (id, data) => api.post(`/teacher/classes/${id}/members`, data),
  importMembers: (id, file, { dryRun = false } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post(`/teacher/classes/${id}/members/import`, fd, {
      params: dryRun ? { dry_run: 1 } : undefined,
      timeout: 60000,
    });
  },
  approveMember: (id, studentId) => api.patch(`/teacher/classes/${id}/members/${studentId}/approve`),
  approveAllMembers: (id) => api.post(`/teacher/classes/${id}/members/approve-all`),
  rejectMember: (id, studentId) => api.delete(`/teacher/classes/${id}/members/${studentId}/reject`),
  removeMember: (id, studentId) => api.delete(`/teacher/classes/${id}/members/${studentId}`),
  getGradebook: (id) => api.get(`/teacher/classes/${id}/gradebook`),
  exportGradebookXLSX: (id) =>
    api.get(`/teacher/classes/${id}/gradebook/export`, { responseType: 'blob', timeout: 60000 }),
  createAnnouncement: (id, data) => api.post(`/teacher/classes/${id}/announcements`, data),
  updateAnnouncement: (id, announcementId, data) => api.put(`/teacher/classes/${id}/announcements/${announcementId}`, data),
  deleteAnnouncement: (id, announcementId) => api.delete(`/teacher/classes/${id}/announcements/${announcementId}`),
  downloadAnnouncementAttachment: (id, announcementId, { inline = false } = {}) =>
    api.get(`/classes/${id}/announcements/${announcementId}/download`, {
      params: inline ? { inline: 1 } : undefined,
      responseType: 'blob',
      timeout: 60000,
    }),
  join: (code) => api.post('/student/classes/join', { code }),
};

export const uploadAPI = {
  uploadFile: (file, purpose = 'question_media') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('purpose', purpose);
    return api.post('/teacher/uploads', formData, { timeout: 60000 });
  },
};

export const teacherAPI = {
  listExams: (params) => api.get('/teacher/exams', { params }),
  createExam: (data) => api.post('/teacher/exams', data),
  cloneExam: (id, data = {}) => api.post(`/teacher/exams/${id}/clone`, data),
  getExam: (id) => api.get(`/teacher/exams/${id}`),
  updateExam: (id, data) => api.put(`/teacher/exams/${id}`, data),
  deleteExam: (id) => api.delete(`/teacher/exams/${id}`),
  addQuestions: (id, data) => api.post(`/teacher/exams/${id}/questions`, data),
  bulkAddQuestions: (id, data) => api.post(`/teacher/exams/${id}/questions/bulk`, data),
  copyQuestionsToExam: (id, data) => api.post(`/teacher/exams/${id}/questions/copy`, data),
  randomDrawQuestions: (id, data) => api.post(`/teacher/exams/${id}/questions/random-draw`, data),
  saveExamQuestionsToBank: (id, data = {}) => api.post(`/teacher/exams/${id}/questions/save-to-bank`, data),
  listReusableQuestions: (params) => api.get('/teacher/questions', { params }),
  updateQuestion: (questionId, data) => api.put(`/teacher/questions/${questionId}`, data),
  deleteQuestion: (questionId) => api.delete(`/teacher/questions/${questionId}`),
  listQuestionBank: (params) => api.get('/teacher/question-bank', { params }),
  createQuestionBankItem: (data) => api.post('/teacher/question-bank', data),
  bulkCreateQuestionBankItems: (data) => api.post('/teacher/question-bank/bulk', data),
  bulkUpdateQuestionBank: (data) => api.post('/teacher/question-bank/bulk-update', data),
  bulkDeleteQuestionBank: (data) => api.post('/teacher/question-bank/bulk-delete', data),
  exportQuestionBank: (params) =>
    api.get('/teacher/question-bank/export', { params, responseType: 'blob', timeout: 60000 }),
  updateQuestionBankItem: (itemId, data) => api.put(`/teacher/question-bank/${itemId}`, data),
  deleteQuestionBankItem: (itemId) => api.delete(`/teacher/question-bank/${itemId}`),
  setQuestionBankItemShared: (itemId, isShared) => api.patch(`/teacher/question-bank/${itemId}/share`, { is_shared: isShared }),
  getShortAnswerGroups: (examId) => api.get(`/teacher/exams/${examId}/short-answers`),
  gradeShortAnswerGroup: (examId, data) => api.post(`/teacher/exams/${examId}/short-answers/grade`, data),
  publishExam: (id) => api.patch(`/teacher/exams/${id}/publish`),
  setExamShared: (id, isShared) => api.patch(`/teacher/exams/${id}/share`, { is_shared: isShared }),
  getResults: (id) => api.get(`/teacher/exams/${id}/results`),
  getLiveMonitor: (id) => api.get(`/teacher/exams/${id}/live`),
  getAttemptDetail: (attemptId) => api.get(`/teacher/attempts/${attemptId}`),
  updateAttemptScore: (attemptId, data) => api.patch(`/teacher/attempts/${attemptId}/score`, data),
  extendAttemptTime: (attemptId, data) => api.post(`/teacher/attempts/${attemptId}/extend`, data),
  forceSubmitAttempt: (attemptId, data = {}) => api.post(`/teacher/attempts/${attemptId}/force-submit`, data),
  resetAttempt: (attemptId) => api.delete(`/teacher/attempts/${attemptId}`),
  listAppeals: (examId, params) => api.get(`/teacher/exams/${examId}/appeals`, { params }),
  getAppeal: (appealId) => api.get(`/teacher/appeals/${appealId}`),
  replyAppeal: (appealId, data) => api.patch(`/teacher/appeals/${appealId}/reply`, data),
  rejectAppeal: (appealId, data = {}) => api.patch(`/teacher/appeals/${appealId}/reject`, data),
  resolveAppeal: (appealId, data = {}) => api.patch(`/teacher/appeals/${appealId}/resolve`, data),
  listStudents: (params) => api.get('/teacher/students', { params }),
  createStudent: (data) => api.post('/teacher/students', data),
  updateStudent: (studentId, data) => api.put(`/teacher/students/${studentId}`, data),
  resetStudentPassword: (studentId) => api.post(`/teacher/students/${studentId}/reset-password`),
  deleteStudent: (studentId) => api.delete(`/teacher/students/${studentId}`),
  updateUserRole: (id, role) => api.patch(`/teacher/users/${id}/role`, { role }),
  getAuditLogs: (params) => api.get('/teacher/audit-logs', { params }),
  exportResultsCSV: (examId) => api.get(`/teacher/exams/${examId}/results/export`, { responseType: 'blob' }),
  exportResultsXLSX: (examId) =>
    api.get(`/teacher/exams/${examId}/results/export-xlsx`, { responseType: 'blob', timeout: 60000 }),
  downloadTemplate: (type) =>
    api.get(`/teacher/templates/${type}`, { responseType: 'blob', timeout: 30000 }),
  importStudents: (file, { dryRun = false } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/teacher/students/import', fd, {
      params: dryRun ? { dry_run: 1 } : undefined,
      timeout: 60000,
    });
  },
  importExamQuestions: (examId, file, { dryRun = false } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post(`/teacher/exams/${examId}/questions/import`, fd, {
      params: dryRun ? { dry_run: 1 } : undefined,
      timeout: 60000,
    });
  },
  importQuestionBank: (file, { dryRun = false } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/teacher/question-bank/import', fd, {
      params: dryRun ? { dry_run: 1 } : undefined,
      timeout: 60000,
    });
  },
};

export const studentAPI = {
  getAvailableExams: (params) => api.get('/student/exams/available', { params }),
  lookupExam: (code) => api.get(`/student/exams/lookup?code=${encodeURIComponent(code)}`),
  listAttempts: (params) => api.get('/student/attempts', { params }),
  getHistory: (params) => api.get('/student/history', { params }),
  getHistoryDetail: (submissionId) => api.get(`/student/history/${submissionId}`),
  createAppeal: (data) => api.post('/student/appeals', data),
  startExam: (examId, data = {}) => api.post(`/student/exams/${examId}/start`, data),
  saveAnswers: (attemptId, data) => api.post(`/student/attempts/${attemptId}/save`, data),
  recordViolation: (attemptId, data = {}) => api.post(`/student/attempts/${attemptId}/violation`, data),
  submitExam: (attemptId, data) => api.post(`/student/attempts/${attemptId}/submit`, data),
  getAttemptStatus: (attemptId) => api.get(`/student/attempts/${attemptId}/status`),
  getResult: (attemptId) => api.get(`/student/attempts/${attemptId}/result`),
  getMistakes: (params) => api.get('/student/mistakes', { params }),
};

export const notificationAPI = {
  getAll: (params) => api.get('/notifications', { params }),
  markAsRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllAsRead: () => api.patch('/notifications/read-all'),
  delete: (id) => api.delete(`/notifications/${id}`),
  clearRead: () => api.delete('/notifications/clear-read'),
};

export const scheduleAPI = {
  getSchedule: () => api.get('/exams/schedule'),
};

/**
 * Fetches all pages from a paginated endpoint so aggregate calculations (e.g. CPA)
 * and selector dropdowns never truncate silently at the default 20-item page size.
 */
export async function fetchAllPages(fetcher, listKey, baseParams = {}, pageSize = 100) {
  const allItems = [];
  let page = 1;
  const maxPages = 25;

  while (page <= maxPages) {
    const { data } = await fetcher({ ...baseParams, page, page_size: pageSize });
    const items = Array.isArray(data?.[listKey]) ? data[listKey] : [];
    allItems.push(...items);

    const totalPages = data?.pagination?.total_pages || 1;
    if (page >= totalPages || items.length === 0) {
      break;
    }
    page += 1;
  }
  return allItems;
}

export const systemAPI = {
  getShareInfo: () => api.get('/system/share'),
};

export const catalogAPI = {
  getDepartments: (params) => api.get('/catalog/departments', { params }),
  getSemesters: () => api.get('/catalog/semesters'),
};

export const adminAPI = {
  getOverview: () => api.get('/admin/overview'),
  getAuditLogs: (params) => api.get('/admin/audit-logs', { params }),
  getSystemLogs: (params) => api.get('/admin/system-logs', { params }),
  createDepartment: (data) => api.post('/admin/departments', data),
  updateDepartment: (id, data) => api.put(`/admin/departments/${id}`, data),
  deleteDepartment: (id) => api.delete(`/admin/departments/${id}`),
  createSemester: (data) => api.post('/admin/semesters', data),
  updateSemester: (id, data) => api.put(`/admin/semesters/${id}`, data),
  setCurrentSemester: (id) => api.patch(`/admin/semesters/${id}/set-current`),
};
