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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      announcements: {
        Row: {
          active: boolean
          all_companies: boolean
          all_roles: boolean
          company_ids: string[]
          created_at: string
          created_by: string | null
          id: string
          message: string
          published_at: string
          target_roles: Database["public"]["Enums"]["app_role"][]
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          message: string
          published_at?: string
          target_roles?: Database["public"]["Enums"]["app_role"][]
          title: string
        }
        Update: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          message?: string
          published_at?: string
          target_roles?: Database["public"]["Enums"]["app_role"][]
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          attendance_date: string
          auto_checked_out: boolean
          check_in_accuracy: number | null
          check_in_latitude: number | null
          check_in_longitude: number | null
          check_in_time: string | null
          check_out_accuracy: number | null
          check_out_latitude: number | null
          check_out_longitude: number | null
          check_out_time: string | null
          created_at: string
          day_status: string | null
          early_departure_minutes: number | null
          employee_id: string
          id: string
          late_minutes: number | null
          office_location_id: string | null
          overtime_minutes: number | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
          worked_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          attendance_date?: string
          auto_checked_out?: boolean
          check_in_accuracy?: number | null
          check_in_latitude?: number | null
          check_in_longitude?: number | null
          check_in_time?: string | null
          check_out_accuracy?: number | null
          check_out_latitude?: number | null
          check_out_longitude?: number | null
          check_out_time?: string | null
          created_at?: string
          day_status?: string | null
          early_departure_minutes?: number | null
          employee_id: string
          id?: string
          late_minutes?: number | null
          office_location_id?: string | null
          overtime_minutes?: number | null
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          worked_minutes?: number | null
        }
        Update: {
          attendance_date?: string
          auto_checked_out?: boolean
          check_in_accuracy?: number | null
          check_in_latitude?: number | null
          check_in_longitude?: number | null
          check_in_time?: string | null
          check_out_accuracy?: number | null
          check_out_latitude?: number | null
          check_out_longitude?: number | null
          check_out_time?: string | null
          created_at?: string
          day_status?: string | null
          early_departure_minutes?: number | null
          employee_id?: string
          id?: string
          late_minutes?: number | null
          office_location_id?: string | null
          overtime_minutes?: number | null
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          worked_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_office_location_id_fkey"
            columns: ["office_location_id"]
            isOneToOne: false
            referencedRelation: "office_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json | null
          entity: string | null
          entity_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          entity?: string | null
          entity_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          entity?: string | null
          entity_id?: string | null
          id?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          active: boolean
          code: string | null
          created_at: string
          description: string | null
          id: string
          kind: string
          name: string
          partner_type: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          name: string
          partner_type?: string | null
        }
        Update: {
          active?: boolean
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          name?: string
          partner_type?: string | null
        }
        Relationships: []
      }
      company_manager_companies: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_manager_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_manager_companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_manager_companies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_history: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          changed_at: string
          customer_code: string
          customer_id: string
          id: string
          new_values: Json | null
          old_values: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          changed_at?: string
          customer_code: string
          customer_id: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          changed_at?: string
          customer_code?: string
          customer_id?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          alternate_mobile: string | null
          city: string | null
          created_at: string
          created_by: string | null
          customer_code: string
          email: string | null
          full_name: string
          id: string
          primary_mobile: string
          primary_mobile_normalized: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alternate_mobile?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          customer_code?: string
          email?: string | null
          full_name: string
          id?: string
          primary_mobile: string
          primary_mobile_normalized?: never
          updated_at?: string
        }
        Update: {
          alternate_mobile?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          customer_code?: string
          email?: string | null
          full_name?: string
          id?: string
          primary_mobile?: string
          primary_mobile_normalized?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_work_logs: {
        Row: {
          created_at: string
          employee_id: string
          end_time: string | null
          hours_worked: number | null
          id: string
          log_date: string
          notes: string | null
          start_time: string | null
          status: string | null
          summary: string
          task_id: string | null
          updated_at: string
          work_completed: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          end_time?: string | null
          hours_worked?: number | null
          id?: string
          log_date?: string
          notes?: string | null
          start_time?: string | null
          status?: string | null
          summary: string
          task_id?: string | null
          updated_at?: string
          work_completed?: string | null
        }
        Update: {
          created_at?: string
          employee_id?: string
          end_time?: string | null
          hours_worked?: number | null
          id?: string
          log_date?: string
          notes?: string | null
          start_time?: string | null
          status?: string | null
          summary?: string
          task_id?: string | null
          updated_at?: string
          work_completed?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_work_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_work_logs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      document_folders: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_folders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          company_id: string | null
          created_at: string
          employee_id: string | null
          file_path: string
          folder_id: string | null
          id: string
          mime_type: string | null
          name: string
          size_bytes: number
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          employee_id?: string | null
          file_path: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          name: string
          size_bytes?: number
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          employee_id?: string | null
          file_path?: string
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          name?: string
          size_bytes?: number
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "document_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_compensation: {
        Row: {
          account_holder: string | null
          account_number: string | null
          allowances: number
          bank_name: string | null
          basic_salary: number
          bond: string | null
          deductions: number
          employee_id: string
          employment_description: string | null
          ifsc: string | null
          paid_leave_allowance: number | null
          payment_mode: string
          updated_at: string
          upi_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_holder?: string | null
          account_number?: string | null
          allowances?: number
          bank_name?: string | null
          basic_salary?: number
          bond?: string | null
          deductions?: number
          employee_id: string
          employment_description?: string | null
          ifsc?: string | null
          paid_leave_allowance?: number | null
          payment_mode?: string
          updated_at?: string
          upi_id?: string | null
        }
        Update: {
          account_holder?: string | null
          account_number?: string | null
          allowances?: number
          bank_name?: string | null
          basic_salary?: number
          bond?: string | null
          deductions?: number
          employee_id?: string
          employment_description?: string | null
          ifsc?: string | null
          paid_leave_allowance?: number | null
          payment_mode?: string
          updated_at?: string
          upi_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_compensation_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_locations: {
        Row: {
          created_at: string
          location_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          location_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          location_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_locations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "office_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_locations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_managers: {
        Row: {
          created_at: string
          employee_id: string
          manager_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          manager_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          manager_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_managers_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_managers_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          active: boolean
          created_at: string
          holiday_date: string
          holiday_type: string
          id: string
          location_id: string | null
          mandatory: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          holiday_date: string
          holiday_type?: string
          id?: string
          location_id?: string | null
          mandatory?: boolean
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          holiday_date?: string
          holiday_type?: string
          id?: string
          location_id?: string | null
          mandatory?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "office_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activities: {
        Row: {
          closing_notes: string | null
          created_at: string
          created_by: string | null
          id: string
          interaction_at: string
          interaction_type: string
          lead_id: string
          next_action: string | null
          next_follow_up: string | null
          outcome: string | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          closing_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          interaction_at?: string
          interaction_type?: string
          lead_id: string
          next_action?: string | null
          next_follow_up?: string | null
          outcome?: string | null
          summary: string
        }
        Update: {
          closing_notes?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          interaction_at?: string
          interaction_type?: string
          lead_id?: string
          next_action?: string | null
          next_follow_up?: string | null
          outcome?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_assignees: {
        Row: {
          assigned_by: string | null
          created_at: string
          lead_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          created_at?: string
          lead_id: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          lead_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_assignees_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_assignees_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_assignees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_history: {
        Row: {
          activity_id: string | null
          actor_id: string | null
          created_at: string
          event: string
          from_follow_up: string | null
          from_next_action: string | null
          from_owner_id: string | null
          from_status: string | null
          id: string
          lead_id: string
          reason: string | null
          to_follow_up: string | null
          to_next_action: string | null
          to_owner_id: string | null
          to_status: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          actor_id?: string | null
          created_at?: string
          event: string
          from_follow_up?: string | null
          from_next_action?: string | null
          from_owner_id?: string | null
          from_status?: string | null
          id?: string
          lead_id: string
          reason?: string | null
          to_follow_up?: string | null
          to_next_action?: string | null
          to_owner_id?: string | null
          to_status?: string | null
        }
        Update: {
          activity_id?: string | null
          actor_id?: string | null
          created_at?: string
          event?: string
          from_follow_up?: string | null
          from_next_action?: string | null
          from_owner_id?: string | null
          from_status?: string | null
          id?: string
          lead_id?: string
          reason?: string | null
          to_follow_up?: string | null
          to_next_action?: string | null
          to_owner_id?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_history_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "lead_activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_history_from_owner_id_fkey"
            columns: ["from_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_history_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_history_to_owner_id_fkey"
            columns: ["to_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_lost_reasons: {
        Row: {
          active: boolean
          code: string
          created_at: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          label: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      lead_sources: {
        Row: {
          active: boolean
          code: string
          created_at: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          label: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      leads: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          category_id: string | null
          converted_amount: number | null
          converted_date: string | null
          converted_owner_id: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          expected_amount: number | null
          id: string
          lead_code: string
          lead_source: string | null
          lost_reason: string | null
          lost_reason_note: string | null
          next_action: string | null
          next_follow_up: string | null
          notes: string | null
          owner_id: string
          partner_company_id: string | null
          previous_owner_id: string | null
          product_id: string | null
          product_interest: string
          referral_id: string | null
          requirement: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          category_id?: string | null
          converted_amount?: number | null
          converted_date?: string | null
          converted_owner_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          expected_amount?: number | null
          id?: string
          lead_code?: string
          lead_source?: string | null
          lost_reason?: string | null
          lost_reason_note?: string | null
          next_action?: string | null
          next_follow_up?: string | null
          notes?: string | null
          owner_id: string
          partner_company_id?: string | null
          previous_owner_id?: string | null
          product_id?: string | null
          product_interest: string
          referral_id?: string | null
          requirement?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          category_id?: string | null
          converted_amount?: number | null
          converted_date?: string | null
          converted_owner_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          expected_amount?: number | null
          id?: string
          lead_code?: string
          lead_source?: string | null
          lost_reason?: string | null
          lost_reason_note?: string | null
          next_action?: string | null
          next_follow_up?: string | null
          notes?: string | null
          owner_id?: string
          partner_company_id?: string | null
          previous_owner_id?: string | null
          product_id?: string | null
          product_interest?: string
          referral_id?: string | null
          requirement?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_converted_owner_id_fkey"
            columns: ["converted_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_lost_reason_fk"
            columns: ["lost_reason"]
            isOneToOne: false
            referencedRelation: "lead_lost_reasons"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "leads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_partner_company_id_fkey"
            columns: ["partner_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_previous_owner_id_fkey"
            columns: ["previous_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_source_fk"
            columns: ["lead_source"]
            isOneToOne: false
            referencedRelation: "lead_sources"
            referencedColumns: ["code"]
          },
        ]
      }
      leave_policies: {
        Row: {
          active: boolean
          allow_half_day: boolean
          approver: string
          carry_forward: boolean
          days_per_year: number
          is_paid: boolean
          label: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          max_carry_forward: number
          min_notice_days: number
          requires_approval: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allow_half_day?: boolean
          approver?: string
          carry_forward?: boolean
          days_per_year?: number
          is_paid?: boolean
          label: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          max_carry_forward?: number
          min_notice_days?: number
          requires_approval?: boolean
        }
        Update: {
          active?: boolean
          allow_half_day?: boolean
          approver?: string
          carry_forward?: boolean
          days_per_year?: number
          is_paid?: boolean
          label?: string
          leave_type?: Database["public"]["Enums"]["leave_type"]
          max_carry_forward?: number
          min_notice_days?: number
          requires_approval?: boolean
        }
        Relationships: []
      }
      leave_policy_sets: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
          notify_user_ids: string[]
          updated_at: string
          working_days: number[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
          notify_user_ids?: string[]
          updated_at?: string
          working_days?: number[]
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          notify_user_ids?: string[]
          updated_at?: string
          working_days?: number[]
        }
        Relationships: []
      }
      leave_policy_types: {
        Row: {
          active: boolean
          allow_half_day: boolean
          approver: string
          base_type: Database["public"]["Enums"]["leave_type"] | null
          carry_forward: boolean
          created_at: string
          days_per_year: number
          id: string
          is_paid: boolean
          max_carry_forward: number
          min_notice_days: number
          name: string
          policy_id: string
          requires_approval: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allow_half_day?: boolean
          approver?: string
          base_type?: Database["public"]["Enums"]["leave_type"] | null
          carry_forward?: boolean
          created_at?: string
          days_per_year?: number
          id?: string
          is_paid?: boolean
          max_carry_forward?: number
          min_notice_days?: number
          name: string
          policy_id: string
          requires_approval?: boolean
        }
        Update: {
          active?: boolean
          allow_half_day?: boolean
          approver?: string
          base_type?: Database["public"]["Enums"]["leave_type"] | null
          carry_forward?: boolean
          created_at?: string
          days_per_year?: number
          id?: string
          is_paid?: boolean
          max_carry_forward?: number
          min_notice_days?: number
          name?: string
          policy_id?: string
          requires_approval?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "leave_policy_types_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "leave_policy_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          days: number | null
          employee_id: string
          end_date: string
          half_day: boolean
          id: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          reason: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          start_date: string
          status: Database["public"]["Enums"]["leave_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          days?: number | null
          employee_id: string
          end_date: string
          half_day?: boolean
          id?: string
          leave_type?: Database["public"]["Enums"]["leave_type"]
          reason?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["leave_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          days?: number | null
          employee_id?: string
          end_date?: string
          half_day?: boolean
          id?: string
          leave_type?: Database["public"]["Enums"]["leave_type"]
          reason?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["leave_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_participants: {
        Row: {
          attendance_status: string
          created_at: string
          employee_id: string
          has_conflict: boolean
          id: string
          meeting_id: string
          responded_at: string | null
        }
        ComputedFields: never
        Insert: {
          attendance_status?: string
          created_at?: string
          employee_id: string
          has_conflict?: boolean
          id?: string
          meeting_id: string
          responded_at?: string | null
        }
        Update: {
          attendance_status?: string
          created_at?: string
          employee_id?: string
          has_conflict?: boolean
          id?: string
          meeting_id?: string
          responded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_participants_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          end_time: string
          id: string
          meeting_date: string
          meeting_link: string
          meeting_location: string | null
          meeting_type: string
          schedule_version: number
          start_time: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          end_time: string
          id?: string
          meeting_date: string
          meeting_link?: string
          meeting_location?: string | null
          meeting_type?: string
          schedule_version?: number
          start_time: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          end_time?: string
          id?: string
          meeting_date?: string
          meeting_link?: string
          meeting_location?: string | null
          meeting_type?: string
          schedule_version?: number
          start_time?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          expires_at: string | null
          id: string
          link: string | null
          read: boolean
          reminder_key: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          link?: string | null
          read?: boolean
          reminder_key?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          link?: string | null
          read?: boolean
          reminder_key?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      office_locations: {
        Row: {
          active: boolean
          address: string | null
          city: string | null
          created_at: string
          email: string | null
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          phone: string | null
          pin_code: string | null
          radius_meters: number
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          phone?: string | null
          pin_code?: string | null
          radius_meters?: number
          state?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          phone?: string | null
          pin_code?: string | null
          radius_meters?: number
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      organization_settings: {
        Row: {
          address: string | null
          audit_retention_days: number
          auto_mark_early_departure: boolean
          auto_mark_late: boolean
          city: string | null
          country: string | null
          currency: string
          date_format: string
          early_departure_grace_minutes: number
          email: string | null
          full_day_hours: number
          grace_minutes: number
          half_day_hours: number
          id: boolean
          logo_url: string | null
          name: string
          office_end: string
          office_start: string
          overtime_after_minutes: number
          overtime_enabled: boolean
          phone: string | null
          pin_code: string | null
          require_gps: boolean
          salary_divisor_mode: string
          salary_fixed_divisor: number
          state: string | null
          timezone: string
          updated_at: string
          website: string | null
          working_days: number[]
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          audit_retention_days?: number
          auto_mark_early_departure?: boolean
          auto_mark_late?: boolean
          city?: string | null
          country?: string | null
          currency?: string
          date_format?: string
          early_departure_grace_minutes?: number
          email?: string | null
          full_day_hours?: number
          grace_minutes?: number
          half_day_hours?: number
          id?: boolean
          logo_url?: string | null
          name?: string
          office_end?: string
          office_start?: string
          overtime_after_minutes?: number
          overtime_enabled?: boolean
          phone?: string | null
          pin_code?: string | null
          require_gps?: boolean
          salary_divisor_mode?: string
          salary_fixed_divisor?: number
          state?: string | null
          timezone?: string
          updated_at?: string
          website?: string | null
          working_days?: number[]
        }
        Update: {
          address?: string | null
          audit_retention_days?: number
          auto_mark_early_departure?: boolean
          auto_mark_late?: boolean
          city?: string | null
          country?: string | null
          currency?: string
          date_format?: string
          early_departure_grace_minutes?: number
          email?: string | null
          full_day_hours?: number
          grace_minutes?: number
          half_day_hours?: number
          id?: boolean
          logo_url?: string | null
          name?: string
          office_end?: string
          office_start?: string
          overtime_after_minutes?: number
          overtime_enabled?: boolean
          phone?: string | null
          pin_code?: string | null
          require_gps?: boolean
          salary_divisor_mode?: string
          salary_fixed_divisor?: number
          state?: string | null
          timezone?: string
          updated_at?: string
          website?: string | null
          working_days?: number[]
        }
        Relationships: []
      }
      partner_codes: {
        Row: {
          ado_id: string | null
          agent_code: string
          company_id: string
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          start_date: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ado_id?: string | null
          agent_code: string
          company_id: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          start_date?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ado_id?: string | null
          agent_code?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_codes_ado_id_fkey"
            columns: ["ado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_codes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_company_categories: {
        Row: {
          category_id: string
          company_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          company_id: string
          created_at?: string
        }
        Update: {
          category_id?: string
          company_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_company_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_company_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_records: {
        Row: {
          breakdown: NonNullable<Json>
          employee_id: string
          finalized_at: string | null
          finalized_by: string | null
          generated_at: string
          generated_by: string | null
          gross_salary: number
          id: string
          month: string
          net_salary: number
          status: string
          total_deductions: number
        }
        ComputedFields: never
        Insert: {
          breakdown?: NonNullable<Json>
          employee_id: string
          finalized_at?: string | null
          finalized_by?: string | null
          generated_at?: string
          generated_by?: string | null
          gross_salary?: number
          id?: string
          month: string
          net_salary?: number
          status?: string
          total_deductions?: number
        }
        Update: {
          breakdown?: NonNullable<Json>
          employee_id?: string
          finalized_at?: string | null
          finalized_by?: string | null
          generated_at?: string
          generated_by?: string | null
          gross_salary?: number
          id?: string
          month?: string
          net_salary?: number
          status?: string
          total_deductions?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_records_finalized_by_fkey"
            columns: ["finalized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_records_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      products: {
        Row: {
          active: boolean
          category_id: string
          company_id: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_id: string
          company_id: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: string
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          custom_role_id: string | null
          deleted_at: string | null
          department_id: string | null
          designation: string | null
          email: string
          employee_code: string | null
          employment_type: string
          full_name: string
          id: string
          joining_date: string | null
          leave_policy_id: string | null
          location_id: string | null
          manager_id: string | null
          phone: string | null
          status: Database["public"]["Enums"]["employee_status"]
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          custom_role_id?: string | null
          deleted_at?: string | null
          department_id?: string | null
          designation?: string | null
          email?: string
          employee_code?: string | null
          employment_type?: string
          full_name?: string
          id: string
          joining_date?: string | null
          leave_policy_id?: string | null
          location_id?: string | null
          manager_id?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          custom_role_id?: string | null
          deleted_at?: string | null
          department_id?: string | null
          designation?: string | null
          email?: string
          employee_code?: string | null
          employment_type?: string
          full_name?: string
          id?: string
          joining_date?: string | null
          leave_policy_id?: string | null
          location_id?: string | null
          manager_id?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_custom_role_id_fkey"
            columns: ["custom_role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_leave_policy_id_fkey"
            columns: ["leave_policy_id"]
            isOneToOne: false
            referencedRelation: "leave_policy_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "office_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reporting_history: {
        Row: {
          created_at: string
          created_by: string | null
          employee_id: string
          end_date: string | null
          id: string
          is_primary: boolean
          manager_id: string
          reason: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          employee_id: string
          end_date?: string | null
          id?: string
          is_primary: boolean
          manager_id: string
          reason: string
          start_date?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employee_id?: string
          end_date?: string | null
          id?: string
          is_primary?: boolean
          manager_id?: string
          reason?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "reporting_history_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporting_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reporting_history_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          can_approve: boolean
          can_create: boolean
          can_delete: boolean
          can_edit: boolean
          can_view: boolean
          module: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          can_approve?: boolean
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          module: string
          role_id: string
        }
        Update: {
          can_approve?: boolean
          can_create?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          module?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          active: boolean
          base_role: Database["public"]["Enums"]["app_role"] | null
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_role?: Database["public"]["Enums"]["app_role"] | null
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
        }
        Update: {
          active?: boolean
          base_role?: Database["public"]["Enums"]["app_role"] | null
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
        }
        Relationships: []
      }
      sales_target_history: {
        Row: {
          actor_id: string | null
          after: Json | null
          before: Json | null
          created_at: string
          event: string
          id: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          event: string
          id?: string
          target_id: string
        }
        Update: {
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          event?: string
          id?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_target_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_target_history_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "sales_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_targets: {
        Row: {
          category_id: string | null
          created_at: string
          employee_id: string
          end_date: string
          id: string
          include_team: boolean
          notes: string | null
          partner_company_id: string | null
          period_type: string
          set_by: string | null
          start_date: string
          status: string
          target_amount: number | null
          target_conversions: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          employee_id: string
          end_date: string
          id?: string
          include_team?: boolean
          notes?: string | null
          partner_company_id?: string | null
          period_type: string
          set_by?: string | null
          start_date: string
          status?: string
          target_amount?: number | null
          target_conversions?: number | null
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          employee_id?: string
          end_date?: string
          id?: string
          include_team?: boolean
          notes?: string | null
          partner_company_id?: string | null
          period_type?: string
          set_by?: string | null
          start_date?: string
          status?: string
          target_amount?: number | null
          target_conversions?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_targets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_targets_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_targets_partner_company_id_fkey"
            columns: ["partner_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_targets_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_assignments: {
        Row: {
          created_at: string
          created_by: string
          end_date: string | null
          end_reason: string | null
          ended_by: string | null
          helper_id: string
          id: string
          is_primary: boolean
          reason: string
          start_date: string
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          end_date?: string | null
          end_reason?: string | null
          ended_by?: string | null
          helper_id: string
          id?: string
          is_primary?: boolean
          reason: string
          start_date?: string
          subject_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          end_date?: string | null
          end_reason?: string | null
          ended_by?: string | null
          helper_id?: string
          id?: string
          is_primary?: boolean
          reason?: string
          start_date?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_assignments_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_assignments_helper_id_fkey"
            columns: ["helper_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_assignments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_assignees: {
        Row: {
          created_at: string
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          comment: string
          created_at: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          comment: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          author_id?: string
          comment?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_history: {
        Row: {
          actor_id: string | null
          change: string
          created_at: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          change: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          actor_id?: string | null
          change?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_history_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string
          company_id: string | null
          company_other: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          priority: Database["public"]["Enums"]["task_priority"]
          progress: number
          project_id: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["task_status"]
          task_type: string | null
          task_type_other: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id: string
          company_id?: string | null
          company_other?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          progress?: number
          project_id?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_type?: string | null
          task_type_other?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string
          company_id?: string | null
          company_other?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          progress?: number
          project_id?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_type?: string | null
          task_type_other?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      tutorial_videos: {
        Row: {
          active: boolean
          all_companies: boolean
          all_roles: boolean
          category: string
          company_ids: string[]
          created_at: string
          created_by: string | null
          description: string | null
          display_order: number
          id: string
          target_roles: Database["public"]["Enums"]["app_role"][]
          title: string
          updated_at: string
          video_url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          category?: string
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number
          id?: string
          target_roles?: Database["public"]["Enums"]["app_role"][]
          title: string
          updated_at?: string
          video_url: string
        }
        Update: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          category?: string
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number
          id?: string
          target_roles?: Database["public"]["Enums"]["app_role"][]
          title?: string
          updated_at?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "tutorial_videos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      useful_links: {
        Row: {
          active: boolean
          all_companies: boolean
          all_roles: boolean
          company_ids: string[]
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          roles: Database["public"]["Enums"]["app_role"][]
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          roles?: Database["public"]["Enums"]["app_role"][]
          updated_at?: string
          url: string
        }
        Update: {
          active?: boolean
          all_companies?: boolean
          all_roles?: boolean
          company_ids?: string[]
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          roles?: Database["public"]["Enums"]["app_role"][]
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "useful_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_companies: {
        Row: {
          company_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_companies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_save_attendance: { Args: { _payload: Json }; Returns: Json }
      attendance_context: { Args: Record<PropertyKey, never>; Returns: Json }
      attendance_location_status: {
        Args: { _accuracy: number; _lat: number; _lon: number }
        Returns: Json
      }
      attendance_requires_gps: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      authorized_office_for:
        | {
            Args: { _lat: number; _lon: number; _uid: string }
            Returns: {
              dist: number
              office_id: string
            }[]
          }
        | {
            Args: {
              _accuracy: number
              _lat: number
              _lon: number
              _uid: string
            }
            Returns: {
              dist: number
              office_id: string
            }[]
          }
      auto_close_open_attendance: { Args: { _uid?: string }; Returns: number }
      calculate_payroll: { Args: { _month: string }; Returns: Json[] }
      calculate_salary: {
        Args: { _employee: string; _month: string }
        Returns: Json
      }
      can_access_company: {
        Args: { _actor: string; _company: string }
        Returns: boolean
      }
      can_access_customer: {
        Args: { _action?: string; _customer: string; _viewer: string }
        Returns: boolean
      }
      can_access_lead: {
        Args: { _action?: string; _lead: string; _viewer: string }
        Returns: boolean
      }
      can_assign_leave_policy: {
        Args: { _actor: string; _target: string }
        Returns: boolean
      }
      can_manage_employee_docs: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      can_manage_leave_policies: { Args: { _actor: string }; Returns: boolean }
      can_manage_locations: {
        Args: { _actor: string; _target: string }
        Returns: boolean
      }
      can_manage_meeting: {
        Args: { _meeting: string; _user: string }
        Returns: boolean
      }
      can_manage_payroll: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      can_manage_task: { Args: { _task: string }; Returns: boolean }
      can_view_employee: {
        Args: { _employee: string; _viewer: string }
        Returns: boolean
      }
      can_view_meeting: {
        Args: { _meeting: string; _user: string }
        Returns: boolean
      }
      can_view_payroll: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      cancel_meeting: { Args: { _meeting: string }; Returns: undefined }
      check_in: {
        Args: { _accuracy: number; _lat: number; _lon: number }
        Returns: {
          attendance_date: string
          auto_checked_out: boolean
          check_in_accuracy: number | null
          check_in_latitude: number | null
          check_in_longitude: number | null
          check_in_time: string | null
          check_out_accuracy: number | null
          check_out_latitude: number | null
          check_out_longitude: number | null
          check_out_time: string | null
          created_at: string
          day_status: string | null
          early_departure_minutes: number | null
          employee_id: string
          id: string
          late_minutes: number | null
          office_location_id: string | null
          overtime_minutes: number | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
          worked_minutes: number | null
        }
        SetofOptions: {
          from: "*"
          to: "attendance"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_out: {
        Args: { _accuracy: number; _lat: number; _lon: number }
        Returns: {
          attendance_date: string
          auto_checked_out: boolean
          check_in_accuracy: number | null
          check_in_latitude: number | null
          check_in_longitude: number | null
          check_in_time: string | null
          check_out_accuracy: number | null
          check_out_latitude: number | null
          check_out_longitude: number | null
          check_out_time: string | null
          created_at: string
          day_status: string | null
          early_departure_minutes: number | null
          employee_id: string
          id: string
          late_minutes: number | null
          office_location_id: string | null
          overtime_minutes: number | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
          worked_minutes: number | null
        }
        SetofOptions: {
          from: "*"
          to: "attendance"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      compute_payroll: { Args: { _emp: string; _month: string }; Returns: Json }
      create_meeting: { Args: { _payload: Json }; Returns: string }
      delete_employee: { Args: { _emp: string }; Returns: undefined }
      distance_meters: {
        Args: { lat1: number; lat2: number; lon1: number; lon2: number }
        Returns: number
      }
      employee_working_day_count: {
        Args: { _employee: string; _end: string; _start: string }
        Returns: number
      }
      generate_payroll: {
        Args: { _emp: string; _month: string }
        Returns: {
          breakdown: NonNullable<Json>
          employee_id: string
          finalized_at: string | null
          finalized_by: string | null
          generated_at: string
          generated_by: string | null
          gross_salary: number
          id: string
          month: string
          net_salary: number
          status: string
          total_deductions: number
        }
        SetofOptions: {
          from: "*"
          to: "payroll_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      has_permission: {
        Args: { _action?: string; _module: string; _user: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      in_company: {
        Args: { _company: string; _user: string }
        Returns: boolean
      }
      in_company_scope: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_hr_or_admin: { Args: { _user_id: string }; Returns: boolean }
      is_in_hierarchy: {
        Args: { _employee: string; _supervisor: string }
        Returns: boolean
      }
      is_manager_of: {
        Args: { _employee: string; _manager: string }
        Returns: boolean
      }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      is_task_assignee: {
        Args: { _task: string; _user: string }
        Returns: boolean
      }
      leave_balances: {
        Args: { _employee: string }
        Returns: {
          available: number
          carried: number
          entitled: number
          label: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          pending: number
          used: number
        }[]
      }
      meeting_availability: {
        Args: {
          _date: string
          _end: string
          _exclude?: string
          _start: string
          _users: string[]
        }
        Returns: {
          availability: string
          free_slots: Json
          user_id: string
        }[]
      }
      meeting_busy_users: {
        Args: {
          _date: string
          _end: string
          _exclude: string
          _start: string
          _users: string[]
        }
        Returns: string[]
      }
      meeting_employee_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          full_name: string
          id: string
        }[]
      }
      meeting_lock_users: { Args: { _users: string[] }; Returns: undefined }
      meeting_send_invites: {
        Args: { _kind: string; _meeting: string; _users: string[] }
        Returns: undefined
      }
      my_permissions: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_approve: boolean
          can_create: boolean
          can_delete: boolean
          can_edit: boolean
          can_view: boolean
          module: string
        }[]
      }
      recalculate_attendance_day: {
        Args: { _date: string; _employee: string }
        Returns: undefined
      }
      respond_meeting: {
        Args: { _meeting: string; _response: string }
        Returns: undefined
      }
      send_lead_follow_up_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_overdue_task_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      set_payroll_status: {
        Args: { _id: string; _status: string }
        Returns: {
          breakdown: NonNullable<Json>
          employee_id: string
          finalized_at: string | null
          finalized_by: string | null
          generated_at: string
          generated_by: string | null
          gross_salary: number
          id: string
          month: string
          net_salary: number
          status: string
          total_deductions: number
        }
        SetofOptions: {
          from: "*"
          to: "payroll_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      shares_company: { Args: { _a: string; _b: string }; Returns: boolean }
      update_meeting: { Args: { _payload: Json }; Returns: string }
      user_role_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      wifs_audience_ok: {
        Args: {
          _all_companies: boolean
          _all_roles: boolean
          _companies: string[]
          _roles: Database["public"]["Enums"]["app_role"][]
        }
        Returns: boolean
      }
      wifs_business_access: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_assign: boolean
          can_delete: boolean
          can_edit: boolean
          can_follow_up: boolean
          id: string
          record_kind: string
        }[]
      }
      wifs_business_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          assignable: boolean
          can_follow_up: boolean
          department: string
          designation: string
          employee_code: string
          full_name: string
          id: string
          manager_name: string
          referrable: boolean
          status: Database["public"]["Enums"]["employee_status"]
        }[]
      }
      wifs_business_today: { Args: Record<PropertyKey, never>; Returns: string }
      wifs_can_edit_lead: {
        Args: { _lead: string; _viewer: string }
        Returns: boolean
      }
      wifs_can_own_lead: {
        Args: { _actor: string; _owner: string }
        Returns: boolean
      }
      wifs_can_refer: {
        Args: { _actor: string; _ref: string }
        Returns: boolean
      }
      wifs_can_set_target: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      wifs_cm_company: {
        Args: { _company: string; _u: string }
        Returns: boolean
      }
      wifs_cm_customers: {
        Args: Record<PropertyKey, never>
        Returns: {
          city: string
          customer_code: string
          full_name: string
          id: string
          primary_mobile: string
        }[]
      }
      wifs_cm_record_follow_up: { Args: { _payload: Json }; Returns: string }
      wifs_create_lead: { Args: { _payload: Json }; Returns: string }
      wifs_customer_visible: {
        Args: { _customer: string; _viewer: string }
        Returns: boolean
      }
      wifs_end_partner_code: { Args: { _id: string }; Returns: undefined }
      wifs_import_customers: { Args: { _rows: Json }; Returns: Json }
      wifs_is_ado_of: {
        Args: { _ado: string; _agent: string; _company?: string }
        Returns: boolean
      }
      wifs_is_cm: { Args: { _u: string }; Returns: boolean }
      wifs_lead_visible: {
        Args: { _lead: string; _viewer: string }
        Returns: boolean
      }
      wifs_mobile_duplicate_state: {
        Args: { _alternate: string; _exclude: string; _mobile: string }
        Returns: string
      }
      wifs_partner_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          ado_id: string
          ado_name: string
          agent_code: string
          code_id: string
          company_id: string
          company_name: string
          end_date: string
          full_name: string
          start_date: string
          status: string
          user_id: string
        }[]
      }
      wifs_reassign_lead: {
        Args: { _lead: string; _owner: string; _reason?: string }
        Returns: Json
      }
      wifs_record_follow_up: { Args: { _payload: Json }; Returns: string }
      wifs_reporting_role: {
        Args: { _user: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      wifs_reporting_role_after_change: {
        Args: {
          _add_role: Database["public"]["Enums"]["app_role"]
          _remove_role: Database["public"]["Enums"]["app_role"]
          _user: string
        }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      wifs_reporting_role_allowed: {
        Args: {
          _employee_role: Database["public"]["Enums"]["app_role"]
          _manager_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: boolean
      }
      wifs_reporting_would_cycle: {
        Args: { _employee: string; _manager: string }
        Returns: boolean
      }
      wifs_reschedule_follow_up: {
        Args: {
          _follow_up: string
          _lead: string
          _next_action: string
          _reason?: string
        }
        Returns: string
      }
      wifs_save_customer: { Args: { _payload: Json }; Returns: string }
      wifs_save_partner_code: { Args: { _payload: Json }; Returns: Json }
      wifs_set_lead_assignees: {
        Args: { _lead: string; _users: string[] }
        Returns: Json
      }
      wifs_support_active_helpers: {
        Args: { _subject: string }
        Returns: {
          created_at: string
          created_by: string
          end_date: string | null
          end_reason: string | null
          ended_by: string | null
          helper_id: string
          id: string
          is_primary: boolean
          reason: string
          start_date: string
          subject_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_assignments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      wifs_support_active_subjects: {
        Args: { _helper: string }
        Returns: {
          created_at: string
          created_by: string
          end_date: string | null
          end_reason: string | null
          ended_by: string | null
          helper_id: string
          id: string
          is_primary: boolean
          reason: string
          start_date: string
          subject_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_assignments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      wifs_support_add_helper: {
        Args: {
          _helper: string
          _is_primary?: boolean
          _reason: string
          _subject: string
        }
        Returns: string
      }
      wifs_support_assignment_history: {
        Args: {
          _helper?: string
          _limit?: number
          _offset?: number
          _subject?: string
        }
        Returns: {
          created_at: string
          created_by: string
          end_date: string | null
          end_reason: string | null
          ended_by: string | null
          helper_id: string
          id: string
          is_primary: boolean
          reason: string
          start_date: string
          subject_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "support_assignments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      wifs_support_change_primary: {
        Args: { _helper: string; _reason: string; _subject: string }
        Returns: string
      }
      wifs_support_remove_helper: {
        Args: { _helper: string; _reason: string; _subject: string }
        Returns: string
      }
      wifs_support_transfer_helper: {
        Args: {
          _new_helper: string
          _old_helper: string
          _reason: string
          _subject: string
        }
        Returns: string
      }
      wifs_target_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_set: boolean
          full_name: string
          id: string
          role: string
        }[]
      }
      wifs_target_progress: {
        Args: Record<PropertyKey, never>
        Returns: {
          achieved_amount: number
          achieved_conversions: number
          target_id: string
        }[]
      }
      wifs_target_visible: {
        Args: { _actor: string; _emp: string }
        Returns: boolean
      }
      wifs_update_user_reporting: {
        Args: {
          _employee: string
          _manager_ids: string[]
          _new_role?: Database["public"]["Enums"]["app_role"]
          _reason: string
        }
        Returns: Json
      }
      wifs_uses_hierarchy: { Args: { _u: string }; Returns: boolean }
      working_day_count: {
        Args: { _end: string; _location?: string; _start: string }
        Returns: number
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "hr"
        | "manager"
        | "employee"
        | "super_admin"
        | "ado"
        | "agent"
        | "company_manager"
      attendance_status: "checked_in" | "checked_out"
      employee_status: "active" | "inactive"
      leave_status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"
      leave_type:
        | "CASUAL"
        | "SICK"
        | "EARNED"
        | "UNPAID"
        | "OTHER"
        | "EMERGENCY"
      task_priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"
      task_status:
        | "NOT_STARTED"
        | "IN_PROGRESS"
        | "ON_HOLD"
        | "COMPLETED"
        | "CANCELLED"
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
    Enums: {
      app_role: [
        "admin",
        "hr",
        "manager",
        "employee",
        "super_admin",
        "ado",
        "agent",
        "company_manager",
      ],
      attendance_status: ["checked_in", "checked_out"],
      employee_status: ["active", "inactive"],
      leave_status: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
      leave_type: ["CASUAL", "SICK", "EARNED", "UNPAID", "OTHER", "EMERGENCY"],
      task_priority: ["LOW", "MEDIUM", "HIGH", "URGENT"],
      task_status: [
        "NOT_STARTED",
        "IN_PROGRESS",
        "ON_HOLD",
        "COMPLETED",
        "CANCELLED",
      ],
    },
  },
} as const
