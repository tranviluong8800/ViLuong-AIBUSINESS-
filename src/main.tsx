import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 16,
            color: '#fff',
            background: '#0f172a',
            minHeight: '100vh',
            fontSize: 13,
            whiteSpace: 'pre-wrap',
          }}
        >
          <h3 style={{ fontWeight: 800, marginBottom: 8 }}>
            Ứng dụng gặp lỗi khi khởi chạy:
          </h3>
          <p>{this.state.error.message}</p>
          <p style={{ opacity: 0.75, marginTop: 8 }}>{this.state.error.stack}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

window.addEventListener('error', (event) => {
  console.error('Global error:', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
}
