"use client";

import type {
  BriefSection,
  FinalProjectBrief,
  ProjectStatus,
  ReviewResponse,
  SavedProject,
} from "@/lib/types";
import type { ProjectShareSummary } from "@/lib/sharing-types";
import { serializeBriefSections } from "@/lib/brief";
import { getBriefDateDisplay } from "@/lib/brief-date";
import {
  applyBriefDraft,
  createBriefDraft,
  getBriefDraftTitle,
  MAX_BRIEF_ENTRIES_PER_SECTION,
  MAX_BRIEF_ENTRY_LENGTH,
  MAX_BRIEF_TITLE_LENGTH,
  renameFinalBriefTitle,
  validateBriefDraft,
  type BriefDraft,
} from "@/lib/brief-editing";
import { downloadProjectBriefPdf } from "@/lib/project-brief-pdf";
import {
  applySavedAnswersToReview,
  getProjectCompletionChecklist,
} from "@/lib/project-completion";
import {
  createSavedProject,
  calculateProjectStatus,
  saveProject,
} from "@/lib/project-storage";
import {
  deleteCloudProject,
  getCloudProjects,
  migrateLocalProjectsToCloud,
  saveCloudProject,
  updateCloudProject,
} from "@/lib/cloud-projects";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseSqlEditorUrl } from "@/lib/supabase/config";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  buildProjectActivity,
  countProjectStatuses,
  countRequirements,
  getProjectsInRange,
  type AnalyticsRange,
} from "@/lib/analytics";

const exampleRequest = `Hi! We need a modern website for our bakery ASAP.
It should have a menu page and a contact form.
We'll send the photos.
Maybe online ordering later.`;

function isFinalProjectBrief(value: unknown): value is FinalProjectBrief {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.text === "string" &&
    Array.isArray(candidate.sections) &&
    candidate.sections.every(isBriefSection)
  );
}

async function requestProjectBrief(
  projectName: string,
  originalRequest: string,
  review: ReviewResponse,
  answers: Record<string, string>,
  answersSaved: boolean
): Promise<FinalProjectBrief> {
  const response = await fetch("/api/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      projectName,
      originalRequest,
      items: review.items,
      answers,
      answersSaved,
    }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const errorMessage =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "Unable to generate the project brief.";
    throw new Error(errorMessage);
  }

  if (!isFinalProjectBrief(payload)) {
    throw new Error("The generated brief response was invalid.");
  }
  return payload;
}

function isBriefSection(value: unknown): value is BriefSection {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.title === "string" &&
    Array.isArray(candidate.content) &&
    candidate.content.every((entry: unknown) => typeof entry === "string")
  );
}

type AccountProfile = {
  id: string;
  email: string;
  name: string;
};

