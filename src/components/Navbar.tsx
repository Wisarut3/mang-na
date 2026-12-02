"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";

export function Navbar() {
  const pathname = usePathname();
  const {
    user,
    loading,
    authModalOpen,
    setAuthModalOpen,
    login,
    loginDemo,
    logout,
  } = useAuth();

  const [usernameInput, setUsernameInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = usernameInput.trim();
    if (!trimmed) {
      setError("Please enter a username");
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await login(trimmed);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || "Could not sign in");
    } else {
      setUsernameInput("");
    }
  };

  const handleDemoLogin = async () => {
    setSubmitting(true);
    setError(null);
    const res = await loginDemo();
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || "Could not sign in as demo");
    }
  };

  const shareHref = user ? `/u/${encodeURIComponent(user.username)}` : "/u/demo";

  const navLinkClass = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      active
        ? "bg-indigo-600 text-white shadow-xs"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800"
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 dark:text-white"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-extrabold text-white">
                M
              </span>
              <span className="hidden sm:inline">MangaShelf</span>
            </Link>

            <nav className="flex items-center gap-1.5">
              <Link href="/" className={navLinkClass(pathname === "/")}>
                My Shelf
              </Link>
              <Link
                href="/search"
                className={navLinkClass(pathname?.startsWith("/search") ?? false)}
              >
                Search
              </Link>
              <Link
                href={shareHref}
                className={navLinkClass(pathname?.startsWith("/u/") ?? false)}
                title={
                  user
                    ? `View public share page for @${user.username}`
                    : "View demo public share page"
                }
              >
                Share Link
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {loading ? (
              <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-200 dark:bg-zinc-800" />
            ) : user ? (
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 sm:inline-flex dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  @{user.username}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthModalOpen(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Switch User
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={submitting}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
                >
                  Demo Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthModalOpen(true);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="auth-modal-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Switch or Create Account
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                  Enter any username to load or create a shelf, or jump right in
                  with the seeded demo account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
              >
                <span>Continue as Demo User (@demo)</span>
              </button>
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                or use a username
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
            </div>

            <form onSubmit={handleUsernameSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="username-input"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Username
                </label>
                <input
                  id="username-input"
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. denji, aki, power"
                  autoFocus
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                />
              </div>

              {error && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {submitting ? "Signing in..." : "Continue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
