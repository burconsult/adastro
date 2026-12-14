import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.SUPABASE_URL || 'https://placeholder.supabase.co'
const supabasePublishableKey = import.meta.env.SUPABASE_PUBLISHABLE_KEY || 'placeholder-publishable-key'
const supabaseSecretKey = import.meta.env.SUPABASE_SECRET_KEY
const hasSecretKey = typeof supabaseSecretKey === 'string' && supabaseSecretKey.length > 0

if (!import.meta.env.SUPABASE_URL || !import.meta.env.SUPABASE_PUBLISHABLE_KEY) {
  console.warn('⚠️  Supabase environment variables not configured. Using placeholder values for development.')
}

if (import.meta.env.SSR && !hasSecretKey) {
  console.error('❌ SUPABASE_SECRET_KEY is not configured. Admin routes and privileged operations will fail closed.')
}

// Client for public operations (with RLS)
export const supabase = createClient(supabaseUrl, supabasePublishableKey)

// Admin client for server-side operations (bypasses RLS)
export const supabaseAdmin = createClient(
  supabaseUrl,
  hasSecretKey ? supabaseSecretKey : 'missing-secret-key',
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
)

export const isSupabaseAdminConfigured = hasSecretKey

export function createSupabaseServerClient(accessToken?: string) {
  return createClient(
    supabaseUrl,
    supabasePublishableKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false
      },
      ...(accessToken
        ? {
            global: {
              headers: {
                Authorization: `Bearer ${accessToken}`
              }
            }
          }
        : {})
    }
  )
}

// Supabase checks the whole schema before inferring rows, including
// relationships and the views/functions maps even when they are empty.
type ForeignKey<Name extends string, Column extends string, Target extends string> = {
  foreignKeyName: Name
  columns: [Column]
  referencedRelation: Target
  referencedColumns: ['id']
}

type Table<Row, RequiredKeys extends keyof Row, Relationships = []> = {
  Row: Row
  Insert: Pick<Row, RequiredKeys> & Partial<Omit<Row, RequiredKeys>>
  Update: Partial<Row>
  Relationships: Relationships
}

