# CUni Exam — Frontend SPA

Giao diện Single-Page Application (SPA) cho hệ thống thi trắc nghiệm trực tuyến **CUni Exam**, xây dựng bằng React 19, Vite 8, TailwindCSS 3 và React Router v7.

## Cấu trúc thư mục (`src/`)

- `src/api/`: cấu hình Axios client (`axios.js` — đồng bộ `X-Server-Time`, gắn `Accept-Language`, tự xử lý `401 AUTH_SESSION_REVOKED`, đính kèm `trace_id` khi `5xx`) và tập hợp hàm gọi API (`endpoints.js`, `fetchAllPages`).
- `src/contexts/`:
  - `AuthContext.jsx` / `useAuth.js`: quản lý phiên đăng nhập JWT, thông tin tài khoản và forced-logout.
  - `LanguageContext.jsx` / `useLanguage.js`: chuyển đổi song ngữ **VI / EN** (`tr`, `resolveMessage`, đồng bộ `Accept-Language`).
  - `ThemeContext.jsx` / `useTheme.js`: chuyển đổi giao diện Sáng / Tối (`Dark / Light Mode`).
- `src/hooks/`: `useToast.js` (quản lý thông báo nổi có dọn dẹp timer an toàn).
- `src/components/`:
  - Khung giao diện: `PortalLayout.jsx` (shell dùng chung cho `TeacherLayout.jsx` & `StudentLayout.jsx`), `ProtectedRoute.jsx`, `CmcBrand.jsx`, `CmcConstellationCanvas.jsx`, `CmcUniversityFooter.jsx`, `NotificationDropdown.jsx`, `ThemeToggle.jsx`, `LanguageToggle.jsx`, `ToastBanner.jsx`, `PaginationBar.jsx`, `Spinner.jsx`.
  - Modals & tính năng khảo thí: `CreateExamModal.jsx`, `EditExamModal.jsx`, `EditScoreModal.jsx`, `BulkQuestionImportModal.jsx`, `RandomDrawModal.jsx`, `ReuseQuestionsModal.jsx`, `TeacherAttemptDetailModal.jsx`, `QuestionAnalyticsPanel.jsx`, `QuestionMediaUploader.jsx`, `QuestionMediaView.jsx`, `DonateModal.jsx`.
- `src/pages/`:
  - Dùng chung: `LoginPage`, `RegisterPage`, `ProfilePage`, `DirectoryPage`, `ClassroomsPage`, `ClassDetailPage`, `ExamSchedulePage`.
  - `student/`: `StudentHomePage`, `ExamTakingPage`, `ExamResultPage`, `StudentHistoryPage`, `StudentHistoryDetailPage`, `StudentGradesPage`.
  - `teacher/`: `TeacherExamsPage`, `TeacherExamDetailPage`, `TeacherQuestionBankPage`, `TeacherResultsPage`, `TeacherStudentsPage`, `ExamAppealsTab`.
- `src/utils/`: `examTime.js` (`useServerNow`, `getExamPhase`, `getExamLockState`), `download.js` (`downloadBlob`, `extractBlobError`), `examShuffle.js`, `questionParser.js`, `classTheme.js`, `cmcSupportBot.js`, `userPreferences.js`.
- `src/data/`: dữ liệu 5 cơ sở CMC, bảng tin & danh mục khoa/chuyên ngành (`cmcUniversityInfo.js`).
- `nginx.conf` & `Dockerfile`: đóng gói bundle production và reverse-proxy `/api/` và `/swagger/` tới backend trong Docker Compose.

## Biến môi trường

- `VITE_API_URL` (tùy chọn): URL gốc của backend API khi chạy ngoài Docker. Mặc định:
  - Development (`npm run dev`): `http://localhost:8081/api`
  - Production (`npm run build` / Nginx Docker): `/api`

## Lệnh phát triển

```bash
npm install
npm run dev      # Khởi chạy Vite dev server tại http://localhost:5173
npm run lint     # Kiểm tra tĩnh bằng oxlint --deny-warnings (bắt buộc 0 warnings, 0 errors)
npm run build    # Tạo bản build production trong thư mục dist/
npm run preview  # Xem trước bản build production
```
