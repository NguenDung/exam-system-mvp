import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import TeacherLayout from './components/TeacherLayout';
import StudentLayout from './components/StudentLayout';

import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import TeacherExamsPage from './pages/teacher/TeacherExamsPage';
import TeacherExamDetailPage from './pages/teacher/TeacherExamDetailPage';
import TeacherResultsPage from './pages/teacher/TeacherResultsPage';
import TeacherStudentsPage from './pages/teacher/TeacherStudentsPage';
import TeacherQuestionBankPage from './pages/teacher/TeacherQuestionBankPage';
import StudentHomePage from './pages/student/StudentHomePage';
import ExamTakingPage from './pages/student/ExamTakingPage';
import ExamResultPage from './pages/student/ExamResultPage';
import StudentHistoryPage from './pages/student/StudentHistoryPage';
import StudentHistoryDetailPage from './pages/student/StudentHistoryDetailPage';
import StudentGradesPage from './pages/student/StudentGradesPage';
import ProfilePage from './pages/ProfilePage';
import DirectoryPage from './pages/DirectoryPage';
import ClassroomsPage from './pages/ClassroomsPage';
import ClassDetailPage from './pages/ClassDetailPage';
import ExamSchedulePage from './pages/ExamSchedulePage';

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
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            {/* Teacher Dedicated */}
            <Route element={<ProtectedRoute role="teacher" />}>
              <Route element={<TeacherLayout />}>
                <Route path="/teacher" element={<TeacherExamsPage />} />
                <Route path="/teacher/question-bank" element={<TeacherQuestionBankPage />} />
                <Route path="/teacher/exams/:id" element={<TeacherExamDetailPage />} />
                <Route path="/teacher/exams/:id/results" element={<TeacherResultsPage />} />
                <Route path="/teacher/students" element={<TeacherStudentsPage />} />
              </Route>
            </Route>

            {/* Student Dedicated */}
            <Route element={<ProtectedRoute role="student" />}>
              {/* ExamTakingPage is full-screen, no layout wrapper */}
              <Route path="/student/exam/:exam_id/take" element={<ExamTakingPage />} />
              <Route element={<StudentLayout />}>
                <Route path="/student" element={<StudentHomePage />} />
                <Route path="/student/grades" element={<StudentGradesPage />} />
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
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
