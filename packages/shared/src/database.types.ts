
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
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_invitation"?: string,"p_token"?: string }; Returns: Json
                           },
"add_event_media":
{ Args: { "p_event": string,"p_media": (string)[],"p_request": string }; Returns: Json
                           },
"add_house_need":
{ Args: { "p_event": string,"p_request": string,"p_title": string }; Returns: Json
                           },
"add_list_item":
{ Args: { "p_bubble": string,"p_category": string,"p_request": string,"p_title": string }; Returns: Json
                           },
"add_reply":
{ Args: { "p_body": string,"p_parent": string,"p_post": string,"p_request": string }; Returns: Json
                           },
"answer_merge":
{ Args: { "p_ask": string,"p_bubble"?: string }; Returns: Json
                           },
"answer_question":
{ Args: { "p_key": string,"p_question": string }; Returns: Json
                           },
"arrive":
{ Args: { "p_event": string,"p_here"?: boolean }; Returns: Json
                           },
"ask_merge":
{ Args: { "p_bubble": string,"p_night": string,"p_request": string,"p_user": string,"p_words": string,"p_zone": string }; Returns: Json
                           },
"begin_dm_upload":
{ Args: { "p_byte_size": number,"p_content_type": string,"p_duration_ms": number,"p_height": number,"p_recipient": string,"p_request": string,"p_width": number }; Returns: Json
                           },
"begin_upload":
{ Args: { "p_bubble": string,"p_byte_size": number,"p_content_type": string,"p_duration_ms": number,"p_height": number,"p_request": string,"p_width": number }; Returns: Json
                           },
"call_bet":
{ Args: { "p_bubble": string,"p_claim": string,"p_hours": number,"p_request": string,"p_stake": string }; Returns: Json
                           },
"cancel_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"cancel_event":
{ Args: { "p_event": string,"p_following"?: boolean,"p_version": number }; Returns: Json
                           },
"claim_house_need":
{ Args: { "p_need": string,"p_on": boolean }; Returns: Json
                           },
"claim_invite_link":
{ Args: { "p_token": string }; Returns: Json
                           },
"claim_push_jobs":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"close_bubble":
{ Args: { "p_bubble": string }; Returns: undefined
                           },
"close_operator_report":
{ Args: { "p_outcome": string,"p_report": string }; Returns: undefined
                           },
"complete_upload":
{ Args: { "p_byte_size": number,"p_duration_ms": number,"p_media": string }; Returns: undefined
                           },
"create_bubble":
{ Args: { "p_description": string,"p_name": string,"p_request": string,"p_vibe"?: string }; Returns: Json
                           },
"create_event":
{ Args: { "p_bubble": string,"p_choices"?: (string)[],"p_count"?: number,"p_cover"?: string,"p_dates": (string)[],"p_description"?: string,"p_duration_minutes"?: number,"p_durations"?: (number)[],"p_link"?: string,"p_location_kind": string,"p_note"?: string,"p_place"?: string,"p_place_lat"?: number,"p_place_lng"?: number,"p_places"?: (string)[],"p_places_lat"?: (number)[],"p_places_lng"?: (number)[],"p_poll_closes"?: string,"p_reminder"?: number,"p_repeat"?: string,"p_request": string,"p_time": string,"p_time_zone": string,"p_times"?: (string)[],"p_title": string }; Returns: Json
                           },
"create_generated_media":
{ Args: { "p_bubble": string,"p_byte_size": number,"p_content_type": string,"p_height": number,"p_user": string,"p_width": number }; Returns: Json
                           },
"create_invite":
{ Args: { "p_bubble": string,"p_email": string }; Returns: Json
                           },
"create_invite_link":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"create_post":
{ Args: { "p_activity_type"?: string,"p_body": string,"p_bubble": string,"p_crosspost"?: string,"p_emoji"?: string,"p_kind": string,"p_links"?: Json,"p_media"?: (string)[],"p_rating"?: number,"p_request": string,"p_title"?: string }; Returns: Json
                           },