export default function WorkspaceClient({
  profile,
}: {
  profile: AccountProfile;
}) {
  const router = useRouter();
  const saveQueue = useRef(Promise.resolve());
  const projectsRef = useRef<SavedProject[]>([]);
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [cloudSetupAction, setCloudSetupAction] = useState("");
  const [cloudActionMessage, setCloudActionMessage] = useState("");
  const [retryingCloud, setRetryingCloud] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [currentView, setCurrentView] = useState<
    "dashboard" | "workspace" | "history"
  >("dashboard");
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationRef = useRef<HTMLElement>(null);
  const [projectSearch, setProjectSearch] = useState("");
  const [projectStatusFilter, setProjectStatusFilter] = useState<
    ProjectStatus | "All"
  >("All");
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [request, setRequest] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answerMessage, setAnswerMessage] = useState("");
  const [answersSaved, setAnswersSaved] = useState(false);
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [finalBrief, setFinalBrief] = useState<FinalProjectBrief | null>(null);
  const [finalBriefUnsaved, setFinalBriefUnsaved] = useState(false);
  const [briefError, setBriefError] = useState("");
  const [briefActionMessage, setBriefActionMessage] = useState("");
  const [editingBrief, setEditingBrief] = useState(false);
  const [briefDraft, setBriefDraft] = useState<BriefDraft>({});
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(
    null
  );
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(
    null
  );
  const [analyticsRange, setAnalyticsRange] =
    useState<AnalyticsRange>("30");
  const [projectShares, setProjectShares] = useState<ProjectShareSummary[]>([]);
  const [shareLoadingProjectId, setShareLoadingProjectId] = useState<string | null>(null);
  const [shareError, setShareError] = useState("");
  const [shareSuccess, setShareSuccess] = useState("");
  const [shareLink, setShareLink] = useState("");
  const [shareLinkProjectName, setShareLinkProjectName] = useState("");

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    if (!mobileNavigationOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    mobileNavigationRef.current?.querySelector<HTMLElement>("button")?.focus();

    const handleDrawerKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileNavigationOpen(false);
        mobileMenuButtonRef.current?.focus();
        return;
      }

      if (event.key === "Tab") {
        const focusable = mobileNavigationRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleDrawerKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleDrawerKeyDown);
    };
  }, [mobileNavigationOpen]);

  useEffect(() => {
    let cancelled = false;
    const timeoutId = window.setTimeout(async () => {
      try {
        await migrateLocalProjectsToCloud();
        const cloudProjects = await getCloudProjects();
        if (!cancelled) {
          projectsRef.current = cloudProjects;
          setProjects(cloudProjects);
        }
      } catch (error) {
        if (!cancelled) {
          setStorageError(
            error instanceof Error
              ? error.message
              : "Could not load cloud project history."
          );
          try {
            const cloudProjects = await getCloudProjects();
            if (!cancelled) {
              projectsRef.current = cloudProjects;
              setProjects(cloudProjects);
            }
          } catch (loadError) {
            setStorageError(
              loadError instanceof Error
                ? loadError.message
                : "Could not load cloud project history."
            );
          }
        }
      } finally {
        if (!cancelled) setProjectsLoaded(true);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [profile.id]);

  useEffect(() => {
    if (!projectsLoaded) return;
    let active = true;

    const loadShares = async () => {
      try {
        const response = await fetch("/api/project-shares", { cache: "no-store" });
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            typeof payload === "object" && payload !== null && "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "Could not load project collaboration status."
          );
        }
        if (
          active && typeof payload === "object" && payload !== null &&
          "shares" in payload && Array.isArray(payload.shares)
        ) {
          setProjectShares(payload.shares as ProjectShareSummary[]);
          setShareError("");
        }
      } catch (error) {
        if (active) {
          setShareError(
            error instanceof Error
              ? error.message
              : "Could not load project collaboration status."
          );
        }
      }
    };

    void loadShares();
    const intervalId = window.setInterval(() => void loadShares(), 30_000);
    window.addEventListener("focus", loadShares);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", loadShares);
    };
  }, [projectsLoaded, profile.id]);

  useEffect(() => {
    if (!projectsLoaded || !activeProjectId) return;

    const timeoutId = window.setTimeout(() => {
      const existing = projectsRef.current.find(
        (project) => project.id === activeProjectId
      );
      if (!existing) return;
      const briefToSave = finalBriefUnsaved ? existing.finalBrief : finalBrief;
      const savedReview = applySavedAnswersToReview(review, answers, answersSaved);
      const changed: SavedProject = {
        ...existing,
        name: projectName,
        originalRequest: request,
        review: savedReview,
        answers,
        answersSaved,
        finalBrief: briefToSave,
        status: calculateProjectStatus({
          review: savedReview,
          answers,
          answersSaved,
          finalBrief: briefToSave,
        }),
      };
      saveQueue.current = saveQueue.current
        .then(() => updateCloudProject(changed))
        .then((savedProject) => {
          const nextProjects = [
            savedProject,
            ...projectsRef.current.filter((project) => project.id !== savedProject.id),
          ].sort((first, second) => Date.parse(second.updatedAt) - Date.parse(first.updatedAt));
          projectsRef.current = nextProjects;
          setProjects(nextProjects);
          setStorageError("");
        })
        .catch((error: unknown) => {
          setStorageError(
            error instanceof Error
              ? error.message
              : "Could not update the saved cloud project."
          );
        });
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [
    activeProjectId,
    answers,
    answersSaved,
    finalBrief,
    finalBriefUnsaved,
    projectName,
    projectsLoaded,
    request,
    review,
  ]);

  const resetWorkspace = () => {
    setCloudActionMessage("");
    setActiveProjectId(null);
    setProjectName("");
    setRequest("");
    setMessage("");
    setLoading(false);
    setReview(null);
    setAnswers({});
    setAnswerMessage("");
    setAnswersSaved(false);
    setGeneratingBrief(false);
    setFinalBrief(null);
    setFinalBriefUnsaved(false);
    setBriefError("");
    setBriefActionMessage("");
    setEditingBrief(false);
    setBriefDraft({});
    setCurrentView("workspace");
  };

  const refreshProjectsAfterSave = async (savedProject: SavedProject) => {
    const updatedProjects = [
      savedProject,
      ...projectsRef.current.filter((project) => project.id !== savedProject.id),
    ].sort((first, second) => Date.parse(second.updatedAt) - Date.parse(first.updatedAt));
    projectsRef.current = updatedProjects;
    setProjects(updatedProjects);

    try {
      const cloudProjects = await getCloudProjects();
      projectsRef.current = cloudProjects;
      setProjects(cloudProjects);
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "The project was saved, but dashboard data could not be refreshed."
      );
    }
  };

  const handleNewProject = async () => {
    if (
      !activeProjectId &&
      (request.trim() || review) &&
      !window.confirm("Start a new project? Unsaved work in this project will be cleared.")
    ) {
      return;
    }

    if (activeProjectId) {
      if (!(await handleSaveProject(projectName))) return;
    }
    resetWorkspace();
  };

  const handleSaveProject = async (name: string): Promise<boolean> => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setStorageError("Enter a project name before saving.");
      return false;
    }

    setSavingProject(true);
    setStorageError("");
    setCloudActionMessage("");

    try {
      const latestProjects = activeProjectId
        ? await getCloudProjects()
        : projectsRef.current;
      projectsRef.current = latestProjects;
      if (activeProjectId) setProjects(latestProjects);
      const existing = latestProjects.find((entry) => entry.id === activeProjectId);
      if (activeProjectId && !existing) {
        throw new Error("The selected cloud project could not be found. Reload project history before saving.");
      }
      const hasPersistableDecision = Boolean(
        Object.values(answers).some((answer) => answer.trim()) ||
        review?.items.some((item) => item.futureScopeAccepted)
      );
      const answersSavedForProject = answersSaved || hasPersistableDecision;
      const savedReview = applySavedAnswersToReview(
        review,
        answers,
        answersSavedForProject
      );
      const status = calculateProjectStatus({
        review: savedReview,
        answers,
        answersSaved: answersSavedForProject,
        finalBrief: finalBriefUnsaved
          ? existing?.finalBrief ?? null
          : finalBrief,
      });
      const briefToSave = finalBriefUnsaved
        ? existing?.finalBrief ?? null
        : finalBrief;
      const project: SavedProject = existing
        ? {
            ...existing,
            name: trimmedName,
            originalRequest: request,
            review: savedReview,
            answers,
            answersSaved: answersSavedForProject,
            finalBrief: briefToSave,
            status,
          }
        : createSavedProject({
              name: trimmedName,
              originalRequest: request,
              review: savedReview,
              answers,
              answersSaved: answersSavedForProject,
              finalBrief: briefToSave,
              status,
            });

      const pendingSave = saveQueue.current.then(() =>
        existing
          ? updateCloudProject(project)
          : saveCloudProject(project)
      );
      saveQueue.current = pendingSave.then(
        () => undefined,
        () => undefined
      );

      const savedProject = await pendingSave;
      setReview(savedProject.review);
      setAnswersSaved(savedProject.answersSaved);
      setStorageError("");
      await refreshProjectsAfterSave(savedProject);
      if (!activeProjectId) setActiveProjectId(savedProject.id);
      setProjectName(trimmedName);
      setNewProjectName("");
      setShowSaveDialog(false);
      setCloudActionMessage(
        existing ? "Project changes saved to cloud." : "Project saved to cloud."
      );
      setCurrentView("workspace");

      try {
        saveProject(savedProject);
      } catch {
        // The cloud copy is already saved; browser storage is only a migration backup.
      }

      return true;
    } catch (error) {
      setCloudActionMessage("");
      setStorageError(
        error instanceof Error
          ? error.message
          : "Could not save this project."
      );
      return false;
    } finally {
      setSavingProject(false);
    }
  };

  const loadLatestProject = async (id: string): Promise<SavedProject> => {
    await saveQueue.current;
    const latestProjects = await getCloudProjects();
    projectsRef.current = latestProjects;
    setProjects(latestProjects);
    const latest = latestProjects.find((project) => project.id === id);
    if (!latest) throw new Error("The selected cloud project could not be found.");

    const hasPersistedDecision = Boolean(
      Object.values(latest.answers).some((answer) => answer.trim()) ||
      latest.review?.items.some((item) => item.futureScopeAccepted)
    );
    const answersSaved = latest.answersSaved || hasPersistedDecision;
    const review = applySavedAnswersToReview(
      latest.review,
      latest.answers,
      answersSaved
    );
    const repaired: SavedProject = {
      ...latest,
      review,
      answersSaved,
      status: calculateProjectStatus({
        review,
        answers: latest.answers,
        answersSaved,
        finalBrief: latest.finalBrief,
      }),
    };

    if (
      JSON.stringify(repaired.review) !== JSON.stringify(latest.review) ||
      repaired.answersSaved !== latest.answersSaved ||
      repaired.status !== latest.status
    ) {
      const updated = await updateCloudProject(repaired);
      const refreshedProjects = await getCloudProjects();
      projectsRef.current = refreshedProjects;
      setProjects(refreshedProjects);
      return updated;
    }
    return latest;
  };

  const handleOpenProject = async (project: SavedProject) => {
    if (
      activeProjectId &&
      activeProjectId !== project.id &&
      !(await handleSaveProject(projectName))
    ) {
      return;
    }

    try {
      const latest = await loadLatestProject(project.id);
      setActiveProjectId(latest.id);
      setProjectName(latest.name);
      setRequest(latest.originalRequest);
      setReview(latest.review);
      setAnswers(latest.answers);
      setAnswersSaved(latest.answersSaved);
      setFinalBrief(latest.finalBrief);
      setFinalBriefUnsaved(false);
      setStorageError("");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Could not reload the latest saved project data."
      );
      return;
    }
    setMessage(project.review?.notice ?? "");
    setAnswerMessage("");
    setBriefError("");
    setBriefActionMessage("");
    setEditingBrief(false);
    setBriefDraft({});
    setCurrentView("workspace");
  };

  const refreshProjectShares = async () => {
    const response = await fetch("/api/project-shares", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || typeof payload !== "object" || payload === null ||
      !("shares" in payload) || !Array.isArray(payload.shares)) {
      throw new Error(
        typeof payload === "object" && payload !== null && "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "Could not refresh project collaboration status."
      );
    }
    setProjectShares(payload.shares as ProjectShareSummary[]);
  };

  const handleShareProject = async (project: SavedProject) => {
    if (!project.finalBrief) {
      setShareError("Generate and save the final brief before sharing this project.");
      return;
    }

    setShareLoadingProjectId(project.id);
    setShareError("");
    setShareSuccess("");
    try {
      const response = await fetch(`/api/projects/${project.id}/share`, {
        method: "POST",
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Could not create the sharing link."
        );
      }
      if (typeof payload !== "object" || payload === null ||
        !("shareUrl" in payload) || typeof payload.shareUrl !== "string") {
        throw new Error("The server did not return a valid sharing link.");
      }
      const createdShare =
        "share" in payload && typeof payload.share === "object" && payload.share !== null
          ? payload.share as Partial<ProjectShareSummary>
          : null;
      if (
        !createdShare ||
        createdShare.projectId !== project.id ||
        createdShare.status !== "Shared"
      ) {
        throw new Error("The server did not confirm the project share was saved.");
      }

      setShareLink(payload.shareUrl);
      setShareLinkProjectName(project.name);
      setProjectShares((current) => [
        {
          projectId: project.id,
          status: "Shared",
          approvalStatus: "Awaiting Feedback",
          feedback: "",
          sharedAt: createdShare.sharedAt ?? new Date().toISOString(),
          firstViewedAt: null,
          feedbackSubmittedAt: null,
          approvedAt: null,
          revokedAt: null,
        },
        ...current.filter((share) => share.projectId !== project.id),
      ]);
      setShareSuccess("A new client review link is ready. Creating another link will replace the previous one.");
      try {
        await refreshProjectShares();
      } catch {
        setShareError("The link was created, but collaboration status could not refresh. Reload Project History to verify it.");
      }
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Could not create the sharing link."
      );
    } finally {
      setShareLoadingProjectId(null);
    }
  };

  const handleRevokeProjectShare = async (project: SavedProject) => {
    const share = projectShares.find((entry) => entry.projectId === project.id);
    if (!share || share.status === "Not Shared") return;
    if (!window.confirm(`Revoke the client review link for "${project.name}"?`)) return;

    setShareLoadingProjectId(project.id);
    setShareError("");
    setShareSuccess("");
    try {
      const response = await fetch(`/api/projects/${project.id}/share`, {
        method: "DELETE",
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof payload === "object" && payload !== null && "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Could not revoke the sharing link."
        );
      }
      setShareLink("");
      await refreshProjectShares();
      setShareSuccess(`Sharing link revoked for ${project.name}.`);
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Could not revoke the sharing link."
      );
    } finally {
      setShareLoadingProjectId(null);
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setShareSuccess("Sharing link copied to clipboard.");
    } catch {
      setShareError("Clipboard access failed. Select and copy the sharing link instead.");
    }
  };

  const handleRenameProject = async (project: SavedProject) => {
    const newName = window.prompt("Enter a new project name:", project.name);
    if (newName === null || !newName.trim()) return;

    try {
      setRenamingProjectId(project.id);
      setCloudActionMessage("");
      const trimmedName = newName.trim();
      const renamedBrief = project.finalBrief
        ? renameFinalBriefTitle(project.finalBrief, trimmedName)
        : null;
      const renamed = await updateCloudProject({
        ...project,
        name: trimmedName,
        ...(renamedBrief ? { finalBrief: renamedBrief } : {}),
      });
      const nextProjects = projectsRef.current.map((entry) =>
        entry.id === renamed.id ? renamed : entry
      );
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      if (activeProjectId === project.id) {
        setProjectName(trimmedName);
        setFinalBrief(renamed.finalBrief);
      }
      setStorageError("");
      setCloudActionMessage("Project renamed successfully.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Could not rename this project."
      );
    } finally {
      setRenamingProjectId(null);
    }
  };

  const handleDeleteProject = async (project: SavedProject) => {
    if (!window.confirm(`Delete "${project.name}"? This cannot be undone.`)) {
      return;
    }

    try {
      setDeletingProjectId(project.id);
      setCloudActionMessage("");
      await deleteCloudProject(project.id);
      const nextProjects = projectsRef.current.filter(
        (entry) => entry.id !== project.id
      );
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      if (activeProjectId === project.id) resetWorkspace();
      setStorageError("");
      setCloudActionMessage("Project deleted successfully.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Could not delete this project."
      );
    } finally {
      setDeletingProjectId(null);
    }
  };

  const filteredProjects = projects.filter((project) => {
    const matchesName = project.name
      .toLowerCase()
      .includes(projectSearch.trim().toLowerCase());
    return (
      matchesName &&
      (projectStatusFilter === "All" ||
        project.status === projectStatusFilter)
    );
  });

  const saveCurrentProject = () => {
    if (activeProjectId) {
      void handleSaveProject(projectName);
    } else {
      setNewProjectName(projectName);
      setShowSaveDialog(true);
    }
  };

  const handleSignOut = async () => {
    const { error } = await createClient().auth.signOut();
    if (error) {
      setStorageError("Could not sign out. Please try again.");
      return;
    }
    router.replace("/login");
    router.refresh();
  };

  const handleCopySupabaseSchema = async () => {
    setCloudSetupAction("");
    try {
      const response = await fetch("/api/setup/schema", {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("Could not load the database setup SQL.");
      }
      const schema = await response.text();
      await navigator.clipboard.writeText(schema);
      setCloudSetupAction(
        "Setup SQL copied. Open your Supabase SQL Editor, paste it, click Run, then return here and retry."
      );
    } catch (error) {
      setCloudSetupAction(
        error instanceof Error
          ? `${error.message} You can also open supabase/schema.sql in this project and copy its contents.`
          : "Could not copy the setup SQL. Open supabase/schema.sql in this project and copy its contents."
      );
    }
  };

  const handleRetryCloud = async () => {
    setRetryingCloud(true);
    setCloudSetupAction("");
    try {
      await migrateLocalProjectsToCloud();
      const cloudProjects = await getCloudProjects();
      projectsRef.current = cloudProjects;
      setProjects(cloudProjects);
      setStorageError("");
      setCloudActionMessage("Cloud connection restored.");
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : "Could not connect to cloud project history."
      );
    } finally {
      setRetryingCloud(false);
    }
  };

  const loadExample = () => {
    setRequest(exampleRequest);
    setMessage("");
    setReview(null);
    setAnswers({});
    setAnswerMessage("");
    setAnswersSaved(false);
    setFinalBrief(null);
    setFinalBriefUnsaved(false);
    setBriefError("");
    setBriefActionMessage("");
    setEditingBrief(false);
    setBriefDraft({});
  };

