export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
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
      exam_tracks: {
        Row: {
          board_id: string;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          board_id?: string;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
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
      profiles: {
        Row: {
          class_level: string | null;
          created_at: string;
          date_of_birth: string | null;
          display_name: string | null;
          id: string;
          onboarding_completed_at: string | null;
          preferred_language: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          class_level?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          display_name?: string | null;
          id: string;
          onboarding_completed_at?: string | null;
          preferred_language?: string;
          updated_at?: string;
        };
        Update: {
          class_level?: string | null;
          created_at?: string;
          date_of_birth?: string | null;
          display_name?: string | null;
          id?: string;
          onboarding_completed_at?: string | null;
          preferred_language?: string;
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
      sources: {
        Row: {
          code: string;
          created_at: string;
          exam_cycle: string | null;
          id: string;
          kind: Database["public"]["Enums"]["source_kind"];
          notes: string | null;
          pages: number | null;
          publisher: string;
          retrieved_on: string | null;
          sha256: string | null;
          size_bytes: number | null;
          title: string;
          updated_at: string;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          exam_cycle?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["source_kind"];
          notes?: string | null;
          pages?: number | null;
          publisher: string;
          retrieved_on?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          title: string;
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          exam_cycle?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["source_kind"];
          notes?: string | null;
          pages?: number | null;
          publisher?: string;
          retrieved_on?: string | null;
          sha256?: string | null;
          size_bytes?: number | null;
          title?: string;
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
      [_ in never]: never;
    };
    Enums: {
      app_role:
        | "student"
        | "contributor"
        | "reviewer"
        | "senior_reviewer"
        | "rights_manager"
        | "content_admin"
        | "super_admin";
      source_kind:
        | "official_syllabus"
        | "official_bulletin"
        | "official_paper"
        | "textbook"
        | "publisher"
        | "owner"
        | "model";
      syllabus_status: "draft" | "confirmed" | "superseded" | "retired";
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
      app_role: [
        "student",
        "contributor",
        "reviewer",
        "senior_reviewer",
        "rights_manager",
        "content_admin",
        "super_admin",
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
    },
  },
} as const;
