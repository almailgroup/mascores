export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_change_requests: {
        Row: {
          action: string
          created_at: string
          entity: string
          id: string
          label: string
          payload: NonNullable<Json>
          requester_id: string
          review_note: string | null
          status: string
          target_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity: string
          id?: string
          label: string
          payload?: NonNullable<Json>
          requester_id: string
          review_note?: string | null
          status?: string
          target_id?: string | null
          updated_at?: string
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          id?: string
          label?: string
          payload?: NonNullable<Json>
          requester_id?: string
          review_note?: string | null
          status?: string
          target_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      admin_competition_access: {
        Row: {
          competition_id: string
          created_at: string
          created_by: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          competition_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_competition_access_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_grants: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          requires_approval: boolean
          scope: string
          team_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          requires_approval?: boolean
          scope: string
          team_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          requires_approval?: boolean
          scope?: string
          team_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_grants_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_match_blocks: {
        Row: {
          competition_id: string
          created_at: string
          created_by: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          user_id: string
        }
        Update: {
          competition_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_match_blocks_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          message_kind: string
          note_id: string | null
          photo_paths: string[]
          read_at: string | null
          recipient_id: string
          replied_at: string | null
          reply_text: string | null
          responded_at: string | null
          response: string | null
          sender_avatar: string | null
          sender_id: string
          sender_name: string
          sender_username: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          message_kind?: string
          note_id?: string | null
          photo_paths?: string[]
          read_at?: string | null
          recipient_id: string
          replied_at?: string | null
          reply_text?: string | null
          responded_at?: string | null
          response?: string | null
          sender_avatar?: string | null
          sender_id: string
          sender_name: string
          sender_username?: string | null
          source?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          message_kind?: string
          note_id?: string | null
          photo_paths?: string[]
          read_at?: string | null
          recipient_id?: string
          replied_at?: string | null
          reply_text?: string | null
          responded_at?: string | null
          response?: string | null
          sender_avatar?: string | null
          sender_id?: string
          sender_name?: string
          sender_username?: string | null
          source?: string
        }
        Relationships: []
      }
      admin_notes: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          done: boolean
          forwarded_at: string | null
          id: string
          photo_paths: string[]
          request_answered_at: string | null
          request_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          forwarded_at?: string | null
          id?: string
          photo_paths?: string[]
          request_answered_at?: string | null
          request_status?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          done?: boolean
          forwarded_at?: string | null
          id?: string
          photo_paths?: string[]
          request_answered_at?: string | null
          request_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      admin_unlock_attempts: {
        Row: {
          attempted_at: string
          id: string
          succeeded: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          succeeded?: boolean
          user_id: string
        }
        Update: {
          attempted_at?: string
          id?: string
          succeeded?: boolean
          user_id?: string
        }
        Relationships: []
      }
      admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_feedback: {
        Row: {
          admin_reply: string | null
          created_at: string
          email: string | null
          id: string
          message: string
          photo_paths: string[]
          replied_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_reply?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message: string
          photo_paths?: string[]
          replied_at?: string | null
          user_id?: string | null
        }
        Update: {
          admin_reply?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string
          photo_paths?: string[]
          replied_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      broadcast_channels: {
        Row: {
          country_code: string | null
          created_at: string
          id: string
          logo_url: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          country_code?: string | null
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      coaches: {
        Row: {
          appointed_on: string | null
          bio: string | null
          birth_place: string | null
          contract_until: string | null
          created_at: string
          dob: string | null
          id: string
          name: string
          nationality: string | null
          nationality_code: string | null
          photo_url: string | null
          preferred_formation: string | null
          team_id: string | null
          trophies: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointed_on?: string | null
          bio?: string | null
          birth_place?: string | null
          contract_until?: string | null
          created_at?: string
          dob?: string | null
          id?: string
          name: string
          nationality?: string | null
          nationality_code?: string | null
          photo_url?: string | null
          preferred_formation?: string | null
          team_id?: string | null
          trophies?: number
          updated_at?: string
        }
        Update: {
          appointed_on?: string | null
          bio?: string | null
          birth_place?: string | null
          contract_until?: string | null
          created_at?: string
          dob?: string | null
          id?: string
          name?: string
          nationality?: string | null
          nationality_code?: string | null
          photo_url?: string | null
          preferred_formation?: string | null
          team_id?: string | null
          trophies?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coaches_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_awards: {
        Row: {
          award_type: string
          competition_id: string
          created_at: string
          id: string
          note: string | null
          player_id: string | null
          round_number: number | null
          season: string | null
          sort_order: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          award_type: string
          competition_id: string
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string | null
          round_number?: number | null
          season?: string | null
          sort_order?: number | null
          updated_at?: string
        }
        Update: {
          award_type?: string
          competition_id?: string
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string | null
          round_number?: number | null
          season?: string | null
          sort_order?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_awards_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_awards_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_knockout_ties: {
        Row: {
          away_placeholder: string | null
          away_score: number | null
          away_team_id: string | null
          competition_id: string
          created_at: string
          home_placeholder: string | null
          home_score: number | null
          home_team_id: string | null
          id: string
          match_id: string | null
          note: string | null
          round_label: string
          season: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          away_placeholder?: string | null
          away_score?: number | null
          away_team_id?: string | null
          competition_id: string
          created_at?: string
          home_placeholder?: string | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          match_id?: string | null
          note?: string | null
          round_label?: string
          season?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          away_placeholder?: string | null
          away_score?: number | null
          away_team_id?: string | null
          competition_id?: string
          created_at?: string
          home_placeholder?: string | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          match_id?: string | null
          note?: string | null
          round_label?: string
          season?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_knockout_ties_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_knockout_ties_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_knockout_ties_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_knockout_ties_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_teams: {
        Row: {
          competition_id: string
          created_at: string
          id: string
          season: string | null
          team_id: string
          titles: number
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          id?: string
          season?: string | null
          team_id: string
          titles?: number
        }
        Update: {
          competition_id?: string
          created_at?: string
          id?: string
          season?: string | null
          team_id?: string
          titles?: number
        }
        Relationships: [
          {
            foreignKeyName: "competition_teams_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_title_history: {
        Row: {
          competition_id: string
          created_at: string
          id: string
          season: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          id?: string
          season: string
          team_id: string
        }
        Update: {
          competition_id?: string
          created_at?: string
          id?: string
          season?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_title_history_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_title_history_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      competitions: {
        Row: {
          category: string | null
          country: string | null
          country_code: string | null
          created_at: string
          description: string | null
          ends_on: string | null
          featured: boolean
          followers_override: number | null
          format: string
          half_minutes: number
          has_knockout: boolean
          hidden_sections: string[]
          hidden_tabs: string[]
          higher_division_id: string | null
          id: string
          is_hidden: boolean
          is_national: boolean
          logo_url: string | null
          logo_url_dark: string | null
          lower_division_id: string | null
          name: string
          name_ar: string | null
          parent_competition_id: string | null
          possible_lineups_enabled: boolean
          region: string | null
          round_team_enabled: boolean
          scope: string
          season: string | null
          season_team_enabled: boolean
          seasons: string[]
          slug: string
          sort_order: number
          sport: string
          standings_mode: string
          starts_on: string | null
          title_holder_team_id: string | null
          updated_at: string
          video_thumbnail_url: string | null
          youth_competition_ids: string[]
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          ends_on?: string | null
          featured?: boolean
          followers_override?: number | null
          format?: string
          half_minutes?: number
          has_knockout?: boolean
          hidden_sections?: string[]
          hidden_tabs?: string[]
          higher_division_id?: string | null
          id?: string
          is_hidden?: boolean
          is_national?: boolean
          logo_url?: string | null
          logo_url_dark?: string | null
          lower_division_id?: string | null
          name: string
          name_ar?: string | null
          parent_competition_id?: string | null
          possible_lineups_enabled?: boolean
          region?: string | null
          round_team_enabled?: boolean
          scope?: string
          season?: string | null
          season_team_enabled?: boolean
          seasons?: string[]
          slug: string
          sort_order?: number
          sport?: string
          standings_mode?: string
          starts_on?: string | null
          title_holder_team_id?: string | null
          updated_at?: string
          video_thumbnail_url?: string | null
          youth_competition_ids?: string[]
        }
        Update: {
          category?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          ends_on?: string | null
          featured?: boolean
          followers_override?: number | null
          format?: string
          half_minutes?: number
          has_knockout?: boolean
          hidden_sections?: string[]
          hidden_tabs?: string[]
          higher_division_id?: string | null
          id?: string
          is_hidden?: boolean
          is_national?: boolean
          logo_url?: string | null
          logo_url_dark?: string | null
          lower_division_id?: string | null
          name?: string
          name_ar?: string | null
          parent_competition_id?: string | null
          possible_lineups_enabled?: boolean
          region?: string | null
          round_team_enabled?: boolean
          scope?: string
          season?: string | null
          season_team_enabled?: boolean
          seasons?: string[]
          slug?: string
          sort_order?: number
          sport?: string
          standings_mode?: string
          starts_on?: string | null
          title_holder_team_id?: string | null
          updated_at?: string
          video_thumbnail_url?: string | null
          youth_competition_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "competitions_higher_division_id_fkey"
            columns: ["higher_division_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_lower_division_id_fkey"
            columns: ["lower_division_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_parent_competition_id_fkey"
            columns: ["parent_competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_title_holder_team_id_fkey"
            columns: ["title_holder_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_records: {
        Row: {
          batch_id: number
          data: NonNullable<Json>
          deleted_at: string
          deleted_by: string | null
          id: number
          label: string | null
          record_id: string | null
          restored_at: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: number
          data: NonNullable<Json>
          deleted_at?: string
          deleted_by?: string | null
          id?: number
          label?: string | null
          record_id?: string | null
          restored_at?: string | null
          table_name: string
        }
        Update: {
          batch_id?: number
          data?: NonNullable<Json>
          deleted_at?: string
          deleted_by?: string | null
          id?: number
          label?: string | null
          record_id?: string | null
          restored_at?: string | null
          table_name?: string
        }
        Relationships: []
      }
      device_tokens: {
        Row: {
          created_at: string
          id: string
          locale: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          locale?: string
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          locale?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fifa_rankings: {
        Row: {
          created_at: string
          id: string
          note: string | null
          points: number
          previous_rank: number | null
          rank: number
          season: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          points?: number
          previous_rank?: number | null
          rank: number
          season?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          points?: number
          previous_rank?: number | null
          rank?: number
          season?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fifa_rankings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_requests: {
        Row: {
          created_at: string
          id: string
          requester_id: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          requester_id: string
          target_id: string
        }
        Update: {
          created_at?: string
          id?: string
          requester_id?: string
          target_id?: string
        }
        Relationships: []
      }
      import_staging: {
        Row: {
          created_at: string
          id: string
          sql: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          sql: string
        }
        Update: {
          created_at?: string
          id?: string
          sql?: string
        }
        Relationships: []
      }
      live_broadcasts: {
        Row: {
          allow_sponsor: boolean
          ended_at: string | null
          host_id: string
          id: string
          session_id: string
          started_at: string
          state: NonNullable<Json>
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_sponsor?: boolean
          ended_at?: string | null
          host_id: string
          id?: string
          session_id: string
          started_at?: string
          state?: NonNullable<Json>
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          allow_sponsor?: boolean
          ended_at?: string | null
          host_id?: string
          id?: string
          session_id?: string
          started_at?: string
          state?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      match_broadcasts: {
        Row: {
          channel_id: string
          created_at: string
          id: string
          match_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string
          id?: string
          match_id: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          id?: string
          match_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_broadcasts_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "broadcast_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_broadcasts_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_chat_messages: {
        Row: {
          body: string
          created_at: string
          edited_at: string | null
          id: string
          match_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          match_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          match_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_chat_messages_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_chat_reports: {
        Row: {
          author_id: string | null
          created_at: string
          id: string
          match_id: string
          message_body: string
          message_id: string | null
          reason: string | null
          reporter_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          id?: string
          match_id: string
          message_body: string
          message_id?: string | null
          reason?: string | null
          reporter_id: string
          status?: string
        }
        Update: {
          author_id?: string | null
          created_at?: string
          id?: string
          match_id?: string
          message_body?: string
          message_id?: string | null
          reason?: string | null
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_chat_reports_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_chat_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "match_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      match_events: {
        Row: {
          assist_player_id: string | null
          created_at: string
          description: string | null
          extra: number | null
          id: string
          match_id: string
          minute: number | null
          player_id: string | null
          sub_out_player_id: string | null
          team_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          assist_player_id?: string | null
          created_at?: string
          description?: string | null
          extra?: number | null
          id?: string
          match_id: string
          minute?: number | null
          player_id?: string | null
          sub_out_player_id?: string | null
          team_id?: string | null
          type: string
        }
        Update: {
          assist_player_id?: string | null
          created_at?: string
          description?: string | null
          extra?: number | null
          id?: string
          match_id?: string
          minute?: number | null
          player_id?: string | null
          sub_out_player_id?: string | null
          team_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_events_assist_player_id_fkey"
            columns: ["assist_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_sub_out_player_id_fkey"
            columns: ["sub_out_player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_lineups: {
        Row: {
          created_at: string
          id: string
          is_starting: boolean
          match_id: string
          player_id: string
          position_code: string | null
          shirt_number: number | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_starting?: boolean
          match_id: string
          player_id: string
          position_code?: string | null
          shirt_number?: number | null
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_starting?: boolean
          match_id?: string
          player_id?: string
          position_code?: string | null
          shirt_number?: number | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_lineups_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_lineups_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_lineups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_missing_players: {
        Row: {
          custom_reason: string | null
          id: string
          match_id: string
          player_id: string
          reason: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          custom_reason?: string | null
          id?: string
          match_id: string
          player_id: string
          reason?: string
          team_id: string
        }
        Update: {
          custom_reason?: string | null
          id?: string
          match_id?: string
          player_id?: string
          reason?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_missing_players_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_missing_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_missing_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_momentum: {
        Row: {
          match_id: string
          minute: number
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          match_id: string
          minute: number
          updated_at?: string
          value?: number
        }
        Update: {
          match_id?: string
          minute?: number
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_momentum_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_prediction_votes: {
        Row: {
          choice: string
          created_at: string
          id: string
          match_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          choice: string
          created_at?: string
          id?: string
          match_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          choice?: string
          created_at?: string
          id?: string
          match_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_prediction_votes_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_predictions: {
        Row: {
          away_percent: number
          draw_percent: number
          home_percent: number
          match_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          away_percent?: number
          draw_percent?: number
          home_percent?: number
          match_id: string
          updated_at?: string
        }
        Update: {
          away_percent?: number
          draw_percent?: number
          home_percent?: number
          match_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_predictions_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_reminders: {
        Row: {
          created_at: string
          id: string
          match_id: string
          minutes_before: number
          sent_for: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          minutes_before?: number
          sent_for?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          minutes_before?: number
          sent_for?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_reminders_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_stats: {
        Row: {
          away_value: string | null
          created_at: string
          home_value: string | null
          id: string
          label: string
          match_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          away_value?: string | null
          created_at?: string
          home_value?: string | null
          id?: string
          label: string
          match_id: string
          sort_order?: number
        }
        Update: {
          away_value?: string | null
          created_at?: string
          home_value?: string | null
          id?: string
          label?: string
          match_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_stats_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sync_links: {
        Row: {
          away_external_id: string
          competition_id: string
          created_at: string
          enabled: boolean
          external_id: string
          home_external_id: string
          last_error: string | null
          last_started_at: string | null
          last_synced_at: string | null
          match_id: string
          provider: string
          state: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          away_external_id: string
          competition_id: string
          created_at?: string
          enabled?: boolean
          external_id: string
          home_external_id: string
          last_error?: string | null
          last_started_at?: string | null
          last_synced_at?: string | null
          match_id: string
          provider: string
          state?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          away_external_id?: string
          competition_id?: string
          created_at?: string
          enabled?: boolean
          external_id?: string
          home_external_id?: string
          last_error?: string | null
          last_started_at?: string | null
          last_synced_at?: string | null
          match_id?: string
          provider?: string
          state?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_sync_links_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_sync_links_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          alerts_muted: boolean
          away_coach_id: string | null
          away_formation: string | null
          away_pen: number | null
          away_score: number | null
          away_team_id: string | null
          city: string | null
          competition_id: string
          completed_at: string | null
          created_at: string
          events_ordered: boolean
          half_minutes: number
          hide_lineups: boolean
          hide_media: boolean
          hide_momentum: boolean
          hide_stats: boolean
          highlight_url: string | null
          home_coach_id: string | null
          home_formation: string | null
          home_pen: number | null
          home_score: number | null
          home_team_id: string | null
          id: string
          is_test: boolean
          kickoff_at: string | null
          kickoff_date: string | null
          lineup_mode: string
          lineups_published: boolean
          live_minute: number | null
          momentum_minutes: number
          notes: string | null
          period: string | null
          possible_lineup_snapshot: Json | null
          referee: string | null
          result_only: boolean
          round: string | null
          round_number: number | null
          season: string | null
          status: string
          timer_elapsed_seconds: number
          timer_running: boolean
          timer_started_at: string | null
          updated_at: string
          venue: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          alerts_muted?: boolean
          away_coach_id?: string | null
          away_formation?: string | null
          away_pen?: number | null
          away_score?: number | null
          away_team_id?: string | null
          city?: string | null
          competition_id: string
          completed_at?: string | null
          created_at?: string
          events_ordered?: boolean
          half_minutes?: number
          hide_lineups?: boolean
          hide_media?: boolean
          hide_momentum?: boolean
          hide_stats?: boolean
          highlight_url?: string | null
          home_coach_id?: string | null
          home_formation?: string | null
          home_pen?: number | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          is_test?: boolean
          kickoff_at?: string | null
          kickoff_date?: string | null
          lineup_mode?: string
          lineups_published?: boolean
          live_minute?: number | null
          momentum_minutes?: number
          notes?: string | null
          period?: string | null
          possible_lineup_snapshot?: Json | null
          referee?: string | null
          result_only?: boolean
          round?: string | null
          round_number?: number | null
          season?: string | null
          status?: string
          timer_elapsed_seconds?: number
          timer_running?: boolean
          timer_started_at?: string | null
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
        }
        Update: {
          alerts_muted?: boolean
          away_coach_id?: string | null
          away_formation?: string | null
          away_pen?: number | null
          away_score?: number | null
          away_team_id?: string | null
          city?: string | null
          competition_id?: string
          completed_at?: string | null
          created_at?: string
          events_ordered?: boolean
          half_minutes?: number
          hide_lineups?: boolean
          hide_media?: boolean
          hide_momentum?: boolean
          hide_stats?: boolean
          highlight_url?: string | null
          home_coach_id?: string | null
          home_formation?: string | null
          home_pen?: number | null
          home_score?: number | null
          home_team_id?: string | null
          id?: string
          is_test?: boolean
          kickoff_at?: string | null
          kickoff_date?: string | null
          lineup_mode?: string
          lineups_published?: boolean
          live_minute?: number | null
          momentum_minutes?: number
          notes?: string | null
          period?: string | null
          possible_lineup_snapshot?: Json | null
          referee?: string | null
          result_only?: boolean
          round?: string | null
          round_number?: number | null
          season?: string | null
          status?: string
          timer_elapsed_seconds?: number
          timer_running?: boolean
          timer_started_at?: string | null
          updated_at?: string
          venue?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "matches_away_coach_id_fkey"
            columns: ["away_coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_home_coach_id_fkey"
            columns: ["home_coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      media_items: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          owner_type: string
          sort_order: number
          source: string
          title: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          owner_type: string
          sort_order?: number
          source?: string
          title?: string | null
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          owner_type?: string
          sort_order?: number
          source?: string
          title?: string | null
          url?: string
        }
        Relationships: []
      }
      merge_dismissals: {
        Row: {
          a_id: string
          b_id: string
          created_at: string
          created_by: string | null
          kind: string
        }
        ComputedFields: never
        Insert: {
          a_id: string
          b_id: string
          created_at?: string
          created_by?: string | null
          kind: string
        }
        Update: {
          a_id?: string
          b_id?: string
          created_at?: string
          created_by?: string | null
          kind?: string
        }
        Relationships: []
      }
      national_player_kits: {
        Row: {
          created_at: string
          id: string
          photo_url: string | null
          player_id: string
          position: string | null
          shirt_number: number | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          photo_url?: string | null
          player_id: string
          position?: string | null
          shirt_number?: number | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          photo_url?: string | null
          player_id?: string
          position?: string | null
          shirt_number?: number | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "national_player_kits_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "national_player_kits_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      national_team_players: {
        Row: {
          created_at: string
          id: string
          photo_url: string | null
          player_id: string
          position: string | null
          shirt_number: number | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          photo_url?: string | null
          player_id: string
          position?: string | null
          shirt_number?: number | null
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          photo_url?: string | null
          player_id?: string
          position?: string | null
          shirt_number?: number | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "national_team_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "national_team_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      news_posts: {
        Row: {
          author_display: string | null
          body_markdown: string
          body_markdown_ar: string | null
          competition_id: string | null
          cover_focus: string | null
          cover_url: string | null
          created_at: string
          excerpt: string | null
          excerpt_ar: string | null
          id: string
          player_id: string | null
          published_at: string | null
          slug: string
          team_id: string | null
          title: string
          title_ar: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_display?: string | null
          body_markdown?: string
          body_markdown_ar?: string | null
          competition_id?: string | null
          cover_focus?: string | null
          cover_url?: string | null
          created_at?: string
          excerpt?: string | null
          excerpt_ar?: string | null
          id?: string
          player_id?: string | null
          published_at?: string | null
          slug: string
          team_id?: string | null
          title: string
          title_ar?: string | null
          updated_at?: string
        }
        Update: {
          author_display?: string | null
          body_markdown?: string
          body_markdown_ar?: string | null
          competition_id?: string | null
          cover_focus?: string | null
          cover_url?: string | null
          created_at?: string
          excerpt?: string | null
          excerpt_ar?: string | null
          id?: string
          player_id?: string | null
          published_at?: string | null
          slug?: string
          team_id?: string | null
          title?: string
          title_ar?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_posts_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_posts_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_posts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      news_reporters: {
        Row: {
          access_code: string | null
          civil_id_photo_path: string | null
          code_redeemed_at: string | null
          company_name: string | null
          created_at: string
          email: string | null
          entity_type: string
          full_name: string | null
          handle: string
          id: string
          national_id: string | null
          phone: string | null
          platform: string
          selfie_photo_path: string | null
          social_links: NonNullable<Json>
          status: string
          subscription_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_code?: string | null
          civil_id_photo_path?: string | null
          code_redeemed_at?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          entity_type?: string
          full_name?: string | null
          handle: string
          id?: string
          national_id?: string | null
          phone?: string | null
          platform?: string
          selfie_photo_path?: string | null
          social_links?: NonNullable<Json>
          status?: string
          subscription_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_code?: string | null
          civil_id_photo_path?: string | null
          code_redeemed_at?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          entity_type?: string
          full_name?: string | null
          handle?: string
          id?: string
          national_id?: string | null
          phone?: string | null
          platform?: string
          selfie_photo_path?: string | null
          social_links?: NonNullable<Json>
          status?: string
          subscription_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      news_submissions: {
        Row: {
          author_id: string
          body_markdown: string
          competition_id: string | null
          cover_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          player_id: string | null
          proof_note: string | null
          proof_url: string | null
          review_note: string | null
          status: string
          team_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body_markdown?: string
          competition_id?: string | null
          cover_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          player_id?: string | null
          proof_note?: string | null
          proof_url?: string | null
          review_note?: string | null
          status?: string
          team_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body_markdown?: string
          competition_id?: string | null
          cover_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          player_id?: string | null
          proof_note?: string | null
          proof_url?: string | null
          review_note?: string | null
          status?: string
          team_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_submissions_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_submissions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_submissions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      player_ratings: {
        Row: {
          competition_id: string | null
          created_at: string
          id: string
          match_id: string | null
          player_id: string
          rating: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id?: string | null
          created_at?: string
          id?: string
          match_id?: string | null
          player_id: string
          rating: number
          updated_at?: string
        }
        Update: {
          competition_id?: string | null
          created_at?: string
          id?: string
          match_id?: string | null
          player_id?: string
          rating?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_ratings_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_ratings_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_ratings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      player_sync_links: {
        Row: {
          created_at: string
          external_id: string
          player_id: string
          provider: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id: string
          player_id: string
          provider: string
          team_id: string
        }
        Update: {
          created_at?: string
          external_id?: string
          player_id?: string
          provider?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_sync_links_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_sync_links_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          created_at: string
          dob: string | null
          height_cm: number | null
          id: string
          is_temporary: boolean
          market_value: string | null
          media_urls: string[]
          name: string
          name_ar: string | null
          nationality: string | null
          nationality_code: string | null
          photo_url: string | null
          position: string | null
          shirt_number: number | null
          short_name: string | null
          short_name_ar: string | null
          social_links: NonNullable<Json>
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dob?: string | null
          height_cm?: number | null
          id?: string
          is_temporary?: boolean
          market_value?: string | null
          media_urls?: string[]
          name: string
          name_ar?: string | null
          nationality?: string | null
          nationality_code?: string | null
          photo_url?: string | null
          position?: string | null
          shirt_number?: number | null
          short_name?: string | null
          short_name_ar?: string | null
          social_links?: NonNullable<Json>
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          dob?: string | null
          height_cm?: number | null
          id?: string
          is_temporary?: boolean
          market_value?: string | null
          media_urls?: string[]
          name?: string
          name_ar?: string | null
          nationality?: string | null
          nationality_code?: string | null
          photo_url?: string | null
          position?: string | null
          shirt_number?: number | null
          short_name?: string | null
          short_name_ar?: string | null
          social_links?: NonNullable<Json>
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_contacts: {
        Row: {
          email: string | null
          phone: string | null
          show_public: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          phone?: string | null
          show_public?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          email?: string | null
          phone?: string | null
          show_public?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profile_follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
          id?: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
          id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          currency: string
          display_name: string | null
          display_name_changed_at: string | null
          favorite_competition_ids: string[]
          favorite_match_ids: string[]
          favorite_player_ids: string[]
          favorite_team_ids: string[]
          height_unit: string
          hide_follows: boolean
          id: string
          is_public: boolean
          language: string
          match_notification_ids: string[]
          notification_preferences: NonNullable<Json>
          theme: string
          time_format: string
          updated_at: string
          username: string | null
          username_changed_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          currency?: string
          display_name?: string | null
          display_name_changed_at?: string | null
          favorite_competition_ids?: string[]
          favorite_match_ids?: string[]
          favorite_player_ids?: string[]
          favorite_team_ids?: string[]
          height_unit?: string
          hide_follows?: boolean
          id: string
          is_public?: boolean
          language?: string
          match_notification_ids?: string[]
          notification_preferences?: NonNullable<Json>
          theme?: string
          time_format?: string
          updated_at?: string
          username?: string | null
          username_changed_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          currency?: string
          display_name?: string | null
          display_name_changed_at?: string | null
          favorite_competition_ids?: string[]
          favorite_match_ids?: string[]
          favorite_player_ids?: string[]
          favorite_team_ids?: string[]
          height_unit?: string
          hide_follows?: boolean
          id?: string
          is_public?: boolean
          language?: string
          match_notification_ids?: string[]
          notification_preferences?: NonNullable<Json>
          theme?: string
          time_format?: string
          updated_at?: string
          username?: string | null
          username_changed_at?: string | null
        }
        Relationships: []
      }
      push_broadcasts: {
        Row: {
          audience_team_id: string | null
          audience_type: string
          audience_user_id: string | null
          body_ar: string
          body_en: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          path: string | null
          result: Json | null
          sent_at: string | null
          social_kind: string | null
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          audience_team_id?: string | null
          audience_type?: string
          audience_user_id?: string | null
          body_ar?: string
          body_en?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          path?: string | null
          result?: Json | null
          sent_at?: string | null
          social_kind?: string | null
          title_ar: string
          title_en: string
        }
        Update: {
          audience_team_id?: string | null
          audience_type?: string
          audience_user_id?: string | null
          body_ar?: string
          body_en?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          path?: string | null
          result?: Json | null
          sent_at?: string | null
          social_kind?: string | null
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_broadcasts_audience_team_id_fkey"
            columns: ["audience_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      push_queue: {
        Row: {
          body_ar: string
          body_en: string
          category: string
          created_at: string
          id: string
          match_id: string
          player_id: string | null
          result: Json | null
          sent_at: string | null
          team_id: string | null
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          body_ar: string
          body_en: string
          category: string
          created_at?: string
          id?: string
          match_id: string
          player_id?: string | null
          result?: Json | null
          sent_at?: string | null
          team_id?: string | null
          title_ar: string
          title_en: string
        }
        Update: {
          body_ar?: string
          body_en?: string
          category?: string
          created_at?: string
          id?: string
          match_id?: string
          player_id?: string | null
          result?: Json | null
          sent_at?: string | null
          team_id?: string | null
          title_ar?: string
          title_en?: string
        }
        Relationships: []
      }
      push_reminders_sent: {
        Row: {
          created_at: string
          kickoff_at: string
          match_id: string
          minutes: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kickoff_at: string
          match_id: string
          minutes: number
        }
        Update: {
          created_at?: string
          kickoff_at?: string
          match_id?: string
          minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "push_reminders_sent_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_comment_likes: {
        Row: {
          comment_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_comment_likes_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "recording_interactions"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_interactions: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          parent_comment_id: string | null
          recording_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          parent_comment_id?: string | null
          recording_id: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          parent_comment_id?: string | null
          recording_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_interactions_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "recording_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recording_interactions_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "voice_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      social_notifications: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          kind: string
          message: string | null
          read_at: string | null
          recipient_id: string
          recording_id: string | null
          verification_badge: string | null
          verification_request_id: string | null
          verification_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          kind: string
          message?: string | null
          read_at?: string | null
          recipient_id: string
          recording_id?: string | null
          verification_badge?: string | null
          verification_request_id?: string | null
          verification_status?: string | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string | null
          read_at?: string | null
          recipient_id?: string
          recording_id?: string | null
          verification_badge?: string | null
          verification_request_id?: string | null
          verification_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_notifications_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "voice_recordings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_notifications_verification_request_id_fkey"
            columns: ["verification_request_id"]
            isOneToOne: false
            referencedRelation: "verification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      social_reports: {
        Row: {
          comment_body: string | null
          comment_id: string | null
          created_at: string
          details: string | null
          id: string
          reason: string
          recording_id: string | null
          reporter_id: string
          status: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_body?: string | null
          comment_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          recording_id?: string | null
          reporter_id: string
          status?: string
          target_user_id: string
        }
        Update: {
          comment_body?: string | null
          comment_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          recording_id?: string | null
          reporter_id?: string
          status?: string
          target_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "recording_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_reports_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "voice_recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      stadium_gates: {
        Row: {
          created_at: string
          display_order: number
          id: string
          name: string
          name_ar: string | null
          notes: string | null
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          name: string
          name_ar?: string | null
          notes?: string | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          name?: string
          name_ar?: string | null
          notes?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stadium_gates_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stadium_sections: {
        Row: {
          accessibility_info: string | null
          capacity: number
          code: string
          color: string | null
          created_at: string
          default_price: number
          description: string | null
          display_order: number
          gate_id: string | null
          id: string
          is_visible: boolean
          kind: string
          name: string | null
          name_ar: string | null
          restrictions: string | null
          row_count: number | null
          sales_status: string
          seating_mode: string
          seats_per_row: number | null
          stand_id: string | null
          supporters: string
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          accessibility_info?: string | null
          capacity?: number
          code: string
          color?: string | null
          created_at?: string
          default_price?: number
          description?: string | null
          display_order?: number
          gate_id?: string | null
          id?: string
          is_visible?: boolean
          kind?: string
          name?: string | null
          name_ar?: string | null
          restrictions?: string | null
          row_count?: number | null
          sales_status?: string
          seating_mode?: string
          seats_per_row?: number | null
          stand_id?: string | null
          supporters?: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          accessibility_info?: string | null
          capacity?: number
          code?: string
          color?: string | null
          created_at?: string
          default_price?: number
          description?: string | null
          display_order?: number
          gate_id?: string | null
          id?: string
          is_visible?: boolean
          kind?: string
          name?: string | null
          name_ar?: string | null
          restrictions?: string | null
          row_count?: number | null
          sales_status?: string
          seating_mode?: string
          seats_per_row?: number | null
          stand_id?: string | null
          supporters?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stadium_sections_gate_id_fkey"
            columns: ["gate_id"]
            isOneToOne: false
            referencedRelation: "stadium_gates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stadium_sections_stand_id_fkey"
            columns: ["stand_id"]
            isOneToOne: false
            referencedRelation: "stadium_stands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stadium_sections_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      stadium_stands: {
        Row: {
          color: string | null
          created_at: string
          display_order: number
          id: string
          name: string
          name_ar: string | null
          updated_at: string
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          display_order?: number
          id?: string
          name: string
          name_ar?: string | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          display_order?: number
          id?: string
          name?: string
          name_ar?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stadium_stands_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      standing_labels: {
        Row: {
          color: string
          competition_id: string | null
          created_at: string
          id: string
          label: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          competition_id?: string | null
          created_at?: string
          id?: string
          label: string
        }
        Update: {
          color?: string
          competition_id?: string | null
          created_at?: string
          id?: string
          label?: string
        }
        Relationships: [
          {
            foreignKeyName: "standing_labels_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      standings_position_labels: {
        Row: {
          color: string
          competition_id: string
          created_at: string
          group_label: string | null
          id: string
          label: string
          position: number
          season: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          competition_id: string
          created_at?: string
          group_label?: string | null
          id?: string
          label: string
          position: number
          season?: string | null
          updated_at?: string
        }
        Update: {
          color?: string
          competition_id?: string
          created_at?: string
          group_label?: string | null
          id?: string
          label?: string
          position?: number
          season?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "standings_position_labels_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      standings_rows: {
        Row: {
          competition_id: string
          drawn: number
          ga: number
          gf: number
          group_label: string | null
          id: string
          is_final: boolean
          lost: number
          played: number
          points: number
          points_adjust: number
          qualification_color: string | null
          qualification_label: string | null
          season: string | null
          sort_order: number
          team_id: string
          updated_at: string
          won: number
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          drawn?: number
          ga?: number
          gf?: number
          group_label?: string | null
          id?: string
          is_final?: boolean
          lost?: number
          played?: number
          points?: number
          points_adjust?: number
          qualification_color?: string | null
          qualification_label?: string | null
          season?: string | null
          sort_order?: number
          team_id: string
          updated_at?: string
          won?: number
        }
        Update: {
          competition_id?: string
          drawn?: number
          ga?: number
          gf?: number
          group_label?: string | null
          id?: string
          is_final?: boolean
          lost?: number
          played?: number
          points?: number
          points_adjust?: number
          qualification_color?: string | null
          qualification_label?: string | null
          season?: string | null
          sort_order?: number
          team_id?: string
          updated_at?: string
          won?: number
        }
        Relationships: [
          {
            foreignKeyName: "standings_rows_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "standings_rows_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_season_players: {
        Row: {
          created_at: string
          id: string
          player_id: string
          position: string | null
          season: string
          shirt_number: number | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          position?: string | null
          season: string
          shirt_number?: number | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          position?: string | null
          season?: string
          shirt_number?: number | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_season_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_season_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_staff: {
        Row: {
          created_at: string
          id: string
          name: string
          nationality_code: string | null
          photo_url: string | null
          role: string
          sort_order: number
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          nationality_code?: string | null
          photo_url?: string | null
          role: string
          sort_order?: number
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          nationality_code?: string | null
          photo_url?: string | null
          role?: string
          sort_order?: number
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_titles: {
        Row: {
          competition_id: string | null
          created_at: string
          id: string
          sort_order: number
          team_id: string
          title_name: string | null
          titles: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id?: string | null
          created_at?: string
          id?: string
          sort_order?: number
          team_id: string
          title_name?: string | null
          titles?: number
          updated_at?: string
        }
        Update: {
          competition_id?: string | null
          created_at?: string
          id?: string
          sort_order?: number
          team_id?: string
          title_name?: string | null
          titles?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_titles_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_titles_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          accent_color: string | null
          age_group: string | null
          chairman: string | null
          coach_name: string | null
          coach_photo_url: string | null
          competition_id: string | null
          contact_email: string | null
          contact_phone: string | null
          contact_website: string | null
          country: string | null
          country_code: string | null
          created_at: string
          description: string | null
          followers_override: number | null
          founded_on: string | null
          group_label: string | null
          id: string
          is_national: boolean
          is_temporary: boolean
          logo_url: string | null
          media_urls: string[]
          name: string
          name_ar: string | null
          parent_team_id: string | null
          short_name: string | null
          social_links: NonNullable<Json>
          trophies: number
          updated_at: string
          venue_city: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          age_group?: string | null
          chairman?: string | null
          coach_name?: string | null
          coach_photo_url?: string | null
          competition_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          contact_website?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          followers_override?: number | null
          founded_on?: string | null
          group_label?: string | null
          id?: string
          is_national?: boolean
          is_temporary?: boolean
          logo_url?: string | null
          media_urls?: string[]
          name: string
          name_ar?: string | null
          parent_team_id?: string | null
          short_name?: string | null
          social_links?: NonNullable<Json>
          trophies?: number
          updated_at?: string
          venue_city?: string | null
          venue_name?: string | null
        }
        Update: {
          accent_color?: string | null
          age_group?: string | null
          chairman?: string | null
          coach_name?: string | null
          coach_photo_url?: string | null
          competition_id?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          contact_website?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          followers_override?: number | null
          founded_on?: string | null
          group_label?: string | null
          id?: string
          is_national?: boolean
          is_temporary?: boolean
          logo_url?: string | null
          media_urls?: string[]
          name?: string
          name_ar?: string | null
          parent_team_id?: string | null
          short_name?: string | null
          social_links?: NonNullable<Json>
          trophies?: number
          updated_at?: string
          venue_city?: string | null
          venue_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_parent_team_id_fkey"
            columns: ["parent_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_offers: {
        Row: {
          approval_status: string
          capacity: number | null
          created_at: string
          created_by: string | null
          currency: string
          event_away: string | null
          event_competition: string | null
          event_home: string | null
          event_kickoff_at: string | null
          event_venue: string | null
          id: string
          is_active: boolean
          is_free: boolean
          match_id: string | null
          name: string
          notes: string | null
          price: number
          resale_max_price: number | null
          review_note: string | null
          show_row: boolean
          show_seat: boolean
          sort_order: number
          stadium_section_id: string | null
          stand: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          event_away?: string | null
          event_competition?: string | null
          event_home?: string | null
          event_kickoff_at?: string | null
          event_venue?: string | null
          id?: string
          is_active?: boolean
          is_free?: boolean
          match_id?: string | null
          name?: string
          notes?: string | null
          price?: number
          resale_max_price?: number | null
          review_note?: string | null
          show_row?: boolean
          show_seat?: boolean
          sort_order?: number
          stadium_section_id?: string | null
          stand?: string | null
          updated_at?: string
        }
        Update: {
          approval_status?: string
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          event_away?: string | null
          event_competition?: string | null
          event_home?: string | null
          event_kickoff_at?: string | null
          event_venue?: string | null
          id?: string
          is_active?: boolean
          is_free?: boolean
          match_id?: string | null
          name?: string
          notes?: string | null
          price?: number
          resale_max_price?: number | null
          review_note?: string | null
          show_row?: boolean
          show_seat?: boolean
          sort_order?: number
          stadium_section_id?: string | null
          stand?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_offers_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_offers_stadium_section_id_fkey"
            columns: ["stadium_section_id"]
            isOneToOne: false
            referencedRelation: "stadium_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      ticketing_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          label: string | null
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          label?: string | null
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name: string
          venue_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          label?: string | null
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string
          venue_id?: string | null
        }
        Relationships: []
      }
      ticketing_role_permissions: {
        Row: {
          created_at: string
          permission: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          permission: string
          role: string
        }
        Update: {
          created_at?: string
          permission?: string
          role?: string
        }
        Relationships: []
      }
      ticketing_staff: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          role: string
          team_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          role: string
          team_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          role?: string
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticketing_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          code: string
          created_at: string
          currency: string
          for_sale: boolean
          holder_email: string | null
          holder_name: string | null
          holder_phone: string | null
          id: string
          is_hidden: boolean
          issued_with_admin_code: boolean
          match_id: string | null
          offer_id: string | null
          price_paid: number
          resold_at: string | null
          row_label: string | null
          sale_price: number | null
          seat_label: string | null
          seller_email: string | null
          seller_phone: string | null
          status: string
          updated_at: string
          used_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          currency?: string
          for_sale?: boolean
          holder_email?: string | null
          holder_name?: string | null
          holder_phone?: string | null
          id?: string
          is_hidden?: boolean
          issued_with_admin_code?: boolean
          match_id?: string | null
          offer_id?: string | null
          price_paid?: number
          resold_at?: string | null
          row_label?: string | null
          sale_price?: number | null
          seat_label?: string | null
          seller_email?: string | null
          seller_phone?: string | null
          status?: string
          updated_at?: string
          used_at?: string | null
          user_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string
          for_sale?: boolean
          holder_email?: string | null
          holder_name?: string | null
          holder_phone?: string | null
          id?: string
          is_hidden?: boolean
          issued_with_admin_code?: boolean
          match_id?: string | null
          offer_id?: string | null
          price_paid?: number
          resold_at?: string | null
          row_label?: string | null
          sale_price?: number | null
          seat_label?: string | null
          seller_email?: string | null
          seller_phone?: string | null
          status?: string
          updated_at?: string
          used_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tickets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "ticket_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      transfers: {
        Row: {
          created_at: string
          fee: string | null
          from_club: string | null
          from_club_logo_url: string | null
          hidden: boolean
          id: string
          moved_on: string | null
          person_id: string
          person_type: string
          season: string | null
          sort_order: number
          to_club: string | null
          to_club_logo_url: string | null
          transfer_type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fee?: string | null
          from_club?: string | null
          from_club_logo_url?: string | null
          hidden?: boolean
          id?: string
          moved_on?: string | null
          person_id: string
          person_type?: string
          season?: string | null
          sort_order?: number
          to_club?: string | null
          to_club_logo_url?: string | null
          transfer_type?: string | null
        }
        Update: {
          created_at?: string
          fee?: string | null
          from_club?: string | null
          from_club_logo_url?: string | null
          hidden?: boolean
          id?: string
          moved_on?: string | null
          person_id?: string
          person_type?: string
          season?: string | null
          sort_order?: number
          to_club?: string | null
          to_club_logo_url?: string | null
          transfer_type?: string | null
        }
        Relationships: []
      }
      translations: {
        Row: {
          created_at: string
          id: string
          locale: string
          source_text: string
          translated_text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          locale: string
          source_text: string
          translated_text: string
        }
        Update: {
          created_at?: string
          id?: string
          locale?: string
          source_text?: string
          translated_text?: string
        }
        Relationships: []
      }
      ultras_posts: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          match_id: string | null
          meeting_place: string | null
          photo_url: string | null
          review_note: string | null
          status: string
          team_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          match_id?: string | null
          meeting_place?: string | null
          photo_url?: string | null
          review_note?: string | null
          status?: string
          team_id: string
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          match_id?: string | null
          meeting_place?: string | null
          photo_url?: string | null
          review_note?: string | null
          status?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ultras_posts_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ultras_posts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity: {
        Row: {
          last_active_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_active_at?: string
          user_id: string
        }
        Update: {
          last_active_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_ban_history: {
        Row: {
          action: string
          banned: boolean
          created_at: string
          id: string
          moderator_id: string | null
          reason: string | null
          strike: number
          suspended_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          banned?: boolean
          created_at?: string
          id?: string
          moderator_id?: string | null
          reason?: string | null
          strike?: number
          suspended_until?: string | null
          user_id: string
        }
        Update: {
          action?: string
          banned?: boolean
          created_at?: string
          id?: string
          moderator_id?: string | null
          reason?: string | null
          strike?: number
          suspended_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      user_suspensions: {
        Row: {
          banned: boolean
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          suspended_until: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          banned?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          suspended_until?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          banned?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          suspended_until?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      venues: {
        Row: {
          accessibility_info: string | null
          address: string | null
          capacity: number | null
          city: string | null
          country: string | null
          country_code: string | null
          created_at: string
          description: string | null
          facilities: string[]
          id: string
          image_url: string | null
          is_active: boolean
          map_url: string | null
          name: string
          parking_info: string | null
          regulations: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accessibility_info?: string | null
          address?: string | null
          capacity?: number | null
          city?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          facilities?: string[]
          id?: string
          image_url?: string | null
          is_active?: boolean
          map_url?: string | null
          name: string
          parking_info?: string | null
          regulations?: string | null
          updated_at?: string
        }
        Update: {
          accessibility_info?: string | null
          address?: string | null
          capacity?: number | null
          city?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          facilities?: string[]
          id?: string
          image_url?: string | null
          is_active?: boolean
          map_url?: string | null
          name?: string
          parking_info?: string | null
          regulations?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      verification_requests: {
        Row: {
          created_at: string
          id: string
          links: string | null
          proof: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          links?: string | null
          proof: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          links?: string | null
          proof?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_direct_messages: {
        Row: {
          attachment_duration_seconds: number | null
          attachment_kind: string | null
          attachment_path: string | null
          body: string
          created_at: string
          edited_at: string | null
          id: string
          message_origin: string | null
          read_at: string | null
          recipient_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_duration_seconds?: number | null
          attachment_kind?: string | null
          attachment_path?: string | null
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          message_origin?: string | null
          read_at?: string | null
          recipient_id: string
          sender_id: string
        }
        Update: {
          attachment_duration_seconds?: number | null
          attachment_kind?: string | null
          attachment_path?: string | null
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          message_origin?: string | null
          read_at?: string | null
          recipient_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_direct_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_direct_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_dm_deletions: {
        Row: {
          deleted_at: string
          peer_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          peer_id: string
          user_id: string
        }
        Update: {
          deleted_at?: string
          peer_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_dm_deletions_peer_id_fkey"
            columns: ["peer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_dm_deletions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_recordings: {
        Row: {
          audio_url: string
          chat_log: Json | null
          cover_url: string | null
          created_at: string
          description: string | null
          duration_seconds: number
          host_id: string
          id: string
          is_public: boolean
          match_id: string | null
          room_id: string | null
          speaker_timeline: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audio_url: string
          chat_log?: Json | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number
          host_id: string
          id?: string
          is_public?: boolean
          match_id?: string | null
          room_id?: string | null
          speaker_timeline?: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          audio_url?: string
          chat_log?: Json | null
          cover_url?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number
          host_id?: string
          id?: string
          is_public?: boolean
          match_id?: string | null
          room_id?: string | null
          speaker_timeline?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_recordings_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_recordings_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "voice_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_room_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          room_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_room_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "voice_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_room_participants: {
        Row: {
          anonymous: boolean
          created_at: string
          hand_raised: boolean
          id: string
          is_muted: boolean
          joined_at: string
          last_seen_at: string
          left_at: string | null
          role: string
          room_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anonymous?: boolean
          created_at?: string
          hand_raised?: boolean
          id?: string
          is_muted?: boolean
          joined_at?: string
          last_seen_at?: string
          left_at?: string | null
          role?: string
          room_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          anonymous?: boolean
          created_at?: string
          hand_raised?: boolean
          id?: string
          is_muted?: boolean
          joined_at?: string
          last_seen_at?: string
          left_at?: string | null
          role?: string
          room_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_room_participants_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "voice_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_room_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          room_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_room_reactions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "voice_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_rooms: {
        Row: {
          created_at: string
          description: string | null
          direct_peer_id: string | null
          ended_at: string | null
          host_active_at: string
          host_id: string
          id: string
          invite_code: string
          match_id: string | null
          photo_url: string | null
          room_kind: string
          started_at: string
          status: string
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          direct_peer_id?: string | null
          ended_at?: string | null
          host_active_at?: string
          host_id: string
          id?: string
          invite_code?: string
          match_id?: string | null
          photo_url?: string | null
          room_kind?: string
          started_at?: string
          status?: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          direct_peer_id?: string | null
          ended_at?: string | null
          host_active_at?: string
          host_id?: string
          id?: string
          invite_code?: string
          match_id?: string | null
          photo_url?: string | null
          room_kind?: string
          started_at?: string
          status?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_rooms_direct_peer_id_fkey"
            columns: ["direct_peer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_rooms_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_user_badges: {
        Row: {
          badge: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          badge: string
          updated_at?: string
          user_id: string
        }
        Update: {
          badge?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_user_badges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_last_active: {
        Args: { _limit?: number; _search?: string }
        Returns: {
          active_now: number
          active_today: number
          avatar_url: string
          display_name: string
          email: string
          last_active_at: string
          total: number
          user_id: string
          username: string
        }[]
      }
      admin_match_blocked: {
        Args: { _competition: string; _uid: string }
        Returns: boolean
      }
      admin_match_blocked_for_match: {
        Args: { _match: string; _uid: string }
        Returns: boolean
      }
      admin_recent_pushes: {
        Args: { _limit?: number }
        Returns: {
          audience_type: string
          body_en: string
          created_at: string
          id: string
          kind: string
          result: Json
          sent_at: string
          title_en: string
        }[]
      }
      admin_send_lineups_push: { Args: { _match: string }; Returns: undefined }
      admin_send_push: {
        Args: {
          _audience_type: string
          _body_ar: string
          _body_en: string
          _kind: string
          _path: string
          _team_id: string
          _title_ar: string
          _title_en: string
        }
        Returns: string
      }
      admin_unlock_allowed: { Args: { _uid: string }; Returns: boolean }
      ar_skeleton: { Args: { _t: string }; Returns: string }
      are_mutual_followers: {
        Args: { _a: string; _b: string }
        Returns: boolean
      }
      block_user: { Args: { _target: string }; Returns: undefined }
      can_view_recording: { Args: { _id: string }; Returns: boolean }
      can_view_social_profile: { Args: { _host: string }; Returns: boolean }
      chat_author_profiles: {
        Args: { _ids: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
        }[]
      }
      club_follower_count: { Args: { _team_id: string }; Returns: number }
      competition_follower_count: {
        Args: { _competition_id: string }
        Returns: number
      }
      competition_round_teams: {
        Args: { _competition_id: string; _season?: string }
        Returns: Json
      }
      competition_season_team: {
        Args: { _competition_id: string; _season?: string }
        Returns: Json
      }
      display_voice_badge: { Args: { _user: string }; Returns: string }
      duplicate_stadium: { Args: { _venue: string }; Returns: string }
      end_inactive_voice_rooms: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_match_push: {
        Args: {
          _ba: string
          _be: string
          _cat: string
          _match: string
          _player: string
          _ta: string
          _te: string
          _team: string
        }
        Returns: undefined
      }
      forward_admin_note: {
        Args: { _note: string; _photo_paths?: string[] }
        Returns: undefined
      }
      fuzzy_search: {
        Args: { _limit?: number; _q: string }
        Returns: {
          id: string
          kind: string
          score: number
        }[]
      }
      grant_admin: { Args: { _uid: string }; Returns: undefined }
      has_grant: {
        Args: { _scope: string; _team?: string; _uid: string }
        Returns: boolean
      }
      has_ticketing_permission: {
        Args: { _permission: string; _uid: string }
        Returns: boolean
      }
      hidden_competition_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      hidden_test_match_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      is_admin: { Args: { _uid: string }; Returns: boolean }
      is_blocked_between: { Args: { _a: string; _b: string }; Returns: boolean }
      is_main_admin: { Args: { _uid: string }; Returns: boolean }
      is_suspended: { Args: { _uid: string }; Returns: boolean }
      main_admin_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      match_prediction_tally: {
        Args: { _match_id: string }
        Returns: {
          choice: string
          votes: number
        }[]
      }
      match_push_score: {
        Args: {
          _ar: boolean
          _mark_team?: string
          _match: string
          _pens?: boolean
          _scoring_team: string
        }
        Returns: string
      }
      match_voting_open: { Args: { _match: string }; Returns: boolean }
      merge_records: {
        Args: { _drop: string; _keep: string; _kind: string }
        Returns: undefined
      }
      merge_suggestions: {
        Args: { _kind: string; _limit?: number }
        Returns: {
          a_id: string
          a_name: string
          b_id: string
          b_name: string
          score: number
        }[]
      }
      mute_all_alerts: { Args: Record<PropertyKey, never>; Returns: undefined }
      my_blocked_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          blocked_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      my_ticketing_permissions: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      norm_search: { Args: { _t: string }; Returns: string }
      player_follower_count: { Args: { _player_id: string }; Returns: number }
      public_contacts: {
        Args: { _user: string }
        Returns: {
          email: string
          phone: string
        }[]
      }
      public_profile: {
        Args: { _id: string }
        Returns: {
          avatar_url: string
          bio: string
          display_name: string
          followers: number
          following: number
          id: string
          is_public: boolean
          username: string
        }[]
      }
      queue_match_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recompute_standings: { Args: { _comp: string }; Returns: undefined }
      record_admin_unlock_attempt: {
        Args: { _succeeded: boolean; _uid: string }
        Returns: undefined
      }
      register_push_device: {
        Args: { _locale?: string; _token: string }
        Returns: undefined
      }
      reorder_stadium_items: {
        Args: { _ids: string[]; _kind: string }
        Returns: undefined
      }
      reply_admin_note: {
        Args: { _body: string; _message: string }
        Returns: undefined
      }
      reply_verification: {
        Args: { _message: string; _request: string }
        Returns: string
      }
      respond_admin_message: {
        Args: { _message: string; _response: string }
        Returns: undefined
      }
      respond_follow_request: {
        Args: { _accept: boolean; _request: string }
        Returns: undefined
      }
      restore_deleted_batch: { Args: { _batch_id: number }; Returns: number }
      review_verification: {
        Args: { _badge: string; _request: string }
        Returns: undefined
      }
      revoke_admin: { Args: { _uid: string }; Returns: undefined }
      search_profiles: {
        Args: { _limit?: number; _q: string }
        Returns: {
          avatar_url: string
          display_name: string
          followers: number
          id: string
          username: string
        }[]
      }
      search_teams: {
        Args: { _limit?: number; _q: string }
        Returns: {
          id: string
          score: number
        }[]
      }
      send_admin_chat: {
        Args: { _body: string; _recipient?: string }
        Returns: undefined
      }
      send_highlights_push: { Args: { _match_id: string }; Returns: undefined }
      send_transfer_push: { Args: { _transfer_id: string }; Returns: undefined }
      set_club_notification: {
        Args: { _enabled: boolean; _team_id: string }
        Returns: Json
      }
      set_competition_notification: {
        Args: { _competition_id: string; _enabled: boolean }
        Returns: Json
      }
      set_player_notification: {
        Args: { _enabled: boolean; _player_id: string }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      social_follow_list: {
        Args: { _kind: string; _user: string }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          username: string
        }[]
      }
      social_identity: {
        Args: { _ids: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          username: string
        }[]
      }
      social_profile: { Args: { _username: string }; Returns: Json }
      sync_source_match_stats: {
        Args: { _match: string; _stats: Json }
        Returns: undefined
      }
      ticket_offer_locations: {
        Args: { _offer_ids: string[] }
        Returns: {
          gate_name: string
          offer_id: string
          section_code: string
          section_name: string
          stand_name: string
        }[]
      }
      ticketing_audit_actors: {
        Args: { _ids: string[] }
        Returns: {
          display_name: string
          id: string
        }[]
      }
      ticketing_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      touch_last_active: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      unblock_user: { Args: { _target: string }; Returns: undefined }
      user_voice_room_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      voice_delete_room: { Args: { _room_id: string }; Returns: undefined }
      voice_end_private_call: { Args: { _room_id: string }; Returns: undefined }
      voice_end_room: { Args: { _room_id: string }; Returns: undefined }
      voice_host_activity: { Args: { _room_id: string }; Returns: undefined }
      voice_host_profiles: {
        Args: { _ids: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          followers: number
          id: string
        }[]
      }
      voice_manage_participant: {
        Args: { _action: string; _room_id: string; _user_id: string }
        Returns: undefined
      }
      voice_people: {
        Args: { _admin?: boolean; _q?: string }
        Returns: {
          avatar_url: string
          badge: string
          display_name: string
          followers: number
          id: string
          username: string
        }[]
      }
      voice_room_by_code: {
        Args: { _code: string }
        Returns: {
          description: string
          host_id: string
          id: string
          photo_url: string
          started_at: string
          status: string
          title: string
          visibility: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
