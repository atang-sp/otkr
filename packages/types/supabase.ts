export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type PostMediaItem = {
  image_url: string
  compressed_image_url?: string | null
  width?: number | null
  height?: number | null
}

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      user_settings: {
        Row: { user_id: string; show_sensitive: boolean; default_post_visibility: Database['public']['Enums']['post_visibility']; locale: string }
        Insert: { user_id: string; show_sensitive?: boolean; default_post_visibility?: Database['public']['Enums']['post_visibility']; locale?: string }
        Update: { show_sensitive?: boolean; default_post_visibility?: Database['public']['Enums']['post_visibility']; locale?: string }
        Relationships: []
      }
      bottle_templates: {
        Row: {
          id: string
          creator_id: string | null
          title: string
          description: string | null
          schema: Json
          usage_count: number
          archived_at: string | null
          is_public: boolean
          created_at: string
          updated_at: string
        }
        Insert: { id?: string; creator_id?: string | null; title: string; description?: string | null; schema: Json; is_public?: boolean; archived_at?: string | null }
        Update: { title?: string; description?: string | null; schema?: Json; is_public?: boolean; archived_at?: string | null }
        Relationships: [
          {
            foreignKeyName: "bottle_templates_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      user_bottles: {
        Row: {
          id: string
          user_id: string
          template_id: string
          answers: Json
          color_hex: string
          is_pinned: boolean
          created_at: string
          updated_at: string
        }
        Insert: { user_id: string; template_id: string; answers: Json; color_hex?: string; is_pinned?: boolean; updated_at?: string }
        Update: { answers?: Json; color_hex?: string; is_pinned?: boolean; updated_at?: string }
        Relationships: [
          {
            foreignKeyName: "user_bottles_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "bottle_templates"
            referencedColumns: ["id"]
          }
        ]
      }
      asks: {
        Row: {
          asker_id: string
          content: string
          created_at: string
          id: string
          is_anonymous: boolean
          post_id: string | null
          recipient_id: string
          status: string
        }
        Insert: {
          asker_id: string
          content: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          post_id?: string | null
          recipient_id: string
          status?: string
        }
        Update: {
          asker_id?: string
          content?: string
          created_at?: string
          id?: string
          is_anonymous?: boolean
          post_id?: string | null
          recipient_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "asks_asker_id_fkey"
            columns: ["asker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bookmarks: {
        Row: {
          id: string
          user_id: string
          post_id: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          post_id: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          post_id?: string
          created_at?: string
        }
        Relationships: []
      }
      comment_likes: {
        Row: {
          user_id: string
          comment_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          comment_id: string
          created_at?: string
        }
        Update: {
          user_id?: string
          comment_id?: string
          created_at?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocker_id: string
          blocked_id: string
          created_at: string
        }
        Insert: {
          blocker_id: string
          blocked_id: string
          created_at?: string
        }
        Update: {
          blocker_id?: string
          blocked_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      conversations: {
        Row: {
          id: string
          participant1_id: string
          participant2_id: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          participant1_id: string
          participant2_id: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          participant1_id?: string
          participant2_id?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_participant1_id_fkey"
            columns: ["participant1_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_participant2_id_fkey"
            columns: ["participant2_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      comments: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          post_id: string
          parent_comment_id: string | null
          reply_count: number
          like_count: number
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          post_id: string
          parent_comment_id?: string | null
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          post_id?: string
          parent_comment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          id: string
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string
          content: string | null
          image_url: string | null
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          content?: string | null
          image_url?: string | null
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string
          content?: string | null
          image_url?: string | null
          is_read?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          ask_id: string | null
          comment_id: string | null
          created_at: string
          id: string
          is_read: boolean
          post_id: string | null
          recipient_id: string
          type: Database["public"]["Enums"]["notification_type"]
        }
        Insert: {
          actor_id?: string | null
          ask_id?: string | null
          comment_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          post_id?: string | null
          recipient_id: string
          type: Database["public"]["Enums"]["notification_type"]
        }
        Update: {
          actor_id?: string | null
          ask_id?: string | null
          comment_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          post_id?: string | null
          recipient_id?: string
          type?: Database["public"]["Enums"]["notification_type"]
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "answered_asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_ask_id_fkey"
            columns: ["ask_id"]
            isOneToOne: false
            referencedRelation: "asks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_edit_history: {
        Row: {
          id: string
          post_id: string
          caption: string | null
          tags: string[]
          edited_at: string
        }
        Insert: {
          id?: string
          post_id: string
          caption?: string | null
          tags?: string[]
          edited_at?: string
        }
        Update: {
          id?: string
          post_id?: string
          caption?: string | null
          tags?: string[]
          edited_at?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          id: string
          user_id: string
          token: string
          platform: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          token: string
          platform?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          token?: string
          platform?: string
          created_at?: string
        }
        Relationships: []
      }
      posts: {
        Row: {
          author_id: string
          title: string | null
          caption: string | null
          compressed_image_url: string | null
          created_at: string
          height: number | null
          id: string
          image_url: string | null
          media: PostMediaItem[]
          is_nsfw: boolean
          likes_count: number
          reposts_count: number
          tags: string[] | null
          width: number | null
          visibility: Database["public"]["Enums"]["post_visibility"]
          parent_post_id: string | null
          root_post_id: string | null
          trail_ids: string[] | null
          user_bottle_id: string | null
          edited_at: string | null
        }
        Insert: {
          author_id: string
          title?: string | null
          caption?: string | null
          compressed_image_url?: string | null
          created_at?: string
          height?: number | null
          id?: string
          image_url?: string | null
          media?: PostMediaItem[]
          is_nsfw?: boolean
          likes_count?: number
          reposts_count?: number
          tags?: string[] | null
          width?: number | null
          visibility?: Database["public"]["Enums"]["post_visibility"]
          parent_post_id?: string | null
          root_post_id?: string | null
          trail_ids?: string[] | null
          user_bottle_id?: string | null
        }
        Update: {
          author_id?: string
          title?: string | null
          caption?: string | null
          compressed_image_url?: string | null
          created_at?: string
          height?: number | null
          id?: string
          image_url?: string | null
          media?: PostMediaItem[]
          is_nsfw?: boolean
          likes_count?: number
          reposts_count?: number
          tags?: string[] | null
          width?: number | null
          visibility?: Database["public"]["Enums"]["post_visibility"]
          parent_post_id?: string | null
          root_post_id?: string | null
          user_bottle_id?: string | null
          edited_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_user_bottle_id_fkey"
            columns: ["user_bottle_id"]
            isOneToOne: false
            referencedRelation: "user_bottles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          allow_anonymous_asks: boolean
          ask_permission: string
          ask_prompt: string | null
          avatar_url: string | null
          bio: string | null
          created_at: string
          id: string
          invited_by: string | null
          is_banned: boolean
          is_premium: boolean
          username: string
          role: string | null
          pronouns: string | null
          kinks: string[] | null
          location_region: string | null
          latitude: number | null
          longitude: number | null
          location_visibility: string
          location_updated_at: string | null
          last_active_at: string | null
          muted_tags: string[] | null
          push_token: string | null
        }
        Insert: {
          allow_anonymous_asks?: boolean
          ask_permission?: string
          ask_prompt?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          id: string
          invited_by?: string | null
          is_banned?: boolean
          is_premium?: boolean
          username: string
          role?: string | null
          pronouns?: string | null
          kinks?: string[] | null
          location_region?: string | null
          latitude?: number | null
          longitude?: number | null
          location_visibility?: string
          location_updated_at?: string | null
          last_active_at?: string | null
          muted_tags?: string[] | null
          push_token?: string | null
        }
        Update: {
          allow_anonymous_asks?: boolean
          ask_permission?: string
          ask_prompt?: string | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          id?: string
          invited_by?: string | null
          is_banned?: boolean
          is_premium?: boolean
          username?: string
          role?: string | null
          pronouns?: string | null
          kinks?: string[] | null
          location_region?: string | null
          latitude?: number | null
          longitude?: number | null
          location_visibility?: string
          location_updated_at?: string | null
          last_active_at?: string | null
          muted_tags?: string[] | null
          push_token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_tag_prefs: {
        Row: {
          id: string
          user_id: string
          tag: string
          action: Database["public"]["Enums"]["tag_action"]
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          tag: string
          action: Database["public"]["Enums"]["tag_action"]
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          tag?: string
          action?: Database["public"]["Enums"]["tag_action"]
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_tag_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      reports: {
        Row: {
          id: string
          reporter_id: string
          target_type: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id: string
          reason: string
          details: string | null
          status: 'pending' | 'reviewed' | 'resolved' | 'rejected'
          resolution_action: string | null
          resolution_note: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          reporter_id: string
          target_type: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id: string
          reason: string
          details?: string | null
          status?: 'pending' | 'reviewed' | 'resolved' | 'rejected'
          resolution_action?: string | null
          resolution_note?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reporter_id?: string
          target_type?: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id?: string
          reason?: string
          details?: string | null
          status?: 'pending' | 'reviewed' | 'resolved' | 'rejected'
          resolution_action?: string | null
          resolution_note?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      moderation_actions: {
        Row: {
          id: string
          admin_id: string
          report_id: string | null
          target_type: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id: string
          target_user_id: string | null
          action: 'mark_reviewed' | 'dismiss' | 'resolve_only' | 'delete_post' | 'delete_comment' | 'archive_template' | 'ban_user' | 'block_ask_sender'
          note: string | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          admin_id: string
          report_id?: string | null
          target_type: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id: string
          target_user_id?: string | null
          action: 'mark_reviewed' | 'dismiss' | 'resolve_only' | 'delete_post' | 'delete_comment' | 'archive_template' | 'ban_user' | 'block_ask_sender'
          note?: string | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          note?: string | null
          metadata?: Json
        }
        Relationships: []
      }
      reposts: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reposts_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reposts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      showcase_profiles: {
        Row: {
          id: string
          source: string
          source_user_id: string
          source_username: string
          username: string
          avatar_url: string | null
          bio: string | null
          role: string | null
          kinks: string[] | null
          location_region: string | null
          latitude: number | null
          longitude: number | null
          claimed_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          source?: string
          source_user_id: string
          source_username: string
          username: string
          avatar_url?: string | null
          bio?: string | null
          role?: string | null
          kinks?: string[] | null
          location_region?: string | null
          latitude?: number | null
          longitude?: number | null
          claimed_by?: string | null
          created_at?: string
        }
        Update: {
          source?: string
          source_user_id?: string
          source_username?: string
          username?: string
          avatar_url?: string | null
          bio?: string | null
          role?: string | null
          kinks?: string[] | null
          location_region?: string | null
          latitude?: number | null
          longitude?: number | null
          claimed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "showcase_profiles_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      discover_skips: {
        Row: {
          viewer_id: string
          target_type: 'profile' | 'showcase'
          target_id: string
          skipped_at: string
        }
        Insert: {
          viewer_id: string
          target_type: 'profile' | 'showcase'
          target_id: string
          skipped_at?: string
        }
        Update: {
          skipped_at?: string
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          user_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          created_at?: string
        }
        Update: {
          created_at?: string
        }
        Relationships: []
      }
      showcase_invite_allocations: {
        Row: {
          inviter_id: string
          showcase_id: string
          invite_id: string
          created_at: string
        }
        Insert: {
          inviter_id: string
          showcase_id: string
          invite_id: string
          created_at?: string
        }
        Update: {
          invite_id?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      answered_asks: {
        Row: {
          asker_id: string | null
          asker_username: string | null
          asker_avatar_url: string | null
          content: string | null
          created_at: string | null
          id: string | null
          is_anonymous: boolean | null
          post_id: string | null
          recipient_id: string | null
          status: string | null
        }
        Insert: {
          asker_id?: never
          content?: string | null
          created_at?: string | null
          id?: string | null
          is_anonymous?: boolean | null
          post_id?: string | null
          recipient_id?: string | null
          status?: string | null
        }
        Update: {
          asker_id?: never
          content?: string | null
          created_at?: string | null
          id?: string | null
          is_anonymous?: boolean | null
          post_id?: string | null
          recipient_id?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asks_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asks_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      get_following_post_ids: {
        Args: { p_limit?: number; p_before_time?: string; p_before_id?: string; p_tag?: string }
        Returns: { id: string; created_at: string }[]
      }
      get_following_feed_ids: {
        Args: { p_limit?: number; p_before_time?: string; p_before_id?: string; p_tag?: string }
        Returns: { post_id: string; action_at: string; feed_type: string; reposter_id: string | null; reposter_username: string | null }[]
      }
      get_for_you_feed_ids: {
        Args: { p_limit?: number; p_before_time?: string; p_before_id?: string; p_tag?: string }
        Returns: { post_id: string; score: number; created_at: string }[]
      }
      search_posts: {
        Args: { p_query: string; p_limit?: number; p_offset?: number }
        Returns: { id: string; rank: number }[]
      }
      post_comment_counts: {
        Args: { p_post_ids: string[] }
        Returns: { post_id: string; comment_count: number }[]
      }
      search_profiles: {
        Args: { p_query: string; p_limit?: number; p_offset?: number }
        Returns: { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null; similarity: number }[]
      }
      get_conversation_inbox: {
        Args: { p_limit?: number; p_before_time?: string; p_before_id?: string }
        Returns: { id: string; updated_at: string; other_user_id: string; username: string; avatar_url: string | null; last_message_content: string | null; unread_count: number }[]
      }
      send_text_message: { Args: { p_id: string; p_conversation_id: string; p_content: string }; Returns: Json }
      reject_ask: { Args: { p_id: string }; Returns: string }
      users_can_interact: { Args: { p_other: string }; Returns: boolean }
      post_is_visible: { Args: { p_id: string }; Returns: boolean }
      get_ask_profile: {
        Args: { p_username: string }
        Returns: {
          id: string
          username: string
          avatar_url: string | null
          allow_anonymous_asks: boolean
          ask_permission: string
          ask_prompt: string | null
          can_ask: boolean
        }[]
      }
      block_anonymous_asker: {
        Args: { p_ask_id: string; p_report_reason?: string | null; p_report_details?: string | null }
        Returns: Json
      }
      get_ask_blocks: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; source_ask_id: string | null; source_preview: string | null; created_at: string }[]
      }
      unblock_anonymous_asker: { Args: { p_block_id: string }; Returns: undefined }
      get_inbox_history: {
        Args: { p_status: string; p_limit?: number; p_offset?: number }
        Returns: {
          id: string
          content: string
          is_anonymous: boolean
          status: string
          post_id: string | null
          created_at: string
          asker_id: string | null
          asker_username: string | null
          asker_avatar_url: string | null
        }[]
      }
      restore_ask: { Args: { p_id: string }; Returns: string }
      get_sent_asks: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          id: string
          recipient_id: string
          recipient_username: string
          recipient_avatar_url: string | null
          content: string
          is_anonymous: boolean
          status: string
          post_id: string | null
          created_at: string
        }[]
      }
      retract_ask: { Args: { p_id: string }; Returns: string }
      get_profile_qa_post_ids: {
        Args: {
          p_profile_id: string
          p_limit?: number
          p_before_time?: string | null
          p_before_id?: string | null
        }
        Returns: { id: string; created_at: string }[]
      }
      get_template_respondents: {
        Args: { p_template_id: string; p_limit?: number; p_offset?: number }
        Returns: {
          user_id: string
          username: string
          avatar_url: string | null
          role: string | null
          location_region: string | null
          answers: Json
          color_hex: string
          is_pinned: boolean
          updated_at: string
        }[]
      }
      edit_post: { Args: { p_post_id: string; p_caption?: string; p_tags?: string[] }; Returns: undefined }
      delete_own_post: { Args: { p_id: string }; Returns: Json }
      publish_post: { Args: { p_post: Json; p_ask_ids?: string[] }; Returns: string }
      replace_tag_preferences: { Args: { p_preferences: Json }; Returns: undefined }
      get_trending_tags: {
        Args: Record<PropertyKey, never>
        Returns: { tag: string; count: number }[]
      }
      get_own_blocks: {
        Args: Record<string, never>
        Returns: { blocker_id: string; blocked_id: string; created_at: string; blocked: { id: string; username: string; avatar_url: string | null } }[]
      }
      get_inbox_asks: {
        Args: {
          p_ask_ids?: string[]
        }
        Returns: {
          id: string
          content: string
          is_anonymous: boolean
          status: string
          created_at: string
          asker_id: string | null
          asker_username: string | null
          asker_avatar_url: string | null
        }[]
      }
      ban_user_and_downstream: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      check_invite_code: { Args: { code_input: string }; Returns: boolean }
      create_invite_code: { Args: never; Returns: string }
      generate_invite_code: { Args: never; Returns: string }
      get_mixed_feed: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_target_user_id: string
          p_viewer_id: string
        }
        Returns: Database["public"]["CompositeTypes"]["feed_post"][]
        SetofOptions: {
          from: "*"
          to: "feed_post"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_post_asks: {
        Args: { p_post_id: string }
        Returns: {
          asker_id: string | null
          asker_username: string | null
          asker_avatar_url: string | null
          content: string
          created_at: string
          id: string
          is_anonymous: boolean
          recipient_id: string
          status: string
        }[]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      cleanup_invalid_push_tokens: { Args: { p_tokens: string[] }; Returns: number }
      admin_list_reports: {
        Args: {
          p_status?: string | null
          p_target_type?: string | null
          p_limit?: number
          p_before_time?: string | null
          p_before_id?: string | null
        }
        Returns: {
          id: string
          reporter_id: string
          reporter_username: string | null
          reporter_avatar_url: string | null
          target_type: 'post' | 'user' | 'comment' | 'ask' | 'bottle_template'
          target_id: string
          reason: string
          details: string | null
          status: 'pending' | 'reviewed' | 'resolved' | 'rejected'
          resolution_action: string | null
          resolution_note: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          created_at: string
          updated_at: string
          target_exists: boolean
          target_title: string | null
          target_preview: string | null
          target_author_id: string | null
          target_author_username: string | null
          target_context_id: string | null
          target_status: string | null
          target_is_anonymous: boolean
        }[]
      }
      admin_resolve_report: {
        Args: {
          p_report_id: string
          p_status: string
          p_action?: string | null
          p_note?: string | null
        }
        Returns: Json
      }
      skip_discover_target: { Args: { p_target_type: string; p_target_id: string }; Returns: undefined }
      unskip_discover_target: { Args: { p_target_type: string; p_target_id: string }; Returns: undefined }
      clear_discover_skips: { Args: Record<PropertyKey, never>; Returns: undefined }
      get_discover_filter_options: { Args: Record<PropertyKey, never>; Returns: Json }
      touch_last_active: { Args: Record<PropertyKey, never>; Returns: undefined }
      allocate_showcase_invite: { Args: { p_showcase_id: string }; Returns: Json }
      pin_user_bottle: { Args: { p_bottle_id?: string | null }; Returns: undefined }
      is_username_available: { Args: { candidate: string }; Returns: boolean }
      claim_showcase_profile: { Args: { p_source: string; p_source_username: string }; Returns: boolean }
      discover_nearby: {
        Args: {
          p_lat?: number | null
          p_lng?: number | null
          p_radius_m?: number | null
          p_region?: string | null
          p_role?: string | null
          p_limit?: number
          p_offset?: number
          p_include_city_only?: boolean
          p_exclude_ids?: string[]
          p_kink?: string | null
        }
        Returns: {
          id: string
          username: string
          avatar_url: string | null
          bio: string | null
          role: string | null
          pronouns: string | null
          kinks: string[] | null
          location_region: string | null
          is_premium: boolean
          is_banned: boolean
          invited_by: string | null
          allow_anonymous_asks: boolean
          muted_tags: string[] | null
          push_token: string | null
          created_at: string
          distance_m: number | null
          activity_band: string | null
        }[]
      }
      discover_nearby_showcase: {
        Args: {
          p_lat?: number | null
          p_lng?: number | null
          p_radius_m?: number | null
          p_region?: string | null
          p_role?: string | null
          p_limit?: number
          p_offset?: number
          p_include_city_only?: boolean
          p_exclude_ids?: string[]
          p_kink?: string | null
        }
        Returns: {
          id: string
          source: string
          source_user_id: string
          source_username: string
          username: string
          avatar_url: string | null
          bio: string | null
          role: string | null
          kinks: string[] | null
          location_region: string | null
          created_at: string
          distance_m: number | null
        }[]
      }
    }
    Enums: {
      tag_action: "mute" | "blur"
      post_visibility: "public" | "followers_only" | "mutuals_only" | "private"
      notification_type:
        | "LIKE"
        | "COMMENT"
        | "REPOST"
        | "FOLLOW"
        | "INVITE_JOINED"
        | "ASK_RECEIVED"
        | "ASK_ANSWERED"
    }
    CompositeTypes: {
      feed_post: {
        id: string | null
        author_id: string | null
        image_url: string | null
        compressed_image_url: string | null
        caption: string | null
        tags: string[] | null
        width: number | null
        height: number | null
        is_nsfw: boolean | null
        created_at: string | null
        feed_type: string | null
        action_timestamp: string | null
        reposter_id: string | null
        likes_count: number | null
        reposts_count: number | null
        is_liked: boolean | null
        is_reposted: boolean | null
      }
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
    Enums: {
      notification_type: [
        "LIKE",
        "COMMENT",
        "REPOST",
        "FOLLOW",
        "INVITE_JOINED",
        "ASK_RECEIVED",
        "ASK_ANSWERED",
      ],
    },
  },
} as const
// ----------- 常用的便捷类型别名 -----------
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Post    = Database["public"]["Tables"]["posts"]["Row"];
export type Invite  = Database["public"]["Tables"]["invites"]["Row"];
export type Like    = Database["public"]["Tables"]["likes"]["Row"];
export type Follow  = Database["public"]["Tables"]["follows"]["Row"];
export type Comment = Database["public"]["Tables"]["comments"]["Row"];

// Trail post 不再递归引用自身，避免 TS 6.0 栈溢出
export type TrailPost = Post & {
  profiles: Pick<Profile, "username" | "avatar_url"> | null;
};

// 带作者信息的 Post（join 查询用）
export type EmbeddedBottle = Database['public']['Tables']['user_bottles']['Row'] & {
  bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] | null;
};

export type PostWithAuthor = Post & {
  profiles: Pick<Profile, "username" | "avatar_url"> | null;
  // The security-invoker view projects only public answer fields. Anonymous
  // answers intentionally have no asker identity; this is not an asks row.
  answered_asks?: Pick<Database['public']['Views']['answered_asks']['Row'], 'id' | 'content' | 'is_anonymous' | 'asker_id' | 'asker_username' | 'asker_avatar_url'>[];
  trail_posts?: TrailPost[];
  source_unavailable?: boolean;
  initial_liked?: boolean;
  initial_reposted?: boolean;
  comments_count?: number;
  embedded_bottle?: EmbeddedBottle | null;
  viewer_bottle_answers?: Record<string, number> | null;
  initial_bookmarked?: boolean;
  feed_type?: 'original' | 'repost' | 'comment';
  reposter?: { id: string; username: string } | null;
  feed_comment?: { id: string; content: string; author: { id: string; username: string } } | null;
};

// 带作者信息的 Comment（join 查询用）
export type CommentWithAuthor = Comment & {
  profiles: Pick<Profile, "username" | "avatar_url"> | null;
};
