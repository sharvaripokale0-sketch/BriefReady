import type { ProjectStatus } from "@/lib/types";
import type { CollaborationStatus } from "@/lib/sharing-types";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      projects: {
        Row: {
          id: string;
          user_id: string;
          project_name: string;
          original_request: string;
          analysis_data: Json;
          user_answers: Json;
          answers_saved: boolean;
          final_brief: Json | null;
          status: ProjectStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          project_name: string;
          original_request: string;
          analysis_data: Json;
          user_answers: Json;
          answers_saved: boolean;
          final_brief: Json | null;
          status: ProjectStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          project_name?: string;
          original_request?: string;
          analysis_data?: Json;
          user_answers?: Json;
          answers_saved?: boolean;
          final_brief?: Json | null;
          status?: ProjectStatus;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_shares: {
        Row: {
          id: string;
          project_id: string;
          owner_id: string;
          token_hash: string;
          status: CollaborationStatus;
          approval_status: "Awaiting Feedback" | "Changes Requested" | "Approved";
          feedback: string;
          shared_at: string;
          first_viewed_at: string | null;
          feedback_submitted_at: string | null;
          approved_at: string | null;
          revoked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          owner_id: string;
          token_hash: string;
          status?: CollaborationStatus;
          approval_status?: "Awaiting Feedback" | "Changes Requested" | "Approved";
          feedback?: string;
          shared_at?: string;
          first_viewed_at?: string | null;
          feedback_submitted_at?: string | null;
          approved_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          token_hash?: string;
          status?: CollaborationStatus;
          approval_status?: "Awaiting Feedback" | "Changes Requested" | "Approved";
          feedback?: string;
          shared_at?: string;
          first_viewed_at?: string | null;
          feedback_submitted_at?: string | null;
          approved_at?: string | null;
          revoked_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_shared_project: {
        Args: { p_token_hash: string };
        Returns: Json;
      };
      submit_shared_project_feedback: {
        Args: {
          p_token_hash: string;
          p_feedback: string;
          p_action: string;
        };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
