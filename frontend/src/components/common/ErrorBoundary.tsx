import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { TetherLogo } from '../brand/TetherLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Tether ErrorBoundary]', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F7F2] flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-xl p-8 shadow-sm">
            <TetherLogo size="md" />
            <h1 className="mt-6 font-display text-2xl font-bold text-[#172B3A]">
              Something interrupted the workspace view
            </h1>
            <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
              Tether caught an unexpected interface error so your session remains protected.
            </p>
            {this.state.message && (
              <div className="mt-4 px-3.5 py-2.5 bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg font-mono text-xs text-[#E76F51] break-words">
                {this.state.message}
              </div>
            )}
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Workspace</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