export type Database = {
  public: {
    Views: Record<never, never>
    Functions: {
      create_post_version: {
        Args: {
          target_post_id: string
          version_snapshot: Record<string, unknown>
          actor_author_id?: string | null
        }
        Returns: Database['public']['Tables']['post_versions']['Row']
      }
      process_scheduled_posts: {
        Args: { batch_size?: number }
        Returns: {
          processed_schedule_id: string
          processed_post_id: string
          outcome: 'published' | 'pending' | 'failed' | 'cancelled'
          processing_error: string | null
        }[]
      }
    }
    Tables: {
      site_settings: Table<{
        id: string
        key: string
        value: unknown
        category: string
        description: string | null
        created_at: string
        updated_at: string
      }, 'key' | 'value' | 'category'>
      analytics_events: Table<{
        id: string
        event_type: string
        entity_type: string
        entity_id: string | null
        data: Record<string, unknown>
        user_agent: string | null
        ip_address: string | null
        created_at: string
      }, 'event_type' | 'entity_type' | 'data'>
      migration_jobs: Table<{
        id: string
        filename: string
        status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'rolled_back'
        progress: number
        total_items: number
        processed_items: number
        options: Record<string, unknown> | null
        rollback_safe: boolean
        results: Record<string, unknown> | null
        error_log: string | null
        created_at: string
        started_at: string | null
        completed_at: string | null
      }, 'filename' | 'status'>
      scheduled_posts: Table<{
        id: string
        post_id: string
        scheduled_for: string
        status: 'pending' | 'processing' | 'published' | 'failed' | 'cancelled'
        retry_count: number
        error_message: string | null
        created_at: string
        updated_at: string
      }, 'post_id' | 'scheduled_for', [ForeignKey<'scheduled_posts_post_id_fkey', 'post_id', 'posts'>]>
      system_logs: Table<{
        id: string
        level: 'debug' | 'info' | 'warn' | 'error' | 'critical'
        category: string
        message: string
        data: Record<string, unknown> | null
        source: string | null
        created_at: string
      }, 'level' | 'category' | 'message'>

      authors: {
        Relationships: []
        Row: {
          id: string
          name: string
          slug: string
          email: string
          bio: string | null
          avatar_url: string | null
          auth_user_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          email: string
          bio?: string | null
          avatar_url?: string | null
          auth_user_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          email?: string
          bio?: string | null
          avatar_url?: string | null
          auth_user_id?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      categories: {
        Relationships: [ForeignKey<'categories_parent_id_fkey', 'parent_id', 'categories'>]
        Row: {
          id: string
          name: string
          slug: string
          description: string | null
          parent_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          description?: string | null
          parent_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          description?: string | null
          parent_id?: string | null
          created_at?: string
        }
      }
      tags: {
        Relationships: []
        Row: {
          id: string
          name: string
          slug: string
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
          created_at?: string
        }
      }
      posts: {
        Relationships: [
          ForeignKey<'posts_author_id_fkey', 'author_id', 'authors'>,
          ForeignKey<'posts_featured_image_id_fkey', 'featured_image_id', 'media_assets'>,
          ForeignKey<'posts_audio_asset_id_fkey', 'audio_asset_id', 'media_assets'>
        ]
        Row: {
          id: string
          title: string
          slug: string
          locale: string
          content: string
          blocks: any
          excerpt: string | null
          author_id: string
          featured_image_id?: string | null
          audio_asset_id?: string | null
          status: 'draft' | 'published' | 'scheduled'
          published_at: string | null
          created_at: string
          updated_at: string
          seo_metadata: any | null
          custom_fields: any | null
        }
        Insert: {
          id?: string
          title: string
          slug: string
          locale?: string
          content: string
          blocks?: any
          excerpt?: string | null
          author_id: string
          featured_image_id?: string | null
          audio_asset_id?: string | null
          status?: 'draft' | 'published' | 'scheduled'
          published_at?: string | null
          created_at?: string
          updated_at?: string
          seo_metadata?: any | null
          custom_fields?: any | null
        }
        Update: {
          id?: string
          title?: string
          slug?: string
          locale?: string
          content?: string
          blocks?: any
          excerpt?: string | null
          author_id?: string
          featured_image_id?: string | null
          audio_asset_id?: string | null
          status?: 'draft' | 'published' | 'scheduled'
          published_at?: string | null
          created_at?: string
          updated_at?: string
          seo_metadata?: any | null
          custom_fields?: any | null
        }
      }
      post_versions: {
        Relationships: [
          ForeignKey<'post_versions_post_id_fkey', 'post_id', 'posts'>,
          ForeignKey<'post_versions_created_by_fkey', 'created_by', 'authors'>
        ]
        Row: {
          id: string
          post_id: string
          version_number: number
          snapshot: any
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          post_id: string
          version_number: number
          snapshot: any
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          post_id?: string
          version_number?: number
          snapshot?: any
          created_by?: string | null
          created_at?: string
        }
      }
      pages: {
        Relationships: [ForeignKey<'pages_author_id_fkey', 'author_id', 'authors'>]
        Row: {
          id: string
          title: string
          slug: string
          locale: string
          status: 'draft' | 'published' | 'archived'
          template: string
          content_blocks: any
          content_html: string | null
          excerpt: string | null
          author_id: string | null
          seo_metadata: any | null
          published_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          slug: string
          locale?: string
          status?: 'draft' | 'published' | 'archived'
          template?: string
          content_blocks?: any
          content_html?: string | null
          excerpt?: string | null
          author_id?: string | null
          seo_metadata?: any | null
          published_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          slug?: string
          locale?: string
          status?: 'draft' | 'published' | 'archived'
          template?: string
          content_blocks?: any
          content_html?: string | null
          excerpt?: string | null
          author_id?: string | null
          seo_metadata?: any | null
          published_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      page_versions: {
        Relationships: [
          ForeignKey<'page_versions_page_id_fkey', 'page_id', 'pages'>,
          ForeignKey<'page_versions_created_by_fkey', 'created_by', 'authors'>
        ]
        Row: {
          id: string
          page_id: string
          version_number: number
          snapshot: any
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          page_id: string
          version_number: number
          snapshot: any
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          page_id?: string
          version_number?: number
          snapshot?: any
          created_by?: string | null
          created_at?: string
        }
      }
      page_sections: {
        Relationships: [ForeignKey<'page_sections_page_id_fkey', 'page_id', 'pages'>]
        Row: {
          id: string
          page_id: string
          type: string
          content: any
          order_index: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          page_id: string
          type: string
          content?: any
          order_index?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          page_id?: string
          type?: string
          content?: any
          order_index?: number
          created_at?: string
          updated_at?: string
        }
      }
      media_assets: {
        Relationships: [ForeignKey<'media_assets_uploaded_by_fkey', 'uploaded_by', 'authors'>]
        Row: {
          id: string
          filename: string
          storage_path: string
          alt_text: string | null
          caption: string | null
          mime_type: string
          file_size: number
          dimensions: any | null
          original_filename: string | null
          original_storage_path: string | null
          original_mime_type: string | null
          original_file_size: number | null
          original_dimensions: any | null
          uploaded_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          filename: string
          storage_path: string
          alt_text?: string | null
          caption?: string | null
          mime_type: string
          file_size: number
          dimensions?: any | null
          original_filename?: string | null
          original_storage_path?: string | null
          original_mime_type?: string | null
          original_file_size?: number | null
          original_dimensions?: any | null
          uploaded_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          filename?: string
          storage_path?: string
          alt_text?: string | null
          caption?: string | null
          mime_type?: string
          file_size?: number
          dimensions?: any | null
          original_filename?: string | null
          original_storage_path?: string | null
          original_mime_type?: string | null
          original_file_size?: number | null
          original_dimensions?: any | null
          uploaded_by?: string | null
          created_at?: string
        }
      }
      user_profiles: {
        Relationships: []
        Row: {
          id: string
          auth_user_id: string
          full_name: string | null
          bio: string | null
          avatar_url: string | null
          avatar_source: string | null
          data: any
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          auth_user_id: string
          full_name?: string | null
          bio?: string | null
          avatar_url?: string | null
          avatar_source?: string | null
          data?: any
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          auth_user_id?: string
          full_name?: string | null
          bio?: string | null
          avatar_url?: string | null
          avatar_source?: string | null
          data?: any
          created_at?: string
          updated_at?: string
        }
      }
      comments: {
        Relationships: [ForeignKey<'comments_post_id_fkey', 'post_id', 'posts'>]
        Row: {
          id: string
          post_id: string
          author_name: string
          author_email: string
          content: string
          status: 'pending' | 'approved' | 'rejected'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          post_id: string
          author_name: string
          author_email: string
          content: string
          status?: 'pending' | 'approved' | 'rejected'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          post_id?: string
          author_name?: string
          author_email?: string
          content?: string
          status?: 'pending' | 'approved' | 'rejected'
          created_at?: string
          updated_at?: string
        }
      }
      newsletter_subscribers: {
        Relationships: []
        Row: {
          id: string
          auth_user_id: string | null
          email: string
          status: 'subscribed' | 'unsubscribed'
          source: string | null
          unsubscribed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          auth_user_id?: string | null
          email: string
          status?: 'subscribed' | 'unsubscribed'
          source?: string | null
          unsubscribed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          auth_user_id?: string | null
          email?: string
          status?: 'subscribed' | 'unsubscribed'
          source?: string | null
          unsubscribed_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      post_categories: {
        Relationships: [
          ForeignKey<'post_categories_post_id_fkey', 'post_id', 'posts'>,
          ForeignKey<'post_categories_category_id_fkey', 'category_id', 'categories'>
        ]
        Row: {
          post_id: string
          category_id: string
        }
        Insert: {
          post_id: string
          category_id: string
        }
        Update: {
          post_id?: string
          category_id?: string
        }
      }
      post_tags: {
        Relationships: [
          ForeignKey<'post_tags_post_id_fkey', 'post_id', 'posts'>,
          ForeignKey<'post_tags_tag_id_fkey', 'tag_id', 'tags'>
        ]
        Row: {
          post_id: string
          tag_id: string
        }
        Insert: {
          post_id: string
          tag_id: string
        }
        Update: {
          post_id?: string
          tag_id?: string
        }
      }
    }
  }
}