"decline_invite":
{ Args: { "p_invitation": string,"p_reason"?: string }; Returns: undefined
                           },
"delete_chat_message":
{ Args: { "p_message": string }; Returns: undefined
                           },
"delete_post":
{ Args: { "p_post": string }; Returns: undefined
                           },
"delete_reply":
{ Args: { "p_reply": string }; Returns: undefined
                           },
"due_account_deletions":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"edit_event":
{ Args: { "p_date": string,"p_duration_minutes": number,"p_event": string,"p_link": string,"p_location_kind": string,"p_note": string,"p_place": string,"p_place_lat"?: number,"p_place_lng"?: number,"p_time": string,"p_title": string,"p_version": number }; Returns: Json
                           },
"edit_plan":
{ Args: { "p_date_ids": (string)[],"p_date_selected": number,"p_dates": (string)[],"p_durations": (number)[],"p_event": string,"p_link": string,"p_location_kind": string,"p_note": string,"p_place_ids": (string)[],"p_place_selected": number,"p_places": (string)[],"p_places_lat": (number)[],"p_places_lng": (number)[],"p_poll_closes"?: string,"p_resend_dates"?: boolean,"p_resend_places"?: boolean,"p_times": (string)[],"p_title": string,"p_version": number }; Returns: Json
                           },
"edit_post":
{ Args: { "p_body": string,"p_post": string,"p_version": number }; Returns: Json
                           },
"finalize_event":
{ Args: { "p_event": string,"p_option": string,"p_version": number }; Returns: Json
                           },
"finish_push_job":
{ Args: { "p_bad_tokens"?: (string)[],"p_error"?: string,"p_job": string,"p_outcome": string }; Returns: undefined
                           },
"forget_media":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"get_album":
{ Args: { "p_event": string }; Returns: Json
                           },
"get_account":
{ Args: { "p_invite_token"?: string }; Returns: Json
                           },
"get_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_chat":
{ Args: { "p_before"?: number,"p_bubble": string,"p_limit"?: number }; Returns: Json
                           },
"get_dm":
{ Args: { "p_before"?: number,"p_limit"?: number,"p_user": string }; Returns: Json
                           },
"get_down":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"get_event":
{ Args: { "p_event": string }; Returns: Json
                           },
"get_home":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"get_list":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"get_merge":
{ Args: { "p_merge": string }; Returns: Json
                           },
"get_person":
{ Args: { "p_user": string }; Returns: Json
                           },
"get_post":
{ Args: { "p_post": string }; Returns: Json
                           },
"get_profile":
{ Args: { "p_user": string }; Returns: Json
                           },
"get_sunday":
{ Args: { "p_bubble": string,"p_zone"?: string }; Returns: Json
                           },
"get_thread":
{ Args: { "p_message": string }; Returns: Json
                           },
"friend_link":
{ Args: { "p_referral": string }; Returns: Json
                           },
"list_suggestions":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"suggest_friend":
{ Args: { "p_bubble": string,"p_name": string,"p_request": string,"p_why": string }; Returns: Json
                           },
"set_birthday":
{ Args: { "p_day": number,"p_month": number }; Returns: Json
                           },
"set_nudge":
{ Args: { "p_at": string,"p_request": string,"p_words": string }; Returns: Json
                           },
"remove_nudge":
{ Args: { "p_nudge": string }; Returns: Json
                           },
"list_nudges":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_titles":
{ Args: { "p_bubble": string,"p_zone"?: string }; Returns: Json
                           },
"introduce":
{ Args: { "p_other": string,"p_user": string,"p_why"?: string }; Returns: Json
                           },
"invite_connection":
{ Args: { "p_bubble": string,"p_user": string }; Returns: Json
                           },
