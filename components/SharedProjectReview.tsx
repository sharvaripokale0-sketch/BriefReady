"use client";

import { useEffect, useState } from "react";

import type { ShareDecision, SharedProjectView } from "@/lib/sharing-types";

type LoadingState = "loading" | "ready" | "error";

export default function SharedProjectReview({ token }: { token: string }) {
  const [project, setProject] = useState<SharedProjectView | null>(null);
  const [loadState, setLoadState] = useState<LoadingState>("loading");
  const [loadedToken, setLoadedToken] = useState("");
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState<ShareDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof payload === "object" && payload !== null && "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "This sharing link is invalid or has expired.";
          throw new Error(message);
        }
        return payload as SharedProjectView;
      })
      .then((payload) => {
        if (!active) return;
        setProject(payload);
        setFeedback(payload.feedback);
        setLoadedToken(token);
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErrorMessage(
          error instanceof Error ? error.message : "Could not load this shared project."
        );
        setLoadedToken(token);
        setLoadState("error");
      });

    return () => {
      active = false;
    };
  }, [token]);

  const submitFeedback = async (action: ShareDecision) => {
    const trimmedFeedback = feedback.trim();
    if (!trimmedFeedback && action !== "approve") {
      setErrorMessage("Add feedback before submitting.");
      setSuccessMessage("");
      return;
    }
    if (trimmedFeedback.length > 5000) {
      setErrorMessage("Feedback must be 5000 characters or fewer.");
      setSuccessMessage("");
      return;
    }

    setSubmitting(action);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch(`/api/share/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback: trimmedFeedback || "", action }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Could not submit feedback.";
        throw new Error(message);
      }

      const feedbackSubmittedAt =
        typeof payload === "object" && payload !== null && "feedbackSubmittedAt" in payload &&
        typeof payload.feedbackSubmittedAt === "string"
          ? payload.feedbackSubmittedAt
          : new Date().toISOString();
      const approvalStatus =
        typeof payload === "object" && payload !== null && "approvalStatus" in payload &&
        (payload.approvalStatus === "Approved" || payload.approvalStatus === "Changes Requested")
          ? payload.approvalStatus
          : "Awaiting Feedback";
      if (project) {
        setProject({
          ...project,
          collaborationStatus: approvalStatus,
          approvalStatus,
          feedback: trimmedFeedback,
          feedbackSubmittedAt,
        });
      }
      setSuccessMessage(
        action === "approve"
          ? "Your approval was sent to the project owner."
          : action === "request_changes"
            ? "Your revision request was sent to the project owner."
            : "Your feedback was sent to the project owner."
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not submit feedback."
      );
    } finally {
      setSubmitting(null);
    }
  };

  if (loadedToken !== token || loadState !== "ready" || !project) {
    return (
      <main className="min-h-screen bg-slate-50 text-slate-900">
        <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
          <p className="text-sm font-bold uppercase text-blue-800">BriefReady</p>
          <div className="mt-8 border-t border-slate-200 pt-8">
            {loadedToken !== token || loadState === "loading" ? (
              <p role="status" className="text-sm text-slate-600">Loading shared project...</p>
            ) : (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                {errorMessage}
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-sm font-bold uppercase text-blue-800">BriefReady</p>
            <h1 className="mt-2 text-2xl font-bold">{project.projectName}</h1>
            <p className="mt-1 text-sm text-slate-500">Client review copy</p>
          </div>
          <span className="w-fit rounded-md bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700">
            {project.collaborationStatus}
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article className="min-w-0">
          <div className="border-b border-slate-200 pb-5">
            <p className="text-xs font-semibold uppercase text-blue-800">Final project brief</p>
            <p className="mt-2 text-sm text-slate-500">
              Shared {new Date(project.sharedAt).toLocaleDateString()}
            </p>
          </div>
          <div className="divide-y divide-slate-200">
            {project.brief.sections.map((section, index) => (
              <section key={`${section.title}-${index}`} className="py-6">
                <h2 className="text-lg font-bold text-slate-900">{section.title}</h2>
                {section.content.length > 0 ? (
                  <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">
                    {section.content.map((entry, entryIndex) => (
                      <li key={`${section.title}-${entryIndex}`}>{entry}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">No details provided.</p>
                )}
              </section>
            ))}
          </div>
        </article>

        <aside className="h-fit border-t border-slate-200 pt-6 lg:sticky lg:top-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <h2 className="text-lg font-bold">Review and feedback</h2>
          <p className="mt-1 text-sm leading-5 text-slate-600">
            Share comments, request changes, or approve this brief.
          </p>
          <label htmlFor="client-feedback" className="mt-5 block text-sm font-semibold text-slate-800">
            Feedback
          </label>
          <textarea
            id="client-feedback"
            value={feedback}
            onChange={(event) => setFeedback(event.target.value)}
            maxLength={5000}
            rows={7}
            placeholder="Add comments or requested changes..."
            className="mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-sm leading-6 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
          <p className="mt-1 text-right text-xs text-slate-500">{feedback.length}/5000</p>
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={() => void submitFeedback("approve")}
              disabled={submitting !== null}
              className="rounded-md bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting === "approve" ? "Sending approval..." : "Approve Brief"}
            </button>
            <button
              type="button"
              onClick={() => void submitFeedback("request_changes")}
              disabled={submitting !== null}
              className="rounded-md border border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting === "request_changes" ? "Sending request..." : "Request Revisions"}
            </button>
            <button
              type="button"
              onClick={() => void submitFeedback("feedback")}
              disabled={submitting !== null}
              className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting === "feedback" ? "Sending feedback..." : "Send Feedback"}
            </button>
          </div>
          {errorMessage && (
            <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              {errorMessage}
            </p>
          )}
          {successMessage && (
            <p role="status" className="mt-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">
              {successMessage}
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}