import { Component } from 'react';
import { StoreButton } from './StoreButton';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-cream-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-md border border-cream-300 bg-cream-50 p-8 text-center space-y-4 shadow-sf-card">
            <h1 className="font-serif text-3xl text-sf-ink-900">Something went wrong</h1>
            <p className="text-sm text-sf-ink-600">{this.state.message}</p>
            <StoreButton
              variant="primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
            >
              Return Home
            </StoreButton>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