"join_merge":
{ Args: { "p_going": boolean,"p_merge": string }; Returns: undefined
                           },
"join_with_link":
{ Args: { "p_token": string }; Returns: Json
                           },
"keep_as_lore":
{ Args: { "p_context"?: string,"p_message": string }; Returns: Json
                           },
"last_call":
{ Args: { "p_event": string }; Returns: Json
                           },
"leave_bubble":
{ Args: { "p_bubble": string,"p_successor"?: string }; Returns: undefined
                           },
"get_front":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"get_front_cards":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"offer_help":
{ Args: { "p_post": string,"p_on": boolean }; Returns: undefined
          },
"post_to_front":
{ Args: { "p_bubble": string,"p_headline": string,"p_body": string,"p_request": string,"p_media"?: (string)[],"p_list"?: string,"p_score"?: number,"p_ask"?: boolean,"p_tags"?: Json,"p_thing"?: string }; Returns: string
                           },
"score_thing":
{ Args: { "p_thing": string,"p_score": number,"p_words"?: string }; Returns: undefined
                           },
"set_thing_list":
{ Args: { "p_thing": string,"p_list": string }; Returns: undefined
          },
"start_album":
{ Args: { "p_bubble": string,"p_title": string,"p_time_zone": string,"p_request": string }; Returns: string
                           },
"want_thing":
{ Args: { "p_thing": string,"p_on": boolean }; Returns: undefined
                           },
"list_albums":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_bets":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_bubble_activity":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_catch_up":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_limit"?: number }; Returns: Json
                           },
"list_contacts":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"list_dms":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_limit"?: number }; Returns: Json
                           },
"list_events":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_bubble": string,"p_limit"?: number,"p_scope": string }; Returns: Json
                           },
"list_feed":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_bubble": string,"p_limit"?: number }; Returns: Json
                           },
"list_hosted":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"list_introduction_candidates":
{ Args: { "p_limit"?: number,"p_user": string }; Returns: Json
                           },
"list_introductions":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_invite_candidates":
{ Args: { "p_bubble": string,"p_limit"?: number }; Returns: Json
                           },
"list_lore":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_bubble": string,"p_limit"?: number }; Returns: Json
                           },
"list_merges":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_mutes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_bubble_cards":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_games":
{ Args: { "p_bubble": string,"p_today": string }; Returns: Json
                           },
"get_round":
{ Args: { "p_game": string,"p_today": string }; Returns: Json
                           },
"check_in":
{ Args: { "p_amount": number | null,"p_done": boolean,"p_game": string,"p_today": string }; Returns: Json
                           },
"answer_game_question":
{ Args: { "p_choice": number,"p_question": string,"p_today": string }; Returns: Json
                           },
"get_leaderboard":
{ Args: { "p_game": string,"p_today": string }; Returns: Json
                           },
"create_game":
{ Args: { "p_activity": string | null,"p_bubble": string,"p_kind": string,"p_request": string,"p_starts_on": string,"p_theme": string | null,"p_title": string,"p_today": string,"p_unit": string | null,"p_weeks": number }; Returns: Json
                           },
"end_game":
{ Args: { "p_game": string }; Returns: Json
                           },
"delete_game":
{ Args: { "p_game": string }; Returns: undefined
                           },
"queue_question":
{ Args: { "p_answer": number,"p_game": string,"p_options": string[],"p_question": string }; Returns: Json
                           },
"swap_question":
{ Args: { "p_game": string,"p_today": string }; Returns: Json
                           },
"list_notifications":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_limit"?: number }; Returns: Json
                           },
"list_past_merges":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_past_questions":
{ Args: { "p_before"?: string,"p_bubble": string,"p_limit"?: number }; Returns: Json
                           },
"list_questions":
{ Args: { "p_bubble"?: string,"p_zone"?: string }; Returns: Json
                           },
"list_recommendations":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_bubble": string,"p_limit"?: number,"p_type"?: string }; Returns: Json
                           },
