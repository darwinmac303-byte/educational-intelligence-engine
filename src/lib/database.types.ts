export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      attempt_questions: {
        Row: {
          answer_unit: string | null;
          attempt_id: string;
          id: string;
          marking: NonNullable<Json>;
          position: number;
          question_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer_unit?: string | null;
          attempt_id: string;
          id?: string;
          marking: NonNullable<Json>;
          position: number;
          question_id: string;
        };
        Update: {
          answer_unit?: string | null;
          attempt_id?: string;
          id?: string;
          marking?: NonNullable<Json>;
          position?: number;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attempt_questions_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "exam_attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempt_questions_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      attempt_responses: {
        Row: {
          answered_at: string | null;
          attempt_question_id: string;
          client_seq: number;
          graded_at: string | null;
          is_correct: boolean | null;
          locked: boolean;
          normalized: Json | null;
          received_at: string;
          response: Json | null;
          score: number | null;
          status: Database["public"]["Enums"]["response_status"];
          time_spent_ms: number;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          attempt_question_id: string;
          client_seq?: number;
          graded_at?: string | null;
          is_correct?: boolean | null;
          locked?: boolean;
          normalized?: Json | null;
          received_at?: string;
          response?: Json | null;
          score?: number | null;
          status?: Database["public"]["Enums"]["response_status"];
          time_spent_ms?: number;
        };
        Update: {
          answered_at?: string | null;
          attempt_question_id?: string;
          client_seq?: number;
          graded_at?: string | null;
          is_correct?: boolean | null;
          locked?: boolean;
          normalized?: Json | null;
          received_at?: string;
          response?: Json | null;
          score?: number | null;
          status?: Database["public"]["Enums"]["response_status"];
          time_spent_ms?: number;
        };
        Relationships: [
          {
            foreignKeyName: "attempt_responses_attempt_question_id_fkey";
            columns: ["attempt_question_id"];
            isOneToOne: true;
            referencedRelation: "attempt_questions";
            referencedColumns: ["id"];
          },
        ];
      };
      attempt_results: {
        Row: {
          attempt_id: string;
          correct: number;
          incorrect: number;
          max_score: number;
          per_subject: NonNullable<Json>;
          score: number;
          scored_at: string;
          scoring_version: string;
          unanswered: number;
        };
        ComputedFields: never;
        Insert: {
          attempt_id: string;
          correct: number;
          incorrect: number;
          max_score: number;
          per_subject: NonNullable<Json>;
          score: number;
          scored_at?: string;
          scoring_version: string;
          unanswered: number;
        };
        Update: {
          attempt_id?: string;
          correct?: number;
          incorrect?: number;
          max_score?: number;
          per_subject?: NonNullable<Json>;
          score?: number;
          scored_at?: string;
          scoring_version?: string;
          unanswered?: number;
        };
        Relationships: [
          {
            foreignKeyName: "attempt_results_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: true;
            referencedRelation: "exam_attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          at: string;
          before: Json | null;
          entity: string;
          entity_id: string | null;
          id: number;
          request_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          entity: string;
          entity_id?: string | null;
          id?: never;
          request_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          entity?: string;
          entity_id?: string | null;
          id?: never;
          request_id?: string | null;
        };
        Relationships: [];
      };
      chapter_track_map: {
        Row: {
          chapter_id: string;
          created_at: string;
          id: string;
          is_deleted_from_syllabus: boolean;
          learning_objectives: NonNullable<Json>;
          sort_order: number;
          source_id: string | null;
          source_page: number | null;
          source_section: string | null;
          subject_id: string;
          unit_id: string;
          updated_at: string;
          version_id: string;
          weight: number | null;
        };
        ComputedFields: never;
        Insert: {
          chapter_id: string;
          created_at?: string;
          id?: string;
          is_deleted_from_syllabus?: boolean;
          learning_objectives?: NonNullable<Json>;
          sort_order?: number;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          subject_id: string;
          unit_id: string;
          updated_at?: string;
          version_id: string;
          weight?: number | null;
        };
        Update: {
          chapter_id?: string;
          created_at?: string;
          id?: string;
          is_deleted_from_syllabus?: boolean;
          learning_objectives?: NonNullable<Json>;
          sort_order?: number;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          subject_id?: string;
          unit_id?: string;
          updated_at?: string;
          version_id?: string;
          weight?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "chapter_track_map_chapter_id_subject_id_fkey";
            columns: ["chapter_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id", "subject_id"];
          },
          {
            foreignKeyName: "chapter_track_map_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chapter_track_map_unit_id_version_id_subject_id_fkey";
            columns: ["unit_id", "version_id", "subject_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_units";
            referencedColumns: ["id", "version_id", "subject_id"];
          },
          {
            foreignKeyName: "chapter_track_map_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      chapters: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          name: string;
          subject_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          subject_id: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          subject_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chapters_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      classes: {
        Row: {
          created_at: string;
          label: string;
          level: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          label: string;
          level: string;
          sort_order: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          label?: string;
          level?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      concept_edges: {
        Row: {
          author: string;
          from_concept: string;
          kind: string;
          knowledge_version: string;
          status: Database["public"]["Enums"]["knowledge_status"];
          to_concept: string;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          from_concept: string;
          kind: string;
          knowledge_version: string;
          status?: Database["public"]["Enums"]["knowledge_status"];
          to_concept: string;
        };
        Update: {
          author?: string;
          from_concept?: string;
          kind?: string;
          knowledge_version?: string;
          status?: Database["public"]["Enums"]["knowledge_status"];
          to_concept?: string;
        };
        Relationships: [];
      };
      education_boards: {
        Row: {
          code: string;
          country: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          country?: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          country?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      exam_attempts: {
        Row: {
          deadline_at: string | null;
          filters: NonNullable<Json>;
          id: string;
          mode: Database["public"]["Enums"]["attempt_mode"];
          started_at: string;
          status: Database["public"]["Enums"]["attempt_status"];
          submitted_at: string | null;
          title: string;
          track_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          deadline_at?: string | null;
          filters?: NonNullable<Json>;
          id?: string;
          mode: Database["public"]["Enums"]["attempt_mode"];
          started_at?: string;
          status?: Database["public"]["Enums"]["attempt_status"];
          submitted_at?: string | null;
          title: string;
          track_id: string;
          user_id: string;
        };
        Update: {
          deadline_at?: string | null;
          filters?: NonNullable<Json>;
          id?: string;
          mode?: Database["public"]["Enums"]["attempt_mode"];
          started_at?: string;
          status?: Database["public"]["Enums"]["attempt_status"];
          submitted_at?: string | null;
          title?: string;
          track_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exam_attempts_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      exam_configurations: {
        Row: {
          answer_rules: NonNullable<Json>;
          class_levels: string[];
          created_at: string;
          created_by: string | null;
          id: string;
          marking_scheme_codes: string[];
          notes: string | null;
          published_at: string | null;
          published_by: string | null;
          question_formats: Database["public"]["Enums"]["question_type"][];
          retired_at: string | null;
          state: Database["public"]["Enums"]["exam_configuration_state"];
          syllabus_version_id: string | null;
          track_id: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          answer_rules?: NonNullable<Json>;
          class_levels?: string[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          marking_scheme_codes?: string[];
          notes?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          question_formats?: Database["public"]["Enums"]["question_type"][];
          retired_at?: string | null;
          state?: Database["public"]["Enums"]["exam_configuration_state"];
          syllabus_version_id?: string | null;
          track_id: string;
          updated_at?: string;
          version: number;
        };
        Update: {
          answer_rules?: NonNullable<Json>;
          class_levels?: string[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          marking_scheme_codes?: string[];
          notes?: string | null;
          published_at?: string | null;
          published_by?: string | null;
          question_formats?: Database["public"]["Enums"]["question_type"][];
          retired_at?: string | null;
          state?: Database["public"]["Enums"]["exam_configuration_state"];
          syllabus_version_id?: string | null;
          track_id?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "exam_configurations_syllabus_version_id_fkey";
            columns: ["syllabus_version_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exam_configurations_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      exam_tracks: {
        Row: {
          board_id: string;
          code: string;
          created_at: string;
          current_configuration_id: string | null;
          id: string;
          name: string;
          sort_order: number;
          status: Database["public"]["Enums"]["exam_track_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          code: string;
          created_at?: string;
          current_configuration_id?: string | null;
          id?: string;
          name: string;
          sort_order?: number;
          status?: Database["public"]["Enums"]["exam_track_status"];
          updated_at?: string;
        };
        Update: {
          board_id?: string;
          code?: string;
          created_at?: string;
          current_configuration_id?: string | null;
          id?: string;
          name?: string;
          sort_order?: number;
          status?: Database["public"]["Enums"]["exam_track_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exam_tracks_board_id_fkey";
            columns: ["board_id"];
            isOneToOne: false;
            referencedRelation: "education_boards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exam_tracks_current_configuration_fk";
            columns: ["current_configuration_id", "id"];
            isOneToOne: false;
            referencedRelation: "exam_configurations";
            referencedColumns: ["id", "track_id"];
          },
        ];
      };
      explanations: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          method_label: string | null;
          question_id: string;
          reference_solution: Json | null;
          updated_at: string;
          workflow_state: Database["public"]["Enums"]["workflow_state"];
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          method_label?: string | null;
          question_id: string;
          reference_solution?: Json | null;
          updated_at?: string;
          workflow_state?: Database["public"]["Enums"]["workflow_state"];
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          method_label?: string | null;
          question_id?: string;
          reference_solution?: Json | null;
          updated_at?: string;
          workflow_state?: Database["public"]["Enums"]["workflow_state"];
        };
        Relationships: [
          {
            foreignKeyName: "explanations_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_flags: {
        Row: {
          created_at: string;
          description: string | null;
          enabled: boolean;
          key: string;
          rules: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          key: string;
          rules?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          key?: string;
          rules?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      knowledge_entries: {
        Row: {
          author: string;
          created_at: string;
          effective_uses: Database["public"]["Enums"]["content_use"][];
          id: string;
          knowledge_version: string;
          origin: string;
          payload: NonNullable<Json>;
          permitted_uses: Database["public"]["Enums"]["content_use"][];
          reviews: NonNullable<Json>;
          source_code: string;
          status: Database["public"]["Enums"]["knowledge_status"];
          store: Database["public"]["Enums"]["knowledge_store"];
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          created_at?: string;
          effective_uses?: Database["public"]["Enums"]["content_use"][];
          id: string;
          knowledge_version: string;
          origin: string;
          payload: NonNullable<Json>;
          permitted_uses?: Database["public"]["Enums"]["content_use"][];
          reviews?: NonNullable<Json>;
          source_code: string;
          status?: Database["public"]["Enums"]["knowledge_status"];
          store: Database["public"]["Enums"]["knowledge_store"];
          updated_at?: string;
          version: number;
        };
        Update: {
          author?: string;
          created_at?: string;
          effective_uses?: Database["public"]["Enums"]["content_use"][];
          id?: string;
          knowledge_version?: string;
          origin?: string;
          payload?: NonNullable<Json>;
          permitted_uses?: Database["public"]["Enums"]["content_use"][];
          reviews?: NonNullable<Json>;
          source_code?: string;
          status?: Database["public"]["Enums"]["knowledge_status"];
          store?: Database["public"]["Enums"]["knowledge_store"];
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      knowledge_track_map: {
        Row: {
          chapter_id: string;
          entry_id: string;
          track_id: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id: string;
          entry_id: string;
          track_id: string;
        };
        Update: {
          chapter_id?: string;
          entry_id?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_track_map_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "knowledge_track_map_entry_id_fkey";
            columns: ["entry_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "knowledge_track_map_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      licences: {
        Row: {
          ai_decision_ref: string | null;
          attribution: string | null;
          basis: Database["public"]["Enums"]["licence_basis"];
          code: string;
          conditions: string[];
          created_at: string;
          decided_by: string | null;
          decided_on: string | null;
          evidence_path: string | null;
          evidence_sha256: string | null;
          expires_on: string | null;
          id: string;
          licence_name: string;
          licence_url: string | null;
          licensor: string;
          notes: string | null;
          permitted_uses: Database["public"]["Enums"]["content_use"][];
          source_id: string;
          starts_on: string | null;
          status: Database["public"]["Enums"]["licence_status"];
          territory: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ai_decision_ref?: string | null;
          attribution?: string | null;
          basis: Database["public"]["Enums"]["licence_basis"];
          code: string;
          conditions?: string[];
          created_at?: string;
          decided_by?: string | null;
          decided_on?: string | null;
          evidence_path?: string | null;
          evidence_sha256?: string | null;
          expires_on?: string | null;
          id?: string;
          licence_name: string;
          licence_url?: string | null;
          licensor: string;
          notes?: string | null;
          permitted_uses?: Database["public"]["Enums"]["content_use"][];
          source_id: string;
          starts_on?: string | null;
          status?: Database["public"]["Enums"]["licence_status"];
          territory?: string;
          updated_at?: string;
        };
        Update: {
          ai_decision_ref?: string | null;
          attribution?: string | null;
          basis?: Database["public"]["Enums"]["licence_basis"];
          code?: string;
          conditions?: string[];
          created_at?: string;
          decided_by?: string | null;
          decided_on?: string | null;
          evidence_path?: string | null;
          evidence_sha256?: string | null;
          expires_on?: string | null;
          id?: string;
          licence_name?: string;
          licence_url?: string | null;
          licensor?: string;
          notes?: string | null;
          permitted_uses?: Database["public"]["Enums"]["content_use"][];
          source_id?: string;
          starts_on?: string | null;
          status?: Database["public"]["Enums"]["licence_status"];
          territory?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "licences_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
        ];
      };
      marking_schemes: {
        Row: {
          applies_to: Database["public"]["Enums"]["question_type"][];
          code: string;
          correct: number;
          created_at: string;
          description: string;
          id: string;
          incorrect: number;
          is_official: boolean;
          source_id: string | null;
          source_page: number | null;
          source_section: string | null;
          track_id: string | null;
          unanswered: number;
        };
        ComputedFields: never;
        Insert: {
          applies_to: Database["public"]["Enums"]["question_type"][];
          code: string;
          correct: number;
          created_at?: string;
          description: string;
          id?: string;
          incorrect: number;
          is_official: boolean;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          track_id?: string | null;
          unanswered?: number;
        };
        Update: {
          applies_to?: Database["public"]["Enums"]["question_type"][];
          code?: string;
          correct?: number;
          created_at?: string;
          description?: string;
          id?: string;
          incorrect?: number;
          is_official?: boolean;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          track_id?: string | null;
          unanswered?: number;
        };
        Relationships: [
          {
            foreignKeyName: "marking_schemes_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "marking_schemes_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      material_extraction_runs: {
        Row: {
          created_at: string;
          error: string | null;
          exact_duplicate_count: number;
          extractor: NonNullable<Json>;
          id: string;
          needs_ocr_pages: number[];
          page_count: number;
          run_by: string | null;
          run_number: number;
          segment_count: number;
          status: Database["public"]["Enums"]["extraction_status"];
          upload_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          error?: string | null;
          exact_duplicate_count?: number;
          extractor: NonNullable<Json>;
          id?: string;
          needs_ocr_pages?: number[];
          page_count: number;
          run_by?: string | null;
          run_number: number;
          segment_count?: number;
          status: Database["public"]["Enums"]["extraction_status"];
          upload_id: string;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          exact_duplicate_count?: number;
          extractor?: NonNullable<Json>;
          id?: string;
          needs_ocr_pages?: number[];
          page_count?: number;
          run_by?: string | null;
          run_number?: number;
          segment_count?: number;
          status?: Database["public"]["Enums"]["extraction_status"];
          upload_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_extraction_runs_upload_id_fkey";
            columns: ["upload_id"];
            isOneToOne: false;
            referencedRelation: "material_uploads";
            referencedColumns: ["id"];
          },
        ];
      };
      material_upload_classifications: {
        Row: {
          class_levels: string[];
          classified_by: string | null;
          created_at: string;
          curriculum_kind: Database["public"]["Enums"]["curriculum_kind"];
          id: string;
          material_type: Database["public"]["Enums"]["material_type"];
          notes: string | null;
          provenance: Database["public"]["Enums"]["provenance_class"];
          subject_codes: string[];
          track_codes: string[];
          upload_id: string;
          verification_evidence: string | null;
          verified_against: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          class_levels?: string[];
          classified_by?: string | null;
          created_at?: string;
          curriculum_kind: Database["public"]["Enums"]["curriculum_kind"];
          id?: string;
          material_type: Database["public"]["Enums"]["material_type"];
          notes?: string | null;
          provenance: Database["public"]["Enums"]["provenance_class"];
          subject_codes?: string[];
          track_codes?: string[];
          upload_id: string;
          verification_evidence?: string | null;
          verified_against?: string | null;
          version: number;
        };
        Update: {
          class_levels?: string[];
          classified_by?: string | null;
          created_at?: string;
          curriculum_kind?: Database["public"]["Enums"]["curriculum_kind"];
          id?: string;
          material_type?: Database["public"]["Enums"]["material_type"];
          notes?: string | null;
          provenance?: Database["public"]["Enums"]["provenance_class"];
          subject_codes?: string[];
          track_codes?: string[];
          upload_id?: string;
          verification_evidence?: string | null;
          verified_against?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "material_upload_classifications_upload_id_fkey";
            columns: ["upload_id"];
            isOneToOne: false;
            referencedRelation: "material_uploads";
            referencedColumns: ["id"];
          },
        ];
      };
      material_upload_reviews: {
        Row: {
          created_at: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id: string;
          notes: string;
          reviewer: string | null;
          upload_id: string;
          version_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id?: string;
          notes: string;
          reviewer?: string | null;
          upload_id: string;
          version_hash: string;
        };
        Update: {
          created_at?: string;
          decision?: Database["public"]["Enums"]["review_decision"];
          id?: string;
          notes?: string;
          reviewer?: string | null;
          upload_id?: string;
          version_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_upload_reviews_upload_id_fkey";
            columns: ["upload_id"];
            isOneToOne: false;
            referencedRelation: "material_uploads";
            referencedColumns: ["id"];
          },
        ];
      };
      material_uploads: {
        Row: {
          claimed_licence: string | null;
          claimed_source: string;
          created_at: string;
          document_id: string | null;
          id: string;
          intake_status: Database["public"]["Enums"]["intake_status"];
          mime_type: string;
          original_filename: string;
          publication_date: string | null;
          rights_recorded_at: string | null;
          rights_recorded_by: string | null;
          sha256: string;
          size_bytes: number;
          source_id: string | null;
          status_reason: string | null;
          storage_path: string;
          supersedes_id: string | null;
          updated_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          claimed_licence?: string | null;
          claimed_source: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          intake_status?: Database["public"]["Enums"]["intake_status"];
          mime_type: string;
          original_filename: string;
          publication_date?: string | null;
          rights_recorded_at?: string | null;
          rights_recorded_by?: string | null;
          sha256: string;
          size_bytes: number;
          source_id?: string | null;
          status_reason?: string | null;
          storage_path: string;
          supersedes_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          claimed_licence?: string | null;
          claimed_source?: string;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          intake_status?: Database["public"]["Enums"]["intake_status"];
          mime_type?: string;
          original_filename?: string;
          publication_date?: string | null;
          rights_recorded_at?: string | null;
          rights_recorded_by?: string | null;
          sha256?: string;
          size_bytes?: number;
          source_id?: string | null;
          status_reason?: string | null;
          storage_path?: string;
          supersedes_id?: string | null;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "material_uploads_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: true;
            referencedRelation: "source_documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_uploads_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "material_uploads_supersedes_id_fkey";
            columns: ["supersedes_id"];
            isOneToOne: false;
            referencedRelation: "material_uploads";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"];
          class_level: string | null;
          created_at: string;
          date_of_birth: string | null;
          display_name: string | null;
          id: string;
          is_synthetic: boolean;
          onboarding_completed_at: string | null;
          preferred_language: string;
          status_changed_at: string | null;
          status_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"];
          class_level?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          display_name?: string | null;
          id: string;
          is_synthetic?: boolean;
          onboarding_completed_at?: string | null;
          preferred_language?: string;
          status_changed_at?: string | null;
          status_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"];
          class_level?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          display_name?: string | null;
          id?: string;
          is_synthetic?: boolean;
          onboarding_completed_at?: string | null;
          preferred_language?: string;
          status_changed_at?: string | null;
          status_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_class_level_fkey";
            columns: ["class_level"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: ["level"];
          },
        ];
      };
      question_answers: {
        Row: {
          key: NonNullable<Json>;
          question_id: string;
          updated_at: string;
          verification: Database["public"]["Enums"]["verification_status"];
          verification_detail: string | null;
          verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          key: NonNullable<Json>;
          question_id: string;
          updated_at?: string;
          verification?: Database["public"]["Enums"]["verification_status"];
          verification_detail?: string | null;
          verified_at?: string | null;
        };
        Update: {
          key?: NonNullable<Json>;
          question_id?: string;
          updated_at?: string;
          verification?: Database["public"]["Enums"]["verification_status"];
          verification_detail?: string | null;
          verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "question_answers_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: true;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      question_concepts: {
        Row: {
          assigned_by: Database["public"]["Enums"]["classification_source"];
          concept_id: string;
          confirmed_by: string | null;
          created_at: string;
          question_id: string;
          role: string;
          score: number | null;
          status: Database["public"]["Enums"]["mapping_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_by: Database["public"]["Enums"]["classification_source"];
          concept_id: string;
          confirmed_by?: string | null;
          created_at?: string;
          question_id: string;
          role: string;
          score?: number | null;
          status?: Database["public"]["Enums"]["mapping_status"];
          updated_at?: string;
        };
        Update: {
          assigned_by?: Database["public"]["Enums"]["classification_source"];
          concept_id?: string;
          confirmed_by?: string | null;
          created_at?: string;
          question_id?: string;
          role?: string;
          score?: number | null;
          status?: Database["public"]["Enums"]["mapping_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_concepts_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      question_options: {
        Row: {
          body: string;
          id: string;
          label: string;
          question_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          id?: string;
          label: string;
          question_id: string;
          sort_order?: number;
        };
        Update: {
          body?: string;
          id?: string;
          label?: string;
          question_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "question_options_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      question_reviews: {
        Row: {
          created_at: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id: string;
          notes: string | null;
          question_id: string;
          reviewer: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decision: Database["public"]["Enums"]["review_decision"];
          id?: string;
          notes?: string | null;
          question_id: string;
          reviewer?: string;
        };
        Update: {
          created_at?: string;
          decision?: Database["public"]["Enums"]["review_decision"];
          id?: string;
          notes?: string | null;
          question_id?: string;
          reviewer?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_reviews_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      question_topics: {
        Row: {
          classified_by: Database["public"]["Enums"]["classification_source"];
          is_primary: boolean;
          question_id: string;
          score: number | null;
          topic_id: string;
        };
        ComputedFields: never;
        Insert: {
          classified_by: Database["public"]["Enums"]["classification_source"];
          is_primary?: boolean;
          question_id: string;
          score?: number | null;
          topic_id: string;
        };
        Update: {
          classified_by?: Database["public"]["Enums"]["classification_source"];
          is_primary?: boolean;
          question_id?: string;
          score?: number | null;
          topic_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_topics_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_topics_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      question_track_map: {
        Row: {
          difficulty: number;
          difficulty_source: Database["public"]["Enums"]["difficulty_source"];
          question_id: string;
          track_id: string;
        };
        ComputedFields: never;
        Insert: {
          difficulty: number;
          difficulty_source: Database["public"]["Enums"]["difficulty_source"];
          question_id: string;
          track_id: string;
        };
        Update: {
          difficulty?: number;
          difficulty_source?: Database["public"]["Enums"]["difficulty_source"];
          question_id?: string;
          track_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "question_track_map_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "question_track_map_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      questions: {
        Row: {
          code: string;
          content_hash: string;
          created_at: string;
          created_by: string | null;
          derived_from_segment_id: string | null;
          generation_record: Json | null;
          id: string;
          official_exam_ref: Json | null;
          origin: Database["public"]["Enums"]["content_origin"];
          rights_status: Database["public"]["Enums"]["rights_status"];
          source_id: string | null;
          stem: string;
          type: Database["public"]["Enums"]["question_type"];
          updated_at: string;
          version: number;
          workflow_state: Database["public"]["Enums"]["workflow_state"];
        };
        ComputedFields: never;
        Insert: {
          code: string;
          content_hash: string;
          created_at?: string;
          created_by?: string | null;
          derived_from_segment_id?: string | null;
          generation_record?: Json | null;
          id?: string;
          official_exam_ref?: Json | null;
          origin: Database["public"]["Enums"]["content_origin"];
          rights_status?: Database["public"]["Enums"]["rights_status"];
          source_id?: string | null;
          stem: string;
          type: Database["public"]["Enums"]["question_type"];
          updated_at?: string;
          version?: number;
          workflow_state?: Database["public"]["Enums"]["workflow_state"];
        };
        Update: {
          code?: string;
          content_hash?: string;
          created_at?: string;
          created_by?: string | null;
          derived_from_segment_id?: string | null;
          generation_record?: Json | null;
          id?: string;
          official_exam_ref?: Json | null;
          origin?: Database["public"]["Enums"]["content_origin"];
          rights_status?: Database["public"]["Enums"]["rights_status"];
          source_id?: string | null;
          stem?: string;
          type?: Database["public"]["Enums"]["question_type"];
          updated_at?: string;
          version?: number;
          workflow_state?: Database["public"]["Enums"]["workflow_state"];
        };
        Relationships: [
          {
            foreignKeyName: "questions_derived_from_segment_id_fkey";
            columns: ["derived_from_segment_id"];
            isOneToOne: false;
            referencedRelation: "source_segments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "questions_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
        ];
      };
      source_documents: {
        Row: {
          created_at: string;
          created_by: string | null;
          extraction_status: Database["public"]["Enums"]["extraction_status"];
          extractor: NonNullable<Json>;
          id: string;
          mime_type: string;
          pages: number | null;
          sha256: string;
          size_bytes: number;
          source_id: string;
          storage_path: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          extraction_status?: Database["public"]["Enums"]["extraction_status"];
          extractor?: NonNullable<Json>;
          id?: string;
          mime_type: string;
          pages?: number | null;
          sha256: string;
          size_bytes: number;
          source_id: string;
          storage_path: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          extraction_status?: Database["public"]["Enums"]["extraction_status"];
          extractor?: NonNullable<Json>;
          id?: string;
          mime_type?: string;
          pages?: number | null;
          sha256?: string;
          size_bytes?: number;
          source_id?: string;
          storage_path?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "source_documents_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
        ];
      };
      source_segments: {
        Row: {
          chapter_id: string | null;
          chapter_label: string | null;
          content: string;
          content_hash: string;
          created_at: string;
          document_id: string;
          id: string;
          kind: Database["public"]["Enums"]["segment_kind"];
          mapping: Database["public"]["Enums"]["mapping_status"];
          metadata: NonNullable<Json>;
          ordinal: number;
          page_end: number | null;
          page_start: number | null;
        };
        ComputedFields: never;
        Insert: {
          chapter_id?: string | null;
          chapter_label?: string | null;
          content: string;
          content_hash: string;
          created_at?: string;
          document_id: string;
          id?: string;
          kind: Database["public"]["Enums"]["segment_kind"];
          mapping?: Database["public"]["Enums"]["mapping_status"];
          metadata?: NonNullable<Json>;
          ordinal: number;
          page_end?: number | null;
          page_start?: number | null;
        };
        Update: {
          chapter_id?: string | null;
          chapter_label?: string | null;
          content?: string;
          content_hash?: string;
          created_at?: string;
          document_id?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["segment_kind"];
          mapping?: Database["public"]["Enums"]["mapping_status"];
          metadata?: NonNullable<Json>;
          ordinal?: number;
          page_end?: number | null;
          page_start?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "source_segments_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "source_segments_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "source_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      sources: {
        Row: {
          authors: string[];
          code: string;
          created_at: string;
          edition: string | null;
          exam_cycle: string | null;
          id: string;
          isbn: string | null;
          kind: Database["public"]["Enums"]["source_kind"];
          language: string;
          material: Database["public"]["Enums"]["material_type"] | null;
          notes: string | null;
          pages: number | null;
          publication_year: number | null;
          publisher: string;
          retrieved_on: string | null;
          sha256: string | null;
          size_bytes: number | null;
          subject_codes: string[];
          tier: Database["public"]["Enums"]["content_tier"];
          title: string;
          track_codes: string[];
          updated_at: string;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          authors?: string[];
          code: string;
          created_at?: string;
          edition?: string | null;
          exam_cycle?: string | null;
          id?: string;
          isbn?: string | null;
          kind: Database["public"]["Enums"]["source_kind"];
          language?: string;
          material?: Database["public"]["Enums"]["material_type"] | null;
          notes?: string | null;
          pages?: number | null;
          publication_year?: number | null;
          publisher: string;
          retrieved_on?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          subject_codes?: string[];
          tier: Database["public"]["Enums"]["content_tier"];
          title: string;
          track_codes?: string[];
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          authors?: string[];
          code?: string;
          created_at?: string;
          edition?: string | null;
          exam_cycle?: string | null;
          id?: string;
          isbn?: string | null;
          kind?: Database["public"]["Enums"]["source_kind"];
          language?: string;
          material?: Database["public"]["Enums"]["material_type"] | null;
          notes?: string | null;
          pages?: number | null;
          publication_year?: number | null;
          publisher?: string;
          retrieved_on?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          subject_codes?: string[];
          tier?: Database["public"]["Enums"]["content_tier"];
          title?: string;
          track_codes?: string[];
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [];
      };
      student_track_enrollments: {
        Row: {
          created_at: string;
          id: string;
          is_primary: boolean;
          target_year: number | null;
          track_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          target_year?: number | null;
          track_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          target_year?: number | null;
          track_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "student_track_enrollments_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      subjects: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      syllabus_units: {
        Row: {
          class_level: string | null;
          code: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          source_id: string | null;
          source_page: number | null;
          source_section: string | null;
          subject_id: string;
          updated_at: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          class_level?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          subject_id: string;
          updated_at?: string;
          version_id: string;
        };
        Update: {
          class_level?: string | null;
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          source_id?: string | null;
          source_page?: number | null;
          source_section?: string | null;
          subject_id?: string;
          updated_at?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "syllabus_units_class_level_fkey";
            columns: ["class_level"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: ["level"];
          },
          {
            foreignKeyName: "syllabus_units_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "syllabus_units_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "syllabus_units_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      syllabus_version_sources: {
        Row: {
          source_id: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          source_id: string;
          version_id: string;
        };
        Update: {
          source_id?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "syllabus_version_sources_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "syllabus_version_sources_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      syllabus_versions: {
        Row: {
          code: string;
          confirmed_by: string | null;
          confirmed_on: string | null;
          created_at: string;
          description: string | null;
          exam_cycle: string;
          id: string;
          is_current: boolean;
          known_gaps: string[];
          notes: string[];
          status: Database["public"]["Enums"]["syllabus_status"];
          track_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          confirmed_by?: string | null;
          confirmed_on?: string | null;
          created_at?: string;
          description?: string | null;
          exam_cycle: string;
          id?: string;
          is_current?: boolean;
          known_gaps?: string[];
          notes?: string[];
          status?: Database["public"]["Enums"]["syllabus_status"];
          track_id: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          confirmed_by?: string | null;
          confirmed_on?: string | null;
          created_at?: string;
          description?: string | null;
          exam_cycle?: string;
          id?: string;
          is_current?: boolean;
          known_gaps?: string[];
          notes?: string[];
          status?: Database["public"]["Enums"]["syllabus_status"];
          track_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "syllabus_versions_track_id_fkey";
            columns: ["track_id"];
            isOneToOne: false;
            referencedRelation: "exam_tracks";
            referencedColumns: ["id"];
          },
        ];
      };
      topic_track_map: {
        Row: {
          chapter_id: string;
          chapter_map_id: string;
          created_at: string;
          id: string;
          is_deleted_from_syllabus: boolean;
          sort_order: number;
          topic_id: string;
          updated_at: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id: string;
          chapter_map_id: string;
          created_at?: string;
          id?: string;
          is_deleted_from_syllabus?: boolean;
          sort_order?: number;
          topic_id: string;
          updated_at?: string;
          version_id: string;
        };
        Update: {
          chapter_id?: string;
          chapter_map_id?: string;
          created_at?: string;
          id?: string;
          is_deleted_from_syllabus?: boolean;
          sort_order?: number;
          topic_id?: string;
          updated_at?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "topic_track_map_chapter_map_chapter_fkey";
            columns: ["chapter_map_id", "chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapter_track_map";
            referencedColumns: ["id", "chapter_id"];
          },
          {
            foreignKeyName: "topic_track_map_chapter_map_fkey";
            columns: ["chapter_map_id", "version_id"];
            isOneToOne: false;
            referencedRelation: "chapter_track_map";
            referencedColumns: ["id", "version_id"];
          },
          {
            foreignKeyName: "topic_track_map_topic_id_chapter_id_fkey";
            columns: ["topic_id", "chapter_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id", "chapter_id"];
          },
          {
            foreignKeyName: "topic_track_map_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "syllabus_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      topics: {
        Row: {
          chapter_id: string;
          code: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          chapter_id: string;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          chapter_id?: string;
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "topics_chapter_id_fkey";
            columns: ["chapter_id"];
            isOneToOne: false;
            referencedRelation: "chapters";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          granted_at: string;
          granted_by: string | null;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          subject_ids: string[];
          track_ids: string[];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          subject_ids?: string[];
          track_ids?: string[];
          user_id: string;
        };
        Update: {
          granted_at?: string;
          granted_by?: string | null;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          subject_ids?: string[];
          track_ids?: string[];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_audit_log: {
        Args: { p_before_id?: number; p_entity?: string; p_limit?: number };
        Returns: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          at: string;
          before: Json | null;
          entity: string;
          entity_id: string | null;
          id: number;
          request_id: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "audit_log";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      admin_confirm_syllabus_version: {
        Args: { p_typed_code: string; p_version: string };
        Returns: string;
      };
      admin_content_inventory: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_curriculum: { Args: { p_track: string; p_version?: string }; Returns: Json };
      admin_exam_configurations: { Args: { p_track: string }; Returns: Json };
      admin_exam_tracks: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_find_account: { Args: { p_email: string }; Returns: Json };
      admin_grant_role: {
        Args: { p_role: Database["public"]["Enums"]["app_role"]; p_user: string };
        Returns: Json;
      };
      admin_intake_sources: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_knowledge_coverage: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_material_segments: {
        Args: { p_after?: number; p_limit?: number; p_upload: string };
        Returns: Json;
      };
      admin_material_upload: { Args: { p_upload: string }; Returns: Json };
      admin_material_uploads: { Args: { p_before?: string; p_limit?: number }; Returns: Json };
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_question: { Args: { p_question: string }; Returns: Json };
      admin_questions: {
        Args: {
          p_before?: string;
          p_before_id?: string;
          p_limit?: number;
          p_origin?: Database["public"]["Enums"]["content_origin"];
          p_search?: string;
          p_state?: Database["public"]["Enums"]["workflow_state"];
          p_track?: string;
        };
        Returns: Json;
      };
      admin_revoke_role: {
        Args: { p_role: Database["public"]["Enums"]["app_role"]; p_user: string };
        Returns: Json;
      };
      admin_set_feature_flag: { Args: { p_enabled: boolean; p_key: string }; Returns: boolean };
      admin_set_student_status: {
        Args: {
          p_reason?: string;
          p_status: Database["public"]["Enums"]["account_status"];
          p_user: string;
        };
        Returns: Database["public"]["Enums"]["account_status"];
      };
      admin_staff: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_student: { Args: { p_user: string }; Returns: Json };
      admin_students: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_status?: Database["public"]["Enums"]["account_status"];
          p_synthetic?: boolean;
        };
        Returns: Json;
      };
      adopt_exam_configuration: { Args: { p_id: string }; Returns: undefined };
      attempt_review: {
        Args: { p_attempt: string };
        Returns: {
          attempt_question_id: string;
          explanation: string;
          key: Json;
        }[];
      };
      classify_material_upload: {
        Args: {
          p_class_levels: string[];
          p_curriculum_kind: Database["public"]["Enums"]["curriculum_kind"];
          p_material_type: Database["public"]["Enums"]["material_type"];
          p_notes: string;
          p_provenance: Database["public"]["Enums"]["provenance_class"];
          p_subject_codes: string[];
          p_track_codes: string[];
          p_upload: string;
          p_verification_evidence: string;
          p_verified_against: string;
        };
        Returns: number;
      };
      close_material_upload: {
        Args: {
          p_reason: string;
          p_status: Database["public"]["Enums"]["intake_status"];
          p_upload: string;
        };
        Returns: undefined;
      };
      create_exam_configuration_draft: {
        Args: { p_from?: string; p_track: string };
        Returns: string;
      };
      discard_exam_configuration_draft: { Args: { p_id: string }; Returns: undefined };
      ingest_question: { Args: { payload: Json }; Returns: string };
      material_upload_by_sha: { Args: { p_sha256: string }; Returns: string };
      my_access: {
        Args: Record<PropertyKey, never>;
        Returns: {
          permissions: string[];
          roles: Database["public"]["Enums"]["app_role"][];
        }[];
      };
      my_account_status: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["account_status"];
      };
      my_attempt_windows: {
        Args: { p_track: string };
        Returns: {
          attempt_id: string;
          ended_at: string;
          mode: Database["public"]["Enums"]["attempt_mode"];
          started_at: string;
        }[];
      };
      my_response_events: {
        Args: { p_track: string };
        Returns: {
          answered_at: string;
          attempt_id: string;
          chapter_code: string;
          chapter_name: string;
          difficulty: number;
          is_correct: boolean;
          mode: Database["public"]["Enums"]["attempt_mode"];
          question_id: string;
          subject_code: string;
        }[];
      };
      publish_exam_configuration: { Args: { p_id: string }; Returns: undefined };
      record_material_extraction: {
        Args: {
          p_error?: string;
          p_extractor: Json;
          p_needs_ocr_pages: number[];
          p_page_count: number;
          p_segments: Json;
          p_status: Database["public"]["Enums"]["extraction_status"];
          p_upload: string;
        };
        Returns: Json;
      };
      record_material_rights: { Args: { p_source: string; p_upload: string }; Returns: undefined };
      register_material_upload: {
        Args: {
          p_claimed_licence?: string;
          p_claimed_source: string;
          p_mime_type: string;
          p_original_filename: string;
          p_provenance: Database["public"]["Enums"]["provenance_class"];
          p_publication_date?: string;
          p_sha256: string;
          p_size_bytes: number;
          p_storage_path: string;
          p_supersedes?: string;
        };
        Returns: string;
      };
      retire_exam_configuration: { Args: { p_id: string }; Returns: undefined };
      retire_questions_without_rights: { Args: { on_date?: string }; Returns: number };
      review_material_upload: {
        Args: {
          p_decision: Database["public"]["Enums"]["review_decision"];
          p_notes: string;
          p_upload: string;
          p_version_hash: string;
        };
        Returns: Json;
      };
      save_response: {
        Args: {
          p_answered_at?: string;
          p_attempt_question: string;
          p_client_seq?: number;
          p_normalized: Json;
          p_response: Json;
          p_status?: Database["public"]["Enums"]["response_status"];
          p_time_spent_ms?: number;
        };
        Returns: Json;
      };
      segments_for_use: {
        Args: {
          max_rows?: number;
          u: Database["public"]["Enums"]["content_use"];
          via_external_ai?: boolean;
        };
        Returns: {
          attribution: string;
          chapter_id: string;
          content: string;
          content_hash: string;
          kind: Database["public"]["Enums"]["segment_kind"];
          page_start: number;
          segment_id: string;
          source_code: string;
          tier: Database["public"]["Enums"]["content_tier"];
        }[];
      };
      set_exam_track_status: {
        Args: {
          p_reason: string;
          p_status: Database["public"]["Enums"]["exam_track_status"];
          p_track: string;
        };
        Returns: undefined;
      };
      source_permits: {
        Args: { on_date?: string; sid: string; u: Database["public"]["Enums"]["content_use"] };
        Returns: boolean;
      };
      start_attempt: {
        Args: {
          p_chapter?: string;
          p_count?: number;
          p_duration_minutes?: number;
          p_mode: Database["public"]["Enums"]["attempt_mode"];
          p_subject?: string;
          p_track: string;
        };
        Returns: string;
      };
      submit_attempt: { Args: { p_attempt: string }; Returns: Json };
      tier_allows: {
        Args: {
          t: Database["public"]["Enums"]["content_tier"];
          u: Database["public"]["Enums"]["content_use"];
        };
        Returns: boolean;
      };
      update_exam_configuration_draft: {
        Args: {
          p_answer_rules: Json;
          p_class_levels: string[];
          p_id: string;
          p_marking_scheme_codes: string[];
          p_notes: string;
          p_question_formats: Database["public"]["Enums"]["question_type"][];
          p_syllabus_version: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      account_status: "active" | "suspended";
      app_role:
        | "student"
        | "contributor"
        | "reviewer"
        | "senior_reviewer"
        | "rights_manager"
        | "content_admin"
        | "super_admin"
        | "support"
        | "analyst";
      attempt_mode: "practice" | "exam";
      attempt_status: "in_progress" | "submitted" | "expired";
      classification_source: "author" | "engine" | "reviewer";
      content_origin:
        "official_exam" | "licensed" | "owner_authored" | "ai_generated" | "synthetic_fixture";
      content_tier:
        "open" | "official_public" | "licensed" | "restricted" | "internal" | "synthetic";
      content_use:
        | "store"
        | "display"
        | "derive_questions"
        | "ai_retrieval"
        | "ai_training"
        | "model_evaluation"
        | "external_share"
        | "third_party_ai_processing";
      curriculum_kind:
        | "cbse_requirement"
        | "ncert_material"
        | "iit_foundation"
        | "exam_document"
        | "coaching_material"
        | "other";
      difficulty_source: "heuristic" | "authored" | "calibrated";
      exam_configuration_state: "draft" | "published" | "retired";
      exam_track_status: "planned" | "internal" | "beta" | "active" | "retired";
      extraction_status: "pending" | "extracted" | "needs_ocr" | "failed";
      intake_status:
        | "uploaded"
        | "awaiting_rights"
        | "rights_recorded"
        | "extracted"
        | "in_review"
        | "reviewed"
        | "rejected"
        | "withdrawn";
      knowledge_status:
        "draft" | "agent_prechecked" | "reviewed" | "adjudicated" | "approved" | "retired";
      knowledge_store:
        | "sub_concept"
        | "formula"
        | "constant"
        | "element"
        | "fact_card"
        | "misconception"
        | "solution";
      licence_basis:
        | "open_licence"
        | "official_terms"
        | "publisher_agreement"
        | "contributor_agreement"
        | "owner_authored"
        | "public_domain"
        | "synthetic";
      licence_status: "draft" | "active" | "expired" | "withdrawn" | "refused";
      mapping_status: "unmapped" | "suggested" | "confirmed" | "rejected";
      material_type:
        | "textbook"
        | "module"
        | "question_bank"
        | "solutions"
        | "notes"
        | "previous_paper"
        | "sample_paper"
        | "marking_scheme"
        | "syllabus"
        | "bulletin"
        | "other";
      provenance_class:
        "official" | "third_party_verified" | "third_party_unverified" | "owner_supplied_pending";
      question_type:
        "mcq_single" | "mcq_multi" | "numerical" | "integer" | "assertion_reason" | "subjective";
      response_status: "visited" | "answered" | "marked" | "answered_marked";
      review_decision: "approve" | "request_changes" | "reject";
      rights_status: "pending" | "cleared" | "expired" | "withdrawn";
      segment_kind:
        | "chapter_heading"
        | "section_heading"
        | "text"
        | "question"
        | "solution"
        | "answer_key"
        | "formula";
      source_kind:
        | "official_syllabus"
        | "official_bulletin"
        | "official_paper"
        | "textbook"
        | "publisher"
        | "owner"
        | "model";
      syllabus_status: "draft" | "confirmed" | "superseded" | "retired";
      verification_status: "verified" | "consistent_with_key" | "unverified" | "key_mismatch";
      workflow_state:
        | "draft"
        | "submitted"
        | "validating"
        | "validation_failed"
        | "in_review"
        | "changes_requested"
        | "reviewed"
        | "approved"
        | "published"
        | "reopened"
        | "retired"
        | "rejected";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ["active", "suspended"],
      app_role: [
        "student",
        "contributor",
        "reviewer",
        "senior_reviewer",
        "rights_manager",
        "content_admin",
        "super_admin",
        "support",
        "analyst",
      ],
      attempt_mode: ["practice", "exam"],
      attempt_status: ["in_progress", "submitted", "expired"],
      classification_source: ["author", "engine", "reviewer"],
      content_origin: [
        "official_exam",
        "licensed",
        "owner_authored",
        "ai_generated",
        "synthetic_fixture",
      ],
      content_tier: ["open", "official_public", "licensed", "restricted", "internal", "synthetic"],
      content_use: [
        "store",
        "display",
        "derive_questions",
        "ai_retrieval",
        "ai_training",
        "model_evaluation",
        "external_share",
        "third_party_ai_processing",
      ],
      curriculum_kind: [
        "cbse_requirement",
        "ncert_material",
        "iit_foundation",
        "exam_document",
        "coaching_material",
        "other",
      ],
      difficulty_source: ["heuristic", "authored", "calibrated"],
      exam_configuration_state: ["draft", "published", "retired"],
      exam_track_status: ["planned", "internal", "beta", "active", "retired"],
      extraction_status: ["pending", "extracted", "needs_ocr", "failed"],
      intake_status: [
        "uploaded",
        "awaiting_rights",
        "rights_recorded",
        "extracted",
        "in_review",
        "reviewed",
        "rejected",
        "withdrawn",
      ],
      knowledge_status: [
        "draft",
        "agent_prechecked",
        "reviewed",
        "adjudicated",
        "approved",
        "retired",
      ],
      knowledge_store: [
        "sub_concept",
        "formula",
        "constant",
        "element",
        "fact_card",
        "misconception",
        "solution",
      ],
      licence_basis: [
        "open_licence",
        "official_terms",
        "publisher_agreement",
        "contributor_agreement",
        "owner_authored",
        "public_domain",
        "synthetic",
      ],
      licence_status: ["draft", "active", "expired", "withdrawn", "refused"],
      mapping_status: ["unmapped", "suggested", "confirmed", "rejected"],
      material_type: [
        "textbook",
        "module",
        "question_bank",
        "solutions",
        "notes",
        "previous_paper",
        "sample_paper",
        "marking_scheme",
        "syllabus",
        "bulletin",
        "other",
      ],
      provenance_class: [
        "official",
        "third_party_verified",
        "third_party_unverified",
        "owner_supplied_pending",
      ],
      question_type: [
        "mcq_single",
        "mcq_multi",
        "numerical",
        "integer",
        "assertion_reason",
        "subjective",
      ],
      response_status: ["visited", "answered", "marked", "answered_marked"],
      review_decision: ["approve", "request_changes", "reject"],
      rights_status: ["pending", "cleared", "expired", "withdrawn"],
      segment_kind: [
        "chapter_heading",
        "section_heading",
        "text",
        "question",
        "solution",
        "answer_key",
        "formula",
      ],
      source_kind: [
        "official_syllabus",
        "official_bulletin",
        "official_paper",
        "textbook",
        "publisher",
        "owner",
        "model",
      ],
      syllabus_status: ["draft", "confirmed", "superseded", "retired"],
      verification_status: ["verified", "consistent_with_key", "unverified", "key_mismatch"],
      workflow_state: [
        "draft",
        "submitted",
        "validating",
        "validation_failed",
        "in_review",
        "changes_requested",
        "reviewed",
        "approved",
        "published",
        "reopened",
        "retired",
        "rejected",
      ],
    },
  },
} as const;
