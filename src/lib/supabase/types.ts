/**
 * OTKr 数据库类型定义
 * 与 supabase/schema.sql 中的表结构一一对应
 * 
 * 后续可通过 `npx supabase gen types typescript` 自动从真实 DB 生成，
 * 目前为手动维护版本。
 */

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          avatar_url: string | null;
          bio: string | null;
          is_premium: boolean;
          is_banned: boolean;
          invited_by: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          username: string;
          avatar_url?: string | null;
          bio?: string | null;
          is_premium?: boolean;
          is_banned?: boolean;
          invited_by?: string | null;
          created_at?: string;
        };
        Update: {
          username?: string;
          avatar_url?: string | null;
          bio?: string | null;
          is_premium?: boolean;
          is_banned?: boolean;
          invited_by?: string | null;
        };
        Relationships: [];
      };

      invites: {
        Row: {
          id: string;
          code: string;
          created_by: string | null;
          used_by: string | null;
          used_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          created_by?: string | null;
          used_by?: string | null;
          used_at?: string | null;
          created_at?: string;
        };
        Update: {
          used_by?: string | null;
          used_at?: string | null;
        };
        Relationships: [];
      };

      posts: {
        Row: {
          id: string;
          author_id: string;
          image_url: string;
          compressed_image_url: string | null;
          caption: string | null;
          tags: string[];
          width: number | null;
          height: number | null;
          is_nsfw: boolean;
          likes_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          image_url: string;
          compressed_image_url?: string | null;
          caption?: string | null;
          tags?: string[];
          width?: number | null;
          height?: number | null;
          is_nsfw?: boolean;
          likes_count?: number;
          created_at?: string;
        };
        Update: {
          image_url?: string;
          compressed_image_url?: string | null;
          caption?: string | null;
          tags?: string[];
          is_nsfw?: boolean;
        };
        Relationships: [];
      };

      likes: {
        Row: {
          post_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          post_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };

      follows: {
        Row: {
          follower_id: string;
          following_id: string;
          created_at: string;
        };
        Insert: {
          follower_id: string;
          following_id: string;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };

      comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at?: string;
        };
        Update: {
          content?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_username_available: {
        Args: { candidate: string };
        Returns: boolean;
      };
      check_invite_code: {
        Args: { code_input: string };
        Returns: boolean;
      };
      create_invite_code: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

// ----------- 常用的便捷类型别名 -----------
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Post    = Database["public"]["Tables"]["posts"]["Row"];
export type Invite  = Database["public"]["Tables"]["invites"]["Row"];
export type Like    = Database["public"]["Tables"]["likes"]["Row"];
export type Follow  = Database["public"]["Tables"]["follows"]["Row"];
export type Comment = Database["public"]["Tables"]["comments"]["Row"];

// 带作者信息的 Post（join 查询用）
export type PostWithAuthor = Post & {
  profiles: Pick<Profile, "username" | "avatar_url"> | null;
};

// 带作者信息的 Comment（join 查询用）
export type CommentWithAuthor = Comment & {
  profiles: Pick<Profile, "username" | "avatar_url"> | null;
};