"list_reports":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_seasons":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"list_sundays":
{ Args: { "p_zone"?: string }; Returns: Json
                           },
"list_upcoming_plans":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_limit"?: number }; Returns: Json
                           },
"mark_bubble_seen":
{ Args: { "p_bubble": string }; Returns: undefined
                           },
"mark_chat_read":
{ Args: { "p_bubble": string,"p_seq": number }; Returns: number
                           },
"mark_notifications_read":
{ Args: { "p_ids"?: (string)[] }; Returns: number
                           },
"mark_read":
{ Args: { "p_seq": number,"p_thread": string }; Returns: Json
                           },
"next_list_pair":
{ Args: { "p_bubble": string,"p_category": string,"p_item"?: string,"p_skip"?: (string)[] }; Returns: Json
                           },
"notification_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"open_door":
{ Args: { "p_event": string,"p_words"?: string }; Returns: Json
                           },
"operator_reports":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"pass_title":
{ Args: { "p_bubble": string,"p_key": string,"p_pass": boolean }; Returns: undefined
                           },
"pick_from_merge":
{ Args: { "p_merge": string,"p_on": boolean,"p_user": string }; Returns: Json
                           },
"pick_list_item":
{ Args: { "p_loser": string,"p_winner": string }; Returns: undefined
                           },
"pick_photo":
{ Args: { "p_media": string,"p_on": boolean }; Returns: Json
                           },
"pick_side":
{ Args: { "p_message": string,"p_side": string }; Returns: Json
                           },
"prepare_account_deletion":
{ Args: { "p_user": string }; Returns: undefined
                           },
"refer":
{ Args: { "p_bubble": string,"p_email": string }; Returns: Json
                           },
"register_device":
{ Args: { "p_platform"?: string,"p_token": string }; Returns: undefined
                           },
"reject_upload":
{ Args: { "p_media": string }; Returns: undefined
                           },
"remove_connection":
{ Args: { "p_user": string }; Returns: Json
                           },
"remove_event_media":
{ Args: { "p_media": string }; Returns: Json
                           },
"remove_house_need":
{ Args: { "p_need": string }; Returns: Json
                           },
"remove_list_item":
{ Args: { "p_item": string }; Returns: undefined
                           },
