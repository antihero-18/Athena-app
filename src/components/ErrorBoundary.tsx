import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          readable = `Firestore ${parsed.operationType || 'operation'} failed on ${
            parsed.path || 'database'
          }: ${parsed.error}`;
        }
      } catch {
        // Not a JSON FirestoreErrorInfo string
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-6 text-[#0A0A0A] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]">
          <div className="w-full max-w-md rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-7 dark:border-[#262626] dark:bg-[#141414]">
            <h1 className="font-display text-xl font-semibold">
              Workspace Synchronization Notice
            </h1>
            <p className="mt-2 text-sm text-[#737373] dark:text-[#A3A3A3]">
              {readable}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
