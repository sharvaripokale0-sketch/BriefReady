export type CollaborationStatus =
  | "Not Shared"
  | "Shared"
  | "Awaiting Feedback"
  | "Changes Requested"
  | "Approved";

export type ShareDecision = "feedback" | "request_changes" | "approve";

export type ProjectShareSummary = {
  projectId: string;
  status: CollaborationStatus;
  approvalStatus: Exclude<CollaborationStatus, "Not Shared" | "Shared">;
  feedback: string;
  sharedAt: string;
  firstViewedAt: string | null;
  feedbackSubmittedAt: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
};

export type SharedProjectView = {
  projectName: string;
  brief: {
    sections: Array<{ title: string; content: string[] }>;
    text: string;
    generatedAt?: string;
  };
  collaborationStatus: Exclude<CollaborationStatus, "Not Shared">;
  approvalStatus: Exclude<CollaborationStatus, "Not Shared" | "Shared">;
  feedback: string;
  sharedAt: string;
  feedbackSubmittedAt: string | null;
  approvedAt: string | null;
};