const handleReview = async () => {
  if (!request.trim()) {
    setMessage("Please enter a project request first.");
    return;
  }

  if (request.trim().length > 5000) {
    setMessage("Your request cannot exceed 5000 characters.");
    return;
  }

  setLoading(true);
  setMessage("");
  setReview(null);
  setAnswers({});
  setAnswerMessage("");
  setAnswersSaved(false);
  setFinalBrief(null);
  setFinalBriefUnsaved(false);
  setBriefError("");
  setBriefActionMessage("");
  setEditingBrief(false);
  setBriefDraft({});

  try {
    const response = await fetch("/api/review", {
      signal: AbortSignal.timeout(55_000),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: request,
      }),
    });

    const payload: unknown = await response.json();

    if (!response.ok) {
      const errorMessage =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "Analysis failed.";
      throw new Error(errorMessage);
    }

    const data = payload as ReviewResponse;
    setReview(data);

    setMessage(
      data.notice ??
        (data.mode === "ai"
          ? "Your project request was successfully analysed!"
          : "Showing a rules-only review.")
    );

    setGeneratingBrief(true);
    try {
      const generatedBrief = await requestProjectBrief(
        projectName.trim() || "Untitled Project",
        request,
        data,
        {},
        false
      );
      setFinalBrief(generatedBrief);
      setFinalBriefUnsaved(true);
      setBriefActionMessage("Brief generated automatically. Review it and save when ready.");
    } catch (error) {
      setBriefError(
        error instanceof Error
          ? error.message
          : "Requirement analysis succeeded, but brief generation failed."
      );
    } finally {
      setGeneratingBrief(false);
    }

  } catch (error) {
    setMessage(
      error instanceof Error
        ? error.message
        : "Something went wrong. Please try again."
    );
  } finally {
    setLoading(false);
  }
};

  const handleSaveAnswers = async () => {
    if (!review) return;

    const savedCount = review.items.filter((item) =>
      (item.status === "Missing" || item.status === "Unclear") &&
      (Boolean(answers[item.id]?.trim()) ||
        (item.status === "Unclear" && item.futureScopeAccepted))
    ).length;

    if (savedCount === 0) {
      setAnswerMessage("Enter an answer for at least one Missing or Unclear requirement.");
      return;
    }

    const updatedReview = applySavedAnswersToReview(review, answers, true);
    if (!updatedReview) return;
    if (activeProjectId) {
      setStatusSaving(true);
      try {
        const existing = projectsRef.current.find((project) => project.id === activeProjectId);
        if (!existing) throw new Error("The selected cloud project could not be found.");

        const answersSaved = true;
        const updatedProject: SavedProject = {
          ...existing,
          originalRequest: request,
          review: updatedReview,
          answers,
          answersSaved,
          finalBrief: null,
          status: calculateProjectStatus({
            review: updatedReview,
            answers,
            answersSaved,
            finalBrief: null,
          }),
        };

        const pendingSave = saveQueue.current.then(() => updateCloudProject(updatedProject));
        saveQueue.current = pendingSave.then(() => undefined, () => undefined);
        const savedProject = await pendingSave;
        setReview(updatedReview);
        setAnswersSaved(true);
        setFinalBrief(null);
        setFinalBriefUnsaved(false);
        setBriefError("");
        setBriefActionMessage("");
        setStorageError("");
        await refreshProjectsAfterSave(savedProject);
        setAnswerMessage(
          `${savedCount} requirement${savedCount === 1 ? "" : "s"} resolved and saved to the cloud.`
        );
      } catch (error) {
        setStorageError(
          error instanceof Error
            ? error.message
            : "Could not save the project answers."
        );
        setAnswerMessage("Answers were not saved. Correct the error and try again.");
        return;
      } finally {
        setStatusSaving(false);
      }
    } else {
      setReview(updatedReview);
      setAnswersSaved(true);
      setFinalBrief(null);
      setFinalBriefUnsaved(false);
      setBriefError("");
      setBriefActionMessage("");
      setAnswerMessage(
        `${savedCount} requirement${savedCount === 1 ? "" : "s"} resolved in the current project.`
      );
    }

    setGeneratingBrief(true);
    try {
      const generatedBrief = await requestProjectBrief(
        projectName.trim() || "Untitled Project",
        request,
        updatedReview,
        answers,
        true
      );
      setFinalBrief(generatedBrief);
      setFinalBriefUnsaved(true);
      setBriefActionMessage("Answers saved. The brief is updated and ready for review.");
    } catch (error) {
      setBriefError(
        error instanceof Error
          ? error.message
          : "Answers were saved, but the brief could not be generated."
      );
    } finally {
      setGeneratingBrief(false);
    }
  };

  const handleGenerateBrief = async () => {
    if (!review) return;

    setGeneratingBrief(true);
    setBriefError("");
    setBriefActionMessage("");

    try {
      let source = {
        name: projectName.trim() || "Untitled Project",
        originalRequest: request,
        review,
        answers,
        answersSaved,
      };

      if (activeProjectId) {
        setStatusSaving(true);
        await saveQueue.current;
        const cloudProjects = await getCloudProjects();
        projectsRef.current = cloudProjects;
        setProjects(cloudProjects);
        const latest = cloudProjects.find((project) => project.id === activeProjectId);
        if (!latest) throw new Error("The selected cloud project could not be found.");
        const sourceAnswersSaved = Boolean(
          source.answersSaved ||
          Object.values(source.answers).some((answer) => answer.trim()) ||
          source.review.items.some((item) => item.futureScopeAccepted)
        );

        const projectToSave: SavedProject = {
          ...latest,
          originalRequest: source.originalRequest,
          review: applySavedAnswersToReview(
            source.review,
            source.answers,
            sourceAnswersSaved
          ),
          answers: source.answers,
          answersSaved: sourceAnswersSaved,
          status: calculateProjectStatus({
            review: applySavedAnswersToReview(
              source.review,
              source.answers,
              sourceAnswersSaved
            ),
            answers: source.answers,
            answersSaved: sourceAnswersSaved,
            finalBrief: latest.finalBrief,
          }),
        };
        const pendingSave = saveQueue.current.then(() => updateCloudProject(projectToSave));
        saveQueue.current = pendingSave.then(() => undefined, () => undefined);
        const savedSource = await pendingSave;
        if (!savedSource.review) {
          throw new Error("The saved project no longer contains requirement analysis.");
        }
        source = {
          name: latest.name,
          originalRequest: savedSource.originalRequest,
          review: applySavedAnswersToReview(
            savedSource.review,
            savedSource.answers,
            savedSource.answersSaved
          ) ?? savedSource.review,
          answers: savedSource.answers,
          answersSaved: savedSource.answersSaved || sourceAnswersSaved,
        };
        setStorageError("");
        await refreshProjectsAfterSave(savedSource);
      }

      const generatedBrief = await requestProjectBrief(
        source.name,
        source.originalRequest,
        source.review,
        source.answers,
        source.answersSaved
      );
      setFinalBrief(generatedBrief);
      setFinalBriefUnsaved(true);
      setEditingBrief(false);
      setBriefDraft({});
      setBriefActionMessage("Brief regenerated from the latest saved project data. Save Final Brief to keep it.");
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "Unable to generate the project brief. Please try again.";
      setBriefError(message);
      if (activeProjectId) setStorageError(message);
    } finally {
      setGeneratingBrief(false);
      setStatusSaving(false);
    }
  };

  const handleEditBrief = () => {
    if (!finalBrief) return;

    setBriefDraft(createBriefDraft(finalBrief));
    setEditingBrief(true);
    setBriefError("");
    setBriefActionMessage("");
  };

  const handleSaveBrief = async () => {
    if (!finalBrief) return;

    if (!activeProjectId) {
      setBriefError("Save this project to Supabase before saving its final brief.");
      setBriefActionMessage("");
      return;
    }

    const validationError = editingBrief ? validateBriefDraft(briefDraft) : null;
    if (validationError) {
      setBriefError(validationError);
      setBriefActionMessage("");
      return;
    }

    const updatedBrief: FinalProjectBrief = editingBrief
      ? applyBriefDraft(finalBrief, briefDraft)
      : finalBrief;
    updatedBrief.generatedAt ??= new Date().toISOString();
    const updatedProjectName = editingBrief
      ? getBriefDraftTitle(briefDraft)
      : projectName.trim() || "Untitled Project";

    setStatusSaving(true);
    setBriefError("");
    try {
      await saveQueue.current;
      const cloudProjects = await getCloudProjects();
      projectsRef.current = cloudProjects;
      setProjects(cloudProjects);
      const existing = cloudProjects.find((project) => project.id === activeProjectId);
      if (!existing) throw new Error("The selected cloud project could not be found.");

      const projectToSave: SavedProject = {
        ...existing,
        name: updatedProjectName,
        finalBrief: updatedBrief,
        status: calculateProjectStatus({ ...existing, finalBrief: updatedBrief }),
      };
      const pendingSave = saveQueue.current.then(() => updateCloudProject(projectToSave));
      saveQueue.current = pendingSave.then(() => undefined, () => undefined);
      const savedProject = await pendingSave;
      setFinalBrief(updatedBrief);
      setProjectName(savedProject.name);
      setFinalBriefUnsaved(false);
      setEditingBrief(false);
      setStorageError("");
      await refreshProjectsAfterSave(savedProject);
      setBriefActionMessage(
        editingBrief ? "Brief changes saved to this project." : "Final Project Brief saved to this project."
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Could not save the final brief.";
      setBriefError(errorMessage);
      setStorageError(errorMessage);
    } finally {
      setStatusSaving(false);
    }
  };

  const handleCancelBriefEdit = () => {
    setEditingBrief(false);
    setBriefDraft({});
    setBriefError("");
    setBriefActionMessage("Brief edits canceled.");
  };

  const handleCopyBrief = async () => {
    if (!displayedBriefText) return;

    try {
      await navigator.clipboard.writeText(displayedBriefText);
      setBriefActionMessage("Project brief copied to clipboard.");
    } catch {
      setBriefActionMessage(
        "Could not access the clipboard. Select and copy the brief text instead."
      );
    }
  };

  const handleDownloadBrief = () => {
    if (!displayedBriefText) return;

    try {
      const file = new Blob([displayedBriefText], {
        type: "text/plain;charset=utf-8",
      });
      const downloadUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = "final-project-brief.txt";
      link.click();
      URL.revokeObjectURL(downloadUrl);
      setBriefActionMessage("Project brief downloaded as a text file.");
    } catch {
      setBriefActionMessage("Could not download the brief. Please try again.");
    }
  };

  const handleExportPdf = () => {
    if (!finalBrief) return;

    setBriefError("");
    try {
      const briefToExport = editingBrief
        ? applyBriefDraft(finalBrief, briefDraft)
        : finalBrief;
      const briefTitle = editingBrief
        ? getBriefDraftTitle(briefDraft)
        : briefToExport.sections.find((section) => section.title === "Project Title")
            ?.content[0] || projectName || "Untitled Project";
      downloadProjectBriefPdf(
        briefTitle,
        briefToExport,
        activeSavedProject?.updatedAt
      );
      setBriefActionMessage("PDF downloaded.");
    } catch (error) {
      setBriefError(
        error instanceof Error
          ? error.message
          : "Could not generate the PDF. Please try again."
      );
      setBriefActionMessage("");
    }
  };

  const displayedSections =
    finalBrief?.sections.map((section) => ({
      ...section,
      content: editingBrief
        ? (briefDraft[section.title] ?? section.content)
            .map((entry) => entry.trim())
            .filter(Boolean)
        : section.content,
    })) ?? [];
  const displayedBriefText =
    finalBrief && editingBrief
      ? serializeBriefSections(displayedSections)
      : finalBrief?.text;

  const activeSavedProject = projects.find(
    (project) => project.id === activeProjectId
  );
  const briefDateDisplay = finalBrief
    ? getBriefDateDisplay(finalBrief, activeSavedProject?.updatedAt)
    : null;
  const completionChecklist = getProjectCompletionChecklist(
    {
      review: activeSavedProject?.review ?? review,
      answers: activeSavedProject?.answers ?? answers,
      answersSaved: activeSavedProject?.answersSaved ?? answersSaved,
      finalBrief: activeSavedProject?.finalBrief ?? finalBrief,
    },
    {
      finalBriefSaved: Boolean(activeSavedProject?.finalBrief) && !finalBriefUnsaved,
      databaseStatus: activeSavedProject?.status,
    }
  );

  const statusCounts = countProjectStatuses(projects);
  const filteredAnalyticsProjects = getProjectsInRange(projects, analyticsRange);
  const requirementCounts = countRequirements(filteredAnalyticsProjects);
  const activityData = buildProjectActivity(projects, analyticsRange);
  const requirementData = [
    { name: "Confirmed", value: requirementCounts.confirmed, color: "#2563eb" },
    { name: "Unclear", value: requirementCounts.unclear, color: "#f59e0b" },
    { name: "Missing", value: requirementCounts.missing, color: "#ef4444" },
  ];
  const recentProjects = [...projects]
    .sort((first, second) => Date.parse(second.updatedAt) - Date.parse(first.updatedAt))
    .slice(0, 5);
  const navigationItems = [
    {
      view: "workspace" as const,
      label: "Workspace",
      icon: <path d="M3 4.5h18v15H3zM3 9h18M8 9v10" />,
    },
    {
      view: "history" as const,
      label: "Project History",
      icon: <path d="M4 5h16v15H4zM8 3v4M16 3v4M4 9h16M8 13h3M8 16h7" />,
    },
    {
      view: "dashboard" as const,
      label: "Dashboard",
      icon: <path d="M4 19V9m5 10V5m5 14v-7m5 7V3" />,
    },
  ];
  const renderNavigationItems = (closeAfterSelect: boolean) =>
    navigationItems.map((item) => (
      <button
        key={item.view}
        type="button"
        aria-current={currentView === item.view ? "page" : undefined}
        onClick={() => {
          setCurrentView(item.view);
          if (closeAfterSelect) closeMobileNavigation();
        }}
        className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
          currentView === item.view
            ? "bg-slate-800 text-blue-400"
            : "text-slate-300 hover:bg-slate-800 hover:text-white"
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5 shrink-0"
        >
          {item.icon}
        </svg>
        {item.label}
      </button>
    ));
  const closeMobileNavigation = () => {
    setMobileNavigationOpen(false);
    mobileMenuButtonRef.current?.focus();
  };

  return (
    <main className="min-h-screen min-w-0 overflow-x-hidden bg-slate-50 text-slate-900 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-800 bg-slate-950 px-4 py-6 lg:flex">
        <h1 className="px-3 text-2xl font-bold tracking-tight text-white">
          BriefReady<span className="text-[#3B82F6]">.</span>
        </h1>
        <div className="mt-8 rounded-lg border border-slate-800 bg-slate-900 px-3 py-3">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            {activeProjectId ? "Current Project" : "Project"}
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-100">
            {activeProjectId ? projectName : "No project open"}
          </p>
        </div>
        <nav aria-label="Primary navigation" className="mt-6 flex-1 space-y-1">
          {renderNavigationItems(false)}
          <button
            type="button"
            onClick={() => void handleNewProject()}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            New Project
          </button>
        </nav>
        <div className="border-t border-slate-800 pt-4">
          <p className="truncate px-3 text-sm font-semibold text-white">{profile.name}</p>
          <p className="truncate px-3 text-xs text-slate-400">{profile.email}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0">
              <path d="M10 17l5-5-5-5M15 12H3m9-8h7a2 2 0 012 2v12a2 2 0 01-2 2h-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Sign Out
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-70 flex min-h-16 items-center justify-between border-b border-slate-800 bg-slate-950 px-4 py-3 lg:hidden">
        <button
          ref={mobileMenuButtonRef}
          type="button"
          aria-label={mobileNavigationOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileNavigationOpen}
          aria-controls="mobile-navigation-drawer"
          onClick={() => {
            if (mobileNavigationOpen) {
              closeMobileNavigation();
            } else {
              setMobileNavigationOpen(true);
            }
          }}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-100 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6">
            {mobileNavigationOpen ? (
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            ) : (
              <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
            )}
          </svg>
        </button>
        <h1 className="text-xl font-bold tracking-tight text-white">
          BriefReady<span className="text-[#3B82F6]">.</span>
        </h1>
        <span className="max-w-[38vw] truncate text-right text-xs text-slate-300">
          {activeProjectId ? projectName : "Current Project"}
        </span>
      </header>

      {mobileNavigationOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={closeMobileNavigation}
            className="fixed inset-0 z-50 cursor-default bg-black/60 lg:hidden"
          />
          <aside
            id="mobile-navigation-drawer"
            ref={mobileNavigationRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="briefready-drawer-enter fixed bottom-0 left-0 top-16 z-60 flex w-[min(20rem,85vw)] flex-col border-r border-slate-800 bg-slate-950 px-4 py-5 shadow-2xl lg:hidden"
          >
            <div className="flex items-center justify-between px-2">
              <h2 className="text-xl font-bold tracking-tight text-white">
                BriefReady<span className="text-[#3B82F6]">.</span>
              </h2>
            </div>
            <div className="mt-6 rounded-lg border border-slate-800 bg-slate-900 px-3 py-3">
              <p className="text-[11px] font-semibold uppercase text-slate-400">
                {activeProjectId ? "Current Project" : "Project"}
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-slate-100">
                {activeProjectId ? projectName : "No project open"}
              </p>
            </div>
            <nav aria-label="Primary navigation" className="mt-5 flex-1 space-y-1">
              {renderNavigationItems(true)}
              <button
                type="button"
                onClick={() => {
                  setMobileNavigationOpen(false);
                  void handleNewProject();
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0">
                  <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                </svg>
                New Project
              </button>
            </nav>
            <div className="border-t border-slate-800 pt-4">
              <p className="truncate px-3 text-sm font-semibold text-white">{profile.name}</p>
              <p className="truncate px-3 text-xs text-slate-400">{profile.email}</p>
              <button
                type="button"
                onClick={() => {
                  setMobileNavigationOpen(false);
                  void handleSignOut();
                }}
                className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5 shrink-0">
                  <path d="M10 17l5-5-5-5M15 12H3m9-8h7a2 2 0 012 2v12a2 2 0 01-2 2h-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Sign Out
              </button>
            </div>
          </aside>
        </>
      )}

      <div className="min-w-0">

      {cloudActionMessage && (
        <div
          role="status"
          className="mx-auto mt-4 max-w-6xl rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900"
        >
          {cloudActionMessage}
        </div>
      )}

      {shareError && (
        <div role="alert" className="mx-auto mt-4 max-w-6xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {shareError}
          {shareError.includes("sharing schema is missing or outdated") && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopySupabaseSchema}
                className="rounded-md border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-950 hover:bg-red-100"
              >
                Copy current setup SQL
              </button>
              <a
                href={getSupabaseSqlEditorUrl()}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-950 hover:bg-red-100"
              >
                Open Supabase SQL Editor
              </a>
            </div>
          )}
        </div>
      )}
      {shareSuccess && (
        <div role="status" className="mx-auto mt-4 max-w-6xl rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          {shareSuccess}
        </div>
      )}

      {storageError && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-6xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {storageError}
          {storageError.includes("projects table is missing") && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopySupabaseSchema}
                className="rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100"
              >
                Copy database setup SQL
              </button>
              <a
                href={getSupabaseSqlEditorUrl()}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-100"
              >
                Open this project&apos;s Supabase SQL Editor
              </a>
              <button
                type="button"
                onClick={handleRetryCloud}
                disabled={retryingCloud}
                className="rounded-lg bg-amber-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-950 disabled:opacity-60"
              >
                {retryingCloud ? "Checking..." : "Retry cloud connection"}
              </button>
            </div>
          )}
          {cloudSetupAction && (
            <p role="status" className="mt-2 text-xs">
              {cloudSetupAction}
            </p>
          )}
        </div>
      )}

      {/* Main section */}
      {currentView === "dashboard" ? (
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
                Analytics overview
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                Welcome back, {profile.name}
              </h2>
              <p className="mt-2 text-slate-500">
                Track project delivery and requirement readiness.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Analytics date range"
                value={analyticsRange}
                onChange={(event) => setAnalyticsRange(event.target.value as AnalyticsRange)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="7">Last 7 Days</option>
                <option value="30">Last 30 Days</option>
                <option value="365">Last 12 Months</option>
              </select>
              <button
                type="button"
                onClick={handleNewProject}
                className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
              >
                + Create New Project
              </button>
              <button
                type="button"
                onClick={() => setCurrentView("history")}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                View Project History
              </button>
            </div>
          </div>

          {!projectsLoaded ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-slate-100" />
              ))}
            </div>
          ) : (
            <>
              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: "Total Projects", value: statusCounts.total, status: "All", accent: "bg-blue-50 text-blue-700" },
                  { label: "Completed", value: statusCounts.Completed, status: "Completed", accent: "bg-green-50 text-green-700" },
                  { label: "In Progress", value: statusCounts["In Progress"], status: "In Progress", accent: "bg-amber-50 text-amber-700" },
                  { label: "Draft", value: statusCounts.Draft, status: "Draft", accent: "bg-slate-100 text-slate-700" },
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => {
                      setProjectStatusFilter(card.status as ProjectStatus | "All");
                      setCurrentView("history");
                    }}
                    className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
                  >
                    <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold ${card.accent}`}>
                      {card.value}
                    </div>
                    <p className="mt-4 text-sm font-semibold text-slate-500">{card.label}</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
                  </button>
                ))}
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-[1.7fr_1fr]">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-slate-900">Project Activity</h3>
                      <p className="mt-1 text-xs text-slate-500">Project creation over time</p>
                    </div>
                  </div>
                  {projects.length === 0 ? (
                    <div className="flex h-72 items-center justify-center text-sm text-slate-500">
                      Create a project to see activity here.
                    </div>
                  ) : (
                    <div className="mt-5 h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activityData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                          <Tooltip />
                          <Bar dataKey="projects" fill="#2563eb" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="font-bold text-slate-900">Requirement Analysis</h3>
                  <p className="mt-1 text-xs text-slate-500">Saved requirements in the selected date range</p>
                  {requirementData.every((item) => item.value === 0) ? (
                    <div className="flex h-72 items-center justify-center text-center text-sm text-slate-500">
                      No requirement analysis available for this period.
                    </div>
                  ) : (
                    <>
                      <div className="h-52 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={requirementData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                              {requirementData.map((item) => <Cell key={item.name} fill={item.color} />)}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        {requirementData.map((item) => (
                          <div key={item.name} className="rounded-lg bg-slate-50 px-2 py-3">
                            <p className="text-lg font-bold" style={{ color: item.color }}>{item.value}</p>
                            <p className="text-xs text-slate-500">{item.name}</p>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">Recent Projects</h3>
                    <p className="mt-1 text-xs text-slate-500">Latest project updates</p>
                  </div>
                  <button type="button" onClick={() => setCurrentView("history")} className="text-sm font-semibold text-blue-700 hover:text-blue-900">
                    View all
                  </button>
                </div>
                {recentProjects.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">No saved projects yet.</div>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {recentProjects.map((project) => (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() => handleOpenProject(project)}
                        className="grid w-full gap-3 py-4 text-left transition hover:bg-slate-50 sm:grid-cols-[1fr_130px_150px_150px] sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{project.name}</p>
                          <p className="mt-1 truncate text-xs text-slate-500">{project.originalRequest || "No request saved"}</p>
                          {(() => {
                            const share = projectShares.find((entry) => entry.projectId === project.id);
                            return (
                              <>
                                <p className="mt-1 text-xs font-medium text-blue-800">
                                  Collaboration: {share?.status ?? "Not Shared"}
                                </p>
                                {share?.feedback && (
                                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                                    Client feedback: {share.feedback}
                                  </p>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{project.status}</span>
                        <p className="text-xs text-slate-500">Created {new Date(project.createdAt).toLocaleDateString()}</p>
                        <p className="text-xs text-slate-500">Updated {new Date(project.updatedAt).toLocaleDateString()}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      ) : currentView === "workspace" ? (
      <section className="mx-auto max-w-4xl px-6 py-16">

        <div className="mb-10 text-center">

          <span className="mb-4 inline-block bg-linear-to-r from-indigo-600 via-violet-600 to-purple-600 bg-clip-text px-1 py-1 text-sm font-bold text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-purple-400">
            Smart Project Requirement Analysis
          </span>

          <h2 className="mb-4 text-4xl font-bold tracking-tight text-slate-900 md:text-5xl">
            Turn unclear requests into
            <span className="text-blue-600"> clear briefs.</span>
          </h2>

          <p className="mx-auto max-w-2xl text-lg leading-8 text-slate-500">
            Paste your client&apos;s project request. BriefReady helps
            identify confirmed requirements, unclear details and
            missing information before development begins.
          </p>

        </div>

        {/* Input card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-lg md:p-8">

          <div className="mb-5 flex items-center justify-between gap-3">

            <div>
              <h3 className="text-xl font-bold text-slate-900">
                Client Project Request
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Paste the message received from your client.
              </p>
            </div>

            <span className="hidden rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-600 sm:block">
              English
            </span>

          </div>

          <textarea
            value={request}
            onChange={(e) => {
              setRequest(e.target.value);
              setMessage("");
              setReview(null);
              setAnswers({});
              setAnswerMessage("");
              setAnswersSaved(false);
              setFinalBrief(null);
              setFinalBriefUnsaved(false);
              setBriefError("");
              setBriefActionMessage("");
            }}
            maxLength={5000}
            placeholder="Example: Build a modern website for my bakery. It should have a menu page, contact form..."
            className="min-h-64 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-5 text-base leading-7 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />

          <div className="mt-3 flex items-center justify-between gap-3">

            <p className="text-xs text-slate-500">
              {request.length} / 5000 characters
            </p>

            <button
              onClick={() => {
                setRequest("");
                setMessage("");
              }}
              className="text-sm font-medium text-slate-500 hover:text-red-600"
            >
              Clear text
            </button>

          </div>

          {/* Privacy notice */}
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">

            <p className="text-sm font-semibold text-amber-900">
              Privacy reminder
            </p>

            <p className="mt-1 text-sm leading-6 text-amber-800">
              Your request will be sent to Google Gemini for analysis.
              Do not include passwords, personal information or
              confidential client details.
            </p>

          </div>

          {/* Action buttons */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">

            <button
              onClick={loadExample}
              className="rounded-xl border border-slate-300 px-6 py-3 font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Load Example
            </button>

            <button
              onClick={handleReview}
              disabled={loading}
              className="flex-1 rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-md transition hover:bg-blue-800 disabled:opacity-50"
            >
              {loading ? "Processing..." : "Review My Request →"}
            </button>

          </div>

          {message && (
            <div
              role="status"
              className={`mt-5 rounded-xl border p-4 text-sm ${
                review?.mode === "rules-only"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-blue-200 bg-blue-50 text-blue-800"
              }`}
            >
              {message}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500">
              {activeProjectId
                ? `Saved project: ${projectName}`
                : "Save this work to find it in Project History."}
            </p>
            <button
              type="button"
              onClick={saveCurrentProject}
              disabled={savingProject || !projectsLoaded}
              className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 disabled:cursor-wait disabled:opacity-60"
            >
              {savingProject
                ? "Saving..."
                : activeProjectId
                  ? "Save Project"
                  : "Save Project to History"}
            </button>
          </div>

        </div>


{review && (
  <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-md transition-shadow duration-200 hover:shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:p-7">
    <div className="flex flex-col gap-2 border-b border-slate-100 pb-5 dark:border-slate-700 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-bold uppercase text-blue-700 dark:text-blue-300">
          Analysis results
        </p>
        <h3 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          Requirement Analysis
        </h3>
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400">
      Review the requirements extracted from your client&apos;s message.
      </p>
    </div>

    {/* Requirement Counts */}
    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[
        {
          label: "Confirmed",
          count: review.items.filter(i => i.status === "Confirmed").length,
          color: "text-emerald-700 dark:text-emerald-300",
          panel: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/40",
          marker: "bg-emerald-500"
        },
        {
          label: "Unclear",
          count: review.items.filter(i => i.status === "Unclear").length,
          color: "text-amber-700 dark:text-amber-300",
          panel: "border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/40",
          marker: "bg-amber-500"
        },
        {
          label: "Missing",
          count: review.items.filter(i => i.status === "Missing").length,
          color: "text-rose-700 dark:text-rose-300",
          panel: "border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/40",
          marker: "bg-rose-500"
        }
      ].map(item => (
        <div key={item.label} className={`flex items-center gap-3 rounded-xl border p-4 shadow-sm transition-transform duration-200 hover:-translate-y-0.5 ${item.panel}`}>
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.marker}`} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className={`mt-0.5 text-2xl font-bold ${item.color}`}>{item.count}</p>
          </div>
        </div>
      ))}
    </div>

    {/* Requirement Coverage */}
    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/70">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span>Requirement Coverage</span>
        <strong className="text-slate-900 dark:text-white">
          {Math.round(
            review.items.length
              ? review.items.filter(i => i.status === "Confirmed").length /
                review.items.length * 100
              : 0
          )}%
        </strong>
      </div>

      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div
          className="h-full rounded-full bg-linear-to-r from-emerald-500 to-green-400 transition-[width] duration-500"
          style={{
            width: `${
              review.items.length
                ? review.items.filter(i => i.status === "Confirmed").length /
                  review.items.length * 100
                : 0
            }%`
          }}
        />
      </div>
    </div>

    {/* Project Summary */}
    <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-5 dark:border-blue-900 dark:bg-blue-950/50">
      <h3 className="text-lg font-bold text-blue-900 dark:text-blue-200">
        Project Summary
      </h3>

      <p className="mt-2 text-sm leading-6 text-blue-800 dark:text-blue-100">
        Your project contains {review.items.length} identified
        requirements.{" "}
        {review.items.filter(i => i.status === "Confirmed").length}
        {" "}requirements are confirmed,{" "}
        {review.items.filter(i => i.status === "Unclear").length}
        {" "}need clarification, and{" "}
        {review.items.filter(i => i.status === "Missing").length}
        {" "}are missing.
      </p>

      <p className="mt-3 text-sm font-semibold text-blue-900 dark:text-blue-200">
        Recommendation: Resolve unclear and missing requirements
        before beginning development.
      </p>
    </div>

    {/* Individual Requirements */}
    {(["Confirmed", "Unclear", "Missing"] as const).map(
      (status) => {
        const filteredItems = review.items.filter(
          item => item.status === status
        );

        const styles = {
          Confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-900",
          Unclear: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-900",
          Missing: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-900",
        };

        return (
          <div key={status} className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40 sm:p-5">

            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900 dark:text-white">{status}</h4>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {filteredItems.length} items
              </span>
            </div>

            {filteredItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">
                No items found.
              </p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {filteredItems.map(item => (
                  <div
                    key={item.id}
                    className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                        {item.category}
                      </span>

                      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${styles[status]}`}>
                        {status}
                      </span>
                    </div>

                    <p className="mt-3 wrap-break-word text-sm leading-6 text-slate-800 dark:text-slate-100">
                      {item.text}
                    </p>

                    {item.quote && (
                      <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                        <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                          SOURCE EVIDENCE
                        </p>
                        <p className="mt-1 wrap-break-word text-sm leading-5 italic text-slate-600 dark:text-slate-300">
                          &quot;{item.quote}&quot;
                        </p>
                      </div>
                    )}

                    {(item.status === "Missing" || item.status === "Unclear") && (
                      <div className="mt-3">
                        <label
                          htmlFor={`answer-${item.id}`}
                          className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Your answer
                        </label>
                        <input
                          id={`answer-${item.id}`}
                          type="text"
                          value={answers[item.id] ?? item.answer ?? ""}
                          onChange={(event) => {
                            setAnswers((currentAnswers) => ({
                              ...currentAnswers,
                              [item.id]: event.target.value,
                            }));
                            setAnswersSaved(false);
                            setAnswerMessage("");
                            setFinalBrief(null);
                            setFinalBriefUnsaved(false);
                            setBriefError("");
                            setBriefActionMessage("");
                          }}
                          placeholder={`Enter the ${item.category} details...`}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-950"
                        />
                        {item.status === "Unclear" && (
                          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={item.futureScopeAccepted === true}
                              disabled={statusSaving}
                              onChange={(event) => {
                                const accepted = event.target.checked;
                                setReview((currentReview) => currentReview
                                  ? {
                                      ...currentReview,
                                      items: currentReview.items.map((currentItem) =>
                                        currentItem.id === item.id
                                          ? { ...currentItem, futureScopeAccepted: accepted }
                                          : currentItem
                                      ),
                                    }
                                  : currentReview);
                                setAnswersSaved(false);
                                setFinalBrief(null);
                                setFinalBriefUnsaved(false);
                                setAnswerMessage("");
                                setBriefError("");
                                setBriefActionMessage("");
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                            />
                            Accept as future scope
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }
    )}

    {review.items.some((item) => item.status === "Missing" || item.status === "Unclear") && (
      <div className="mt-7">
        <button
          type="button"
          onClick={() => void handleSaveAnswers()}
          disabled={statusSaving}
          className="w-full rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-800 hover:shadow-md disabled:cursor-wait disabled:opacity-60 sm:w-auto"
        >
          {statusSaving ? "Saving answers..." : "Save Project Answers"}
        </button>
      </div>
    )}
    {answerMessage && (
      <p
        role="status"
        className={`mt-3 text-sm ${
          answerMessage.startsWith("Enter an answer")
            ? "text-amber-700"
            : "text-green-700"
        }`}
      >
        {answerMessage}
      </p>
    )}

  </div>
)}

        {review && (
          <section
            aria-labelledby="completion-checklist-heading"
            className="mt-8 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3
                  id="completion-checklist-heading"
                  className="text-lg font-bold text-slate-900"
                >
                  Project completion checklist
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Completion is based on saved analysis, answers, brief, and database status.
                </p>
              </div>
              {activeSavedProject && (
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  Saved status: {activeSavedProject.status}
                </span>
              )}
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {[
                ["Missing requirements answered", completionChecklist.missingRequirementsAnswered],
                ["Unclear requirements resolved or accepted as future scope", completionChecklist.unclearRequirementsResolved],
                ["Final brief generated", completionChecklist.finalBriefGenerated],
                ["Final brief saved", completionChecklist.finalBriefSaved],
                ["Database status updated", completionChecklist.databaseStatusUpdated],
              ].map(([label, complete]) => (
                <li
                  key={String(label)}
                  className="flex items-start gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm"
                >
                  <span
                    aria-hidden="true"
                    className={complete ? "font-bold text-green-700" : "font-bold text-amber-700"}
                  >
                    {complete ? "✓" : "○"}
                  </span>
                  <span className="text-slate-700">{label}</span>
                </li>
              ))}
            </ul>
            {completionChecklist.blockers.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">
                  Preventing completion
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">
                  {completionChecklist.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              </div>
            )}
            {completionChecklist.complete && (
              <p role="status" className="mt-4 text-sm font-semibold text-green-800">
                All completion conditions are saved in Supabase.
              </p>
            )}
          </section>
        )}

        {review &&
          (answersSaved ||
            !review.items.some((item) => item.status === "Missing")) && (
            <section
              aria-labelledby="final-brief-heading"
              className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-lg md:p-8"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3
                    id="final-brief-heading"
                    className="text-2xl font-bold text-slate-900"
                  >
                    Final Project Brief
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    Generate a source-based brief from confirmed requirements
                    and saved answers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateBrief}
                  disabled={generatingBrief || statusSaving}
                  className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-md transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {generatingBrief
                    ? "Generating brief..."
                    : finalBrief
                      ? "Regenerate Brief"
                      : "Generate Final Brief"}
                </button>
              </div>

              {briefError && (
                <p
                  role="alert"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
                >
                  {briefError}
                </p>
              )}

              {finalBrief && (
                <div className="mt-6">
                  <div className="brief-screen-controls mb-4 flex flex-wrap gap-3">
                    {!editingBrief ? (
                      <button
                        type="button"
                        onClick={handleEditBrief}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                      >
                        Edit Brief
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleSaveBrief}
                          disabled={!activeProjectId || statusSaving}
                          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {statusSaving ? "Saving changes..." : "Save Changes"}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelBriefEdit}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    {!editingBrief && (
                      <button
                        type="button"
                        onClick={handleSaveBrief}
                        disabled={!activeProjectId || statusSaving}
                        className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {statusSaving ? "Saving final brief..." : "Save Final Brief"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyBrief}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      Copy Brief
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadBrief}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      Download .txt
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPdf}
                        disabled={generatingBrief}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                    >
                      Export as PDF
                    </button>
                  </div>

                  {briefActionMessage && (
                    <p role="status" className="mb-4 text-sm text-green-700">
                      {briefActionMessage}
                    </p>
                  )}

                  {editingBrief && (
                    <div className="brief-screen-controls mb-6 space-y-4">
                      <p className="text-sm text-slate-600">
                        Edit each item independently. Blank items are omitted when saved.
                      </p>
                      {displayedSections.map((section) => (
                          <fieldset key={section.title} className="space-y-2">
                          <label
                              htmlFor={`brief-edit-${section.title}-0`}
                              className="block text-sm font-semibold text-slate-800"
                          >
                            {section.title}
                          </label>
                            {(briefDraft[section.title] ?? section.content).map(
                              (entry, entryIndex) => (
                                <div key={`${section.title}-${entryIndex}`} className="flex items-start gap-2">
                                  {section.title === "Project Title" ? (
                                    <input
                                      id={`brief-edit-${section.title}-${entryIndex}`}
                                      value={entry}
                                      maxLength={MAX_BRIEF_TITLE_LENGTH}
                                      onChange={(event) => {
                                        setBriefDraft((currentDraft) => ({
                                          ...currentDraft,
                                          [section.title]: [event.target.value],
                                        }));
                                        setBriefActionMessage("");
                                      }}
                                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-6 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                    />
                                  ) : (
                                    <textarea
                                      id={`brief-edit-${section.title}-${entryIndex}`}
                                      aria-label={`${section.title} item ${entryIndex + 1}`}
                                      value={entry}
                                      maxLength={MAX_BRIEF_ENTRY_LENGTH}
                                      rows={2}
                                      onChange={(event) => {
                                        setBriefDraft((currentDraft) => {
                                          const entries = [
                                            ...(currentDraft[section.title] ?? section.content),
                                          ];
                                          entries[entryIndex] = event.target.value;
                                          return { ...currentDraft, [section.title]: entries };
                                        });
                                        setBriefActionMessage("");
                                      }}
                                      className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                    />
                                  )}
                                  {section.title !== "Project Title" && (
                                    <button
                                      type="button"
                                      aria-label={`Remove ${section.title} item ${entryIndex + 1}`}
                                      onClick={() => {
                                        setBriefDraft((currentDraft) => ({
                                          ...currentDraft,
                                          [section.title]: (
                                            currentDraft[section.title] ?? section.content
                                          ).filter((_, index) => index !== entryIndex),
                                        }));
                                        setBriefActionMessage("");
                                      }}
                                      className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              )
                            )}
                            {section.title !== "Project Title" && (
                              <button
                                type="button"
                                disabled={
                                  (briefDraft[section.title] ?? section.content).length >=
                                  MAX_BRIEF_ENTRIES_PER_SECTION
                                }
                                onClick={() => {
                                  setBriefDraft((currentDraft) => ({
                                    ...currentDraft,
                                    [section.title]: [
                                      ...(currentDraft[section.title] ?? section.content),
                                      "",
                                    ],
                                  }));
                                  setBriefActionMessage("");
                                }}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Add item
                              </button>
                            )}
                          </fieldset>
                      ))}
                    </div>
                  )}

                  <article className="brief-print-document rounded-xl border border-slate-200 bg-slate-50 p-5 sm:p-8">
                    <header className="border-b border-slate-200 pb-5">
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">
                        BriefReady
                      </p>
                      <h4 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                        Final Project Brief
                      </h4>
                      <p className="mt-1 text-sm text-slate-500">
                        {(displayedSections.find((section) => section.title === "Project Title")
                          ?.content[0] || projectName || "Untitled Project")} · {briefDateDisplay
                          ? `${briefDateDisplay.label} ${briefDateDisplay.date.toLocaleDateString()}`
                          : "Date unavailable"}
                      </p>
                    </header>

                    <div className="mt-6 space-y-6">
                      {displayedSections.map((section, index) => (
                        <section key={section.title}>
                          <h5 className="text-base font-bold text-slate-900">
                            <span className="mr-2 text-blue-700">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            {section.title}
                          </h5>
                          {section.content.length > 0 ? (
                            <ul className="mt-2 list-disc space-y-1 pl-8 text-sm leading-6 text-slate-700">
                              {section.content.map((entry, entryIndex) => (
                                <li key={`${section.title}-${entryIndex}`}>
                                  {entry}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-2 text-sm italic text-slate-400">
                              This section is currently empty.
                            </p>
                          )}
                        </section>
                      ))}
                    </div>
                  </article>
                </div>
              )}
            </section>
          )}

        {/* Information section */}
        <div className="mt-10 grid gap-4 sm:grid-cols-3">

          <div className="rounded-xl border border-green-200 bg-white p-5">
            <div className="mb-2 text-2xl">✓</div>
            <h4 className="font-bold text-green-700">
              Confirmed
            </h4>
            <p className="mt-2 text-sm text-slate-500">
              Requirements clearly mentioned by the client.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-white p-5">
            <div className="mb-2 text-2xl">!</div>
            <h4 className="font-bold text-amber-700">
              Unclear
            </h4>
            <p className="mt-2 text-sm text-slate-500">
              Vague words and uncertain requirements.
            </p>
          </div>

          <div className="rounded-xl border border-red-200 bg-white p-5">
            <div className="mb-2 text-2xl">?</div>
            <h4 className="font-bold text-red-700">
              Missing
            </h4>
            <p className="mt-2 text-sm text-slate-500">
              Important project decisions not provided.
            </p>
          </div>

        </div>

      </section>
      ) : (
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
                Workspace
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                Project History
              </h2>
              <p className="mt-2 text-slate-500">
                Find, reopen, and manage your saved project briefs.
              </p>
            </div>
            <button
              type="button"
              onClick={handleNewProject}
              className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-md transition hover:bg-blue-800"
            >
              Create New Project
            </button>
          </div>

          <div className="mt-8 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_220px]">
            <label className="sr-only" htmlFor="project-search">
              Search projects by name
            </label>
            <input
              id="project-search"
              type="search"
              value={projectSearch}
              onChange={(event) => setProjectSearch(event.target.value)}
              placeholder="Search projects by name..."
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <label className="sr-only" htmlFor="project-status-filter">
              Filter projects by status
            </label>
            <select
              id="project-status-filter"
              value={projectStatusFilter}
              onChange={(event) =>
                setProjectStatusFilter(
                  event.target.value as ProjectStatus | "All"
                )
              }
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="All">All statuses</option>
              <option value="Draft">Draft</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          {!projectsLoaded ? (
            <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
              Loading project history...
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-xl text-blue-700">
                +
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                {projects.length === 0
                  ? "No saved projects yet"
                  : "No projects match your search"}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                {projects.length === 0
                  ? "Save a project from your workspace and it will appear here for you to continue later."
                  : "Try a different project name or change the status filter."}
              </p>
              {projects.length === 0 && (
                <button
                  type="button"
                  onClick={handleNewProject}
                  className="mt-5 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Start your first project
                </button>
              )}
            </div>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {filteredProjects.map((project) => {
                const statusStyles: Record<ProjectStatus, string> = {
                  Draft: "bg-slate-100 text-slate-700",
                  "In Progress": "bg-amber-100 text-amber-800",
                  Completed: "bg-green-100 text-green-800",
                };

                return (
                  <article
                    key={project.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-bold text-slate-900">
                          {project.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Created{" "}
                          {new Date(project.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[project.status]}`}
                      >
                        {project.status}
                      </span>
                    </div>

                    <p className="mt-4 line-clamp-2 min-h-10 text-sm text-slate-600">
                      {project.originalRequest || "No client request saved yet."}
                    </p>

                    {(() => {
                      const share = projectShares.find((entry) => entry.projectId === project.id);
                      return (
                        <div className="mt-3 border-t border-slate-100 pt-3">
                          <p className="text-xs font-semibold text-blue-800">
                            Collaboration: {share?.status ?? "Not Shared"}
                            {share && share.status !== "Not Shared" &&
                              share.approvalStatus !== share.status &&
                              ` · Review: ${share.approvalStatus}`}
                          </p>
                          {share?.feedback && (
                            <p className="mt-2 line-clamp-3 text-sm text-slate-700">
                              Client feedback: {share.feedback}
                            </p>
                          )}
                          {share?.feedbackSubmittedAt && (
                            <p className="mt-1 text-xs text-slate-500">
                              Received {new Date(share.feedbackSubmittedAt).toLocaleString()}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <p className="text-xs text-slate-500">
                        Updated{" "}
                        {new Date(project.updatedAt).toLocaleDateString()}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenProject(project)}
                          className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareProject(project)}
                          disabled={!project.finalBrief || shareLoadingProjectId === project.id}
                          title={!project.finalBrief ? "Save a final brief before sharing" : undefined}
                          className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {shareLoadingProjectId === project.id
                            ? "Creating link..."
                            : projectShares.some((share) => share.projectId === project.id && share.status !== "Not Shared")
                              ? "Rotate Link"
                              : "Share Project"}
                        </button>
                        {projectShares.some((share) => share.projectId === project.id && share.status !== "Not Shared") && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeProjectShare(project)}
                            disabled={shareLoadingProjectId === project.id}
                            className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-60"
                          >
                            Revoke Link
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRenameProject(project)}
                          disabled={renamingProjectId === project.id || deletingProjectId === project.id}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                        >
                          {renamingProjectId === project.id ? "Renaming..." : "Rename"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProject(project)}
                          disabled={deletingProjectId === project.id || renamingProjectId === project.id}
                          className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          {deletingProjectId === project.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {shareLink && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShareLink("");
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-share-dialog-title"
            className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-blue-800">Client review link</p>
                <h2 id="project-share-dialog-title" className="mt-1 text-xl font-bold text-slate-900">
                  {shareLinkProjectName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShareLink("")}
                aria-label="Close sharing dialog"
                className="rounded-md px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            <p className="mt-3 text-sm leading-5 text-slate-600">
              Anyone with this unique link can review the saved brief and submit feedback. Rotating or revoking the link invalidates the current URL.
            </p>
            <label htmlFor="project-share-link" className="mt-5 block text-sm font-semibold text-slate-800">
              Secure sharing link
            </label>
            <input
              id="project-share-link"
              readOnly
              value={shareLink}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-2 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-800"
            />
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShareLink("")}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="rounded-md bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
              >
                Copy Link
              </button>
            </div>
          </section>
        </div>
      )}

      {showSaveDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowSaveDialog(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-project-title"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveProject(newProjectName);
            }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="save-project-title" className="text-xl font-bold text-slate-900">
              Save Project
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Choose a name so you can find this project in your history.
            </p>
            <label
              htmlFor="new-project-name"
              className="mt-5 block text-sm font-semibold text-slate-700"
            >
              Project name
            </label>
            <input
              id="new-project-name"
              autoFocus
              required
              maxLength={100}
              value={newProjectName}
              onChange={(event) => setNewProjectName(event.target.value)}
              placeholder="e.g. Bakery Website"
              className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProject || !projectsLoaded}
                className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                {savingProject ? "Saving..." : "Save Project"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-500">
        © 2026 BriefReady. Making project requirements clearer.
      </footer>

      </div>
    </main>
  );
}
