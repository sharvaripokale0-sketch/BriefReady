"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";
import {
  classifyAuthError,
  getAuthErrorMessage,
} from "@/lib/auth-errors";
import {
  getSupabasePublicConfig,
  SupabaseConfigurationError,
} from "@/lib/supabase/config";

type AuthMode = "sign-in" | "sign-up";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] =
    useState(false);
  const [resendingConfirmation, setResendingConfirmation] = useState(false);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      if (query.has("configuration")) {
        try {
          getSupabasePublicConfig();
          query.delete("configuration");
          const search = query.toString();
          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`
          );
        } catch (error) {
          setErrorMessage(
            error instanceof SupabaseConfigurationError
              ? error.message
              : "Supabase configuration could not be validated."
          );
        }
      } else if (
        query.get("error") === "confirmation" ||
        hash.has("error") ||
        hash.has("error_code") ||
        hash.has("error_description")
      ) {
        const code = query.get("error_code") ?? hash.get("error_code") ?? "";
        const description =
          query.get("error_description") ??
          hash.get("error_description") ??
          "";
        const authError = classifyAuthError({
          code,
          message: description,
        });
        setMode("sign-in");
        setAwaitingEmailConfirmation(true);
        setErrorMessage(
          authError === "generic"
            ? getAuthErrorMessage("confirmation-expired")
            : getAuthErrorMessage(authError)
        );
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname
        );
      }
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (
      mode === "sign-up" &&
      (name.trim().length < 2 || name.trim().length > 80)
    ) {
      setErrorMessage("Enter a name between 2 and 80 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter a valid email address.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setErrorMessage("Your password must be between 8 and 72 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      if (mode === "sign-up") {
        const callbackUrl = new URL("/auth/callback", window.location.origin);
        callbackUrl.searchParams.set("next", "/dashboard");
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: callbackUrl.toString(),
          },
        });
        if (error) throw error;
        if (!data.session) {
          setAwaitingEmailConfirmation(true);
          setNotice(
            "Account created. Check your email for a confirmation link before signing in."
          );
          setMode("sign-in");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      const authError = classifyAuthError(error);
      if (
        authError === "email-unconfirmed" ||
        authError === "email-rate-limited" ||
        (mode === "sign-up" && authError === "confirmation-expired")
      ) {
        setAwaitingEmailConfirmation(true);
        setMode("sign-in");
        setErrorMessage(getAuthErrorMessage(authError));
        return;
      }

      setErrorMessage(
        error instanceof Error
          ? error.message
          : getAuthErrorMessage("generic")
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Enter your account email address to resend confirmation.");
      return;
    }

    setResendingConfirmation(true);
    setErrorMessage("");
    setNotice("");
    try {
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", "/dashboard");
      const { error } = await createClient().auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: { emailRedirectTo: callbackUrl.toString() },
      });
      if (error) throw error;
      setAwaitingEmailConfirmation(true);
      setNotice(
        "If this account still needs confirmation, Supabase has sent a new link. Check your inbox and spam folder."
      );
    } catch (error) {
      const authError = classifyAuthError(error);
      setErrorMessage(
        authError === "generic"
          ? error instanceof Error
            ? error.message
            : "Could not resend the confirmation email. Please try again."
          : getAuthErrorMessage(authError)
      );
    } finally {
      setResendingConfirmation(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-9">
        <a
          href="/login"
          className="text-2xl font-bold tracking-tight text-blue-950 dark:text-white"
        >
          BriefReady<span className="text-blue-500">.</span>
        </a>
        <p className="mt-7 text-sm font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          Your project workspace
        </p>
        <h1 className="mt-2 text-3xl font-bold">
          {mode === "sign-in" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {mode === "sign-in"
            ? "Sign in to access your saved project briefs."
            : "Create an account to keep your projects in sync."}
        </p>

        <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(["sign-in", "sign-up"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setMode(option);
                setErrorMessage("");
                setNotice("");
              }}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                mode === option
                  ? "bg-white text-blue-800 shadow-sm dark:bg-slate-700 dark:text-blue-200"
                  : "text-slate-500 dark:text-slate-300"
              }`}
            >
              {option === "sign-in" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {mode === "sign-up" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1.5 block text-sm font-semibold"
              >
                Name
              </label>
              <input
                id="auth-name"
                autoComplete="name"
                maxLength={80}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
              />
            </div>
          )}
          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-sm font-semibold"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setErrorMessage("");
                setNotice("");
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
            />
          </div>
          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-sm font-semibold"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={
                mode === "sign-in" ? "current-password" : "new-password"
              }
              minLength={8}
              maxLength={72}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Use at least 8 characters.
            </p>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
            >
              {errorMessage}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200"
            >
              {notice}
            </p>
          )}

          {awaitingEmailConfirmation && mode === "sign-in" && (
            <button
              type="button"
              onClick={handleResendConfirmation}
              disabled={resendingConfirmation}
              className="w-full rounded-xl border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-800 transition hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60 dark:border-blue-900 dark:text-blue-200 dark:hover:bg-blue-950"
            >
              {resendingConfirmation
                ? "Sending confirmation..."
                : "Resend confirmation email"}
            </button>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting
              ? "Please wait..."
              : mode === "sign-in"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
      </section>
    </main>
  );
}
