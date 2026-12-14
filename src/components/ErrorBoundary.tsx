"use client";

import React from "react";
import { clearSavedDraft } from "@/lib/storage/drafts";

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
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected interface error.",
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  handleWipeAndReload = () => {
    clearSavedDraft();
    this.setState({ hasError: false, message: "" });
    if (typeof window !== "undefined") {
      const cleanUrl = new URL(window.location.href);
      if (cleanUrl.searchParams.has("__e2e_crash")) {
        cleanUrl.searchParams.delete("__e2e_crash");
        window.location.assign(
          cleanUrl.pathname + cleanUrl.search + cleanUrl.hash
        );
        return;
      }
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <main
          id="main-content"
          className="bg-arch-grid flex min-h-screen items-center justify-center px-4 py-12"
        >
          <div className="mx-auto max-w-lg rounded-2xl border border-rose-300 bg-white p-6 text-rose-950 shadow-lg">
            <h1 className="text-lg font-semibold text-rose-950">
              Workspace encountered an error
            </h1>
            <p className="mt-2 text-sm text-rose-900">
              {this.state.message}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="min-h-[44px] rounded-full border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleWipeAndReload}
                className="min-h-[44px] rounded-full bg-rose-700 px-4 py-2 text-sm font-medium text-white hover:bg-rose-800"
              >
                Clear Saved Data & Reload
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