"remove_lore":
{ Args: { "p_lore": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_bubble": string,"p_user": string }; Returns: undefined
                           },
"remove_question":
{ Args: { "p_question": string }; Returns: undefined
                           },
"reorder_pins":
{ Args: { "p_bubbles": (string)[] }; Returns: Json
                           },
"report_chat_message":
{ Args: { "p_detail"?: string,"p_message": string,"p_reason": string }; Returns: Json
                           },
"report_content":
{ Args: { "p_detail"?: string,"p_message": string,"p_post": string,"p_reason": string,"p_reply": string }; Returns: Json
                           },
"report_words":
{ Args: { "p_author": string,"p_detail"?: string,"p_id": string,"p_kind": string,"p_reason": string }; Returns: Json
                           },
"report_person":
{ Args: { "p_detail"?: string,"p_reason": string,"p_user": string }; Returns: Json
                           },
"set_person_mute":
{ Args: { "p_muted": boolean,"p_user": string }; Returns: Json
                           },
"request_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"resolve_report":
{ Args: { "p_action": string,"p_report": string }; Returns: undefined
                           },
"respond_to_introduction":
{ Args: { "p_accept": boolean,"p_introduction": string }; Returns: Json
                           },
"review_referral":
{ Args: { "p_decision": string,"p_referral": string }; Returns: Json
                           },
"revoke_invite":
{ Args: { "p_invitation": string }; Returns: undefined
                           },
"save_profile":
{ Args: { "p_name": string }; Returns: undefined
                           },
"say_to_guests":
{ Args: { "p_event": string,"p_words": string }; Returns: Json
                           },
"send_chat":
{ Args: { "p_body": string,"p_bubble": string,"p_media"?: (string)[],"p_reply_to"?: string,"p_request": string }; Returns: Json
                           },
"send_dm":
{ Args: { "p_body": string,"p_media"?: (string)[],"p_recipient": string,"p_request": string,"p_source_chat"?: string,"p_source_post"?: string,"p_source_reply"?: string }; Returns: Json
                           },
"set_block":
{ Args: { "p_blocked": boolean,"p_user": string }; Returns: Json
                           },
"set_bubble_look":
{ Args: { "p_backdrop"?: string,"p_bubble": string,"p_cover": string,"p_grain": boolean,"p_name_style": string,"p_photo"?: string,"p_theme": string }; Returns: Json
                           },
"set_chat_reaction":
{ Args: { "p_message": string,"p_on": boolean,"p_reaction": string }; Returns: Json
                           },
"set_cohost":
{ Args: { "p_event": string,"p_on": boolean,"p_user": string }; Returns: Json
                           },
"set_down":
{ Args: { "p_bubble": string,"p_on": boolean,"p_zone"?: string }; Returns: Json
                           },
"set_guest_note":
{ Args: { "p_event": string,"p_note": string }; Returns: Json
                           },
"set_member_role":
{ Args: { "p_bubble": string,"p_role": string,"p_user": string }; Returns: undefined
                           },
"mute_bubble":
{ Args: { "p_bubble": string,"p_hours": number | null }; Returns: Json
                           },
"get_mute":
{ Args: { "p_bubble": string }; Returns: Json
                           },
"set_mute":
{ Args: { "p_bubble": string,"p_muted": boolean }; Returns: Json
                           },
"set_pin":
{ Args: { "p_bubble": string,"p_pinned": boolean }; Returns: Json
                           },
"set_reaction":
{ Args: { "p_message"?: string,"p_on": boolean,"p_post": string,"p_reaction": string,"p_reply": string }; Returns: Json
                           },
"set_rsvp":
{ Args: { "p_event": string,"p_response": string }; Returns: Json
                           },
"set_title":
{ Args: { "p_active": boolean,"p_bubble": string,"p_key": string,"p_name": string }; Returns: undefined
                           },
"set_rating":
{ Args: { "p_post": string,"p_rating": number,"p_version": number }; Returns: Json
                           },
"share_update":
{ Args: { "p_bubble": string,"p_request": string,"p_type"?: string,"p_title"?: string,"p_body"?: string,"p_rating"?: number,"p_media"?: string[],"p_from"?: string }; Returns: Json
                           },
"settle_bet":
{ Args: { "p_message": string,"p_result": string }; Returns: Json
                           },
"stale_media":
{ Args: { "p_limit"?: number }; Returns: Json
                           },
"thank_host":
{ Args: { "p_event": string,"p_note"?: string }; Returns: Json
                           },
"unregister_device":
{ Args: { "p_token": string }; Returns: undefined
                           },
"transfer_host":
{ Args: { "p_bubble": string,"p_user": string }; Returns: undefined
                           },
"update_bubble_details":
{ Args: { "p_bubble": string,"p_description": string,"p_name": string,"p_vibe": string }; Returns: Json
                           },
"upload_info":
{ Args: { "p_media": string,"p_user": string }; Returns: Json
                           },
"vote":
{ Args: { "p_on"?: boolean,"p_option": string }; Returns: Json
                           },
"withdraw_merge":
{ Args: { "p_ask": string }; Returns: undefined
                           },
"write_lore":
{ Args: { "p_bubble": string,"p_context": string,"p_request": string,"p_said_by": string,"p_text": string }; Returns: Json
                           },
"write_question":
{ Args: { "p_bubble": string,"p_kind": string,"p_option_a"?: string,"p_option_b"?: string,"p_prompt": string,"p_request": string }; Returns: Json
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
