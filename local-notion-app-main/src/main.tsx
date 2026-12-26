import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { FocusProvider } from './contexts/FocusContext';
import 'katex/dist/katex.min.css';
import './index.css';
import './styles/phase1.css';
import './styles/phase2.css';
import './styles/phase3.css';
import './styles/phase4.css';
import './styles/profile.css';
import './styles/mobile.css';
import './styles/ai.css';
import './styles/editor.css';
import './styles/finance.css';

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || 'Lỗi không xác định khi hiển thị ứng dụng.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-crash-fallback">
          <div className="app-crash-card">
            <h2>Ứng dụng vừa gặp lỗi hiển thị</h2>
            <p className="muted-hint">
              Chi tiết kỹ thuật: <code>{this.state.message}</code>
            </p>
            <button
              type="button"
              className="btn-next-pill"
              onClick={() => window.location.reload()}
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <FocusProvider>
        <App />
      </FocusProvider>
    </RootErrorBoundary>
  </React.StrictMode>
);
