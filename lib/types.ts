
export type Category =
  | "deliverable"
  | "feature"
  | "content"
  | "design"
  | "audience"
  | "constraint"
  | "deadline"
  | "budget"
  | "responsibility"
  | "done";

export type Status =
  | "Confirmed"
  | "Unclear"
  | "Missing";

export type Item = {
  id: string;
  category: Category;
  status: Status;
  text: string;
  quote: string | null;
  sentence: number | null;
  origin:
    | "request"
    | "rule"
    | "user"
    | "client-answer";
  answer?: string;
  futureScopeAccepted?: boolean;
};

export type ReviewResponse = {
  sentences: string[];
  items: Item[];
  mode: "ai" | "rules-only";
  notice?: string;
};

export type BriefSection = {
  title:
    | "Project Title"
    | "Project Overview"
    | "Project Objectives"
    | "Target Audience"
    | "Functional Requirements"
    | "Design Requirements"
    | "Content and Deliverables"
    | "Budget and Timeline"
    | "Technical Requirements"
    | "Future Scope"
    | "Assumptions and Pending Client Confirmations";
  content: string[];
};

export type FinalProjectBrief = {
  sections: BriefSection[];
  text: string;
  generatedAt?: string;
};

export type ProjectStatus = "Draft" | "In Progress" | "Completed";

export type SavedProject = {
  id: string;
  name: string;
  originalRequest: string;
  review: ReviewResponse | null;
  answers: Record<string, string>;
  answersSaved: boolean;
  finalBrief: FinalProjectBrief | null;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
};
