import { Component, ReactNode, ErrorInfo } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            background: '#000',
            color: '#fff',
            fontFamily: 'system-ui, sans-serif',
            gap: '24px',
            padding: '24px',
          }}
        >
          <h1 style={{ fontSize: '28px', margin: 0, textAlign: 'center' }}>Something went wrong</h1>
          <p style={{ fontSize: '16px', color: '#9ca3af', textAlign: 'center', margin: 0 }}>
            An unexpected error occurred. Please reload and try again.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '16px 48px',
              fontSize: '18px',
              fontWeight: 600,
              background: '#10b981',
              color: '#000',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              marginTop: '8px',
            }}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
