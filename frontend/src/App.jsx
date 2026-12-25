import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/useAuth';
import { ThemeProvider } from './contexts/ThemeContext';
import { FestiveProvider } from './contexts/FestiveContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { PwaProvider } from './contexts/PwaContext';
import { useLanguage } from './contexts/useLanguage';
import { FestiveSnowCanvas } from './components/FestiveDecorations';
import ProtectedRoute from './components/ProtectedRoute';
import TeacherLayout from './components/TeacherLayout';
import StudentLayout from './components/StudentLayout';
import AdminLayout from './components/AdminLayout';
import Spinner from './components/Spinner';
import ErrorBoundary from './components/ErrorBoundary';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const TeacherExamsPage = lazy(() => import('./pages/teacher/TeacherExamsPage'));
const TeacherExamDetailPage = lazy(() => import('./pages/teacher/TeacherExamDetailPage'));
const TeacherResultsPage = lazy(() => import('./pages/teacher/TeacherResultsPage'));
const TeacherStudentsPage = lazy(() => import('./pages/teacher/TeacherStudentsPage'));
const TeacherQuestionBankPage = lazy(() => import('./pages/teacher/TeacherQuestionBankPage'));
const AdminSystemLogsPage = lazy(() => import('./pages/teacher/AdminSystemLogsPage'));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const AdminCatalogPage = lazy(() => import('./pages/admin/AdminCatalogPage'));
const AdminAuditLogsPage = lazy(() => import('./pages/admin/AdminAuditLogsPage'));
const StudentHomePage = lazy(() => import('./pages/student/StudentHomePage'));
const ExamTakingPage = lazy(() => import('./pages/student/ExamTakingPage'));
const ExamResultPage = lazy(() => import('./pages/student/ExamResultPage'));
const StudentHistoryPage = lazy(() => import('./pages/student/StudentHistoryPage'));
const StudentHistoryDetailPage = lazy(() => import('./pages/student/StudentHistoryDetailPage'));
const StudentGradesPage = lazy(() => import('./pages/student/StudentGradesPage'));
const StudentMistakesPage = lazy(() => import('./pages/student/StudentMistakesPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const DirectoryPage = lazy(() => import('./pages/DirectoryPage'));
const ClassroomsPage = lazy(() => import('./pages/ClassroomsPage'));
const ClassDetailPage = lazy(() => import('./pages/ClassDetailPage'));
const ExamSchedulePage = lazy(() => import('./pages/ExamSchedulePage'));

function RouteLoadingFallback() {
  const { tr } = useLanguage();
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
      <Spinner size="lg" />
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {tr('Đang tải trang...', 'Loading page...')}
      </p>
    </div>
  );
}

function SharedRoleLayout() {
  const { user } = useAuth();
  return user?.role === 'teacher' ? <TeacherLayout /> : <StudentLayout />;
}

function HomeRedirect() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
      <ThemeProvider>
        <FestiveProvider>
          <PwaProvider>
            <AuthProvider>
            <BrowserRouter>
              <FestiveSnowCanvas />
              <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* Public */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                {/* Admin Dedicated Portal */}
                <Route element={<ProtectedRoute adminOnly />}>
                  <Route element={<AdminLayout />}>
                    <Route path="/admin" element={<AdminDashboardPage />} />
                    <Route path="/admin/catalog" element={<AdminCatalogPage />} />
                    <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
                    <Route path="/admin/logs" element={<AdminSystemLogsPage />} />
                  </Route>
                </Route>

                {/* Teacher Dedicated */}
                <Route element={<ProtectedRoute role="teacher" />}>
                  <Route element={<TeacherLayout />}>
                    <Route path="/teacher" element={<TeacherExamsPage />} />
                    <Route path="/teacher/question-bank" element={<TeacherQuestionBankPage />} />
                    <Route path="/teacher/exams/:id" element={<TeacherExamDetailPage />} />
                    <Route path="/teacher/exams/:id/results" element={<TeacherResultsPage />} />
                    <Route path="/teacher/students" element={<TeacherStudentsPage />} />
                    <Route path="/teacher/system-logs" element={<AdminSystemLogsPage />} />
                  </Route>
                </Route>

                {/* Student Dedicated */}
                <Route element={<ProtectedRoute role="student" />}>
                  {/* ExamTakingPage is full-screen, no layout wrapper */}
                  <Route path="/student/exam/:exam_id/take" element={<ExamTakingPage />} />
                  <Route element={<StudentLayout />}>
                    <Route path="/student" element={<StudentHomePage />} />
                    <Route path="/student/grades" element={<StudentGradesPage />} />
                    <Route path="/student/mistakes" element={<StudentMistakesPage />} />
                    <Route path="/student/history" element={<StudentHistoryPage />} />
                    <Route path="/student/history/:submissionId" element={<StudentHistoryDetailPage />} />
                    <Route path="/student/attempts/:attempt_id/result" element={<ExamResultPage />} />
                  </Route>
                </Route>

                {/* Shared Authenticated Routes */}
                <Route element={<ProtectedRoute />}>
                  <Route element={<SharedRoleLayout />}>
                    <Route path="/schedule" element={<ExamSchedulePage />} />
                    <Route path="/classes" element={<ClassroomsPage />} />
                    <Route path="/classes/:id" element={<ClassDetailPage />} />
                    <Route path="/directory" element={<DirectoryPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                  </Route>
                </Route>

                {/* Fallback */}
                <Route path="/" element={<HomeRedirect />} />
                <Route path="*" element={<HomeRedirect />} />
              </Routes>
              </Suspense>
            </BrowserRouter>
            </AuthProvider>
          </PwaProvider>
        </FestiveProvider>
      </ThemeProvider>
    </LanguageProvider>
    </ErrorBoundary>
  );
}
