import { Component } from 'react';

/**
 * Top-level React ErrorBoundary preventing blank white screens if an unexpected
 * runtime rendering error occurs in any page or modal.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidCatch(error, info) {
    console.error('[CUni Exam ErrorBoundary]', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isEn = typeof window !== 'undefined' && window.localStorage?.getItem('app_lang') === 'en';

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#071021] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
            </svg>
          </div>
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
              CUni Exam · CMC University
            </div>
            <h1 className="text-lg font-bold">
              {isEn ? 'Something went wrong on this screen' : 'Đã xảy ra sự cố hiển thị ngoài ý muốn'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isEn
                ? 'Your exam progress and data on the server remain safe. Please reload the page or return to the home dashboard.'
                : 'Dữ liệu và tiến độ bài thi của bạn trên máy chủ vẫn được bảo toàn an toàn. Vui lòng tải lại trang hoặc quay về trang chủ.'}
            </p>
            {this.state.errorMessage && (
              <div className="mt-2 p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-400 break-words">
                {this.state.errorMessage}
              </div>
            )}
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleGoHome}
              className="btn-secondary btn-sm px-4 py-2 text-xs font-semibold"
            >
              {isEn ? 'Back to Home' : 'Về trang chủ'}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="btn-primary btn-sm px-4 py-2 text-xs font-semibold"
            >
              {isEn ? 'Reload Page' : 'Tải lại trang'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
