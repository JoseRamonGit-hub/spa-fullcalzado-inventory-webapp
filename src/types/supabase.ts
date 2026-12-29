export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  api: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      accessible_businesses: {
        Row: {
          created_at: string | null;
          id: string | null;
          is_active: boolean | null;
          name: string | null;
          slug: string | null;
          updated_at: string | null;
        };
        Insert: {
          created_at?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          name?: string | null;
          slug?: string | null;
          updated_at?: string | null;
        };
        Update: {
          created_at?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          name?: string | null;
          slug?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      billed_operations: {
        Row: {
          business_id: string | null;
          counts_as_sale: boolean | null;
          created_at: string | null;
          date: string | null;
          exchange_rate: number | null;
          id: string | null;
          is_replacement_sale: boolean | null;
          line_count: number | null;
          operation_kind: string | null;
          products_total_usd: number | null;
          products_total_ves: number | null;
          return_id: string | null;
          sale_id: string | null;
          surcharge_usd: number | null;
          surcharge_ves: number | null;
          time: string | null;
          total_usd: number | null;
          total_ves: number | null;
          units: number | null;
          user_id: string | null;
        };
        Relationships: [];
      };
      cashea_commercial_orders: {
        Row: {
          attached_at: string | null;
          business_id: string | null;
          collected_at: string | null;
          coupon_usd: number | null;
          created_at: string | null;
          discrepancy_usd: number | null;
          exchange_rate: number | null;
          financed_usd: number | null;
          has_adjustments: boolean | null;
          has_pending_discrepancy: boolean | null;
          id: string | null;
          initial_coupon_usd: number | null;
          invoice_number: string | null;
          order_number: string | null;
          paid_today_usd: number | null;
          receivable_usd: number | null;
          sale_date: string | null;
          sale_id: string | null;
          sale_total_usd: number | null;
          status: Database["public"]["Enums"]["cashea_order_status"] | null;
          total_usd: number | null;
          void_exchange_rate: number | null;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"] | null;
          voided_at: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      cashea_orders: {
        Row: {
          advance_discount_usd: number | null;
          advance_fee_pct: number | null;
          attached_at: string | null;
          business_id: string | null;
          collected_at: string | null;
          coupon_usd: number | null;
          created_at: string | null;
          created_by: string | null;
          deposit_id: string | null;
          discrepancy_usd: number | null;
          exchange_rate: number | null;
          expected_net_usd: number | null;
          financed_usd: number | null;
          has_adjustments: boolean | null;
          has_pending_discrepancy: boolean | null;
          id: string | null;
          initial_coupon_usd: number | null;
          invoice_number: string | null;
          islr_pct: number | null;
          iva_pct: number | null;
          order_number: string | null;
          paid_today_usd: number | null;
          receivable_usd: number | null;
          report_business_id: string | null;
          report_business_name: string | null;
          sale_date: string | null;
          sale_id: string | null;
          sale_total_usd: number | null;
          service_fee_pct: number | null;
          status: Database["public"]["Enums"]["cashea_order_status"] | null;
          total_usd: number | null;
          void_exchange_rate: number | null;
          void_note: string | null;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"] | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_deposits_report_business_id_fkey";
            columns: ["report_business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      entry_products: {
        Row: {
          active: boolean | null;
          business_id: string | null;
          code: string | null;
          created_at: string | null;
          description: string | null;
          id: string | null;
          price_usd: number | null;
          stock: number | null;
        };
        Insert: {
          active?: boolean | null;
          business_id?: string | null;
          code?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string | null;
          price_usd?: number | null;
          stock?: number | null;
        };
        Update: {
          active?: boolean | null;
          business_id?: string | null;
          code?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string | null;
          price_usd?: number | null;
          stock?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      exchange_rates: {
        Row: {
          business_id: string | null;
          id: string | null;
          rate: number | null;
          source: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at: string | null;
          updated_by: string | null;
        };
        Insert: {
          business_id?: string | null;
          id?: string | null;
          rate?: number | null;
          source?: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Update: {
          business_id?: string | null;
          id?: string | null;
          rate?: number | null;
          source?: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "exchange_rates_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      return_lines: {
        Row: {
          business_id: string | null;
          id: string | null;
          is_current_product_reference: boolean | null;
          origin_created_at: string | null;
          origin_date: string | null;
          origin_delivered_quantity: number | null;
          origin_delivery_kind: string | null;
          origin_line_number: number | null;
          origin_price_usd: number | null;
          origin_product_code: string | null;
          origin_product_description: string | null;
          origin_return_id: string | null;
          origin_sale_id: string | null;
          origin_transaction_id: string | null;
          price_usd: number | null;
          price_ves: number | null;
          product_code: string | null;
          product_description: string | null;
          product_id: string | null;
          quantity: number | null;
          return_created_at: string | null;
          return_date: string | null;
          return_id: string | null;
          return_type: Database["public"]["Enums"]["return_types"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "return_items_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_items_business_origin_transaction_product_fkey";
            columns: ["business_id", "origin_transaction_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "returnable_deliveries";
            referencedColumns: ["business_id", "id", "product_id"];
          },
          {
            foreignKeyName: "return_items_business_origin_transaction_product_fkey";
            columns: ["business_id", "origin_transaction_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "sale_lines";
            referencedColumns: ["business_id", "id", "product_id"];
          },
          {
            foreignKeyName: "return_items_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "entry_products";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      returnable_deliveries: {
        Row: {
          available_quantity: number | null;
          business_id: string | null;
          created_at: string | null;
          date: string | null;
          delivered_quantity: number | null;
          delivery_kind: string | null;
          exchange_rate: number | null;
          id: string | null;
          is_current_product_reference: boolean | null;
          line_number: number | null;
          price_usd: number | null;
          price_ves: number | null;
          product_code: string | null;
          product_description: string | null;
          product_id: string | null;
          return_id: string | null;
          returned_quantity: number | null;
          sale_id: string | null;
          time: string | null;
          total_usd: number | null;
          total_ves: number | null;
          user_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "entry_products";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      sale_lines: {
        Row: {
          business_id: string | null;
          created_at: string | null;
          date: string | null;
          exchange_rate: number | null;
          id: string | null;
          is_current_product_reference: boolean | null;
          line_number: number | null;
          price_usd: number | null;
          price_ves: number | null;
          product_code: string | null;
          product_description: string | null;
          product_id: string | null;
          quantity: number | null;
          sale_id: string | null;
          sale_record_id: string | null;
          source_kind: string | null;
          time: string | null;
          total_usd: number | null;
          total_ves: number | null;
          user_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "accessible_businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "entry_products";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      sales: {
        Row: {
          business_id: string | null;
          cashea_order_discrepancy_usd: number | null;
          cashea_order_id: string | null;
          cashea_order_number: string | null;
          cashea_order_status: Database["public"]["Enums"]["cashea_order_status"] | null;
          cashea_order_total_usd: number | null;
          cashea_order_void_reason: Database["public"]["Enums"]["cashea_void_reason"] | null;
          created_at: string | null;
          date: string | null;
          exchange_rate: number | null;
          has_cashea_discrepancy: boolean | null;
          id: string | null;
          line_count: number | null;
          lines: Json | null;
          origin_return_date: string | null;
          origin_return_id: string | null;
          products_total_usd: number | null;
          products_total_ves: number | null;
          quantity: number | null;
          replacement_return_date: string | null;
          replacement_return_id: string | null;
          sale_id: string | null;
          seller_fullname: string | null;
          source_kind: string | null;
          surcharge_usd: number | null;
          surcharge_ves: number | null;
          time: string | null;
          total_usd: number | null;
          total_ves: number | null;
          user_id: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      adjust_cashea_order: {
        Args: {
          p_business_id: string;
          p_cashea: Json;
          p_note: string;
          p_order_id: string;
          p_request_id: string;
        };
        Returns: {
          adjustment: Json;
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string;
          business_id: string;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          discrepancy_usd: number;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          has_pending_discrepancy: boolean;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number;
          iva_pct: number;
          order_number: string;
          paid_today_usd: number;
          receivable_usd: number;
          sale_date: string;
          sale_id: string;
          sale_total_usd: number;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
        }[];
      };
      adjust_product_stock: {
        Args: {
          p_business_id: string;
          p_expected_stock: number;
          p_new_stock: number;
          p_product_id: string;
          p_reason: string;
          p_request_id: string;
        };
        Returns: {
          business_id: string;
          created_at: string;
          movement_id: string;
          product_id: string;
          quantity: number;
          reason: string;
          stock_after: number;
          stock_before: number;
          user_id: string;
        }[];
      };
      attach_cashea_order: {
        Args: {
          p_business_id: string;
          p_cashea: Json;
          p_request_id: string;
          p_sale_id: string;
        };
        Returns: {
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string;
          business_id: string;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          discrepancy_usd: number;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          has_pending_discrepancy: boolean;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number;
          iva_pct: number;
          order_number: string;
          paid_today_usd: number;
          receivable_usd: number;
          sale_date: string;
          sale_id: string;
          sale_total_usd: number;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
        }[];
      };
      confirm_cashea_sale: {
        Args: {
          p_business_id: string;
          p_cashea: Json;
          p_exchange_rate: number;
          p_lines: Json;
          p_request_id: string;
          p_surcharge_usd?: number;
        };
        Returns: {
          business_id: string;
          cashea_order: Json;
          created_at: string;
          date: string;
          exchange_rate: number;
          lines: Json;
          products_total_usd: number;
          products_total_ves: number;
          sale_id: string;
          surcharge_usd: number;
          surcharge_ves: number;
          time: string;
          total_usd: number;
          total_ves: number;
          user_id: string;
        }[];
      };
      confirm_exchange: {
        Args: {
          p_business_id: string;
          p_exchange_items: Json;
          p_exchange_rate: number;
          p_notes?: string;
          p_request_id: string;
          p_returned_items: Json;
        };
        Returns: {
          business_id: string;
          created_at: string;
          credit_usd: number;
          credit_ves: number;
          date: string;
          difference_usd: number;
          difference_ves: number;
          exchange_items: Json;
          exchange_rate: number;
          new_purchase_usd: number;
          new_purchase_ves: number;
          notes: string;
          origin_cashea_order_id: string;
          origin_sale_id: string;
          replacement_sale_id: string;
          return_id: string;
          returned_items: Json;
          time: string;
          type: Database["public"]["Enums"]["return_types"];
          user_id: string;
        }[];
      };
      confirm_inventory_entry: {
        Args: { p_business_id: string; p_lines: Json; p_request_id: string };
        Returns: {
          business_id: string;
          created_at: string;
          entry_id: string;
          lines: Json;
          user_id: string;
        }[];
      };
      confirm_sale: {
        Args: {
          p_business_id: string;
          p_exchange_rate: number;
          p_lines: Json;
          p_request_id: string;
          p_surcharge_usd?: number;
        };
        Returns: {
          business_id: string;
          created_at: string;
          date: string;
          exchange_rate: number;
          lines: Json;
          products_total_usd: number;
          products_total_ves: number;
          sale_id: string;
          surcharge_usd: number;
          surcharge_ves: number;
          time: string;
          total_usd: number;
          total_ves: number;
          user_id: string;
        }[];
      };
      confirm_standalone_refund: {
        Args: {
          p_business_id: string;
          p_exchange_rate: number;
          p_notes?: string;
          p_request_id: string;
          p_returned_items: Json;
        };
        Returns: {
          business_id: string;
          created_at: string;
          credit_usd: number;
          credit_ves: number;
          date: string;
          difference_usd: number;
          difference_ves: number;
          exchange_rate: number;
          notes: string;
          origin_cashea_order_id: string;
          origin_sale_id: string;
          replacement_sale_id: string;
          return_id: string;
          returned_items: Json;
          time: string;
          type: Database["public"]["Enums"]["return_types"];
          user_id: string;
        }[];
      };
      edit_product: {
        Args: {
          p_business_id: string;
          p_code?: string;
          p_description?: string;
          p_price_usd?: number;
          p_product_id: string;
        };
        Returns: undefined;
      };
      get_cashea_collection_status: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          collected_count: number;
          orders_count: number;
          sale_date: string;
        }[];
      };
      get_cashea_deposit: {
        Args: { p_business_id: string; p_deposit_id: string };
        Returns: {
          adjustment_note: string;
          applied_rate: number;
          business_id: string;
          created_at: string;
          created_by: string;
          created_by_fullname: string;
          deposit_date: string;
          difference_usd: number;
          expected_net_usd: number;
          id: string;
          implied_rate: number;
          orders: Json;
          original_net_usd: number;
          received_ves: number;
          reference: string;
          report_adjustments: Json;
          report_business_id: string;
          report_business_name: string;
          revert_note: string;
          reverted_at: string;
          reverted_by: string;
          reverted_by_fullname: string;
        }[];
      };
      get_cashea_order_detail: {
        Args: { p_business_id: string; p_order_id: string };
        Returns: {
          adjustments: Json;
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string;
          business_id: string;
          collected_at: string;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          deposit: Json;
          deposit_id: string;
          deposit_reversals: Json;
          discrepancy_usd: number;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          has_adjustments: boolean;
          has_pending_discrepancy: boolean;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number;
          iva_pct: number;
          order_number: string;
          paid_today_usd: number;
          receivable_usd: number;
          sale_date: string;
          sale_id: string;
          sale_total_usd: number;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate: number;
          void_note: string;
          void_operator: Json;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          voided_at: string;
          voided_by: string;
        }[];
      };
      get_cashea_orders_for_cash_close: {
        Args: { p_business_id: string; p_closed_at?: string; p_date: string };
        Returns: {
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string;
          business_id: string;
          collected_at: string;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          deposit_id: string;
          discrepancy_usd: number;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          has_adjustments: boolean;
          has_pending_discrepancy: boolean;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number;
          iva_pct: number;
          order_number: string;
          paid_today_usd: number;
          paid_today_ves: number;
          preserves_sale_billed_total: boolean;
          receivable_usd: number;
          receivable_ves: number;
          report_business_id: string;
          report_business_name: string;
          sale_date: string;
          sale_id: string;
          sale_lines: Json;
          sale_total_usd: number;
          sale_total_ves: number;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate: number;
          void_note: string;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          voided_at: string;
          voided_by: string;
        }[];
      };
      get_cashea_orders_for_reconciliation: {
        Args: {
          p_business_id: string;
          p_from: string;
          p_order_numbers?: string[];
          p_to: string;
        };
        Returns: {
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string;
          business_id: string;
          collected_at: string;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          deposit: Json;
          deposit_id: string;
          discrepancy_usd: number;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          has_adjustments: boolean;
          has_pending_discrepancy: boolean;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number;
          iva_pct: number;
          order_number: string;
          paid_today_usd: number;
          receivable_usd: number;
          sale_date: string;
          sale_id: string;
          sale_total_usd: number;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate: number;
          void_note: string;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          voided_at: string;
          voided_by: string;
        }[];
      };
      get_cashea_receivable_summary: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          advance_discount_usd: number;
          expected_net_usd: number;
          financed_usd: number;
          initial_coupon_usd: number;
          islr_usd: number;
          iva_usd: number;
          oldest_sale_date: string;
          orders_count: number;
          paid_today_usd: number;
          receivable_usd: number;
          service_fee_usd: number;
          total_usd: number;
        }[];
      };
      get_cashea_settings: {
        Args: { p_business_id: string };
        Returns: {
          advance_fee_pct: number;
          business_id: string;
          islr_pct: number;
          iva_pct: number;
          service_fee_pct: number;
          updated_at: string;
          updated_by: string;
        }[];
      };
      get_current_exchange_rate: {
        Args: { p_business_id: string };
        Returns: {
          business_id: string;
          id: string;
          rate: number;
          source: Database["public"]["Enums"]["exchange_modes"];
          updated_at: string;
          updated_by: string;
        }[];
      };
      get_inventory_entry: {
        Args: { p_business_id: string; p_movement_id: string };
        Returns: {
          author_name: string;
          business_id: string;
          created_at: string;
          entry_id: string;
          lines: Json;
        }[];
      };
      get_product_history: {
        Args: {
          p_business_id: string;
          p_end_date?: string;
          p_product_id: string;
          p_show_all?: boolean;
          p_start_date?: string;
        };
        Returns: {
          adjustment_reason: string;
          business_id: string;
          cashea_order_id: string;
          cashea_order_number: string;
          cashea_order_status: Database["public"]["Enums"]["cashea_order_status"];
          cashea_order_void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          code_after: string;
          code_before: string;
          created_at: string;
          date: string;
          description_after: string;
          description_before: string;
          id: string;
          is_replacement_exit: boolean;
          price_usd: number;
          price_usd_before: number;
          product_id: string;
          quantity: number;
          return_id: string;
          sale_id: string;
          stock_before: number;
          time: string;
          type: Database["public"]["Enums"]["movement_types"];
          user_fullname: string;
          user_id: string;
        }[];
      };
      get_product_stock_alerts: {
        Args: { p_alert_type: string; p_business_id: string; p_limit?: number };
        Returns: {
          active: boolean;
          alert_rank: number;
          alert_type: string;
          business_id: string;
          code: string;
          created_at: string;
          description: string;
          price_usd: number;
          product_id: string;
          stagnant_days: number;
          stagnant_since: string;
          stock: number;
          updated_at: string;
        }[];
      };
      get_product_stock_status: {
        Args: { p_business_id: string; p_product_id: string };
        Returns: {
          active: boolean;
          business_id: string;
          code: string;
          created_at: string;
          description: string;
          has_commercial_exit: boolean;
          id: string;
          is_low_stock: boolean;
          is_stagnant: boolean;
          last_sale_at: string;
          price_usd: number;
          stagnant_days: number;
          stagnant_since: string;
          stock: number;
          updated_at: string;
        }[];
      };
      get_sales_summary: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          cashea_receivable_usd: number;
          cashea_receivable_ves: number;
          cashea_voided_return_usd: number;
          cashea_voided_return_ves: number;
          net_usd: number;
          net_ves: number;
          sales_count: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_usd: number;
          total_ves: number;
        }[];
      };
      list_managed_users: {
        Args: never;
        Returns: {
          business_ids: string[];
          created_at: string;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string;
        }[];
      };
      my_access: {
        Args: never;
        Returns: {
          business_ids: string[];
          permissions: Database["public"]["Enums"]["app_permission"][];
          profile: Database["public"]["Tables"]["users"]["Row"];
        }[];
      };
      record_exchange_rate: {
        Args: {
          p_business_id: string;
          p_rate: number;
          p_source?: Database["public"]["Enums"]["exchange_modes"];
        };
        Returns: {
          business_id: string;
          id: string;
          rate: number;
          source: Database["public"]["Enums"]["exchange_modes"];
          updated_at: string;
          updated_by: string;
        }[];
      };
      register_cashea_deposit: {
        Args: {
          p_applied_rate?: number;
          p_business_id: string;
          p_deposit_date: string;
          p_expected_original_net_usd: number;
          p_order_ids: string[];
          p_received_ves: number;
          p_reference?: string;
          p_request_id: string;
        };
        Returns: {
          adjustment_note: string;
          applied_rate: number;
          business_id: string;
          created_at: string;
          created_by: string;
          deposit_date: string;
          deposit_id: string;
          difference_usd: number;
          expected_net_usd: number;
          implied_rate: number;
          order_ids: string[];
          original_net_usd: number;
          received_ves: number;
          reference: string;
          report_adjustments: Json;
          report_business_id: string;
        }[];
      };
      register_cashea_deposits: {
        Args: {
          p_adjustment_note?: string;
          p_adjustments?: Json;
          p_applied_rate?: number;
          p_deposit_date: string;
          p_entries: Json;
          p_reference?: string;
          p_report_business_id: string;
          p_request_id: string;
          p_total_received_ves: number;
        };
        Returns: {
          adjustment_note: string;
          applied_rate: number;
          business_id: string;
          created_at: string;
          created_by: string;
          deposit_date: string;
          deposit_id: string;
          difference_usd: number;
          expected_net_usd: number;
          implied_rate: number;
          order_ids: string[];
          original_net_usd: number;
          received_ves: number;
          reference: string;
          report_adjustments: Json;
          report_business_id: string;
        }[];
      };
      revert_cashea_deposit: {
        Args: {
          p_business_id: string;
          p_deposit_id: string;
          p_note: string;
          p_request_id: string;
        };
        Returns: {
          adjustment_note: string;
          applied_rate: number;
          business_id: string;
          created_at: string;
          created_by: string;
          deposit_date: string;
          deposit_id: string;
          difference_usd: number;
          expected_net_usd: number;
          implied_rate: number;
          original_net_usd: number;
          received_ves: number;
          reference: string;
          reopened_order_ids: string[];
          report_adjustments: Json;
          report_business_id: string;
          revert_note: string;
          reverted_at: string;
          reverted_by: string;
        }[];
      };
      set_product_active: {
        Args: { p_active: boolean; p_business_id: string; p_product_id: string };
        Returns: undefined;
      };
      update_cashea_settings: {
        Args: {
          p_advance_fee_pct: number;
          p_apply_to_pending?: boolean;
          p_business_id: string;
          p_islr_pct?: number;
          p_iva_pct?: number;
          p_service_fee_pct: number;
        };
        Returns: {
          advance_fee_pct: number;
          business_id: string;
          islr_pct: number;
          iva_pct: number;
          recalculated_count: number;
          service_fee_pct: number;
          updated_at: string;
          updated_by: string;
        }[];
      };
      update_user: {
        Args: {
          p_business_ids: string[];
          p_default_business_id: string;
          p_fullname: string;
          p_is_active: boolean;
          p_role: Database["public"]["Enums"]["roles"];
          p_user_id: string;
        };
        Returns: {
          business_ids: string[];
          created_at: string;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string;
        }[];
      };
      void_cashea_order: {
        Args: {
          p_business_id: string;
          p_note: string;
          p_order_id: string;
          p_reason: Database["public"]["Enums"]["cashea_void_reason"];
          p_request_id: string;
        };
        Returns: {
          business_id: string;
          can_reattach: boolean;
          coupon_usd: number;
          financed_usd: number;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          order_number: string;
          paid_today_usd: number;
          receivable_usd: number;
          sale_date: string;
          sale_id: string;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate: number;
          void_note: string;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          voided_at: string;
          voided_by: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      app_settings: {
        Row: {
          business_id: string;
          cashea_advance_fee_pct: number;
          cashea_islr_pct: number;
          cashea_iva_pct: number;
          cashea_service_fee_pct: number;
          exchange_rate_mode: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at: string | null;
          updated_by: string | null;
        };
        Insert: {
          business_id: string;
          cashea_advance_fee_pct?: number;
          cashea_islr_pct?: number;
          cashea_iva_pct?: number;
          cashea_service_fee_pct?: number;
          exchange_rate_mode?: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Update: {
          business_id?: string;
          cashea_advance_fee_pct?: number;
          cashea_islr_pct?: number;
          cashea_iva_pct?: number;
          cashea_service_fee_pct?: number;
          exchange_rate_mode?: Database["public"]["Enums"]["exchange_modes"] | null;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "app_settings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "app_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      businesses: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          is_active?: boolean;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cash_close_previous_versions: {
        Row: {
          business_id: string;
          closed_at: string | null;
          closed_by: string;
          date: string;
          id: number;
        };
        Insert: {
          business_id: string;
          closed_at?: string | null;
          closed_by: string;
          date: string;
          id?: never;
        };
        Update: {
          business_id?: string;
          closed_at?: string | null;
          closed_by?: string;
          date?: string;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: "cash_close_previous_versions_business_id_date_fkey";
            columns: ["business_id", "date"];
            isOneToOne: false;
            referencedRelation: "cash_closes";
            referencedColumns: ["business_id", "date"];
          },
          {
            foreignKeyName: "cash_close_previous_versions_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_closes: {
        Row: {
          business_id: string;
          cashea_receivable_usd: number | null;
          cashea_receivable_ves: number | null;
          cashea_voided_return_usd: number | null;
          cashea_voided_return_ves: number | null;
          closed_at: string | null;
          closed_by: string;
          date: string;
          exchange_rate: number;
          id: string;
          total_billed_operations: number | null;
          total_returns: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_transactions: number;
          total_units_sold: number;
          total_usd: number;
          total_ves: number;
        };
        Insert: {
          business_id: string;
          cashea_receivable_usd?: number | null;
          cashea_receivable_ves?: number | null;
          cashea_voided_return_usd?: number | null;
          cashea_voided_return_ves?: number | null;
          closed_at?: string | null;
          closed_by: string;
          date?: string;
          exchange_rate: number;
          id?: string;
          total_billed_operations?: number | null;
          total_returns?: number;
          total_returns_usd?: number;
          total_returns_ves?: number;
          total_transactions?: number;
          total_units_sold?: number;
          total_usd?: number;
          total_ves?: number;
        };
        Update: {
          business_id?: string;
          cashea_receivable_usd?: number | null;
          cashea_receivable_ves?: number | null;
          cashea_voided_return_usd?: number | null;
          cashea_voided_return_ves?: number | null;
          closed_at?: string | null;
          closed_by?: string;
          date?: string;
          exchange_rate?: number;
          id?: string;
          total_billed_operations?: number | null;
          total_returns?: number;
          total_returns_usd?: number;
          total_returns_ves?: number;
          total_transactions?: number;
          total_units_sold?: number;
          total_usd?: number;
          total_ves?: number;
        };
        Relationships: [
          {
            foreignKeyName: "cash_closes_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_closes_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      cashea_deposits: {
        Row: {
          adjustment_note: string | null;
          applied_rate: number | null;
          business_id: string;
          created_at: string;
          created_by: string;
          deposit_date: string;
          difference_usd: number | null;
          expected_net_usd: number;
          id: string;
          implied_rate: number | null;
          original_net_usd: number | null;
          received_ves: number;
          reference: string | null;
          report_adjustments: Json | null;
          report_business_id: string | null;
          revert_note: string | null;
          reverted_at: string | null;
          reverted_by: string | null;
        };
        Insert: {
          adjustment_note?: string | null;
          applied_rate?: number | null;
          business_id: string;
          created_at?: string;
          created_by: string;
          deposit_date: string;
          difference_usd?: number | null;
          expected_net_usd: number;
          id?: string;
          implied_rate?: number | null;
          original_net_usd?: number | null;
          received_ves: number;
          reference?: string | null;
          report_adjustments?: Json | null;
          report_business_id?: string | null;
          revert_note?: string | null;
          reverted_at?: string | null;
          reverted_by?: string | null;
        };
        Update: {
          adjustment_note?: string | null;
          applied_rate?: number | null;
          business_id?: string;
          created_at?: string;
          created_by?: string;
          deposit_date?: string;
          difference_usd?: number | null;
          expected_net_usd?: number;
          id?: string;
          implied_rate?: number | null;
          original_net_usd?: number | null;
          received_ves?: number;
          reference?: string | null;
          report_adjustments?: Json | null;
          report_business_id?: string | null;
          revert_note?: string | null;
          reverted_at?: string | null;
          reverted_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_deposits_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_deposits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_deposits_report_business_id_fkey";
            columns: ["report_business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_deposits_reverted_by_fkey";
            columns: ["reverted_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      cashea_order_adjustments: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string;
          id: string;
          new_coupon_usd: number | null;
          new_financed_usd: number;
          new_initial_coupon_usd: number | null;
          new_invoice_number: string;
          new_order_number: string;
          new_paid_today_usd: number;
          new_total_usd: number;
          note: string;
          order_id: string;
          previous_coupon_usd: number | null;
          previous_financed_usd: number;
          previous_initial_coupon_usd: number | null;
          previous_invoice_number: string;
          previous_order_number: string;
          previous_paid_today_usd: number;
          previous_total_usd: number;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          created_by: string;
          id?: string;
          new_coupon_usd?: number | null;
          new_financed_usd: number;
          new_initial_coupon_usd?: number | null;
          new_invoice_number: string;
          new_order_number: string;
          new_paid_today_usd: number;
          new_total_usd: number;
          note: string;
          order_id: string;
          previous_coupon_usd?: number | null;
          previous_financed_usd: number;
          previous_initial_coupon_usd?: number | null;
          previous_invoice_number: string;
          previous_order_number: string;
          previous_paid_today_usd: number;
          previous_total_usd: number;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          new_coupon_usd?: number | null;
          new_financed_usd?: number;
          new_initial_coupon_usd?: number | null;
          new_invoice_number?: string;
          new_order_number?: string;
          new_paid_today_usd?: number;
          new_total_usd?: number;
          note?: string;
          order_id?: string;
          previous_coupon_usd?: number | null;
          previous_financed_usd?: number;
          previous_initial_coupon_usd?: number | null;
          previous_invoice_number?: string;
          previous_order_number?: string;
          previous_paid_today_usd?: number;
          previous_total_usd?: number;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_order_adjustments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_order_adjustments_business_order_fkey";
            columns: ["business_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "cashea_orders";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "cashea_order_adjustments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      cashea_order_deposit_reversals: {
        Row: {
          business_id: string;
          collected_at: string;
          deposit_id: string;
          order_id: string;
        };
        Insert: {
          business_id: string;
          collected_at: string;
          deposit_id: string;
          order_id: string;
        };
        Update: {
          business_id?: string;
          collected_at?: string;
          deposit_id?: string;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_order_deposit_reversals_deposit_fkey";
            columns: ["business_id", "deposit_id"];
            isOneToOne: false;
            referencedRelation: "cashea_deposits";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "cashea_order_deposit_reversals_order_fkey";
            columns: ["business_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "cashea_orders";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      cashea_orders: {
        Row: {
          advance_discount_usd: number;
          advance_fee_pct: number;
          attached_at: string | null;
          business_id: string;
          collected_at: string | null;
          coupon_usd: number;
          created_at: string;
          created_by: string;
          deposit_id: string | null;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          id: string;
          initial_coupon_usd: number;
          invoice_number: string;
          islr_pct: number | null;
          iva_pct: number | null;
          order_number: string;
          paid_today_usd: number;
          sale_date: string;
          sale_id: string | null;
          service_fee_pct: number;
          status: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate: number | null;
          void_note: string | null;
          void_reason: Database["public"]["Enums"]["cashea_void_reason"] | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        Insert: {
          advance_discount_usd?: number;
          advance_fee_pct: number;
          attached_at?: string | null;
          business_id: string;
          collected_at?: string | null;
          coupon_usd?: number;
          created_at?: string;
          created_by: string;
          deposit_id?: string | null;
          exchange_rate: number;
          expected_net_usd: number;
          financed_usd: number;
          id?: string;
          initial_coupon_usd?: number;
          invoice_number: string;
          islr_pct?: number | null;
          iva_pct?: number | null;
          order_number: string;
          paid_today_usd: number;
          sale_date: string;
          sale_id?: string | null;
          service_fee_pct: number;
          status?: Database["public"]["Enums"]["cashea_order_status"];
          total_usd: number;
          void_exchange_rate?: number | null;
          void_note?: string | null;
          void_reason?: Database["public"]["Enums"]["cashea_void_reason"] | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          advance_discount_usd?: number;
          advance_fee_pct?: number;
          attached_at?: string | null;
          business_id?: string;
          collected_at?: string | null;
          coupon_usd?: number;
          created_at?: string;
          created_by?: string;
          deposit_id?: string | null;
          exchange_rate?: number;
          expected_net_usd?: number;
          financed_usd?: number;
          id?: string;
          initial_coupon_usd?: number;
          invoice_number?: string;
          islr_pct?: number | null;
          iva_pct?: number | null;
          order_number?: string;
          paid_today_usd?: number;
          sale_date?: string;
          sale_id?: string | null;
          service_fee_pct?: number;
          status?: Database["public"]["Enums"]["cashea_order_status"];
          total_usd?: number;
          void_exchange_rate?: number | null;
          void_note?: string | null;
          void_reason?: Database["public"]["Enums"]["cashea_void_reason"] | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cashea_orders_business_deposit_fkey";
            columns: ["business_id", "deposit_id"];
            isOneToOne: false;
            referencedRelation: "cashea_deposits";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "cashea_orders_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_orders_business_sale_fkey";
            columns: ["business_id", "sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "cashea_orders_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cashea_orders_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      exchange_rates: {
        Row: {
          business_id: string;
          id: string;
          rate: number;
          source: Database["public"]["Enums"]["exchange_modes"];
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          business_id: string;
          id?: string;
          rate: number;
          source: Database["public"]["Enums"]["exchange_modes"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          business_id?: string;
          id?: string;
          rate?: number;
          source?: Database["public"]["Enums"]["exchange_modes"];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "exchange_rates_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exchange_rates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          adjustment_reason: string | null;
          business_id: string;
          code_after: string | null;
          code_before: string | null;
          created_at: string | null;
          date: string;
          description_after: string | null;
          description_before: string | null;
          id: string;
          price_usd: number | null;
          price_usd_before: number | null;
          product_id: string;
          quantity: number;
          return_id: string | null;
          sale_id: string | null;
          stock_before: number | null;
          time: string;
          type: Database["public"]["Enums"]["movement_types"];
          user_id: string;
        };
        Insert: {
          adjustment_reason?: string | null;
          business_id: string;
          code_after?: string | null;
          code_before?: string | null;
          created_at?: string | null;
          date?: string;
          description_after?: string | null;
          description_before?: string | null;
          id?: string;
          price_usd?: number | null;
          price_usd_before?: number | null;
          product_id: string;
          quantity: number;
          return_id?: string | null;
          sale_id?: string | null;
          stock_before?: number | null;
          time?: string;
          type: Database["public"]["Enums"]["movement_types"];
          user_id: string;
        };
        Update: {
          adjustment_reason?: string | null;
          business_id?: string;
          code_after?: string | null;
          code_before?: string | null;
          created_at?: string | null;
          date?: string;
          description_after?: string | null;
          description_before?: string | null;
          id?: string;
          price_usd?: number | null;
          price_usd_before?: number | null;
          product_id?: string;
          quantity?: number;
          return_id?: string | null;
          sale_id?: string | null;
          stock_before?: number | null;
          time?: string;
          type?: Database["public"]["Enums"]["movement_types"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "inventory_movements_business_return_fkey";
            columns: ["business_id", "return_id"];
            isOneToOne: false;
            referencedRelation: "returns";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "inventory_movements_business_sale_fkey";
            columns: ["business_id", "sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "inventory_movements_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          business_id: string;
          code: string;
          created_at: string | null;
          description: string;
          id: string;
          price_usd: number;
          stock: number;
          updated_at: string | null;
        };
        Insert: {
          active?: boolean;
          business_id: string;
          code: string;
          created_at?: string | null;
          description: string;
          id?: string;
          price_usd: number;
          stock: number;
          updated_at?: string | null;
        };
        Update: {
          active?: boolean;
          business_id?: string;
          code?: string;
          created_at?: string | null;
          description?: string;
          id?: string;
          price_usd?: number;
          stock?: number;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      return_items: {
        Row: {
          business_id: string;
          id: string;
          origin_transaction_id: string | null;
          price_usd: number;
          price_ves: number;
          product_code: string | null;
          product_description: string | null;
          product_id: string;
          quantity: number;
          return_id: string;
        };
        Insert: {
          business_id: string;
          id?: string;
          origin_transaction_id?: string | null;
          price_usd: number;
          price_ves: number;
          product_code?: string | null;
          product_description?: string | null;
          product_id: string;
          quantity: number;
          return_id: string;
        };
        Update: {
          business_id?: string;
          id?: string;
          origin_transaction_id?: string | null;
          price_usd?: number;
          price_ves?: number;
          product_code?: string | null;
          product_description?: string | null;
          product_id?: string;
          quantity?: number;
          return_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "return_items_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_items_business_origin_transaction_product_fkey";
            columns: ["business_id", "origin_transaction_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["business_id", "id", "product_id"];
          },
          {
            foreignKeyName: "return_items_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "return_items_business_return_fkey";
            columns: ["business_id", "return_id"];
            isOneToOne: false;
            referencedRelation: "returns";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      returns: {
        Row: {
          business_id: string;
          created_at: string | null;
          credit_usd: number;
          credit_ves: number;
          date: string;
          difference_usd: number;
          difference_ves: number;
          exchange_rate: number;
          id: string;
          notes: string | null;
          origin_cashea_order_id: string | null;
          origin_sale_id: string | null;
          replacement_sale_id: string | null;
          time: string;
          type: Database["public"]["Enums"]["return_types"];
          user_id: string;
        };
        Insert: {
          business_id: string;
          created_at?: string | null;
          credit_usd: number;
          credit_ves: number;
          date?: string;
          difference_usd?: number;
          difference_ves?: number;
          exchange_rate: number;
          id?: string;
          notes?: string | null;
          origin_cashea_order_id?: string | null;
          origin_sale_id?: string | null;
          replacement_sale_id?: string | null;
          time?: string;
          type: Database["public"]["Enums"]["return_types"];
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string | null;
          credit_usd?: number;
          credit_ves?: number;
          date?: string;
          difference_usd?: number;
          difference_ves?: number;
          exchange_rate?: number;
          id?: string;
          notes?: string | null;
          origin_cashea_order_id?: string | null;
          origin_sale_id?: string | null;
          replacement_sale_id?: string | null;
          time?: string;
          type?: Database["public"]["Enums"]["return_types"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "returns_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "returns_business_origin_cashea_order_fkey";
            columns: ["business_id", "origin_cashea_order_id"];
            isOneToOne: false;
            referencedRelation: "cashea_orders";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "returns_business_origin_sale_fkey";
            columns: ["business_id", "origin_sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "returns_business_replacement_sale_fkey";
            columns: ["business_id", "replacement_sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "returns_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      sales: {
        Row: {
          business_id: string;
          created_at: string;
          date: string;
          exchange_rate: number | null;
          id: string;
          surcharge_usd: number;
          surcharge_ves: number;
          time: string;
          user_id: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          date?: string;
          exchange_rate?: number | null;
          id?: string;
          surcharge_usd?: number;
          surcharge_ves?: number;
          time?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          date?: string;
          exchange_rate?: number | null;
          id?: string;
          surcharge_usd?: number;
          surcharge_ves?: number;
          time?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      transactions: {
        Row: {
          business_id: string;
          created_at: string | null;
          date: string;
          exchange_rate: number;
          id: string;
          line_number: number | null;
          price_usd: number;
          price_ves: number;
          product_code: string | null;
          product_description: string | null;
          product_id: string;
          quantity: number;
          return_id: string | null;
          sale_id: string | null;
          time: string;
          total_usd: number | null;
          total_ves: number;
          user_id: string;
        };
        Insert: {
          business_id: string;
          created_at?: string | null;
          date?: string;
          exchange_rate: number;
          id?: string;
          line_number?: number | null;
          price_usd: number;
          price_ves: number;
          product_code?: string | null;
          product_description?: string | null;
          product_id: string;
          quantity: number;
          return_id?: string | null;
          sale_id?: string | null;
          time?: string;
          total_usd?: number | null;
          total_ves: number;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string | null;
          date?: string;
          exchange_rate?: number;
          id?: string;
          line_number?: number | null;
          price_usd?: number;
          price_ves?: number;
          product_code?: string | null;
          product_description?: string | null;
          product_id?: string;
          quantity?: number;
          return_id?: string | null;
          sale_id?: string | null;
          time?: string;
          total_usd?: number | null;
          total_ves?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "transactions_business_return_fkey";
            columns: ["business_id", "return_id"];
            isOneToOne: false;
            referencedRelation: "returns";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "transactions_business_sale_fkey";
            columns: ["business_id", "sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "transactions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_business_access: {
        Row: {
          business_id: string;
          created_at: string;
          user_id: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          user_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_business_access_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_business_access_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      users: {
        Row: {
          created_at: string | null;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string | null;
        };
        Insert: {
          created_at?: string | null;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active?: boolean;
          role?: Database["public"]["Enums"]["roles"];
          updated_at?: string | null;
        };
        Update: {
          created_at?: string | null;
          default_business_id?: string;
          email?: string;
          fullname?: string;
          id?: string;
          is_active?: boolean;
          role?: Database["public"]["Enums"]["roles"];
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "users_default_business_id_fkey";
            columns: ["default_business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      adjust_cashea_order: {
        Args: {
          p_business_id: string;
          p_coupon_usd?: number;
          p_financed_usd: number;
          p_initial_coupon_usd?: number;
          p_invoice_number: string;
          p_note: string;
          p_order_id: string;
          p_order_number: string;
          p_paid_today_usd: number;
          p_total_usd: number;
        };
        Returns: undefined;
      };
      adjust_product_stock: {
        Args: {
          p_business_id: string;
          p_expected_stock: number;
          p_new_stock: number;
          p_product_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      admin_set_user_business_access: {
        Args: {
          p_business_ids: string[];
          p_default_business_id: string;
          p_user_id: string;
        };
        Returns: {
          created_at: string | null;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "users";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      admin_update_user: {
        Args: {
          p_business_ids: string[];
          p_default_business_id: string;
          p_fullname: string;
          p_is_active: boolean;
          p_role: Database["public"]["Enums"]["roles"];
          p_user_id: string;
        };
        Returns: {
          created_at: string | null;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "users";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      attach_cashea_order: {
        Args: { p_business_id: string; p_cashea: Json; p_sale_id: string };
        Returns: string;
      };
      create_cashea_sale: {
        Args: {
          p_business_id: string;
          p_cashea: Json;
          p_exchange_rate: number;
          p_items: Json;
        };
        Returns: string;
      };
      create_sale: {
        Args: { p_business_id: string; p_exchange_rate: number; p_items: Json };
        Returns: string;
      };
      edit_product: {
        Args: {
          p_business_id: string;
          p_code?: string;
          p_description?: string;
          p_price_usd?: number;
          p_product_id: string;
          p_stock?: number;
        };
        Returns: Json;
      };
      generate_daily_cash_close: {
        Args: { p_business_id: string };
        Returns: {
          business_id: string;
          cashea_receivable_usd: number | null;
          cashea_receivable_ves: number | null;
          cashea_voided_return_usd: number | null;
          cashea_voided_return_ves: number | null;
          closed_at: string | null;
          closed_by: string;
          date: string;
          exchange_rate: number;
          id: string;
          total_billed_operations: number | null;
          total_returns: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_transactions: number;
          total_units_sold: number;
          total_usd: number;
          total_ves: number;
        };
        SetofOptions: {
          from: "*";
          to: "cash_closes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      get_cash_close_summary: {
        Args: { p_business_id: string; p_date?: string };
        Returns: {
          billed_operations: number;
          cashea_receivable_usd: number;
          cashea_receivable_ves: number;
          cashea_voided_return_usd: number;
          cashea_voided_return_ves: number;
          net_usd: number;
          net_ves: number;
          total_returns: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_transactions: number;
          total_units_sold: number;
          total_usd: number;
          total_ves: number;
        }[];
      };
      get_cashea_collection_status: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          collected_count: number;
          orders_count: number;
          sale_date: string;
        }[];
      };
      get_cashea_receivable_summary: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          advance_discount_usd: number;
          expected_net_usd: number;
          financed_usd: number;
          initial_coupon_usd: number;
          islr_usd: number;
          iva_usd: number;
          oldest_sale_date: string;
          orders_count: number;
          paid_today_usd: number;
          service_fee_usd: number;
          total_usd: number;
        }[];
      };
      get_dashboard_daily_metrics: {
        Args: { p_business_id: string };
        Returns: {
          billed_operations: number;
          dashboard_date: string;
          exchange_rate: number;
          exchange_rate_source: Database["public"]["Enums"]["exchange_modes"];
          exchange_rate_updated_at: string;
          low_stock_products: number;
          products_in_stock: number;
          returns_credit_usd: number;
          stock_units: number;
          total_billed_usd: number;
          total_produced_usd: number;
          units_sold: number;
        }[];
      };
      get_dashboard_sales_period: {
        Args: {
          p_business_id: string;
          p_end_date?: string;
          p_period?: string;
          p_start_date?: string;
        };
        Returns: {
          average_ticket_usd: number;
          bucket_end: string;
          bucket_index: number;
          bucket_label: string;
          bucket_start: string;
          bucket_total_usd: number;
          comparison_bucket_end: string;
          comparison_bucket_start: string;
          comparison_bucket_total_usd: number;
          comparison_end: string;
          comparison_start: string;
          current_end: string;
          current_operations: number;
          current_start: string;
          current_total_usd: number;
          is_available: boolean;
          period: string;
          previous_average_ticket_usd: number;
          previous_operations: number;
          previous_total_usd: number;
        }[];
      };
      get_dashboard_top_products: {
        Args: {
          p_business_id: string;
          p_end_date?: string;
          p_period?: string;
          p_rank_by?: string;
          p_start_date?: string;
        };
        Returns: {
          code: string;
          description: string;
          gross_usd: number;
          participation_percentage: number;
          product_id: string;
          rank: number;
          units: number;
        }[];
      };
      get_product_history: {
        Args: {
          p_business_id: string;
          p_end_date?: string;
          p_product_id: string;
          p_show_all?: boolean;
          p_start_date?: string;
        };
        Returns: {
          adjustment_reason: string;
          business_id: string;
          cashea_order_id: string;
          cashea_order_number: string;
          cashea_order_status: Database["public"]["Enums"]["cashea_order_status"];
          cashea_order_void_reason: Database["public"]["Enums"]["cashea_void_reason"];
          created_at: string;
          date: string;
          description_before: string;
          id: string;
          is_replacement_exit: boolean;
          price_usd: number;
          price_usd_before: number;
          product_id: string;
          quantity: number;
          return_id: string;
          sale_id: string;
          stock_before: number;
          time: string;
          type: Database["public"]["Enums"]["movement_types"];
          user_fullname: string;
          user_id: string;
        }[];
      };
      get_product_stagnation: {
        Args: { p_business_id: string; p_product_id: string };
        Returns: {
          stagnant_days: number;
          stagnant_since: string;
        }[];
      };
      get_product_stock_alerts: {
        Args: {
          p_alert_type?: string;
          p_business_id: string;
          p_created_date?: string;
          p_limit?: number;
        };
        Returns: {
          active: boolean;
          alert_rank: number;
          alert_type: string;
          business_id: string;
          code: string;
          created_at: string;
          description: string;
          price_usd: number;
          product_id: string;
          stagnant_days: number;
          stagnant_since: string;
          stock: number;
          updated_at: string;
        }[];
      };
      get_sales_summary: {
        Args: { p_business_id: string; p_from?: string; p_to?: string };
        Returns: {
          cashea_receivable_usd: number;
          cashea_receivable_ves: number;
          cashea_voided_return_usd: number;
          cashea_voided_return_ves: number;
          net_usd: number;
          net_ves: number;
          sales_count: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_usd: number;
          total_ves: number;
        }[];
      };
      get_unclosed_cash_close_days: {
        Args: { p_business_id: string };
        Returns: {
          billed_operations: number;
          cashea_receivable_usd: number;
          cashea_receivable_ves: number;
          cashea_voided_return_usd: number;
          cashea_voided_return_ves: number;
          date: string;
          net_usd: number;
          net_ves: number;
          total_returns: number;
          total_returns_usd: number;
          total_returns_ves: number;
          total_transactions: number;
          total_units_sold: number;
          total_usd: number;
          total_ves: number;
        }[];
      };
      list_managed_users: {
        Args: never;
        Returns: {
          created_at: string | null;
          default_business_id: string;
          email: string;
          fullname: string;
          id: string;
          is_active: boolean;
          role: Database["public"]["Enums"]["roles"];
          updated_at: string | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "users";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      my_access: {
        Args: never;
        Returns: {
          business_ids: string[];
          permissions: Database["public"]["Enums"]["app_permission"][];
          profile: Database["public"]["Tables"]["users"]["Row"];
        }[];
      };
      process_cashea_return: {
        Args: {
          p_business_id: string;
          p_exchange_rate: number;
          p_mode: string;
          p_new_cashea?: Json;
          p_new_items?: Json;
          p_note: string;
          p_order_id: string;
          p_returned_items: Json;
          p_use_order_total_credit?: boolean;
        };
        Returns: Json;
      };
      process_return: {
        Args: {
          p_business_id: string;
          p_exchange_rate?: number;
          p_new_items?: Json;
          p_notes?: string;
          p_origin_sale_id?: string;
          p_pending_cashea_order_id?: string;
          p_returned_items: Json;
          p_type: string;
        };
        Returns: Json;
      };
      register_adjusted_cashea_deposits: {
        Args: {
          p_adjustments: Json;
          p_applied_rate?: number;
          p_deposit_date: string;
          p_entries: Json;
          p_note?: string;
          p_reference?: string;
          p_report_business_id: string;
          p_total_received_ves: number;
        };
        Returns: {
          business_id: string;
          deposit_id: string;
        }[];
      };
      register_cashea_deposit: {
        Args: {
          p_applied_rate?: number;
          p_business_id: string;
          p_deposit_date: string;
          p_order_ids: string[];
          p_received_ves: number;
          p_reference?: string;
        };
        Returns: string;
      };
      register_cashea_deposits_across_businesses: {
        Args: {
          p_applied_rate?: number;
          p_deposit_date: string;
          p_entries: Json;
          p_reference?: string;
          p_report_business_id?: string;
          p_total_received_ves: number;
        };
        Returns: {
          business_id: string;
          deposit_id: string;
        }[];
      };
      revert_cashea_deposit: {
        Args: { p_business_id: string; p_deposit_id: string; p_note: string };
        Returns: undefined;
      };
      set_product_active: {
        Args: { p_active: boolean; p_business_id: string; p_product_id: string };
        Returns: undefined;
      };
      update_cashea_settings: {
        Args: {
          p_advance_fee_pct: number;
          p_apply_to_pending?: boolean;
          p_business_id: string;
          p_islr_pct?: number;
          p_iva_pct?: number;
          p_service_fee_pct: number;
        };
        Returns: number;
      };
      void_cashea_order: {
        Args: {
          p_business_id: string;
          p_note: string;
          p_order_id: string;
          p_reason: Database["public"]["Enums"]["cashea_void_reason"];
        };
        Returns: undefined;
      };
    };
    Enums: {
      app_permission:
        | "operations.use"
        | "businesses.all"
        | "users.manage"
        | "products.manage"
        | "returns.refund"
        | "cashea.manage"
        | "cashea.configure"
        | "cashea.attach_past";
      cashea_order_status: "pending" | "collected" | "voided";
      cashea_void_reason: "customer_return" | "registration_error";
      exchange_modes: "manual" | "bcv";
      movement_types: "entry" | "exit" | "return" | "edit" | "activation" | "deactivation";
      return_types: "exchange" | "refund";
      roles: "admin" | "employee";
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  api: {
    Enums: {},
  },
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_permission: [
        "operations.use",
        "businesses.all",
        "users.manage",
        "products.manage",
        "returns.refund",
        "cashea.manage",
        "cashea.configure",
        "cashea.attach_past",
      ],
      cashea_order_status: ["pending", "collected", "voided"],
      cashea_void_reason: ["customer_return", "registration_error"],
      exchange_modes: ["manual", "bcv"],
      movement_types: ["entry", "exit", "return", "edit", "activation", "deactivation"],
      return_types: ["exchange", "refund"],
      roles: ["admin", "employee"],
    },
  },
} as const;
