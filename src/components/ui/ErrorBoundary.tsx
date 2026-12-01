import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React Error Boundary so an unexpected client rendering issue
 * presents a calm CHINTAMANI recovery view instead of a blank white screen,
 * without leaking internal stack traces to shoppers.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('[CHINTAMANI ErrorBoundary]', error, info.componentStack);
    }
  }

  private readonly handleReload = () => {
    window.location.reload();
  };

  private readonly handleReturnHome = () => {
    window.location.assign('/');
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1C1714] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg border border-[#DFD6C7] bg-white p-8 sm:p-10 space-y-6 text-center">
          <p className="font-display text-2xl font-semibold tracking-[0.18em] text-[#7C2D12]">
            CHINTAMANI
          </p>
          <div className="mx-auto flex h-11 w-11 items-center justify-center border border-[#DFD6C7] bg-[#FAF7F2] text-[#9A6B2F]">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold text-[#1C1714]">
              Something interrupted this view
            </h1>
            <p className="text-sm leading-relaxed text-[#5A4F47]">
              Your shopping bag and any placed orders remain safely recorded on our server.
              Reload this page or return to the storefront to continue.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#7C2D12] bg-[#7C2D12] px-5 py-2.5 text-sm font-medium text-[#FAF7F2] hover:bg-[#5E210D] transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload Page</span>
            </button>
            <button
              type="button"
              onClick={this.handleReturnHome}
              className="inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#DFD6C7] bg-white px-5 py-2.5 text-sm font-medium text-[#1C1714] hover:border-[#9A6B2F] transition-colors cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
