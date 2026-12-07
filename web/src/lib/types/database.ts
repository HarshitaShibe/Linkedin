
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "api_tokens": {
                  Row: {
                    "created_at": string,"id": string,"last_used_at": string | null,"name": string,"token_hash": string,"token_prefix": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"name": string,"token_hash": string,"token_prefix": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"name"?: string,"token_hash"?: string,"token_prefix"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"collection_invites": {
                  Row: {
                    "collection_id": string,"created_at": string,"email": string,"id": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"created_at"?: string,"email": string,"id"?: string,"owner_id": string
                  }
                  Update: {
                    "collection_id"?: string,"created_at"?: string,"email"?: string,"id"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_invites_collection_id_owner_id_fkey"
      columns: ["collection_id","owner_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"collection_members": {
                  Row: {
                    "collection_id": string,"created_at": string,"email": string,"owner_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"created_at"?: string,"email": string,"owner_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "collection_id"?: string,"created_at"?: string,"email"?: string,"owner_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_members_collection_id_owner_id_fkey"
      columns: ["collection_id","owner_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"collection_pins": {
                  Row: {
                    "collection_id": string,"pinned_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"pinned_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "collection_id"?: string,"pinned_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_pins_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_share_links": {
                  Row: {
                    "collection_id": string,"created_at": string,"token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"created_at"?: string,"token": string,"user_id": string
                  }
                  Update: {
                    "collection_id"?: string,"created_at"?: string,"token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_share_links_collection_id_user_id_fkey"
      columns: ["collection_id","user_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"collections": {
                  Row: {
                    "color": string,"created_at": string,"created_by": string | null,"description": string | null,"icon": string | null,"id": string,"last_accessed_at": string | null,"name": string,"position": number,"updated_at": string,"user_id": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"last_accessed_at"?: string | null,"name": string,"position"?: number,"updated_at"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"last_accessed_at"?: string | null,"name"?: string,"position"?: number,"updated_at"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "collections_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"post_comments": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"edited_at": string | null,"id": string,"post_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"edited_at"?: string | null,"id"?: string,"post_id": string,"workspace_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"edited_at"?: string | null,"id"?: string,"post_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "saved_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_comments_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"post_private_notes": {
                  Row: {
                    "body": string,"post_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"post_id": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "body"?: string,"post_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_private_notes_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "saved_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"post_tags": {
                  Row: {
                    "created_at": string,"post_id": string,"tag_id": string,"user_id": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"tag_id": string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"tag_id"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_tags_post_id_user_id_fkey"
      columns: ["post_id","user_id"]
isOneToOne: false
      referencedRelation: "saved_posts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "post_tags_tag_id_user_id_fkey"
      columns: ["tag_id","user_id"]
isOneToOne: false
      referencedRelation: "tags"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "post_tags_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"display_name": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"display_name"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limits": {
                  Row: {
                    "bucket": string,"count": number,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"count": number,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"count"?: number,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"saved_posts": {
                  Row: {
                    "author_name": string | null,"canonical_key": string,"collection_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"in_inbox": boolean,"is_archived": boolean,"is_favorite": boolean,"last_opened_at": string | null,"notes": string | null,"original_url": string | null,"position": number,"preview": Json | null,"preview_fetched_at": string | null,"search_text": string | null,"search_tsv": unknown,"source": string | null,"title": string,"updated_at": string,"url": string,"user_id": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name"?: string | null,"canonical_key": string,"collection_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"in_inbox"?: boolean,"is_archived"?: boolean,"is_favorite"?: boolean,"last_opened_at"?: string | null,"notes"?: string | null,"original_url"?: string | null,"position"?: number,"preview"?: Json | null,"preview_fetched_at"?: string | null,"search_text"?: never,"search_tsv"?: never,"source"?: never,"title": string,"updated_at"?: string,"url": string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Update: {
                    "author_name"?: string | null,"canonical_key"?: string,"collection_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"in_inbox"?: boolean,"is_archived"?: boolean,"is_favorite"?: boolean,"last_opened_at"?: string | null,"notes"?: string | null,"original_url"?: string | null,"position"?: number,"preview"?: Json | null,"preview_fetched_at"?: string | null,"search_text"?: never,"search_tsv"?: never,"source"?: never,"title"?: string,"updated_at"?: string,"url"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_posts_collection_id_user_id_fkey"
      columns: ["collection_id","user_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "saved_posts_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"tags": {
                  Row: {
                    "color": string,"created_at": string,"created_by": string | null,"id": string,"name": string,"updated_at": string,"user_id": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"user_id"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tags_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_invites": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"invited_by": string | null,"role": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id"?: string,"invited_by"?: string | null,"role": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"invited_by"?: string | null,"role"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_invites_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"email": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"kind": string,"name": string,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"kind"?: string,"name": string,"owner_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_api_user":
{ Args: { "p_token": string }; Returns: string
                           },
"_consume_rate_limit":
{ Args: { "p_action": string,"p_limit": number,"p_uid": string,"p_window_seconds": number }; Returns: boolean
                           },
"_like":
{ Args: { "p": string }; Returns: string
                           },
"_my_confirmed_email":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_my_workspaces":
{ Args: { "p_min_role": string }; Returns: string[]
                           },
"_owns_collection":
{ Args: { "p_collection_id": string }; Returns: boolean
                           },
"_shared_collection_payload":
{ Args: { "p_collection_id": string }; Returns: Json
                           },
"api_consume_rate_limit":
{ Args: { "p_action": string,"p_limit": number,"p_token": string,"p_window_seconds": number }; Returns: boolean
                           },
"api_create_collection":
{ Args: { "p_color"?: string,"p_name": string,"p_token": string }; Returns: Json
                           },
"api_find_post":
{ Args: { "p_canonical_key": string,"p_token": string }; Returns: Json
                           },
"api_library":
{ Args: { "p_token": string }; Returns: Json
                           },
"api_save_post":
{ Args: { "p_canonical_key": string,"p_collection_id"?: string,"p_notes"?: string,"p_original_url"?: string,"p_tag_names"?: (string)[],"p_title": string,"p_token": string,"p_url": string }; Returns: Json
                           },
"api_set_post_preview":
{ Args: { "p_post_id": string,"p_preview": Json,"p_token": string }; Returns: boolean
                           },
"consume_rate_limit":
{ Args: { "p_action": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"create_api_token":
{ Args: { "p_name": string }; Returns: string
                           },
"create_workspace":
{ Args: { "p_description"?: string,"p_kind"?: string,"p_name": string }; Returns: string
                           },
"dashboard_stats":
{ Args: { "p_workspace_id"?: string }; Returns: {
              "archived_posts": number,"favorite_posts": number,"total_collections": number,"total_posts": number,"total_tags": number
            }[]
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"get_public_collection":
{ Args: { "p_token": string }; Returns: Json
                           },
"get_shared_collection":
{ Args: { "p_collection_id": string }; Returns: Json
                           },
"invite_to_collection":
{ Args: { "p_collection_id": string,"p_email": string }; Returns: undefined
                           },
"invite_to_workspace":
{ Args: { "p_email": string,"p_role": string,"p_workspace_id": string }; Returns: undefined
                           },
"link_source":
{ Args: { "p_url": string }; Returns: string
                           },
"list_shared_with_me":
{ Args: Record<PropertyKey, never>; Returns: {
              "collection_id": string,"color": string,"description": string,"icon": string,"joined_at": string,"name": string,"owner_name": string,"post_count": number
            }[]
                           },
"my_collection_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "collection_id": string,"collection_name": string,"created_at": string,"id": string,"owner_name": string
            }[]
                           },
"my_workspace_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"id": string,"invited_by_name": string,"kind": string,"role": string,"workspace_id": string,"workspace_name": string
            }[]
                           },
"remove_workspace_member":
{ Args: { "p_user_id": string,"p_workspace_id": string }; Returns: undefined
                           },
"respond_collection_invite":
{ Args: { "p_accept": boolean,"p_invite_id": string }; Returns: string
                           },
"respond_workspace_invite":
{ Args: { "p_accept": boolean,"p_invite_id": string }; Returns: string
                           },
"search_posts":
{ Args: { "p_after"?: string,"p_archived"?: string,"p_authors"?: (string)[],"p_before"?: string,"p_collection_ids"?: (string)[],"p_collection_names"?: (string)[],"p_exclude"?: (string)[],"p_favorite"?: boolean,"p_has"?: (string)[],"p_inbox"?: boolean,"p_limit"?: number,"p_notes"?: (string)[],"p_offset"?: number,"p_phrases"?: (string)[],"p_sites"?: (string)[],"p_sort"?: string,"p_sources"?: (string)[],"p_tag_ids"?: (string)[],"p_tag_names"?: (string)[],"p_title"?: (string)[],"p_unsorted"?: boolean,"p_words"?: (string)[],"p_workspace_id"?: string }; Returns: {
              "id": string,"rank": number,"total": number
            }[]
                           },
"set_collection_share_link":
{ Args: { "p_action": string,"p_collection_id": string }; Returns: string
                           },
"set_post_tags":
{ Args: { "p_post_id": string,"p_tag_ids": (string)[] }; Returns: undefined
                           },
"set_workspace_member_role":
{ Args: { "p_role": string,"p_user_id": string,"p_workspace_id": string }; Returns: undefined
                           },
"workspace_role":
{ Args: { "p_workspace_id": string }; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
