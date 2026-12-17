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
      action_plans: {
        Row: {
          acao: string
          company_id: string | null
          created_at: string
          diagnostico_id: string | null
          id: string
          immersion_id: string | null
          observacoes: string | null
          perspectiva_origem_id: string | null
          prazo: string | null
          prioridade: Database["public"]["Enums"]["action_priority"]
          resolvido_em: string | null
          responsavel: string | null
          status: Database["public"]["Enums"]["action_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          company_id?: string | null
          created_at?: string
          diagnostico_id?: string | null
          id?: string
          immersion_id?: string | null
          observacoes?: string | null
          perspectiva_origem_id?: string | null
          prazo?: string | null
          prioridade?: Database["public"]["Enums"]["action_priority"]
          resolvido_em?: string | null
          responsavel?: string | null
          status?: Database["public"]["Enums"]["action_status"]
          updated_at?: string
        }
        Update: {
          acao?: string
          company_id?: string | null
          created_at?: string
          diagnostico_id?: string | null
          id?: string
          immersion_id?: string | null
          observacoes?: string | null
          perspectiva_origem_id?: string | null
          prazo?: string | null
          prioridade?: Database["public"]["Enums"]["action_priority"]
          resolvido_em?: string | null
          responsavel?: string | null
          status?: Database["public"]["Enums"]["action_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plans_diagnostico_id_fkey"
            columns: ["diagnostico_id"]
            isOneToOne: false
            referencedRelation: "ai_compilations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plans_immersion_id_fkey"
            columns: ["immersion_id"]
            isOneToOne: false
            referencedRelation: "immersions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_plans_perspectiva_origem_id_fkey"
            columns: ["perspectiva_origem_id"]
            isOneToOne: false
            referencedRelation: "perspectivas"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_mfa_audit: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: Database["public"]["Enums"]["admin_mfa_event"]
          id: string
          metadata: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: Database["public"]["Enums"]["admin_mfa_event"]
          id?: string
          metadata?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: Database["public"]["Enums"]["admin_mfa_event"]
          id?: string
          metadata?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: []
      }
      admin_mfa_policy: {
        Row: {
          created_at: string
          created_by: string | null
          enforcement_started_at: string | null
          grace_period_days: number
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          enforcement_started_at?: string | null
          grace_period_days?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enforcement_started_at?: string | null
          grace_period_days?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      agenda_event_invitees: {
        Row: {
          created_at: string
          event_id: string
          invitee_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          invitee_id: string
          owner_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          invitee_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_event_invitees_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "agenda_events"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_events: {
        Row: {
          company_id: string
          created_at: string
          details: string | null
          duration_minutes: number
          ends_at: string
          event_type: string
          id: string
          owner_id: string
          starts_at: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          details?: string | null
          duration_minutes?: number
          ends_at: string
          event_type?: string
          id?: string
          owner_id?: string
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          details?: string | null
          duration_minutes?: number
          ends_at?: string
          event_type?: string
          id?: string
          owner_id?: string
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_compilations: {
        Row: {
          company_id: string | null
          conteudo: NonNullable<Json>
          created_at: string
          created_by: string | null
          escopo_ref_id: string | null
          escopo_tipo: Database["public"]["Enums"]["perspectiva_escopo"]
          id: string
          immersion_id: string | null
          modelo: string | null
          perspectivas_incluidas: string[]
          tipo: Database["public"]["Enums"]["ai_compilation_type"]
          versao: number | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          conteudo: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          escopo_ref_id?: string | null
          escopo_tipo?: Database["public"]["Enums"]["perspectiva_escopo"]
          id?: string
          immersion_id?: string | null
          modelo?: string | null
          perspectivas_incluidas?: string[]
          tipo: Database["public"]["Enums"]["ai_compilation_type"]
          versao?: number | null
        }
        Update: {
          company_id?: string | null
          conteudo?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          escopo_ref_id?: string | null
          escopo_tipo?: Database["public"]["Enums"]["perspectiva_escopo"]
          id?: string
          immersion_id?: string | null
          modelo?: string | null
          perspectivas_incluidas?: string[]
          tipo?: Database["public"]["Enums"]["ai_compilation_type"]
          versao?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_compilations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_compilations_immersion_id_fkey"
            columns: ["immersion_id"]
            isOneToOne: false
            referencedRelation: "immersions"
            referencedColumns: ["id"]
          },
        ]
      }
      app_email_contact_group_members: {
        Row: {
          contact_id: string
          created_at: string | null
          group_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string | null
          group_id: string
          id?: string
        }
        Update: {
          contact_id?: string
          created_at?: string | null
          group_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_email_contact_group_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "app_email_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_email_contact_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "app_email_contact_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      app_email_contact_groups: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      app_email_contacts: {
        Row: {
          active: boolean | null
          created_at: string | null
          email: string
          id: string
          name: string
          notes: string | null
          phone: string | null
          tags: string[] | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          created_at?: string | null
          email: string
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          tags?: string[] | null
        }
        Update: {
          active?: boolean | null
          created_at?: string | null
          email?: string
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          tags?: string[] | null
        }
        Relationships: []
      }
      app_update_templates: {
        Row: {
          blocks: Json | null
          created_at: string | null
          farewell: string | null
          id: string
          intro: string | null
          name: string
          status: string | null
          subject: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          blocks?: Json | null
          created_at?: string | null
          farewell?: string | null
          id?: string
          intro?: string | null
          name: string
          status?: string | null
          subject?: string | null
          updated_at?: string | null
        }
        Update: {
          blocks?: Json | null
          created_at?: string | null
          farewell?: string | null
          id?: string
          intro?: string | null
          name?: string
          status?: string | null
          subject?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      attachments: {
        Row: {
          company_id: string | null
          created_at: string
          description: string | null
          entity_id: string
          entity_type: string
          file_name: string
          id: string
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          description?: string | null
          entity_id: string
          entity_type: string
          file_name: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string
          entity_type?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string | null
          id: string
          metadata: Json | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          user_id?: string | null
        }
        Relationships: []
      }
      backup_auditoria: {
        Row: {
          baixos: number
          created_at: string
          graves: number
          id: string
          medios: number
          relatorio: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          baixos?: number
          created_at?: string
          graves?: number
          id?: string
          medios?: number
          relatorio?: NonNullable<Json>
          status: string
        }
        Update: {
          baixos?: number
          created_at?: string
          graves?: number
          id?: string
          medios?: number
          relatorio?: NonNullable<Json>
          status?: string
        }
        Relationships: []
      }
      backup_config: {
        Row: {
          auto_backup: boolean
          created_at: string
          frequencia: string
          github_branch: string
          github_repo: string | null
          horario_execucao: string
          id: string
          limite_gb: number
          retencao_dias: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_backup?: boolean
          created_at?: string
          frequencia?: string
          github_branch?: string
          github_repo?: string | null
          horario_execucao?: string
          id?: string
          limite_gb?: number
          retencao_dias?: number
          updated_at?: string
        }
        Update: {
          auto_backup?: boolean
          created_at?: string
          frequencia?: string
          github_branch?: string
          github_repo?: string | null
          horario_execucao?: string
          id?: string
          limite_gb?: number
          retencao_dias?: number
          updated_at?: string
        }
        Relationships: []
      }
      backup_historico: {
        Row: {
          created_at: string
          detalhe: string | null
          id: string
          job_id: string | null
          operacao: string
          resultado: string
          usuario_label: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalhe?: string | null
          id?: string
          job_id?: string | null
          operacao: string
          resultado?: string
          usuario_label?: string | null
        }
        Update: {
          created_at?: string
          detalhe?: string | null
          id?: string
          job_id?: string | null
          operacao?: string
          resultado?: string
          usuario_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backup_historico_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "backup_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_jobs: {
        Row: {
          concluido_em: string | null
          created_at: string
          erro: string | null
          id: string
          iniciado_por: string | null
          origem: string
          status: string
          storage_path: string | null
          tamanho_bytes: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          concluido_em?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          iniciado_por?: string | null
          origem?: string
          status?: string
          storage_path?: string | null
          tamanho_bytes?: number | null
          tipo: string
        }
        Update: {
          concluido_em?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          iniciado_por?: string | null
          origem?: string
          status?: string
          storage_path?: string | null
          tamanho_bytes?: number | null
          tipo?: string
        }
        Relationships: []
      }
      bloco_notes: {
        Row: {
          author_id: string
          author_name: string | null
          bloco_key: string
          content: string
          created_at: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name?: string | null
          bloco_key: string
          content: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          author_name?: string | null
          bloco_key?: string
          content?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      brain_attachments: {
        Row: {
          conversation_id: string
          created_at: string
          expira_em: string
          id: string
          message_id: string | null
          mime: string
          nome: string
          owner_id: string
          tamanho: number | null
          texto_extraido: string | null
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          expira_em: string
          id?: string
          message_id?: string | null
          mime: string
          nome: string
          owner_id: string
          tamanho?: number | null
          texto_extraido?: string | null
        }
        Update: {
          conversation_id?: string
          created_at?: string
          expira_em?: string
          id?: string
          message_id?: string | null
          mime?: string
          nome?: string
          owner_id?: string
          tamanho?: number | null
          texto_extraido?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "brain_attachments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "brain_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brain_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "brain_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      brain_audit: {
        Row: {
          clientes: string[]
          conversation_id: string | null
          created_at: string
          detalhe: string | null
          escopo: string
          escopo_ref: string | null
          ferramentas: NonNullable<Json>
          id: string
          interface: string
          modelo: string | null
          status: string
          tokens_entrada: number | null
          tokens_saida: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clientes?: string[]
          conversation_id?: string | null
          created_at?: string
          detalhe?: string | null
          escopo: string
          escopo_ref?: string | null
          ferramentas?: NonNullable<Json>
          id?: string
          interface: string
          modelo?: string | null
          status: string
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id: string
        }
        Update: {
          clientes?: string[]
          conversation_id?: string | null
          created_at?: string
          detalhe?: string | null
          escopo?: string
          escopo_ref?: string | null
          ferramentas?: NonNullable<Json>
          id?: string
          interface?: string
          modelo?: string | null
          status?: string
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id?: string
        }
        Relationships: []
      }
      brain_conversations: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          interface: string
          titulo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          interface: string
          titulo?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          interface?: string
          titulo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      brain_knowledge: {
        Row: {
          aprovado_por: string | null
          autor_id: string | null
          busca: unknown
          camada: string
          cliente_nome: string | null
          cliente_norm: string | null
          company_id: string
          confidencialidade: string
          conteudo: string
          created_at: string
          data_referencia: string | null
          fonte: string | null
          id: string
          portfolio: string | null
          regiao: string | null
          representative_id: string | null
          status: string
          tipo: string
          titulo: string
          updated_at: string
          valido_ate: string | null
          versao: number
        }
        ComputedFields: never
        Insert: {
          aprovado_por?: string | null
          autor_id?: string | null
          busca?: never
          camada: string
          cliente_nome?: string | null
          cliente_norm?: string | null
          company_id: string
          confidencialidade: string
          conteudo: string
          created_at?: string
          data_referencia?: string | null
          fonte?: string | null
          id?: string
          portfolio?: string | null
          regiao?: string | null
          representative_id?: string | null
          status?: string
          tipo: string
          titulo: string
          updated_at?: string
          valido_ate?: string | null
          versao?: number
        }
        Update: {
          aprovado_por?: string | null
          autor_id?: string | null
          busca?: never
          camada?: string
          cliente_nome?: string | null
          cliente_norm?: string | null
          company_id?: string
          confidencialidade?: string
          conteudo?: string
          created_at?: string
          data_referencia?: string | null
          fonte?: string | null
          id?: string
          portfolio?: string | null
          regiao?: string | null
          representative_id?: string | null
          status?: string
          tipo?: string
          titulo?: string
          updated_at?: string
          valido_ate?: string | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "brain_knowledge_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brain_knowledge_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      brain_knowledge_versions: {
        Row: {
          created_at: string
          dados: NonNullable<Json>
          id: string
          knowledge_id: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dados: NonNullable<Json>
          id?: string
          knowledge_id: string
          versao: number
        }
        Update: {
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          knowledge_id?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "brain_knowledge_versions_knowledge_id_fkey"
            columns: ["knowledge_id"]
            isOneToOne: false
            referencedRelation: "brain_knowledge"
            referencedColumns: ["id"]
          },
        ]
      }
      brain_messages: {
        Row: {
          attachments: NonNullable<Json>
          clientes_ref: string[]
          content: string
          conversation_id: string
          created_at: string
          id: string
          modelo: string | null
          role: string
          sources: NonNullable<Json>
          tokens_entrada: number | null
          tokens_saida: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          clientes_ref?: string[]
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          modelo?: string | null
          role: string
          sources?: NonNullable<Json>
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          clientes_ref?: string[]
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          modelo?: string | null
          role?: string
          sources?: NonNullable<Json>
          tokens_entrada?: number | null
          tokens_saida?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brain_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "brain_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      brain_role_capabilities: {
        Row: {
          capability: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          capability: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          capability?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      brain_settings: {
        Row: {
          chave: string
          updated_at: string
          updated_by: string | null
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          updated_at?: string
          updated_by?: string | null
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          updated_at?: string
          updated_by?: string | null
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      capitulos: {
        Row: {
          campos_matriz: NonNullable<Json>
          codigo: string
          created_at: string
          hipotese: string | null
          id: string
          lente_default: Database["public"]["Enums"]["perspectiva_lente"] | null
          ordem: number
          orientacao: string | null
          pergunta_abertura: string | null
          pontos_escuta: string[] | null
          roteiro_id: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campos_matriz?: NonNullable<Json>
          codigo: string
          created_at?: string
          hipotese?: string | null
          id?: string
          lente_default?:
            | Database["public"]["Enums"]["perspectiva_lente"]
            | null
          ordem: number
          orientacao?: string | null
          pergunta_abertura?: string | null
          pontos_escuta?: string[] | null
          roteiro_id: string
          titulo: string
          updated_at?: string
        }
        Update: {
          campos_matriz?: NonNullable<Json>
          codigo?: string
          created_at?: string
          hipotese?: string | null
          id?: string
          lente_default?:
            | Database["public"]["Enums"]["perspectiva_lente"]
            | null
          ordem?: number
          orientacao?: string | null
          pergunta_abertura?: string | null
          pontos_escuta?: string[] | null
          roteiro_id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "capitulos_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiros"
            referencedColumns: ["id"]
          },
        ]
      }
      client_bi_uploads: {
        Row: {
          company_id: string
          created_at: string
          data: NonNullable<Json>
          filename: string | null
          id: string
          kind: string
          periodo_label: string | null
          razao_social: string
          representative_id: string
          substituida_em: string | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          data: NonNullable<Json>
          filename?: string | null
          id?: string
          kind: string
          periodo_label?: string | null
          razao_social: string
          representative_id: string
          substituida_em?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          data?: NonNullable<Json>
          filename?: string | null
          id?: string
          kind?: string
          periodo_label?: string | null
          razao_social?: string
          representative_id?: string
          substituida_em?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_bi_uploads_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          agente_id: string | null
          assistente: string | null
          bai_entrega: string | null
          bairro: string | null
          categoria: Database["public"]["Enums"]["client_category"] | null
          categoria_erp: string | null
          cep: string | null
          cep_entrega: string | null
          cidade: string | null
          cnpj: string | null
          cod_representante: string | null
          cod_tabela_nl: string | null
          cod_tabela_sd: string | null
          cod_tabela_st: string | null
          cod_transportadora: string | null
          codigo_alternativo: string | null
          codigo_erp: string | null
          company_id: string | null
          complemento: string | null
          cond_pagamento: string | null
          conso_codigo: string | null
          conso_nome: string | null
          cpf: string | null
          created_at: string
          created_by: string | null
          data_cadastro_erp: string | null
          desc_tabela_nl: string | null
          desc_tabela_sd: string | null
          desc_tabela_st: string | null
          desc_transportadora: string | null
          documento: string | null
          email: string | null
          end_entrega: string | null
          endereco: string | null
          estado: string | null
          fisica_juridica: string | null
          grupo: Database["public"]["Enums"]["client_group"] | null
          grupo_erp: string | null
          grupo_nome: string | null
          id: string
          info_comerciais: string | null
          inscricao_estadual: string | null
          inscricao_municipal: string | null
          mun_entrega: string | null
          municipio: string | null
          nome_comprador: string | null
          nome_fantasia: string
          nome_representante_erp: string | null
          num_entrega: string | null
          numero_endereco: string | null
          obs_cliente: string | null
          observacoes: string | null
          outro_email: string | null
          pais: string | null
          pertence_grupo: boolean
          razao_social: string | null
          regiao: string | null
          representative_id: string | null
          rota: string | null
          rua_entrega: string | null
          sigla_endereco: string | null
          status: Database["public"]["Enums"]["client_status"]
          status_erp: string | null
          suframa: string | null
          telefone: string | null
          tipo_end_entrega: string | null
          tipo_frete: string | null
          uf_entrega: string | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          assistente?: string | null
          bai_entrega?: string | null
          bairro?: string | null
          categoria?: Database["public"]["Enums"]["client_category"] | null
          categoria_erp?: string | null
          cep?: string | null
          cep_entrega?: string | null
          cidade?: string | null
          cnpj?: string | null
          cod_representante?: string | null
          cod_tabela_nl?: string | null
          cod_tabela_sd?: string | null
          cod_tabela_st?: string | null
          cod_transportadora?: string | null
          codigo_alternativo?: string | null
          codigo_erp?: string | null
          company_id?: string | null
          complemento?: string | null
          cond_pagamento?: string | null
          conso_codigo?: string | null
          conso_nome?: string | null
          cpf?: string | null
          created_at?: string
          created_by?: string | null
          data_cadastro_erp?: string | null
          desc_tabela_nl?: string | null
          desc_tabela_sd?: string | null
          desc_tabela_st?: string | null
          desc_transportadora?: string | null
          documento?: string | null
          email?: string | null
          end_entrega?: string | null
          endereco?: string | null
          estado?: string | null
          fisica_juridica?: string | null
          grupo?: Database["public"]["Enums"]["client_group"] | null
          grupo_erp?: string | null
          grupo_nome?: string | null
          id?: string
          info_comerciais?: string | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          mun_entrega?: string | null
          municipio?: string | null
          nome_comprador?: string | null
          nome_fantasia: string
          nome_representante_erp?: string | null
          num_entrega?: string | null
          numero_endereco?: string | null
          obs_cliente?: string | null
          observacoes?: string | null
          outro_email?: string | null
          pais?: string | null
          pertence_grupo?: boolean
          razao_social?: string | null
          regiao?: string | null
          representative_id?: string | null
          rota?: string | null
          rua_entrega?: string | null
          sigla_endereco?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          status_erp?: string | null
          suframa?: string | null
          telefone?: string | null
          tipo_end_entrega?: string | null
          tipo_frete?: string | null
          uf_entrega?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          agente_id?: string | null
          assistente?: string | null
          bai_entrega?: string | null
          bairro?: string | null
          categoria?: Database["public"]["Enums"]["client_category"] | null
          categoria_erp?: string | null
          cep?: string | null
          cep_entrega?: string | null
          cidade?: string | null
          cnpj?: string | null
          cod_representante?: string | null
          cod_tabela_nl?: string | null
          cod_tabela_sd?: string | null
          cod_tabela_st?: string | null
          cod_transportadora?: string | null
          codigo_alternativo?: string | null
          codigo_erp?: string | null
          company_id?: string | null
          complemento?: string | null
          cond_pagamento?: string | null
          conso_codigo?: string | null
          conso_nome?: string | null
          cpf?: string | null
          created_at?: string
          created_by?: string | null
          data_cadastro_erp?: string | null
          desc_tabela_nl?: string | null
          desc_tabela_sd?: string | null
          desc_tabela_st?: string | null
          desc_transportadora?: string | null
          documento?: string | null
          email?: string | null
          end_entrega?: string | null
          endereco?: string | null
          estado?: string | null
          fisica_juridica?: string | null
          grupo?: Database["public"]["Enums"]["client_group"] | null
          grupo_erp?: string | null
          grupo_nome?: string | null
          id?: string
          info_comerciais?: string | null
          inscricao_estadual?: string | null
          inscricao_municipal?: string | null
          mun_entrega?: string | null
          municipio?: string | null
          nome_comprador?: string | null
          nome_fantasia?: string
          nome_representante_erp?: string | null
          num_entrega?: string | null
          numero_endereco?: string | null
          obs_cliente?: string | null
          observacoes?: string | null
          outro_email?: string | null
          pais?: string | null
          pertence_grupo?: boolean
          razao_social?: string | null
          regiao?: string | null
          representative_id?: string | null
          rota?: string | null
          rua_entrega?: string | null
          sigla_endereco?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          status_erp?: string | null
          suframa?: string | null
          telefone?: string | null
          tipo_end_entrega?: string | null
          tipo_frete?: string | null
          uf_entrega?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          bairro: string | null
          cep: string | null
          cidade: string | null
          cnpj: string | null
          created_at: string
          created_by: string | null
          estado: string | null
          id: string
          logradouro: string | null
          nome: string
          numero: string | null
          pais: string | null
          razao_social: string | null
          slug: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string | null
          id?: string
          logradouro?: string | null
          nome: string
          numero?: string | null
          pais?: string | null
          razao_social?: string | null
          slug?: string | null
          updated_at?: string
        }
        Update: {
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string | null
          id?: string
          logradouro?: string | null
          nome?: string
          numero?: string | null
          pais?: string | null
          razao_social?: string | null
          slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      competitor_products: {
        Row: {
          arquivo_origem: string | null
          categoria: string | null
          codigo: string | null
          company_id: string | null
          competitor_id: string
          created_at: string
          data_tabela: string | null
          familia: string | null
          familia_id: string | null
          id: string
          nome: string
          preco_informado: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arquivo_origem?: string | null
          categoria?: string | null
          codigo?: string | null
          company_id?: string | null
          competitor_id: string
          created_at?: string
          data_tabela?: string | null
          familia?: string | null
          familia_id?: string | null
          id?: string
          nome: string
          preco_informado?: number | null
          updated_at?: string
        }
        Update: {
          arquivo_origem?: string | null
          categoria?: string | null
          codigo?: string | null
          company_id?: string | null
          competitor_id?: string
          created_at?: string
          data_tabela?: string | null
          familia?: string | null
          familia_id?: string | null
          id?: string
          nome?: string
          preco_informado?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_products_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "price_competitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_products_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias_produto"
            referencedColumns: ["id"]
          },
        ]
      }
      data_classifications: {
        Row: {
          base_legal: string | null
          created_at: string
          criado_por: string | null
          criptografia: string | null
          descricao: string | null
          dominio: string
          id: string
          observacoes: string | null
          responsavel: string | null
          retencao_dias: number | null
          sensibilidade: string
          tabelas: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_legal?: string | null
          created_at?: string
          criado_por?: string | null
          criptografia?: string | null
          descricao?: string | null
          dominio: string
          id?: string
          observacoes?: string | null
          responsavel?: string | null
          retencao_dias?: number | null
          sensibilidade?: string
          tabelas?: string[]
          updated_at?: string
        }
        Update: {
          base_legal?: string | null
          created_at?: string
          criado_por?: string | null
          criptografia?: string | null
          descricao?: string | null
          dominio?: string
          id?: string
          observacoes?: string | null
          responsavel?: string | null
          retencao_dias?: number | null
          sensibilidade?: string
          tabelas?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      data_purge_requests: {
        Row: {
          created_at: string
          error_message: string | null
          executed_at: string
          id: string
          justificativa: string
          metadata: NonNullable<Json>
          request_type: string
          requested_by: string
          requester_email: string
          status: string
          target_email: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          executed_at?: string
          id?: string
          justificativa: string
          metadata?: NonNullable<Json>
          request_type: string
          requested_by: string
          requester_email: string
          status?: string
          target_email: string
          target_user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          executed_at?: string
          id?: string
          justificativa?: string
          metadata?: NonNullable<Json>
          request_type?: string
          requested_by?: string
          requester_email?: string
          status?: string
          target_email?: string
          target_user_id?: string
        }
        Relationships: []
      }
      director_rep_notes: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          general_perception: string | null
          last_immersion: string | null
          notes: string | null
          perceived_opportunities: string | null
          representative_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          general_perception?: string | null
          last_immersion?: string | null
          notes?: string | null
          perceived_opportunities?: string | null
          representative_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          general_perception?: string | null
          last_immersion?: string | null
          notes?: string | null
          perceived_opportunities?: string | null
          representative_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "director_rep_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "director_rep_notes_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: true
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      entity_permissions: {
        Row: {
          allowed: boolean
          area: string
          company_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          area: string
          company_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          area?: string
          company_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "entity_permissions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      event_orders: {
        Row: {
          confirmation_email_sent_at: string | null
          created_at: string
          id: string
          mp_payment_id: string | null
          mp_preference_id: string | null
          pacote: string
          pacote_titulo: string
          paid_at: string | null
          participante_email: string
          participante_nome: string
          participante_telefone: string | null
          payment_method: string | null
          raw: Json | null
          status: string
          updated_at: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          confirmation_email_sent_at?: string | null
          created_at?: string
          id?: string
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pacote: string
          pacote_titulo: string
          paid_at?: string | null
          participante_email: string
          participante_nome: string
          participante_telefone?: string | null
          payment_method?: string | null
          raw?: Json | null
          status?: string
          updated_at?: string
          valor: number
        }
        Update: {
          confirmation_email_sent_at?: string | null
          created_at?: string
          id?: string
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pacote?: string
          pacote_titulo?: string
          paid_at?: string | null
          participante_email?: string
          participante_nome?: string
          participante_telefone?: string | null
          payment_method?: string | null
          raw?: Json | null
          status?: string
          updated_at?: string
          valor?: number
        }
        Relationships: []
      }
      event_orders_test: {
        Row: {
          confirmation_email_sent_at: string | null
          created_at: string
          id: string
          mp_payment_id: string | null
          mp_preference_id: string | null
          pacote: string
          pacote_titulo: string
          paid_at: string | null
          participante_email: string
          participante_nome: string
          participante_telefone: string | null
          payment_method: string | null
          raw: Json | null
          status: string
          updated_at: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          confirmation_email_sent_at?: string | null
          created_at?: string
          id?: string
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pacote: string
          pacote_titulo: string
          paid_at?: string | null
          participante_email: string
          participante_nome: string
          participante_telefone?: string | null
          payment_method?: string | null
          raw?: Json | null
          status?: string
          updated_at?: string
          valor: number
        }
        Update: {
          confirmation_email_sent_at?: string | null
          created_at?: string
          id?: string
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pacote?: string
          pacote_titulo?: string
          paid_at?: string | null
          participante_email?: string
          participante_nome?: string
          participante_telefone?: string | null
          payment_method?: string | null
          raw?: Json | null
          status?: string
          updated_at?: string
          valor?: number
        }
        Relationships: []
      }
      executive_report_actions: {
        Row: {
          area: string
          company_id: string | null
          created_at: string
          description: string | null
          due_date: string | null
          executive_report_id: string
          external_id: string
          history: NonNullable<Json>
          id: string
          note: string | null
          ordem: number
          owner: string | null
          priority: string
          reject_reason: string | null
          source_decision_id: string | null
          source_opportunity_ids: NonNullable<Json>
          status: string
          title: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          area?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          executive_report_id: string
          external_id: string
          history?: NonNullable<Json>
          id?: string
          note?: string | null
          ordem?: number
          owner?: string | null
          priority?: string
          reject_reason?: string | null
          source_decision_id?: string | null
          source_opportunity_ids?: NonNullable<Json>
          status?: string
          title: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          area?: string
          company_id?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          executive_report_id?: string
          external_id?: string
          history?: NonNullable<Json>
          id?: string
          note?: string | null
          ordem?: number
          owner?: string | null
          priority?: string
          reject_reason?: string | null
          source_decision_id?: string | null
          source_opportunity_ids?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "executive_report_actions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executive_report_actions_executive_report_id_fkey"
            columns: ["executive_report_id"]
            isOneToOne: false
            referencedRelation: "executive_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      executive_report_email_logs: {
        Row: {
          attach_pdf: boolean
          company_id: string | null
          error: string | null
          executive_report_id: string
          executive_report_version_id: string | null
          id: string
          recipients: NonNullable<Json>
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          status: string
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          attach_pdf?: boolean
          company_id?: string | null
          error?: string | null
          executive_report_id: string
          executive_report_version_id?: string | null
          id?: string
          recipients?: NonNullable<Json>
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          status?: string
          subject?: string | null
        }
        Update: {
          attach_pdf?: boolean
          company_id?: string | null
          error?: string | null
          executive_report_id?: string
          executive_report_version_id?: string | null
          id?: string
          recipients?: NonNullable<Json>
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          status?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "executive_report_email_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executive_report_email_logs_executive_report_id_fkey"
            columns: ["executive_report_id"]
            isOneToOne: false
            referencedRelation: "executive_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executive_report_email_logs_executive_report_version_id_fkey"
            columns: ["executive_report_version_id"]
            isOneToOne: false
            referencedRelation: "executive_report_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      executive_report_versions: {
        Row: {
          closed_at: string
          closed_by: string | null
          closed_by_name: string | null
          company_id: string | null
          executive_report_id: string
          id: string
          snapshot: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by?: string | null
          closed_by_name?: string | null
          company_id?: string | null
          executive_report_id: string
          id?: string
          snapshot: NonNullable<Json>
          version: number
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          closed_by_name?: string | null
          company_id?: string | null
          executive_report_id?: string
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "executive_report_versions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executive_report_versions_executive_report_id_fkey"
            columns: ["executive_report_id"]
            isOneToOne: false
            referencedRelation: "executive_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      executive_reports: {
        Row: {
          brands_observed: NonNullable<Json>
          client: NonNullable<Json>
          company_id: string | null
          created_at: string
          created_by: string | null
          current_version: number
          decision_blocks: NonNullable<Json>
          do_not_prioritize: NonNullable<Json>
          email: NonNullable<Json>
          evidence_recommendations: NonNullable<Json>
          executive_reading: string | null
          executive_summary: string | null
          executive_topics: NonNullable<Json>
          id: string
          immersion_report_id: string
          layout_version: string | null
          report_title: string | null
          source_filename: string | null
          source_schema: string | null
          status: string
          updated_at: string
          validation: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          brands_observed?: NonNullable<Json>
          client?: NonNullable<Json>
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          decision_blocks?: NonNullable<Json>
          do_not_prioritize?: NonNullable<Json>
          email?: NonNullable<Json>
          evidence_recommendations?: NonNullable<Json>
          executive_reading?: string | null
          executive_summary?: string | null
          executive_topics?: NonNullable<Json>
          id?: string
          immersion_report_id: string
          layout_version?: string | null
          report_title?: string | null
          source_filename?: string | null
          source_schema?: string | null
          status?: string
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Update: {
          brands_observed?: NonNullable<Json>
          client?: NonNullable<Json>
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          decision_blocks?: NonNullable<Json>
          do_not_prioritize?: NonNullable<Json>
          email?: NonNullable<Json>
          evidence_recommendations?: NonNullable<Json>
          executive_reading?: string | null
          executive_summary?: string | null
          executive_topics?: NonNullable<Json>
          id?: string
          immersion_report_id?: string
          layout_version?: string | null
          report_title?: string | null
          source_filename?: string | null
          source_schema?: string | null
          status?: string
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "executive_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executive_reports_immersion_report_id_fkey"
            columns: ["immersion_report_id"]
            isOneToOne: true
            referencedRelation: "field_immersion_v2_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      familias_produto: {
        Row: {
          ativo: boolean
          company_id: string
          created_at: string
          id: string
          nivel: Database["public"]["Enums"]["familia_nivel"]
          nome: string
          parent_id: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          company_id: string
          created_at?: string
          id?: string
          nivel: Database["public"]["Enums"]["familia_nivel"]
          nome: string
          parent_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          id?: string
          nivel?: Database["public"]["Enums"]["familia_nivel"]
          nome?: string
          parent_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "familias_produto_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "familias_produto_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "familias_produto"
            referencedColumns: ["id"]
          },
        ]
      }
      field_immersion_v2_reports: {
        Row: {
          client_name: string
          company_id: string | null
          content_markdown: string
          created_at: string
          created_by: string | null
          id: string
          schema_version: string
          source_filename: string
          structured_data: NonNullable<Json>
          visit_date: string
        }
        ComputedFields: never
        Insert: {
          client_name: string
          company_id?: string | null
          content_markdown: string
          created_at?: string
          created_by?: string | null
          id?: string
          schema_version?: string
          source_filename: string
          structured_data: NonNullable<Json>
          visit_date: string
        }
        Update: {
          client_name?: string
          company_id?: string | null
          content_markdown?: string
          created_at?: string
          created_by?: string | null
          id?: string
          schema_version?: string
          source_filename?: string
          structured_data?: NonNullable<Json>
          visit_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_immersion_v2_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      field_visit_inputs: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          immersion_id: string
          observacoes_comerciais: string | null
          observacoes_concorrentes: string | null
          observacoes_exposicao: string | null
          observacoes_loja: string | null
          oportunidades: string | null
          scope: string
          texto: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          immersion_id: string
          observacoes_comerciais?: string | null
          observacoes_concorrentes?: string | null
          observacoes_exposicao?: string | null
          observacoes_loja?: string | null
          oportunidades?: string | null
          scope?: string
          texto?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          immersion_id?: string
          observacoes_comerciais?: string | null
          observacoes_concorrentes?: string | null
          observacoes_exposicao?: string | null
          observacoes_loja?: string | null
          oportunidades?: string | null
          scope?: string
          texto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "field_visit_inputs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_visit_inputs_immersion_id_fkey"
            columns: ["immersion_id"]
            isOneToOne: false
            referencedRelation: "immersions"
            referencedColumns: ["id"]
          },
        ]
      }
      file_security_events: {
        Row: {
          bucket: string
          created_at: string
          evento: string
          id: string
          metadata: Json | null
          mimetype: string | null
          nivel_risco: string | null
          path: string
          tamanho_bytes: number | null
          usuario_email: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          evento: string
          id?: string
          metadata?: Json | null
          mimetype?: string | null
          nivel_risco?: string | null
          path: string
          tamanho_bytes?: number | null
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Update: {
          bucket?: string
          created_at?: string
          evento?: string
          id?: string
          metadata?: Json | null
          mimetype?: string | null
          nivel_risco?: string | null
          path?: string
          tamanho_bytes?: number | null
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Relationships: []
      }
      first_access_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          token: string
          updated_at: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          token: string
          updated_at?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          token?: string
          updated_at?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      form_responses: {
        Row: {
          answers: NonNullable<Json>
          company_id: string
          form_id: string
          id: string
          ip: string | null
          submitted_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          company_id: string
          form_id: string
          id?: string
          ip?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Update: {
          answers?: NonNullable<Json>
          company_id?: string
          form_id?: string
          id?: string
          ip?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "form_responses_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          prompt: string | null
          schema: NonNullable<Json>
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          prompt?: string | null
          schema?: NonNullable<Json>
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          prompt?: string | null
          schema?: NonNullable<Json>
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      general_report_files: {
        Row: {
          created_at: string
          error_message: string | null
          extracted: Json | null
          file_name: string
          id: string
          kind: string
          mime_type: string | null
          report_id: string
          size_bytes: number | null
          status: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          extracted?: Json | null
          file_name: string
          id?: string
          kind?: string
          mime_type?: string | null
          report_id: string
          size_bytes?: number | null
          status?: string
          storage_path: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          extracted?: Json | null
          file_name?: string
          id?: string
          kind?: string
          mime_type?: string | null
          report_id?: string
          size_bytes?: number | null
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "general_report_files_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "general_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      general_reports: {
        Row: {
          created_at: string
          created_by: string
          error_message: string | null
          generated_at: string | null
          id: string
          import_data: Json | null
          import_pdf_name: string | null
          import_pdf_path: string | null
          import_pdf_sha256: string | null
          report: Json | null
          report_date: string
          representative_id: string | null
          share_token: string | null
          shared_at: string | null
          source: string
          status: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          error_message?: string | null
          generated_at?: string | null
          id?: string
          import_data?: Json | null
          import_pdf_name?: string | null
          import_pdf_path?: string | null
          import_pdf_sha256?: string | null
          report?: Json | null
          report_date: string
          representative_id?: string | null
          share_token?: string | null
          shared_at?: string | null
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          error_message?: string | null
          generated_at?: string | null
          id?: string
          import_data?: Json | null
          import_pdf_name?: string | null
          import_pdf_path?: string | null
          import_pdf_sha256?: string | null
          report?: Json | null
          report_date?: string
          representative_id?: string | null
          share_token?: string | null
          shared_at?: string | null
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "general_reports_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      gerador_performance_salvos: {
        Row: {
          categoria_metas: Json | null
          created_at: string
          familias: NonNullable<Json>
          id: string
          nome: string
          observacoes: string | null
          participacao: NonNullable<Json>
          periodo_fim: string | null
          periodo_inicio: string | null
          periodo_label: string | null
          representante: string | null
          rows: NonNullable<Json>
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          categoria_metas?: Json | null
          created_at?: string
          familias?: NonNullable<Json>
          id?: string
          nome: string
          observacoes?: string | null
          participacao?: NonNullable<Json>
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label?: string | null
          representante?: string | null
          rows?: NonNullable<Json>
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          categoria_metas?: Json | null
          created_at?: string
          familias?: NonNullable<Json>
          id?: string
          nome?: string
          observacoes?: string | null
          participacao?: NonNullable<Json>
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label?: string | null
          representante?: string | null
          rows?: NonNullable<Json>
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      immersions: {
        Row: {
          agente_id: string | null
          client_id: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          data_visita: string | null
          id: string
          observacoes: string | null
          partner_description: string | null
          partner_details: NonNullable<Json>
          partner_name: string | null
          partner_type: string | null
          partner_type_label: string | null
          representative_id: string | null
          representative_token: string | null
          representative_token_expires_at: string | null
          roteiro_id: string | null
          status: Database["public"]["Enums"]["immersion_status"]
          subject_type: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_visita?: string | null
          id?: string
          observacoes?: string | null
          partner_description?: string | null
          partner_details?: NonNullable<Json>
          partner_name?: string | null
          partner_type?: string | null
          partner_type_label?: string | null
          representative_id?: string | null
          representative_token?: string | null
          representative_token_expires_at?: string | null
          roteiro_id?: string | null
          status?: Database["public"]["Enums"]["immersion_status"]
          subject_type?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          agente_id?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_visita?: string | null
          id?: string
          observacoes?: string | null
          partner_description?: string | null
          partner_details?: NonNullable<Json>
          partner_name?: string | null
          partner_type?: string | null
          partner_type_label?: string | null
          representative_id?: string | null
          representative_token?: string | null
          representative_token_expires_at?: string | null
          roteiro_id?: string | null
          status?: Database["public"]["Enums"]["immersion_status"]
          subject_type?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "immersions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "immersions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "immersions_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "immersions_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiros"
            referencedColumns: ["id"]
          },
        ]
      }
      insight_fonte_lentes: {
        Row: {
          company_id: string | null
          created_at: string
          fonte_id: string
          highlights: NonNullable<Json>
          id: string
          leitura_estrategica: string | null
          lente: Database["public"]["Enums"]["insight_lente"]
          sintese_campos: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          fonte_id: string
          highlights?: NonNullable<Json>
          id?: string
          leitura_estrategica?: string | null
          lente: Database["public"]["Enums"]["insight_lente"]
          sintese_campos?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          fonte_id?: string
          highlights?: NonNullable<Json>
          id?: string
          leitura_estrategica?: string | null
          lente?: Database["public"]["Enums"]["insight_lente"]
          sintese_campos?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insight_fonte_lentes_fonte_id_fkey"
            columns: ["fonte_id"]
            isOneToOne: false
            referencedRelation: "insight_fontes"
            referencedColumns: ["id"]
          },
        ]
      }
      insight_fontes: {
        Row: {
          arquivo_relatorio: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          data_coleta: string | null
          id: string
          interview_id: string | null
          perfil_carteira: string | null
          pessoa: string | null
          regiao: string | null
          status_processamento: Database["public"]["Enums"]["insight_fonte_status"]
          tipo: Database["public"]["Enums"]["insight_fonte_tipo"]
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arquivo_relatorio?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_coleta?: string | null
          id?: string
          interview_id?: string | null
          perfil_carteira?: string | null
          pessoa?: string | null
          regiao?: string | null
          status_processamento?: Database["public"]["Enums"]["insight_fonte_status"]
          tipo?: Database["public"]["Enums"]["insight_fonte_tipo"]
          titulo: string
          updated_at?: string
        }
        Update: {
          arquivo_relatorio?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_coleta?: string | null
          id?: string
          interview_id?: string | null
          perfil_carteira?: string | null
          pessoa?: string | null
          regiao?: string | null
          status_processamento?: Database["public"]["Enums"]["insight_fonte_status"]
          tipo?: Database["public"]["Enums"]["insight_fonte_tipo"]
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insight_fontes_interview_id_fkey"
            columns: ["interview_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_action_tokens: {
        Row: {
          action: Database["public"]["Enums"]["internal_ticket_action"]
          created_at: string
          expires_at: string
          id: string
          intended_email: string | null
          intended_user_id: string | null
          metadata: NonNullable<Json>
          ticket_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["internal_ticket_action"]
          created_at?: string
          expires_at: string
          id?: string
          intended_email?: string | null
          intended_user_id?: string | null
          metadata?: NonNullable<Json>
          ticket_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["internal_ticket_action"]
          created_at?: string
          expires_at?: string
          id?: string
          intended_email?: string | null
          intended_user_id?: string | null
          metadata?: NonNullable<Json>
          ticket_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_action_tokens_intended_user_id_fkey"
            columns: ["intended_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_action_tokens_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_attachments: {
        Row: {
          content_disposition: string | null
          content_id: string | null
          created_at: string
          detected_mime_type: string | null
          download_error: string | null
          file_name: string
          id: string
          message_id: string | null
          mime_mismatch: boolean
          mime_type: string | null
          provider: string | null
          provider_attachment_id: string | null
          scan_status: string
          sha256: string | null
          size_bytes: number | null
          storage_path: string | null
          ticket_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          content_disposition?: string | null
          content_id?: string | null
          created_at?: string
          detected_mime_type?: string | null
          download_error?: string | null
          file_name: string
          id?: string
          message_id?: string | null
          mime_mismatch?: boolean
          mime_type?: string | null
          provider?: string | null
          provider_attachment_id?: string | null
          scan_status?: string
          sha256?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          ticket_id: string
          uploaded_by?: string | null
        }
        Update: {
          content_disposition?: string | null
          content_id?: string | null
          created_at?: string
          detected_mime_type?: string | null
          download_error?: string | null
          file_name?: string
          id?: string
          message_id?: string | null
          mime_mismatch?: boolean
          mime_type?: string | null
          provider?: string | null
          provider_attachment_id?: string | null
          scan_status?: string
          sha256?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          ticket_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_categories: {
        Row: {
          active: boolean
          created_at: string
          default_sector_id: string | null
          id: string
          name: string
          sla_first_response_minutes: number | null
          sla_resolution_minutes: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          default_sector_id?: string | null
          id?: string
          name: string
          sla_first_response_minutes?: number | null
          sla_resolution_minutes?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          default_sector_id?: string | null
          id?: string
          name?: string
          sla_first_response_minutes?: number | null
          sla_resolution_minutes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_categories_default_sector_id_fkey"
            columns: ["default_sector_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_email_outbox: {
        Row: {
          attempt_count: number
          created_at: string
          direction: string
          error_message: string | null
          id: string
          idempotency_key: string
          in_reply_to: string | null
          last_attempted_at: string | null
          message_id: string | null
          provider: string
          provider_message_id: string | null
          raw_payload: Json | null
          recipient_email: string | null
          reference_ids: string[] | null
          send_attempt_token: string | null
          send_lease_expires_at: string | null
          sender_email: string | null
          sent_at: string | null
          status: string
          subject: string | null
          template_name: string | null
          ticket_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          created_at?: string
          direction: string
          error_message?: string | null
          id?: string
          idempotency_key: string
          in_reply_to?: string | null
          last_attempted_at?: string | null
          message_id?: string | null
          provider?: string
          provider_message_id?: string | null
          raw_payload?: Json | null
          recipient_email?: string | null
          reference_ids?: string[] | null
          send_attempt_token?: string | null
          send_lease_expires_at?: string | null
          sender_email?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          template_name?: string | null
          ticket_id?: string | null
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          direction?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string
          in_reply_to?: string | null
          last_attempted_at?: string | null
          message_id?: string | null
          provider?: string
          provider_message_id?: string | null
          raw_payload?: Json | null
          recipient_email?: string | null
          reference_ids?: string[] | null
          send_attempt_token?: string | null
          send_lease_expires_at?: string | null
          sender_email?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          template_name?: string | null
          ticket_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      internal_ticket_events: {
        Row: {
          author_user_id: string | null
          created_at: string
          from_status:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
          id: string
          metadata: NonNullable<Json>
          observation: string | null
          origin: Database["public"]["Enums"]["internal_ticket_event_origin"]
          ticket_id: string
          to_status:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
        }
        ComputedFields: never
        Insert: {
          author_user_id?: string | null
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
          id?: string
          metadata?: NonNullable<Json>
          observation?: string | null
          origin: Database["public"]["Enums"]["internal_ticket_event_origin"]
          ticket_id: string
          to_status?:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
        }
        Update: {
          author_user_id?: string | null
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
          id?: string
          metadata?: NonNullable<Json>
          observation?: string | null
          origin?: Database["public"]["Enums"]["internal_ticket_event_origin"]
          ticket_id?: string
          to_status?:
            | Database["public"]["Enums"]["internal_ticket_status"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_events_author_user_id_fkey"
            columns: ["author_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_message_signals: {
        Row: {
          confidence: number | null
          created_at: string
          evidence: NonNullable<Json>
          id: string
          message_id: string
          model: string | null
          signal_type: string
          source: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          message_id: string
          model?: string | null
          signal_type: string
          source?: string
          ticket_id: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          message_id?: string
          model?: string | null
          signal_type?: string
          source?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_message_signals_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_message_signals_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_messages: {
        Row: {
          authentication: NonNullable<Json>
          author_user_id: string | null
          body_html: string | null
          body_html_original: string | null
          body_html_sanitized: string | null
          body_text: string | null
          cc_emails: string[]
          clean_text: string | null
          created_at: string
          direction: string
          id: string
          in_reply_to: string | null
          message_id: string | null
          origin: Database["public"]["Enums"]["internal_ticket_message_origin"]
          outbox_id: string | null
          processing_status: string
          provider: string | null
          provider_email_id: string | null
          provider_event_id: string | null
          quarantine_reason: string | null
          raw_headers: NonNullable<Json>
          received_at: string | null
          reference_ids: string[]
          relay_parent_message_id: string | null
          sender_email: string | null
          sender_email_normalized: string | null
          sender_name: string | null
          subject: string | null
          ticket_id: string
          to_emails: string[]
        }
        ComputedFields: never
        Insert: {
          authentication?: NonNullable<Json>
          author_user_id?: string | null
          body_html?: string | null
          body_html_original?: string | null
          body_html_sanitized?: string | null
          body_text?: string | null
          cc_emails?: string[]
          clean_text?: string | null
          created_at?: string
          direction: string
          id?: string
          in_reply_to?: string | null
          message_id?: string | null
          origin?: Database["public"]["Enums"]["internal_ticket_message_origin"]
          outbox_id?: string | null
          processing_status?: string
          provider?: string | null
          provider_email_id?: string | null
          provider_event_id?: string | null
          quarantine_reason?: string | null
          raw_headers?: NonNullable<Json>
          received_at?: string | null
          reference_ids?: string[]
          relay_parent_message_id?: string | null
          sender_email?: string | null
          sender_email_normalized?: never
          sender_name?: string | null
          subject?: string | null
          ticket_id: string
          to_emails?: string[]
        }
        Update: {
          authentication?: NonNullable<Json>
          author_user_id?: string | null
          body_html?: string | null
          body_html_original?: string | null
          body_html_sanitized?: string | null
          body_text?: string | null
          cc_emails?: string[]
          clean_text?: string | null
          created_at?: string
          direction?: string
          id?: string
          in_reply_to?: string | null
          message_id?: string | null
          origin?: Database["public"]["Enums"]["internal_ticket_message_origin"]
          outbox_id?: string | null
          processing_status?: string
          provider?: string | null
          provider_email_id?: string | null
          provider_event_id?: string | null
          quarantine_reason?: string | null
          raw_headers?: NonNullable<Json>
          received_at?: string | null
          reference_ids?: string[]
          relay_parent_message_id?: string | null
          sender_email?: string | null
          sender_email_normalized?: never
          sender_name?: string | null
          subject?: string | null
          ticket_id?: string
          to_emails?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_messages_author_user_id_fkey"
            columns: ["author_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_messages_outbox_id_fkey"
            columns: ["outbox_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_email_outbox"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_messages_relay_parent_message_id_fkey"
            columns: ["relay_parent_message_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_participants: {
        Row: {
          active: boolean
          added_by_email: boolean
          automatic: boolean
          created_at: string
          display_name: string | null
          email: string
          email_normalized: string | null
          first_seen_at: string
          id: string
          is_configured_recipient: boolean
          is_current_primary: boolean
          is_requester: boolean
          last_seen_at: string
          role: string
          source: string
          ticket_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          added_by_email?: boolean
          automatic?: boolean
          created_at?: string
          display_name?: string | null
          email: string
          email_normalized?: never
          first_seen_at?: string
          id?: string
          is_configured_recipient?: boolean
          is_current_primary?: boolean
          is_requester?: boolean
          last_seen_at?: string
          role: string
          source: string
          ticket_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          added_by_email?: boolean
          automatic?: boolean
          created_at?: string
          display_name?: string | null
          email?: string
          email_normalized?: never
          first_seen_at?: string
          id?: string
          is_configured_recipient?: boolean
          is_current_primary?: boolean
          is_requester?: boolean
          last_seen_at?: string
          role?: string
          source?: string
          ticket_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_participants_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_products: {
        Row: {
          product_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          ticket_id: string
        }
        Update: {
          product_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "own_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_products_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_recipients: {
        Row: {
          created_at: string
          email: string
          id: string
          name_snapshot: string | null
          role: Database["public"]["Enums"]["internal_ticket_recipient_role"]
          sector_person_id: string | null
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          name_snapshot?: string | null
          role?: Database["public"]["Enums"]["internal_ticket_recipient_role"]
          sector_person_id?: string | null
          ticket_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name_snapshot?: string | null
          role?: Database["public"]["Enums"]["internal_ticket_recipient_role"]
          sector_person_id?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_recipients_sector_person_id_fkey"
            columns: ["sector_person_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sector_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_recipients_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_relay_deliveries: {
        Row: {
          attempt_count: number
          created_at: string
          first_attempt_at: string | null
          id: string
          idempotency_key: string
          last_error: string | null
          lease_expires_at: string | null
          lease_token: string | null
          message_id: string
          provider_message_id: string | null
          sent_at: string | null
          source_message_id: string
          status: string
          target_email: string
          target_email_normalized: string | null
          ticket_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          created_at?: string
          first_attempt_at?: string | null
          id?: string
          idempotency_key: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          message_id: string
          provider_message_id?: string | null
          sent_at?: string | null
          source_message_id: string
          status?: string
          target_email: string
          target_email_normalized?: never
          ticket_id: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          first_attempt_at?: string | null
          id?: string
          idempotency_key?: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_token?: string | null
          message_id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          source_message_id?: string
          status?: string
          target_email?: string
          target_email_normalized?: never
          ticket_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_relay_deliveries_source_message_id_fkey"
            columns: ["source_message_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_relay_deliveries_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_sector_people: {
        Row: {
          active: boolean
          created_at: string
          email: string
          id: string
          is_cc: boolean
          is_escalation_contact: boolean
          is_primary_recipient: boolean
          name: string
          phone: string | null
          receives_escalations: boolean
          receives_new_tickets: boolean
          receives_reminders: boolean
          role_title: string | null
          sector_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          id?: string
          is_cc?: boolean
          is_escalation_contact?: boolean
          is_primary_recipient?: boolean
          name: string
          phone?: string | null
          receives_escalations?: boolean
          receives_new_tickets?: boolean
          receives_reminders?: boolean
          role_title?: string | null
          sector_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          id?: string
          is_cc?: boolean
          is_escalation_contact?: boolean
          is_primary_recipient?: boolean
          name?: string
          phone?: string | null
          receives_escalations?: boolean
          receives_new_tickets?: boolean
          receives_reminders?: boolean
          role_title?: string | null
          sector_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_sector_people_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_sector_stops: {
        Row: {
          entered_at: string
          id: string
          left_at: string | null
          moved_by: string | null
          reason: string | null
          sector_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          entered_at?: string
          id?: string
          left_at?: string | null
          moved_by?: string | null
          reason?: string | null
          sector_id: string
          ticket_id: string
        }
        Update: {
          entered_at?: string
          id?: string
          left_at?: string | null
          moved_by?: string | null
          reason?: string | null
          sector_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_sector_stops_moved_by_fkey"
            columns: ["moved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_sector_stops_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_ticket_sector_stops_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "internal_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_sectors: {
        Row: {
          active: boolean
          created_at: string
          default_sla_first_response_minutes: number | null
          default_sla_resolution_minutes: number | null
          id: string
          manager_person_id: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          default_sla_first_response_minutes?: number | null
          default_sla_resolution_minutes?: number | null
          id?: string
          manager_person_id?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          default_sla_first_response_minutes?: number | null
          default_sla_resolution_minutes?: number | null
          id?: string
          manager_person_id?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_ticket_sectors_manager_person_id_fkey"
            columns: ["manager_person_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sector_people"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_ticket_webhook_events: {
        Row: {
          attempt_count: number
          error_message: string | null
          event_type: string
          id: string
          lease_expires_at: string | null
          lease_token: string | null
          processed_at: string | null
          provider: string
          provider_email_id: string | null
          provider_event_id: string
          raw_payload: NonNullable<Json>
          received_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          error_message?: string | null
          event_type: string
          id?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          processed_at?: string | null
          provider?: string
          provider_email_id?: string | null
          provider_event_id: string
          raw_payload: NonNullable<Json>
          received_at?: string
          status?: string
        }
        Update: {
          attempt_count?: number
          error_message?: string | null
          event_type?: string
          id?: string
          lease_expires_at?: string | null
          lease_token?: string | null
          processed_at?: string | null
          provider?: string
          provider_email_id?: string | null
          provider_event_id?: string
          raw_payload?: NonNullable<Json>
          received_at?: string
          status?: string
        }
        Relationships: []
      }
      internal_tickets: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          category_id: string
          client_id: string | null
          commercial_owner_user_id: string
          company_id: string
          created_at: string
          description: string
          first_response_at: string | null
          first_response_by: string | null
          first_response_by_email: string | null
          first_response_sla_met: boolean | null
          id: string
          last_activity_at: string | null
          last_activity_by: string | null
          last_activity_by_email: string | null
          last_message_id: string | null
          priority: Database["public"]["Enums"]["internal_ticket_priority"]
          product_id: string | null
          received_by_sector_at: string | null
          reopen_count: number
          reopened_at: string | null
          requester_user_id: string
          resolution_proposed_at: string | null
          resolved_at: string | null
          sector_id: string
          sent_at: string | null
          sequence_number: number
          sla_first_response_due_at: string | null
          sla_first_response_minutes: number | null
          sla_resolution_due_at: string | null
          sla_resolution_minutes: number | null
          status: Database["public"]["Enums"]["internal_ticket_status"]
          ticket_number: string | null
          title: string
          updated_at: string
          validation_started_at: string | null
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          category_id: string
          client_id?: string | null
          commercial_owner_user_id: string
          company_id: string
          created_at?: string
          description: string
          first_response_at?: string | null
          first_response_by?: string | null
          first_response_by_email?: string | null
          first_response_sla_met?: boolean | null
          id?: string
          last_activity_at?: string | null
          last_activity_by?: string | null
          last_activity_by_email?: string | null
          last_message_id?: string | null
          priority?: Database["public"]["Enums"]["internal_ticket_priority"]
          product_id?: string | null
          received_by_sector_at?: string | null
          reopen_count?: number
          reopened_at?: string | null
          requester_user_id: string
          resolution_proposed_at?: string | null
          resolved_at?: string | null
          sector_id: string
          sent_at?: string | null
          sequence_number?: never
          sla_first_response_due_at?: string | null
          sla_first_response_minutes?: number | null
          sla_resolution_due_at?: string | null
          sla_resolution_minutes?: number | null
          status?: Database["public"]["Enums"]["internal_ticket_status"]
          ticket_number?: never
          title: string
          updated_at?: string
          validation_started_at?: string | null
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          category_id?: string
          client_id?: string | null
          commercial_owner_user_id?: string
          company_id?: string
          created_at?: string
          description?: string
          first_response_at?: string | null
          first_response_by?: string | null
          first_response_by_email?: string | null
          first_response_sla_met?: boolean | null
          id?: string
          last_activity_at?: string | null
          last_activity_by?: string | null
          last_activity_by_email?: string | null
          last_message_id?: string | null
          priority?: Database["public"]["Enums"]["internal_ticket_priority"]
          product_id?: string | null
          received_by_sector_at?: string | null
          reopen_count?: number
          reopened_at?: string | null
          requester_user_id?: string
          resolution_proposed_at?: string | null
          resolved_at?: string | null
          sector_id?: string
          sent_at?: string | null
          sequence_number?: never
          sla_first_response_due_at?: string | null
          sla_first_response_minutes?: number | null
          sla_resolution_due_at?: string | null
          sla_resolution_minutes?: number | null
          status?: Database["public"]["Enums"]["internal_ticket_status"]
          ticket_number?: never
          title?: string
          updated_at?: string
          validation_started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_tickets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_commercial_owner_user_id_fkey"
            columns: ["commercial_owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_first_response_by_fkey"
            columns: ["first_response_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_last_activity_by_fkey"
            columns: ["last_activity_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_last_message_id_fkey"
            columns: ["last_message_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "own_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_requester_user_id_fkey"
            columns: ["requester_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_tickets_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "internal_ticket_sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      interviews: {
        Row: {
          cidade: string | null
          client_id: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          data_entrevista: string | null
          empresa_nome: string | null
          empresa_tipo: string | null
          empresa_tipo_outro: string | null
          entrevistado_classificacao: string
          entrevistado_classificacao_outro: string | null
          entrevistado_nome: string
          entrevistador_cargo: string | null
          entrevistador_email: string | null
          entrevistador_nome: string
          estado: string | null
          id: string
          immersion_id: string | null
          modo_captura: string | null
          observacoes: string | null
          perfil: string | null
          perfil_outro: string | null
          respostas: NonNullable<Json>
          roteiro_id: string | null
          status_revisao: Database["public"]["Enums"]["capitulo_status_revisao"]
          tipo: string | null
          transcricao_bruta: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cidade?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_entrevista?: string | null
          empresa_nome?: string | null
          empresa_tipo?: string | null
          empresa_tipo_outro?: string | null
          entrevistado_classificacao: string
          entrevistado_classificacao_outro?: string | null
          entrevistado_nome: string
          entrevistador_cargo?: string | null
          entrevistador_email?: string | null
          entrevistador_nome: string
          estado?: string | null
          id?: string
          immersion_id?: string | null
          modo_captura?: string | null
          observacoes?: string | null
          perfil?: string | null
          perfil_outro?: string | null
          respostas?: NonNullable<Json>
          roteiro_id?: string | null
          status_revisao?: Database["public"]["Enums"]["capitulo_status_revisao"]
          tipo?: string | null
          transcricao_bruta?: string | null
          updated_at?: string
        }
        Update: {
          cidade?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_entrevista?: string | null
          empresa_nome?: string | null
          empresa_tipo?: string | null
          empresa_tipo_outro?: string | null
          entrevistado_classificacao?: string
          entrevistado_classificacao_outro?: string | null
          entrevistado_nome?: string
          entrevistador_cargo?: string | null
          entrevistador_email?: string | null
          entrevistador_nome?: string
          estado?: string | null
          id?: string
          immersion_id?: string | null
          modo_captura?: string | null
          observacoes?: string | null
          perfil?: string | null
          perfil_outro?: string | null
          respostas?: NonNullable<Json>
          roteiro_id?: string | null
          status_revisao?: Database["public"]["Enums"]["capitulo_status_revisao"]
          tipo?: string | null
          transcricao_bruta?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interviews_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_immersion_id_fkey"
            columns: ["immersion_id"]
            isOneToOne: false
            referencedRelation: "immersions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiros"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_extension_requests: {
        Row: {
          card_id: string
          created_at: string
          current_due: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          justification: string
          representative_id: string
          requested_due: string
          status: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          current_due?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          justification: string
          representative_id: string
          requested_due: string
          status?: string
        }
        Update: {
          card_id?: string
          created_at?: string
          current_due?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          justification?: string
          representative_id?: string
          requested_due?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_extension_requests_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_action_extension_requests_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_pendencias: {
        Row: {
          assignee_name: string
          assignee_user_id: string | null
          card_id: string
          created_at: string
          description: string
          id: string
          resolved_at: string | null
          update_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignee_name: string
          assignee_user_id?: string | null
          card_id: string
          created_at?: string
          description: string
          id?: string
          resolved_at?: string | null
          update_id?: string | null
        }
        Update: {
          assignee_name?: string
          assignee_user_id?: string | null
          card_id?: string
          created_at?: string
          description?: string
          id?: string
          resolved_at?: string | null
          update_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_pendencias_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_action_pendencias_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "kanban_action_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_tracking: {
        Row: {
          acceptance: string
          card_id: string
          responded_at: string | null
          response_note: string | null
          status: string
          suggested_at: string | null
          updated_at: string
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          acceptance?: string
          card_id: string
          responded_at?: string | null
          response_note?: string | null
          status?: string
          suggested_at?: string | null
          updated_at?: string
          updated_by_name?: string | null
        }
        Update: {
          acceptance?: string
          card_id?: string
          responded_at?: string | null
          response_note?: string | null
          status?: string
          suggested_at?: string | null
          updated_at?: string
          updated_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_tracking_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: true
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_update_files: {
        Row: {
          card_id: string
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          update_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          update_id: string
        }
        Update: {
          card_id?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          update_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_update_files_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_action_update_files_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "kanban_action_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_update_requests: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          representative_email: string
          representative_id: string
          sent_by: string | null
          submitted_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          representative_email: string
          representative_id: string
          sent_by?: string | null
          submitted_at?: string | null
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          representative_email?: string
          representative_id?: string
          sent_by?: string | null
          submitted_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_update_requests_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_action_updates: {
        Row: {
          author_name: string | null
          card_id: string
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          source: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          card_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          source: string
          status?: string | null
        }
        Update: {
          author_name?: string | null
          card_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          source?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_action_updates_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_activities: {
        Row: {
          board_id: string
          card_id: string | null
          created_at: string
          id: string
          payload: NonNullable<Json>
          type: Database["public"]["Enums"]["kanban_activity_type"]
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          board_id: string
          card_id?: string | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          type: Database["public"]["Enums"]["kanban_activity_type"]
          user_id?: string | null
        }
        Update: {
          board_id?: string
          card_id?: string | null
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          type?: Database["public"]["Enums"]["kanban_activity_type"]
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_activities_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_activities_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_attachments: {
        Row: {
          card_id: string
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          mime_type: string | null
          uploaded_by: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by: string
          url?: string | null
        }
        Update: {
          card_id?: string
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_attachments_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_automations: {
        Row: {
          action: Database["public"]["Enums"]["kanban_automation_action"]
          action_config: NonNullable<Json>
          board_id: string
          created_at: string
          created_by: string
          enabled: boolean
          id: string
          name: string
          trigger: Database["public"]["Enums"]["kanban_automation_trigger"]
          trigger_config: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["kanban_automation_action"]
          action_config?: NonNullable<Json>
          board_id: string
          created_at?: string
          created_by: string
          enabled?: boolean
          id?: string
          name: string
          trigger: Database["public"]["Enums"]["kanban_automation_trigger"]
          trigger_config?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          action?: Database["public"]["Enums"]["kanban_automation_action"]
          action_config?: NonNullable<Json>
          board_id?: string
          created_at?: string
          created_by?: string
          enabled?: boolean
          id?: string
          name?: string
          trigger?: Database["public"]["Enums"]["kanban_automation_trigger"]
          trigger_config?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_automations_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_boards: {
        Row: {
          archived_at: string | null
          color: string | null
          cover_image: string | null
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_template: boolean
          name: string
          position: number
          updated_at: string
          visibility: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string | null
          cover_image?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_template?: boolean
          name: string
          position?: number
          updated_at?: string
          visibility?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          color?: string | null
          cover_image?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_template?: boolean
          name?: string
          position?: number
          updated_at?: string
          visibility?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_boards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "kanban_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_card_labels: {
        Row: {
          card_id: string
          label_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          label_id: string
        }
        Update: {
          card_id?: string
          label_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_card_labels_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_card_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "kanban_labels"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_card_members: {
        Row: {
          assigned_at: string
          card_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          card_id: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          card_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_card_members_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_cards: {
        Row: {
          archived_at: string | null
          board_id: string
          completed_at: string | null
          cover_color: string | null
          cover_image: string | null
          created_at: string
          created_by: string
          description: string | null
          due_date: string | null
          id: string
          list_id: string
          metadata: NonNullable<Json>
          origin_action_plan_id: string | null
          position: number
          priority: Database["public"]["Enums"]["kanban_card_priority"]
          start_date: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          board_id: string
          completed_at?: string | null
          cover_color?: string | null
          cover_image?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          due_date?: string | null
          id?: string
          list_id: string
          metadata?: NonNullable<Json>
          origin_action_plan_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["kanban_card_priority"]
          start_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          board_id?: string
          completed_at?: string | null
          cover_color?: string | null
          cover_image?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          due_date?: string | null
          id?: string
          list_id?: string
          metadata?: NonNullable<Json>
          origin_action_plan_id?: string | null
          position?: number
          priority?: Database["public"]["Enums"]["kanban_card_priority"]
          start_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_cards_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_cards_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "kanban_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_cards_origin_action_plan_id_fkey"
            columns: ["origin_action_plan_id"]
            isOneToOne: false
            referencedRelation: "action_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_checklist_items: {
        Row: {
          assignee: string | null
          checklist_id: string
          completed_at: string | null
          completed_by: string | null
          content: string
          created_at: string
          done: boolean
          due_date: string | null
          id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          assignee?: string | null
          checklist_id: string
          completed_at?: string | null
          completed_by?: string | null
          content: string
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          position?: number
        }
        Update: {
          assignee?: string | null
          checklist_id?: string
          completed_at?: string | null
          completed_by?: string | null
          content?: string
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "kanban_checklist_items_checklist_id_fkey"
            columns: ["checklist_id"]
            isOneToOne: false
            referencedRelation: "kanban_checklists"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_checklists: {
        Row: {
          card_id: string
          created_at: string
          id: string
          position: number
          title: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          id?: string
          position?: number
          title: string
        }
        Update: {
          card_id?: string
          created_at?: string
          id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_checklists_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_comments: {
        Row: {
          card_id: string
          content: string
          created_at: string
          edited_at: string | null
          id: string
          mentions: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          content: string
          created_at?: string
          edited_at?: string | null
          id?: string
          mentions?: string[]
          user_id: string
        }
        Update: {
          card_id?: string
          content?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          mentions?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_comments_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_labels: {
        Row: {
          board_id: string
          color: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          board_id: string
          color?: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          board_id?: string
          color?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_labels_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_lists: {
        Row: {
          archived_at: string | null
          board_id: string
          color: string | null
          created_at: string
          id: string
          name: string
          position: number
          updated_at: string
          wip_limit: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          board_id: string
          color?: string | null
          created_at?: string
          id?: string
          name: string
          position?: number
          updated_at?: string
          wip_limit?: number | null
        }
        Update: {
          archived_at?: string | null
          board_id?: string
          color?: string | null
          created_at?: string
          id?: string
          name?: string
          position?: number
          updated_at?: string
          wip_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "kanban_lists_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_notifications: {
        Row: {
          board_id: string | null
          body: string | null
          card_id: string | null
          created_at: string
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          board_id?: string | null
          body?: string | null
          card_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          board_id?: string | null
          body?: string | null
          card_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_notifications_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kanban_notifications_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_workspace_members: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["kanban_member_role"]
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["kanban_member_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["kanban_member_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "kanban_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      kanban_workspaces: {
        Row: {
          archived_at: string | null
          color: string | null
          company_id: string | null
          created_at: string
          created_by: string
          description: string | null
          icon: string | null
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string | null
          company_id?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          color?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kanban_workspaces_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      manuais: {
        Row: {
          conteudo: NonNullable<Json>
          created_at: string
          created_by: string | null
          descricao: string | null
          id: string
          pdf_path: string | null
          prompt: string | null
          publicado: boolean
          slug: string
          tipo: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conteudo?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          pdf_path?: string | null
          prompt?: string | null
          publicado?: boolean
          slug: string
          tipo?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          conteudo?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          descricao?: string | null
          id?: string
          pdf_path?: string | null
          prompt?: string | null
          publicado?: boolean
          slug?: string
          tipo?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      mapa_familia_versoes: {
        Row: {
          arquivo: string | null
          ativo: boolean
          created_at: string
          created_by: string | null
          id: string
          payload: NonNullable<Json>
          versao: number
        }
        ComputedFields: never
        Insert: {
          arquivo?: string | null
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          payload: NonNullable<Json>
          versao?: number
        }
        Update: {
          arquivo?: string | null
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          versao?: number
        }
        Relationships: []
      }
      newline_client_links: {
        Row: {
          agrupamento: string
          atualizado_em: string
          atualizado_por: string | null
          client_id: string | null
          cod_cliente: number
          company_id: string
          observacao: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          agrupamento?: string
          atualizado_em?: string
          atualizado_por?: string | null
          client_id?: string | null
          cod_cliente: number
          company_id: string
          observacao?: string | null
          status?: string
        }
        Update: {
          agrupamento?: string
          atualizado_em?: string
          atualizado_por?: string | null
          client_id?: string | null
          cod_cliente?: number
          company_id?: string
          observacao?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "newline_client_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newline_client_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      newline_config: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          company_id: string
          regra_entrega_futura: string
          sincronizacao_automatica: boolean
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          company_id: string
          regra_entrega_futura?: string
          sincronizacao_automatica?: boolean
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          company_id?: string
          regra_entrega_futura?: string
          sincronizacao_automatica?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "newline_config_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      newline_rep_codigos: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cod_representante: number
          company_id: string
          nome: string | null
          tipo: string
          tipo_definido_por: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cod_representante: number
          company_id: string
          nome?: string | null
          tipo?: string
          tipo_definido_por?: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cod_representante?: number
          company_id?: string
          nome?: string | null
          tipo?: string
          tipo_definido_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "newline_rep_codigos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      newline_rep_map: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          cod_representante: number
          company_id: string
          criterio: string
          representative_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          cod_representante: number
          company_id: string
          criterio?: string
          representative_id: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          cod_representante?: number
          company_id?: string
          criterio?: string
          representative_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "newline_rep_map_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newline_rep_map_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      newline_sync_runs: {
        Row: {
          clientes_gravados: number | null
          cod_representante: number | null
          company_id: string
          competencia_fim: string
          competencia_inicio: string
          erros: NonNullable<Json>
          finalizado_em: string | null
          id: string
          iniciado_em: string | null
          itens_alterados: number | null
          itens_ausentes: number | null
          itens_gravados: number | null
          linhas_lidas: number | null
          resultado: NonNullable<Json>
          solicitado_em: string
          solicitado_por: string | null
          status: string
          tipo: string
          uploads_regenerados: number | null
          worker: string | null
        }
        ComputedFields: never
        Insert: {
          clientes_gravados?: number | null
          cod_representante?: number | null
          company_id: string
          competencia_fim: string
          competencia_inicio: string
          erros?: NonNullable<Json>
          finalizado_em?: string | null
          id?: string
          iniciado_em?: string | null
          itens_alterados?: number | null
          itens_ausentes?: number | null
          itens_gravados?: number | null
          linhas_lidas?: number | null
          resultado?: NonNullable<Json>
          solicitado_em?: string
          solicitado_por?: string | null
          status?: string
          tipo: string
          uploads_regenerados?: number | null
          worker?: string | null
        }
        Update: {
          clientes_gravados?: number | null
          cod_representante?: number | null
          company_id?: string
          competencia_fim?: string
          competencia_inicio?: string
          erros?: NonNullable<Json>
          finalizado_em?: string | null
          id?: string
          iniciado_em?: string | null
          itens_alterados?: number | null
          itens_ausentes?: number | null
          itens_gravados?: number | null
          linhas_lidas?: number | null
          resultado?: NonNullable<Json>
          solicitado_em?: string
          solicitado_por?: string | null
          status?: string
          tipo?: string
          uploads_regenerados?: number | null
          worker?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "newline_sync_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      own_products: {
        Row: {
          categoria: string | null
          classe_rentabilidade: string | null
          codigo_alternativo: string | null
          codigo_barra: string | null
          codigo_interno: string | null
          company_id: string | null
          created_at: string
          def_item: string | null
          familia: string | null
          familia_id: string | null
          gru_in_codigo: number | null
          gru_nome: string | null
          id: string
          imagem_url: string | null
          ipi: number | null
          linha: string | null
          linha_montagem: string | null
          marca: string | null
          narrativa: string | null
          nome: string
          observacoes: string | null
          planta_fabril: string | null
          portifolio: string | null
          preco_base: number | null
          pro_in_codigo: number | null
          pro_pad_in_codigo: number | null
          status: string | null
          sub_familia: string | null
          sub_portifolio: string | null
          tipo_produto: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          classe_rentabilidade?: string | null
          codigo_alternativo?: string | null
          codigo_barra?: string | null
          codigo_interno?: string | null
          company_id?: string | null
          created_at?: string
          def_item?: string | null
          familia?: string | null
          familia_id?: string | null
          gru_in_codigo?: number | null
          gru_nome?: string | null
          id?: string
          imagem_url?: string | null
          ipi?: number | null
          linha?: string | null
          linha_montagem?: string | null
          marca?: string | null
          narrativa?: string | null
          nome: string
          observacoes?: string | null
          planta_fabril?: string | null
          portifolio?: string | null
          preco_base?: number | null
          pro_in_codigo?: number | null
          pro_pad_in_codigo?: number | null
          status?: string | null
          sub_familia?: string | null
          sub_portifolio?: string | null
          tipo_produto?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          classe_rentabilidade?: string | null
          codigo_alternativo?: string | null
          codigo_barra?: string | null
          codigo_interno?: string | null
          company_id?: string | null
          created_at?: string
          def_item?: string | null
          familia?: string | null
          familia_id?: string | null
          gru_in_codigo?: number | null
          gru_nome?: string | null
          id?: string
          imagem_url?: string | null
          ipi?: number | null
          linha?: string | null
          linha_montagem?: string | null
          marca?: string | null
          narrativa?: string | null
          nome?: string
          observacoes?: string | null
          planta_fabril?: string | null
          portifolio?: string | null
          preco_base?: number | null
          pro_in_codigo?: number | null
          pro_pad_in_codigo?: number | null
          status?: string | null
          sub_familia?: string | null
          sub_portifolio?: string | null
          tipo_produto?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "own_products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "own_products_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias_produto"
            referencedColumns: ["id"]
          },
        ]
      }
      paineis_sintese: {
        Row: {
          company_id: string | null
          corte_convergencia: number
          created_at: string
          created_by: string | null
          fontes_incluidas: string[]
          gerado_em: string
          id: string
          resultado: NonNullable<Json>
          tipos_incluidos: Database["public"]["Enums"]["insight_fonte_tipo"][]
          titulo: string | null
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          corte_convergencia?: number
          created_at?: string
          created_by?: string | null
          fontes_incluidas?: string[]
          gerado_em?: string
          id?: string
          resultado?: NonNullable<Json>
          tipos_incluidos: Database["public"]["Enums"]["insight_fonte_tipo"][]
          titulo?: string | null
          updated_at?: string
          versao?: number
        }
        Update: {
          company_id?: string | null
          corte_convergencia?: number
          created_at?: string
          created_by?: string | null
          fontes_incluidas?: string[]
          gerado_em?: string
          id?: string
          resultado?: NonNullable<Json>
          tipos_incluidos?: Database["public"]["Enums"]["insight_fonte_tipo"][]
          titulo?: string | null
          updated_at?: string
          versao?: number
        }
        Relationships: []
      }
      perf_acoes_sugeridas: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          linked_board_id: string | null
          linked_card_id: string | null
          representative_id: string
          source: string
          status: string
          title: string
          updated_at: string
          upload_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          linked_board_id?: string | null
          linked_card_id?: string | null
          representative_id: string
          source?: string
          status?: string
          title: string
          updated_at?: string
          upload_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          linked_board_id?: string | null
          linked_card_id?: string | null
          representative_id?: string
          source?: string
          status?: string
          title?: string
          updated_at?: string
          upload_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "perf_acoes_sugeridas_linked_board_id_fkey"
            columns: ["linked_board_id"]
            isOneToOne: false
            referencedRelation: "kanban_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perf_acoes_sugeridas_linked_card_id_fkey"
            columns: ["linked_card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perf_acoes_sugeridas_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perf_acoes_sugeridas_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_data_source: {
        Row: {
          alterado_em: string
          alterado_por: string | null
          company_id: string
          fonte: string
          representative_id: string
          upload_manual_id: string | null
          upload_newline_id: string | null
        }
        ComputedFields: never
        Insert: {
          alterado_em?: string
          alterado_por?: string | null
          company_id: string
          fonte?: string
          representative_id: string
          upload_manual_id?: string | null
          upload_newline_id?: string | null
        }
        Update: {
          alterado_em?: string
          alterado_por?: string | null
          company_id?: string
          fonte?: string
          representative_id?: string
          upload_manual_id?: string | null
          upload_newline_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_data_source_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_data_source_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: true
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_data_source_upload_manual_id_fkey"
            columns: ["upload_manual_id"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_data_source_upload_newline_id_fkey"
            columns: ["upload_newline_id"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_data_source_log: {
        Row: {
          alterado_em: string
          alterado_por: string | null
          company_id: string
          fonte_anterior: string | null
          fonte_nova: string
          id: string
          motivo: string | null
          representative_id: string
          upload_ativado: string | null
          upload_desativado: string[] | null
        }
        ComputedFields: never
        Insert: {
          alterado_em?: string
          alterado_por?: string | null
          company_id: string
          fonte_anterior?: string | null
          fonte_nova: string
          id?: string
          motivo?: string | null
          representative_id: string
          upload_ativado?: string | null
          upload_desativado?: string[] | null
        }
        Update: {
          alterado_em?: string
          alterado_por?: string | null
          company_id?: string
          fonte_anterior?: string | null
          fonte_nova?: string
          id?: string
          motivo?: string | null
          representative_id?: string
          upload_ativado?: string | null
          upload_desativado?: string[] | null
        }
        Relationships: []
      }
      performance_goal_ai_suggestions: {
        Row: {
          analise_id: string | null
          base: NonNullable<Json>
          company_id: string
          confianca: string | null
          created_at: string
          created_by: string | null
          cycle_id: string
          familia: string
          id: string
          justificativa: string
          modelo: string | null
          origem: string
          participacao: number | null
          tag: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          analise_id?: string | null
          base?: NonNullable<Json>
          company_id: string
          confianca?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id: string
          familia: string
          id?: string
          justificativa?: string
          modelo?: string | null
          origem: string
          participacao?: number | null
          tag: string
          valor: number
        }
        Update: {
          analise_id?: string | null
          base?: NonNullable<Json>
          company_id?: string
          confianca?: string | null
          created_at?: string
          created_by?: string | null
          cycle_id?: string
          familia?: string
          id?: string
          justificativa?: string
          modelo?: string | null
          origem?: string
          participacao?: number | null
          tag?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_ai_suggestions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_ai_suggestions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_goal_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_comments: {
        Row: {
          author_id: string
          author_name: string | null
          cliente_key: string
          comentario: string
          company_id: string
          contexto: string
          created_at: string
          data_input: string
          edicoes: NonNullable<Json>
          edited_at: string | null
          edited_by: string | null
          edited_by_name: string | null
          familia: string
          id: string
          inputado_por: string
          replaced_at: string | null
          replaced_by: string | null
          representative_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name?: string | null
          cliente_key: string
          comentario: string
          company_id: string
          contexto: string
          created_at?: string
          data_input?: string
          edicoes?: NonNullable<Json>
          edited_at?: string | null
          edited_by?: string | null
          edited_by_name?: string | null
          familia: string
          id?: string
          inputado_por?: string
          replaced_at?: string | null
          replaced_by?: string | null
          representative_id: string
        }
        Update: {
          author_id?: string
          author_name?: string | null
          cliente_key?: string
          comentario?: string
          company_id?: string
          contexto?: string
          created_at?: string
          data_input?: string
          edicoes?: NonNullable<Json>
          edited_at?: string | null
          edited_by?: string | null
          edited_by_name?: string | null
          familia?: string
          id?: string
          inputado_por?: string
          replaced_at?: string | null
          replaced_by?: string | null
          representative_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_comments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_comments_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "performance_goal_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_cycles: {
        Row: {
          categoria: string | null
          client_id: string | null
          cliente_key: string
          company_id: string
          created_at: string
          created_by: string | null
          fim: string
          id: string
          inicio: string
          razao_social: string
          renovado_de: string | null
          representative_id: string
          updated_at: string
          updated_by: string | null
          vinculo_confirmado_em: string | null
          vinculo_confirmado_por: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          client_id?: string | null
          cliente_key: string
          company_id: string
          created_at?: string
          created_by?: string | null
          fim: string
          id?: string
          inicio: string
          razao_social: string
          renovado_de?: string | null
          representative_id: string
          updated_at?: string
          updated_by?: string | null
          vinculo_confirmado_em?: string | null
          vinculo_confirmado_por?: string | null
        }
        Update: {
          categoria?: string | null
          client_id?: string | null
          cliente_key?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          fim?: string
          id?: string
          inicio?: string
          razao_social?: string
          renovado_de?: string | null
          representative_id?: string
          updated_at?: string
          updated_by?: string | null
          vinculo_confirmado_em?: string | null
          vinculo_confirmado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_cycles_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_cycles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_cycles_renovado_de_fkey"
            columns: ["renovado_de"]
            isOneToOne: false
            referencedRelation: "performance_goal_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_cycles_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_history: {
        Row: {
          acao: string
          changed_at: string
          changed_by: string | null
          company_id: string
          cycle_id: string
          dados_anteriores: Json | null
          dados_novos: Json | null
          familia: string | null
          id: number
          tabela: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          changed_at?: string
          changed_by?: string | null
          company_id: string
          cycle_id: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          familia?: string | null
          id?: never
          tabela: string
        }
        Update: {
          acao?: string
          changed_at?: string
          changed_by?: string | null
          company_id?: string
          cycle_id?: string
          dados_anteriores?: Json | null
          dados_novos?: Json | null
          familia?: string | null
          id?: never
          tabela?: string
        }
        Relationships: []
      }
      performance_goal_investigations: {
        Row: {
          cliente_key: string
          company_id: string
          em_investigacao: boolean
          representative_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cliente_key: string
          company_id: string
          em_investigacao?: boolean
          representative_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cliente_key?: string
          company_id?: string
          em_investigacao?: boolean
          representative_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_investigations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_investigations_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_items: {
        Row: {
          comentario_gestor: string
          company_id: string
          created_at: string
          cycle_id: string
          familia: string
          id: string
          meta_mensal: number | null
          origem: string
          referencia_snapshot: number | null
          updated_at: string
          updated_by: string | null
          vigente_desde: string
        }
        ComputedFields: never
        Insert: {
          comentario_gestor?: string
          company_id: string
          created_at?: string
          cycle_id: string
          familia: string
          id?: string
          meta_mensal?: number | null
          origem: string
          referencia_snapshot?: number | null
          updated_at?: string
          updated_by?: string | null
          vigente_desde: string
        }
        Update: {
          comentario_gestor?: string
          company_id?: string
          created_at?: string
          cycle_id?: string
          familia?: string
          id?: string
          meta_mensal?: number | null
          origem?: string
          referencia_snapshot?: number | null
          updated_at?: string
          updated_by?: string | null
          vigente_desde?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_items_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_goal_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_minimums: {
        Row: {
          categoria: string
          company_id: string
          familia: string
          minimo: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          categoria: string
          company_id: string
          familia: string
          minimo: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          categoria?: string
          company_id?: string
          familia?: string
          minimo?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_minimums_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_rep_reviews: {
        Row: {
          company_id: string
          created_at: string
          cycle_id: string
          id: string
          invited_at: string
          invited_by: string | null
          reopen_request_note: string
          reopen_requested_at: string | null
          reopened_at: string | null
          reopened_by: string | null
          representative_id: string
          status: string
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          cycle_id: string
          id?: string
          invited_at?: string
          invited_by?: string | null
          reopen_request_note?: string
          reopen_requested_at?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          representative_id: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          cycle_id?: string
          id?: string
          invited_at?: string
          invited_by?: string | null
          reopen_request_note?: string
          reopen_requested_at?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          representative_id?: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_rep_reviews_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_rep_reviews_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: true
            referencedRelation: "performance_goal_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_rep_reviews_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_goal_rep_suggestions: {
        Row: {
          company_id: string
          created_at: string
          cycle_id: string
          familia: string
          id: string
          justificativa: string
          updated_at: string
          updated_by: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          cycle_id: string
          familia: string
          id?: string
          justificativa?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          cycle_id?: string
          familia?: string
          id?: string
          justificativa?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_goal_rep_suggestions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goal_rep_suggestions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_goal_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_import_audit: {
        Row: {
          categorias: string[]
          clientes_validos: number
          company_id: string
          created_at: string
          descartes: NonNullable<Json>
          divergencias: NonNullable<Json>
          divergencias_texto_cor: number
          familias: string[]
          file_hash: string | null
          filename: string | null
          id: string
          linhas_ignoradas: number
          linhas_lidas: number
          matriz_erros: NonNullable<Json>
          matriz_status: string
          mensagem: string | null
          parser_version: string | null
          performed_by: string | null
          periodo_fim: string | null
          periodo_inicio: string | null
          periodo_label: string | null
          representative_id: string | null
          status: string
          upload_id: string | null
        }
        ComputedFields: never
        Insert: {
          categorias?: string[]
          clientes_validos?: number
          company_id: string
          created_at?: string
          descartes?: NonNullable<Json>
          divergencias?: NonNullable<Json>
          divergencias_texto_cor?: number
          familias?: string[]
          file_hash?: string | null
          filename?: string | null
          id?: string
          linhas_ignoradas?: number
          linhas_lidas?: number
          matriz_erros?: NonNullable<Json>
          matriz_status?: string
          mensagem?: string | null
          parser_version?: string | null
          performed_by?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label?: string | null
          representative_id?: string | null
          status: string
          upload_id?: string | null
        }
        Update: {
          categorias?: string[]
          clientes_validos?: number
          company_id?: string
          created_at?: string
          descartes?: NonNullable<Json>
          divergencias?: NonNullable<Json>
          divergencias_texto_cor?: number
          familias?: string[]
          file_hash?: string | null
          filename?: string | null
          id?: string
          linhas_ignoradas?: number
          linhas_lidas?: number
          matriz_erros?: NonNullable<Json>
          matriz_status?: string
          mensagem?: string | null
          parser_version?: string | null
          performed_by?: string | null
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label?: string | null
          representative_id?: string | null
          status?: string
          upload_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_import_audit_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_presets: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          nav_keys: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          nav_keys?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          nav_keys?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      perspectivas: {
        Row: {
          aprovada_em: string | null
          aprovada_por: string | null
          capitulo_id: string | null
          company_id: string
          conteudo: NonNullable<Json>
          created_at: string
          escopo_ref_id: string | null
          escopo_tipo: Database["public"]["Enums"]["perspectiva_escopo"]
          id: string
          item_ref_id: string | null
          item_ref_tipo: string | null
          lente: Database["public"]["Enums"]["perspectiva_lente"]
          origem: string
          sessao_capitulo_id: string | null
          sessao_id: string | null
          status: Database["public"]["Enums"]["perspectiva_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovada_em?: string | null
          aprovada_por?: string | null
          capitulo_id?: string | null
          company_id: string
          conteudo?: NonNullable<Json>
          created_at?: string
          escopo_ref_id?: string | null
          escopo_tipo: Database["public"]["Enums"]["perspectiva_escopo"]
          id?: string
          item_ref_id?: string | null
          item_ref_tipo?: string | null
          lente: Database["public"]["Enums"]["perspectiva_lente"]
          origem?: string
          sessao_capitulo_id?: string | null
          sessao_id?: string | null
          status?: Database["public"]["Enums"]["perspectiva_status"]
          updated_at?: string
        }
        Update: {
          aprovada_em?: string | null
          aprovada_por?: string | null
          capitulo_id?: string | null
          company_id?: string
          conteudo?: NonNullable<Json>
          created_at?: string
          escopo_ref_id?: string | null
          escopo_tipo?: Database["public"]["Enums"]["perspectiva_escopo"]
          id?: string
          item_ref_id?: string | null
          item_ref_tipo?: string | null
          lente?: Database["public"]["Enums"]["perspectiva_lente"]
          origem?: string
          sessao_capitulo_id?: string | null
          sessao_id?: string | null
          status?: Database["public"]["Enums"]["perspectiva_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "perspectivas_capitulo_id_fkey"
            columns: ["capitulo_id"]
            isOneToOne: false
            referencedRelation: "capitulos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perspectivas_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perspectivas_sessao_capitulo_id_fkey"
            columns: ["sessao_capitulo_id"]
            isOneToOne: false
            referencedRelation: "sessao_capitulos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perspectivas_sessao_id_fkey"
            columns: ["sessao_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      price_audit_logs: {
        Row: {
          action: string
          change_reason: string | null
          changed_by: string | null
          company_id: string
          created_at: string
          equivalence_id: string | null
          field_name: string | null
          id: string
          new_value: string | null
          previous_value: string | null
          product_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          change_reason?: string | null
          changed_by?: string | null
          company_id?: string
          created_at?: string
          equivalence_id?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          previous_value?: string | null
          product_id?: string | null
        }
        Update: {
          action?: string
          change_reason?: string | null
          changed_by?: string | null
          company_id?: string
          created_at?: string
          equivalence_id?: string | null
          field_name?: string | null
          id?: string
          new_value?: string | null
          previous_value?: string | null
          product_id?: string | null
        }
        Relationships: []
      }
      price_comparison_audit_log: {
        Row: {
          action: string
          after_json: Json | null
          before_json: Json | null
          company_id: string
          created_at: string
          group_id: string | null
          id: string
          item_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          after_json?: Json | null
          before_json?: Json | null
          company_id?: string
          created_at?: string
          group_id?: string | null
          id?: string
          item_id?: string | null
          user_id?: string
        }
        Update: {
          action?: string
          after_json?: Json | null
          before_json?: Json | null
          company_id?: string
          created_at?: string
          group_id?: string | null
          id?: string
          item_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_comparison_audit_log_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "price_comparison_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_comparison_audit_log_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "price_comparison_group_items"
            referencedColumns: ["id"]
          },
        ]
      }
      price_comparison_group_items: {
        Row: {
          base_adjustment_percent: number | null
          base_brand: string
          base_code: string
          base_price: number | null
          base_product_id: string | null
          classification: string | null
          company_id: string
          competitor_a_adjustment_percent: number | null
          competitor_a_brand: string
          competitor_a_code: string
          competitor_a_price: number | null
          competitor_a_price_date: string | null
          competitor_a_price_table: string | null
          competitor_a_product_id: string | null
          competitor_a_region: string | null
          competitor_a_source: string | null
          competitor_b_adjustment_percent: number | null
          competitor_b_brand: string | null
          competitor_b_code: string | null
          competitor_b_price: number | null
          competitor_b_price_date: string | null
          competitor_b_price_table: string | null
          competitor_b_product_id: string | null
          competitor_b_region: string | null
          competitor_b_source: string | null
          created_at: string
          created_by: string
          group_id: string
          id: string
          is_deleted: boolean
          notes: string | null
          position: number
          specs_snapshot: NonNullable<Json>
          status: string
          two_competitors: boolean
          updated_at: string
          voltage_note: string | null
        }
        ComputedFields: never
        Insert: {
          base_adjustment_percent?: number | null
          base_brand: string
          base_code: string
          base_price?: number | null
          base_product_id?: string | null
          classification?: string | null
          company_id?: string
          competitor_a_adjustment_percent?: number | null
          competitor_a_brand: string
          competitor_a_code: string
          competitor_a_price?: number | null
          competitor_a_price_date?: string | null
          competitor_a_price_table?: string | null
          competitor_a_product_id?: string | null
          competitor_a_region?: string | null
          competitor_a_source?: string | null
          competitor_b_adjustment_percent?: number | null
          competitor_b_brand?: string | null
          competitor_b_code?: string | null
          competitor_b_price?: number | null
          competitor_b_price_date?: string | null
          competitor_b_price_table?: string | null
          competitor_b_product_id?: string | null
          competitor_b_region?: string | null
          competitor_b_source?: string | null
          created_at?: string
          created_by?: string
          group_id: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          position?: number
          specs_snapshot?: NonNullable<Json>
          status?: string
          two_competitors?: boolean
          updated_at?: string
          voltage_note?: string | null
        }
        Update: {
          base_adjustment_percent?: number | null
          base_brand?: string
          base_code?: string
          base_price?: number | null
          base_product_id?: string | null
          classification?: string | null
          company_id?: string
          competitor_a_adjustment_percent?: number | null
          competitor_a_brand?: string
          competitor_a_code?: string
          competitor_a_price?: number | null
          competitor_a_price_date?: string | null
          competitor_a_price_table?: string | null
          competitor_a_product_id?: string | null
          competitor_a_region?: string | null
          competitor_a_source?: string | null
          competitor_b_adjustment_percent?: number | null
          competitor_b_brand?: string | null
          competitor_b_code?: string | null
          competitor_b_price?: number | null
          competitor_b_price_date?: string | null
          competitor_b_price_table?: string | null
          competitor_b_product_id?: string | null
          competitor_b_region?: string | null
          competitor_b_source?: string | null
          created_at?: string
          created_by?: string
          group_id?: string
          id?: string
          is_deleted?: boolean
          notes?: string | null
          position?: number
          specs_snapshot?: NonNullable<Json>
          status?: string
          two_competitors?: boolean
          updated_at?: string
          voltage_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_comparison_group_items_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_comparison_group_items_competitor_a_product_id_fkey"
            columns: ["competitor_a_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_comparison_group_items_competitor_b_product_id_fkey"
            columns: ["competitor_b_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_comparison_group_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "price_comparison_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      price_comparison_groups: {
        Row: {
          base_brand: string
          base_price_table: string | null
          categoria: string | null
          company_id: string
          created_at: string
          created_by: string
          deleted_at: string | null
          deleted_by: string | null
          destino: string | null
          familia: string
          finalized_at: string | null
          id: string
          is_deleted: boolean
          is_official: boolean
          name: string
          notes: string | null
          saved_official_at: string | null
          saved_specific_at: string | null
          source_group_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_brand: string
          base_price_table?: string | null
          categoria?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          destino?: string | null
          familia: string
          finalized_at?: string | null
          id?: string
          is_deleted?: boolean
          is_official?: boolean
          name: string
          notes?: string | null
          saved_official_at?: string | null
          saved_specific_at?: string | null
          source_group_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          base_brand?: string
          base_price_table?: string | null
          categoria?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          deleted_by?: string | null
          destino?: string | null
          familia?: string
          finalized_at?: string | null
          id?: string
          is_deleted?: boolean
          is_official?: boolean
          name?: string
          notes?: string | null
          saved_official_at?: string | null
          saved_specific_at?: string | null
          source_group_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_comparison_groups_source_group_id_fkey"
            columns: ["source_group_id"]
            isOneToOne: false
            referencedRelation: "price_comparison_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      price_comparison_rules: {
        Row: {
          attribute_key: string
          attribute_name: string
          categoria: string
          company_id: string | null
          created_at: string
          familia: string
          id: string
          is_critical: boolean
          is_eliminatory: boolean
          missing_data_penalty: number
          tipo: string | null
          tolerance_approximate: number
          tolerance_direct: number
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          attribute_key: string
          attribute_name: string
          categoria: string
          company_id?: string | null
          created_at?: string
          familia: string
          id?: string
          is_critical?: boolean
          is_eliminatory?: boolean
          missing_data_penalty?: number
          tipo?: string | null
          tolerance_approximate?: number
          tolerance_direct?: number
          updated_at?: string
          weight?: number
        }
        Update: {
          attribute_key?: string
          attribute_name?: string
          categoria?: string
          company_id?: string | null
          created_at?: string
          familia?: string
          id?: string
          is_critical?: boolean
          is_eliminatory?: boolean
          missing_data_penalty?: number
          tipo?: string | null
          tolerance_approximate?: number
          tolerance_direct?: number
          updated_at?: string
          weight?: number
        }
        Relationships: []
      }
      price_competitors: {
        Row: {
          categoria: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          nome: string
          observacoes: string | null
          regiao: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          regiao?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          regiao?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_competitors_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      price_equivalences: {
        Row: {
          base_product_id: string
          calculation_version: string
          company_id: string
          compared_product_id: string
          cost_benefit_score: number | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          deletion_reason: string | null
          equivalence_level: Database["public"]["Enums"]["price_equivalence_level"]
          group_id: string | null
          id: string
          incompatibility_reason: string | null
          is_deleted: boolean
          last_manual_edit_at: string | null
          last_manual_edit_by: string | null
          manually_edited: boolean
          origin: string
          price_score: number | null
          relation_context: string | null
          relation_status: string
          status: Database["public"]["Enums"]["price_equivalence_status"]
          technical_differences_json: NonNullable<Json>
          technical_score: number | null
          technical_similarities_json: NonNullable<Json>
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          validation_notes: string | null
          warnings_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          base_product_id: string
          calculation_version?: string
          company_id?: string
          compared_product_id: string
          cost_benefit_score?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          equivalence_level?: Database["public"]["Enums"]["price_equivalence_level"]
          group_id?: string | null
          id?: string
          incompatibility_reason?: string | null
          is_deleted?: boolean
          last_manual_edit_at?: string | null
          last_manual_edit_by?: string | null
          manually_edited?: boolean
          origin?: string
          price_score?: number | null
          relation_context?: string | null
          relation_status?: string
          status?: Database["public"]["Enums"]["price_equivalence_status"]
          technical_differences_json?: NonNullable<Json>
          technical_score?: number | null
          technical_similarities_json?: NonNullable<Json>
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_notes?: string | null
          warnings_json?: NonNullable<Json>
        }
        Update: {
          base_product_id?: string
          calculation_version?: string
          company_id?: string
          compared_product_id?: string
          cost_benefit_score?: number | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          equivalence_level?: Database["public"]["Enums"]["price_equivalence_level"]
          group_id?: string | null
          id?: string
          incompatibility_reason?: string | null
          is_deleted?: boolean
          last_manual_edit_at?: string | null
          last_manual_edit_by?: string | null
          manually_edited?: boolean
          origin?: string
          price_score?: number | null
          relation_context?: string | null
          relation_status?: string
          status?: Database["public"]["Enums"]["price_equivalence_status"]
          technical_differences_json?: NonNullable<Json>
          technical_score?: number | null
          technical_similarities_json?: NonNullable<Json>
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_notes?: string | null
          warnings_json?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "price_equivalences_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_equivalences_compared_product_id_fkey"
            columns: ["compared_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_equivalences_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "price_comparison_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      price_import_files: {
        Row: {
          company_id: string
          created_at: string
          document_type: string | null
          extraction_method: string | null
          file_name: string
          file_type: string | null
          id: string
          processed_at: string | null
          processing_status: Database["public"]["Enums"]["price_import_status"]
          report_json: NonNullable<Json>
          storage_url: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          created_at?: string
          document_type?: string | null
          extraction_method?: string | null
          file_name: string
          file_type?: string | null
          id?: string
          processed_at?: string | null
          processing_status?: Database["public"]["Enums"]["price_import_status"]
          report_json?: NonNullable<Json>
          storage_url?: string | null
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          document_type?: string | null
          extraction_method?: string | null
          file_name?: string
          file_type?: string | null
          id?: string
          processed_at?: string | null
          processing_status?: Database["public"]["Enums"]["price_import_status"]
          report_json?: NonNullable<Json>
          storage_url?: string | null
          uploaded_by?: string | null
        }
        Relationships: []
      }
      price_import_rows: {
        Row: {
          company_id: string
          confidence_level: Database["public"]["Enums"]["price_confidence"]
          created_at: string
          field_name: string | null
          id: string
          import_file_id: string
          linked_product_id: string | null
          normalized_value: string | null
          original_value: string | null
          page_number: number | null
          review_status: Database["public"]["Enums"]["price_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          row_number: number | null
          sheet_name: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          field_name?: string | null
          id?: string
          import_file_id: string
          linked_product_id?: string | null
          normalized_value?: string | null
          original_value?: string | null
          page_number?: number | null
          review_status?: Database["public"]["Enums"]["price_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          row_number?: number | null
          sheet_name?: string | null
        }
        Update: {
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          field_name?: string | null
          id?: string
          import_file_id?: string
          linked_product_id?: string | null
          normalized_value?: string | null
          original_value?: string | null
          page_number?: number | null
          review_status?: Database["public"]["Enums"]["price_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          row_number?: number | null
          sheet_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_import_rows_import_file_id_fkey"
            columns: ["import_file_id"]
            isOneToOne: false
            referencedRelation: "price_import_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_import_rows_linked_product_id_fkey"
            columns: ["linked_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_mapa_dados: {
        Row: {
          anchors: NonNullable<Json>
          competitors: NonNullable<Json>
          created_at: string
          familia: string
          id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          anchors?: NonNullable<Json>
          competitors?: NonNullable<Json>
          created_at?: string
          familia: string
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          anchors?: NonNullable<Json>
          competitors?: NonNullable<Json>
          created_at?: string
          familia?: string
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      price_product_prices: {
        Row: {
          company_id: string
          confidence_level: Database["public"]["Enums"]["price_confidence"]
          created_at: string
          currency: string
          effective_date: string | null
          expiration_date: string | null
          id: string
          price: number | null
          price_availability: string
          price_list_name: string | null
          price_per_1000_lumens: number | null
          price_per_meter: number | null
          price_per_watt: number | null
          price_table_id: string | null
          price_unit: string | null
          price_with_tax: number | null
          price_without_tax: number | null
          product_id: string
          region: string | null
          source_file: string | null
          source_page: number | null
          state: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          currency?: string
          effective_date?: string | null
          expiration_date?: string | null
          id?: string
          price?: number | null
          price_availability?: string
          price_list_name?: string | null
          price_per_1000_lumens?: number | null
          price_per_meter?: number | null
          price_per_watt?: number | null
          price_table_id?: string | null
          price_unit?: string | null
          price_with_tax?: number | null
          price_without_tax?: number | null
          product_id: string
          region?: string | null
          source_file?: string | null
          source_page?: number | null
          state?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          currency?: string
          effective_date?: string | null
          expiration_date?: string | null
          id?: string
          price?: number | null
          price_availability?: string
          price_list_name?: string | null
          price_per_1000_lumens?: number | null
          price_per_meter?: number | null
          price_per_watt?: number | null
          price_table_id?: string | null
          price_unit?: string | null
          price_with_tax?: number | null
          price_without_tax?: number | null
          product_id?: string
          region?: string | null
          source_file?: string | null
          source_page?: number | null
          state?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_product_prices_price_table_id_fkey"
            columns: ["price_table_id"]
            isOneToOne: false
            referencedRelation: "price_tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_product_specs: {
        Row: {
          attribute_key: string
          attribute_name: string | null
          company_id: string
          confidence_level: Database["public"]["Enums"]["price_confidence"]
          created_at: string
          extraction_method: string | null
          id: string
          manually_reviewed: boolean
          normalized_unit: string | null
          normalized_value: string | null
          original_unit: string | null
          original_value: string | null
          product_id: string
          source_file: string | null
          source_page: number | null
          source_type: string | null
          updated_at: string
          value_numeric: number | null
          value_text: string | null
        }
        ComputedFields: never
        Insert: {
          attribute_key: string
          attribute_name?: string | null
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          extraction_method?: string | null
          id?: string
          manually_reviewed?: boolean
          normalized_unit?: string | null
          normalized_value?: string | null
          original_unit?: string | null
          original_value?: string | null
          product_id: string
          source_file?: string | null
          source_page?: number | null
          source_type?: string | null
          updated_at?: string
          value_numeric?: number | null
          value_text?: string | null
        }
        Update: {
          attribute_key?: string
          attribute_name?: string | null
          company_id?: string
          confidence_level?: Database["public"]["Enums"]["price_confidence"]
          created_at?: string
          extraction_method?: string | null
          id?: string
          manually_reviewed?: boolean
          normalized_unit?: string | null
          normalized_value?: string | null
          original_unit?: string | null
          original_value?: string | null
          product_id?: string
          source_file?: string | null
          source_page?: number | null
          source_type?: string | null
          updated_at?: string
          value_numeric?: number | null
          value_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_product_specs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_products: {
        Row: {
          categoria: string
          company_id: string
          competitor_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          deletion_reason: string | null
          descricao: string | null
          familia: string
          id: string
          imagem_url: string | null
          is_base: boolean
          is_deleted: boolean
          marca: string
          nome: string
          referencia: string | null
          sku: string | null
          source_date: string | null
          source_file: string | null
          source_page: number | null
          status: string
          tipo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          company_id?: string
          competitor_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          descricao?: string | null
          familia?: string
          id?: string
          imagem_url?: string | null
          is_base?: boolean
          is_deleted?: boolean
          marca: string
          nome: string
          referencia?: string | null
          sku?: string | null
          source_date?: string | null
          source_file?: string | null
          source_page?: number | null
          status?: string
          tipo?: string | null
          updated_at?: string
        }
        Update: {
          categoria?: string
          company_id?: string
          competitor_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          descricao?: string | null
          familia?: string
          id?: string
          imagem_url?: string | null
          is_base?: boolean
          is_deleted?: boolean
          marca?: string
          nome?: string
          referencia?: string | null
          sku?: string | null
          source_date?: string | null
          source_file?: string | null
          source_page?: number | null
          status?: string
          tipo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_products_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "price_competitors"
            referencedColumns: ["id"]
          },
        ]
      }
      price_shares: {
        Row: {
          base_product_id: string | null
          company_id: string
          company_name: string | null
          created_at: string
          delivery_status: string
          id: string
          included_prices: boolean
          included_products_json: NonNullable<Json>
          message: string | null
          pdf_file_url: string | null
          pdf_version: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipient_phone: string | null
          share_channel: string
          shared_at: string
          shared_by: string | null
        }
        ComputedFields: never
        Insert: {
          base_product_id?: string | null
          company_id?: string
          company_name?: string | null
          created_at?: string
          delivery_status?: string
          id?: string
          included_prices?: boolean
          included_products_json?: NonNullable<Json>
          message?: string | null
          pdf_file_url?: string | null
          pdf_version?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          share_channel: string
          shared_at?: string
          shared_by?: string | null
        }
        Update: {
          base_product_id?: string | null
          company_id?: string
          company_name?: string | null
          created_at?: string
          delivery_status?: string
          id?: string
          included_prices?: boolean
          included_products_json?: NonNullable<Json>
          message?: string | null
          pdf_file_url?: string | null
          pdf_version?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          share_channel?: string
          shared_at?: string
          shared_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "price_shares_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "price_products"
            referencedColumns: ["id"]
          },
        ]
      }
      price_tables: {
        Row: {
          categoria: Database["public"]["Enums"]["price_table_categoria"]
          categoria_outra: string | null
          company_id: string
          competitor_id: string
          created_at: string
          created_by: string | null
          data_referencia: string
          file_mime: string | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          id: string
          observacoes: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: Database["public"]["Enums"]["price_table_categoria"]
          categoria_outra?: string | null
          company_id: string
          competitor_id: string
          created_at?: string
          created_by?: string | null
          data_referencia?: string
          file_mime?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          observacoes?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          categoria?: Database["public"]["Enums"]["price_table_categoria"]
          categoria_outra?: string | null
          company_id?: string
          competitor_id?: string
          created_at?: string
          created_by?: string | null
          data_referencia?: string
          file_mime?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          observacoes?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_tables_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "price_competitors"
            referencedColumns: ["id"]
          },
        ]
      }
      privacy_requests: {
        Row: {
          canal: string | null
          created_at: string
          descricao: string | null
          id: string
          metadata: Json | null
          prazo_legal_em: string | null
          respondida_em: string | null
          responsavel_id: string | null
          resposta: string | null
          status: string
          tipo: string
          titular_documento: string | null
          titular_email: string
          titular_nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canal?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          metadata?: Json | null
          prazo_legal_em?: string | null
          respondida_em?: string | null
          responsavel_id?: string | null
          resposta?: string | null
          status?: string
          tipo: string
          titular_documento?: string | null
          titular_email: string
          titular_nome: string
          updated_at?: string
        }
        Update: {
          canal?: string | null
          created_at?: string
          descricao?: string | null
          id?: string
          metadata?: Json | null
          prazo_legal_em?: string | null
          respondida_em?: string | null
          responsavel_id?: string | null
          resposta?: string | null
          status?: string
          tipo?: string
          titular_documento?: string | null
          titular_email?: string
          titular_nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      product_equivalences: {
        Row: {
          company_id: string | null
          competitor_product_id: string
          created_at: string
          grau: Database["public"]["Enums"]["equivalence_grade"]
          id: string
          observacoes: string | null
          own_product_id: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          competitor_product_id: string
          created_at?: string
          grau?: Database["public"]["Enums"]["equivalence_grade"]
          id?: string
          observacoes?: string | null
          own_product_id: string
        }
        Update: {
          company_id?: string | null
          competitor_product_id?: string
          created_at?: string
          grau?: Database["public"]["Enums"]["equivalence_grade"]
          id?: string
          observacoes?: string | null
          own_product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_equivalences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_equivalences_competitor_product_id_fkey"
            columns: ["competitor_product_id"]
            isOneToOne: false
            referencedRelation: "competitor_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_equivalences_own_product_id_fkey"
            columns: ["own_product_id"]
            isOneToOne: false
            referencedRelation: "own_products"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_company_id: string | null
          cargo: string | null
          company_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          nda_accepted_at: string | null
          nda_version: string | null
          observacoes: string | null
          phone: string | null
          regiao: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_company_id?: string | null
          cargo?: string | null
          company_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          nda_accepted_at?: string | null
          nda_version?: string | null
          observacoes?: string | null
          phone?: string | null
          regiao?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          active_company_id?: string | null
          cargo?: string | null
          company_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          nda_accepted_at?: string | null
          nda_version?: string | null
          observacoes?: string | null
          phone?: string | null
          regiao?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_company_id_fkey"
            columns: ["active_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_bi_uploads: {
        Row: {
          company_id: string
          created_at: string
          data_safe: NonNullable<Json>
          filename: string | null
          id: string
          periodo_label: string
          representative_id: string
          substituida_em: string | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          data_safe?: NonNullable<Json>
          filename?: string | null
          id?: string
          periodo_label: string
          representative_id: string
          substituida_em?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          data_safe?: NonNullable<Json>
          filename?: string | null
          id?: string
          periodo_label?: string
          representative_id?: string
          substituida_em?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rep_bi_uploads_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_performance_rows: {
        Row: {
          acompanhar: boolean
          categoria: string | null
          company_id: string
          created_at: string
          familia_pct: NonNullable<Json>
          id: string
          metas_cores: NonNullable<Json>
          metas_status: NonNullable<Json>
          observacao: string | null
          ordem: number
          razao_social: string
          total_pct: number | null
          total_pct_status: string | null
          upload_id: string
        }
        ComputedFields: never
        Insert: {
          acompanhar?: boolean
          categoria?: string | null
          company_id: string
          created_at?: string
          familia_pct?: NonNullable<Json>
          id?: string
          metas_cores?: NonNullable<Json>
          metas_status?: NonNullable<Json>
          observacao?: string | null
          ordem?: number
          razao_social: string
          total_pct?: number | null
          total_pct_status?: string | null
          upload_id: string
        }
        Update: {
          acompanhar?: boolean
          categoria?: string | null
          company_id?: string
          created_at?: string
          familia_pct?: NonNullable<Json>
          id?: string
          metas_cores?: NonNullable<Json>
          metas_status?: NonNullable<Json>
          observacao?: string | null
          ordem?: number
          razao_social?: string
          total_pct?: number | null
          total_pct_status?: string | null
          upload_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rep_performance_rows_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_performance_uploads: {
        Row: {
          atingimento_geral: number | null
          calculation_version: string
          categoria_participacao: NonNullable<Json>
          company_id: string
          created_at: string
          escala_percentual: NonNullable<Json>
          familia_atingimento_categoria: NonNullable<Json>
          familia_participacao_categoria: NonNullable<Json>
          familias: string[]
          filename: string | null
          id: string
          observacao: string | null
          origem: string
          periodo_fim: string | null
          periodo_inicio: string | null
          periodo_label: string
          representative_id: string
          substituida_em: string | null
          substituida_por: string | null
          updated_at: string
          updated_by: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          atingimento_geral?: number | null
          calculation_version?: string
          categoria_participacao?: NonNullable<Json>
          company_id: string
          created_at?: string
          escala_percentual?: NonNullable<Json>
          familia_atingimento_categoria?: NonNullable<Json>
          familia_participacao_categoria?: NonNullable<Json>
          familias?: string[]
          filename?: string | null
          id?: string
          observacao?: string | null
          origem?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label: string
          representative_id: string
          substituida_em?: string | null
          substituida_por?: string | null
          updated_at?: string
          updated_by?: string | null
          uploaded_by?: string | null
        }
        Update: {
          atingimento_geral?: number | null
          calculation_version?: string
          categoria_participacao?: NonNullable<Json>
          company_id?: string
          created_at?: string
          escala_percentual?: NonNullable<Json>
          familia_atingimento_categoria?: NonNullable<Json>
          familia_participacao_categoria?: NonNullable<Json>
          familias?: string[]
          filename?: string | null
          id?: string
          observacao?: string | null
          origem?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          periodo_label?: string
          representative_id?: string
          substituida_em?: string | null
          substituida_por?: string | null
          updated_at?: string
          updated_by?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rep_performance_uploads_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rep_performance_uploads_substituida_por_fkey"
            columns: ["substituida_por"]
            isOneToOne: false
            referencedRelation: "rep_performance_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_support_requests: {
        Row: {
          acao_trade_tipo: string | null
          card_id: string | null
          cliente: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          data_evento: string | null
          data_necessaria: string | null
          descricao: string | null
          id: string
          itens: NonNullable<Json>
          local: string | null
          publico_estimado: number | null
          representative_id: string
          respondido_em: string | null
          respondido_por: string | null
          resposta: string | null
          status: string
          tipo: string
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao_trade_tipo?: string | null
          card_id?: string | null
          cliente?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_evento?: string | null
          data_necessaria?: string | null
          descricao?: string | null
          id?: string
          itens?: NonNullable<Json>
          local?: string | null
          publico_estimado?: number | null
          representative_id: string
          respondido_em?: string | null
          respondido_por?: string | null
          resposta?: string | null
          status?: string
          tipo: string
          titulo: string
          updated_at?: string
        }
        Update: {
          acao_trade_tipo?: string | null
          card_id?: string | null
          cliente?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          data_evento?: string | null
          data_necessaria?: string | null
          descricao?: string | null
          id?: string
          itens?: NonNullable<Json>
          local?: string | null
          publico_estimado?: number | null
          representative_id?: string
          respondido_em?: string | null
          respondido_por?: string | null
          resposta?: string | null
          status?: string
          tipo?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rep_support_requests_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "kanban_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rep_support_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rep_support_requests_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
      representative_inputs: {
        Row: {
          abordagem_diferente: string | null
          acoes_faturamento: string | null
          ameacas: string | null
          company_id: string | null
          created_at: string
          cuidados: string | null
          familias_mais_compradas: string | null
          id: string
          immersion_id: string
          marcas_concorrentes: string | null
          motivo_compra: string | null
          negociacao: string | null
          oportunidades: string | null
          percepcao_marca: string | null
          perfil_comprador: string | null
          potencial_aumento: string | null
          submitted_at: string | null
          texto_livre: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          abordagem_diferente?: string | null
          acoes_faturamento?: string | null
          ameacas?: string | null
          company_id?: string | null
          created_at?: string
          cuidados?: string | null
          familias_mais_compradas?: string | null
          id?: string
          immersion_id: string
          marcas_concorrentes?: string | null
          motivo_compra?: string | null
          negociacao?: string | null
          oportunidades?: string | null
          percepcao_marca?: string | null
          perfil_comprador?: string | null
          potencial_aumento?: string | null
          submitted_at?: string | null
          texto_livre?: string | null
          updated_at?: string
        }
        Update: {
          abordagem_diferente?: string | null
          acoes_faturamento?: string | null
          ameacas?: string | null
          company_id?: string | null
          created_at?: string
          cuidados?: string | null
          familias_mais_compradas?: string | null
          id?: string
          immersion_id?: string
          marcas_concorrentes?: string | null
          motivo_compra?: string | null
          negociacao?: string | null
          oportunidades?: string | null
          percepcao_marca?: string | null
          perfil_comprador?: string | null
          potencial_aumento?: string | null
          submitted_at?: string | null
          texto_livre?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "representative_inputs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "representative_inputs_immersion_id_fkey"
            columns: ["immersion_id"]
            isOneToOne: false
            referencedRelation: "immersions"
            referencedColumns: ["id"]
          },
        ]
      }
      representatives: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          nome: string
          observacoes: string | null
          outras_marcas: string | null
          regiao: string | null
          representacao: string | null
          telefone: string | null
          tempo_relacionamento: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          outras_marcas?: string | null
          regiao?: string | null
          representacao?: string | null
          telefone?: string | null
          tempo_relacionamento?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          outras_marcas?: string | null
          regiao?: string | null
          representacao?: string | null
          telefone?: string | null
          tempo_relacionamento?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "representatives_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          allowed: boolean
          created_at: string
          nav_key: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          nav_key: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          nav_key?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      roteiro_perfis: {
        Row: {
          company_id: string | null
          created_at: string
          perfil: string
          roteiro_id: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          perfil: string
          roteiro_id: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          perfil?: string
          roteiro_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roteiro_perfis_roteiro_id_fkey"
            columns: ["roteiro_id"]
            isOneToOne: false
            referencedRelation: "roteiros"
            referencedColumns: ["id"]
          },
        ]
      }
      roteiros: {
        Row: {
          ativo: boolean
          company_id: string
          created_at: string
          descricao: string | null
          id: string
          nome: string
          perfil_alvo: string | null
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          company_id: string
          created_at?: string
          descricao?: string | null
          id?: string
          nome: string
          perfil_alvo?: string | null
          updated_at?: string
          versao?: number
        }
        Update: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          nome?: string
          perfil_alvo?: string | null
          updated_at?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "roteiros_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      security_audit_checks: {
        Row: {
          audit_id: string
          categoria: string
          chave: string
          created_at: string
          descricao: string | null
          evidencia: Json | null
          id: string
          peso: number
          recomendacao: string | null
          severidade: string
          status: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          audit_id: string
          categoria: string
          chave: string
          created_at?: string
          descricao?: string | null
          evidencia?: Json | null
          id?: string
          peso?: number
          recomendacao?: string | null
          severidade?: string
          status: string
          titulo: string
        }
        Update: {
          audit_id?: string
          categoria?: string
          chave?: string
          created_at?: string
          descricao?: string | null
          evidencia?: Json | null
          id?: string
          peso?: number
          recomendacao?: string | null
          severidade?: string
          status?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "security_audit_checks_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "security_audits"
            referencedColumns: ["id"]
          },
        ]
      }
      security_audits: {
        Row: {
          checks_atencao: number | null
          checks_critico: number | null
          checks_nao_verificado: number | null
          checks_ok: number | null
          concluido_em: string | null
          created_at: string
          duracao_ms: number | null
          erro: string | null
          escopo: string
          id: string
          indice_seguranca: number | null
          iniciado_em: string
          iniciado_por: string | null
          resultado: Json | null
          status: string
          total_checks: number | null
        }
        ComputedFields: never
        Insert: {
          checks_atencao?: number | null
          checks_critico?: number | null
          checks_nao_verificado?: number | null
          checks_ok?: number | null
          concluido_em?: string | null
          created_at?: string
          duracao_ms?: number | null
          erro?: string | null
          escopo?: string
          id?: string
          indice_seguranca?: number | null
          iniciado_em?: string
          iniciado_por?: string | null
          resultado?: Json | null
          status?: string
          total_checks?: number | null
        }
        Update: {
          checks_atencao?: number | null
          checks_critico?: number | null
          checks_nao_verificado?: number | null
          checks_ok?: number | null
          concluido_em?: string | null
          created_at?: string
          duracao_ms?: number | null
          erro?: string | null
          escopo?: string
          id?: string
          indice_seguranca?: number | null
          iniciado_em?: string
          iniciado_por?: string | null
          resultado?: Json | null
          status?: string
          total_checks?: number | null
        }
        Relationships: []
      }
      security_events: {
        Row: {
          acao: string | null
          categoria: string | null
          correlation_id: string | null
          id: string
          ip: string | null
          metadata: Json | null
          nivel_risco: string | null
          ocorrido_em: string
          recurso: string | null
          resultado: string | null
          sessao_id: string | null
          tipo: string
          user_agent: string | null
          usuario_email: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          acao?: string | null
          categoria?: string | null
          correlation_id?: string | null
          id?: string
          ip?: string | null
          metadata?: Json | null
          nivel_risco?: string | null
          ocorrido_em?: string
          recurso?: string | null
          resultado?: string | null
          sessao_id?: string | null
          tipo: string
          user_agent?: string | null
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Update: {
          acao?: string | null
          categoria?: string | null
          correlation_id?: string | null
          id?: string
          ip?: string | null
          metadata?: Json | null
          nivel_risco?: string | null
          ocorrido_em?: string
          recurso?: string | null
          resultado?: string | null
          sessao_id?: string | null
          tipo?: string
          user_agent?: string | null
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Relationships: []
      }
      security_incidents: {
        Row: {
          categoria: string | null
          causa: string | null
          comunicacoes: string | null
          contencao: string | null
          created_at: string
          dados_afetados: string | null
          descricao: string | null
          evidencias: Json | null
          gravidade: string
          id: string
          numero: number
          ocorrido_em: string
          organizacoes_afetadas: Json | null
          origem: string | null
          plano_correcao: string | null
          responsavel: string | null
          sistemas_afetados: string | null
          status: string
          timeline: NonNullable<Json>
          titulo: string
          updated_at: string
          usuarios_afetados: Json | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          causa?: string | null
          comunicacoes?: string | null
          contencao?: string | null
          created_at?: string
          dados_afetados?: string | null
          descricao?: string | null
          evidencias?: Json | null
          gravidade?: string
          id?: string
          numero?: number
          ocorrido_em?: string
          organizacoes_afetadas?: Json | null
          origem?: string | null
          plano_correcao?: string | null
          responsavel?: string | null
          sistemas_afetados?: string | null
          status?: string
          timeline?: NonNullable<Json>
          titulo: string
          updated_at?: string
          usuarios_afetados?: Json | null
        }
        Update: {
          categoria?: string | null
          causa?: string | null
          comunicacoes?: string | null
          contencao?: string | null
          created_at?: string
          dados_afetados?: string | null
          descricao?: string | null
          evidencias?: Json | null
          gravidade?: string
          id?: string
          numero?: number
          ocorrido_em?: string
          organizacoes_afetadas?: Json | null
          origem?: string | null
          plano_correcao?: string | null
          responsavel?: string | null
          sistemas_afetados?: string | null
          status?: string
          timeline?: NonNullable<Json>
          titulo?: string
          updated_at?: string
          usuarios_afetados?: Json | null
        }
        Relationships: []
      }
      security_risks: {
        Row: {
          categoria: string
          created_at: string
          dados_afetados: string | null
          data_correcao: string | null
          data_identificacao: string
          descricao: string | null
          evidencias: Json | null
          gravidade: string
          id: string
          impacto: string | null
          origem: string | null
          prazo: string | null
          probabilidade: string | null
          recomendacao: string | null
          responsavel: string | null
          sistema_afetado: string | null
          status: string
          titulo: string
          updated_at: string
          validacao_em: string | null
          validacao_por: string | null
        }
        ComputedFields: never
        Insert: {
          categoria: string
          created_at?: string
          dados_afetados?: string | null
          data_correcao?: string | null
          data_identificacao?: string
          descricao?: string | null
          evidencias?: Json | null
          gravidade?: string
          id?: string
          impacto?: string | null
          origem?: string | null
          prazo?: string | null
          probabilidade?: string | null
          recomendacao?: string | null
          responsavel?: string | null
          sistema_afetado?: string | null
          status?: string
          titulo: string
          updated_at?: string
          validacao_em?: string | null
          validacao_por?: string | null
        }
        Update: {
          categoria?: string
          created_at?: string
          dados_afetados?: string | null
          data_correcao?: string | null
          data_identificacao?: string
          descricao?: string | null
          evidencias?: Json | null
          gravidade?: string
          id?: string
          impacto?: string | null
          origem?: string | null
          prazo?: string | null
          probabilidade?: string | null
          recomendacao?: string | null
          responsavel?: string | null
          sistema_afetado?: string | null
          status?: string
          titulo?: string
          updated_at?: string
          validacao_em?: string | null
          validacao_por?: string | null
        }
        Relationships: []
      }
      security_settings: {
        Row: {
          alert_emails: string[]
          created_at: string
          extensoes_permitidas: string[]
          id: string
          link_expiration_seconds: number
          log_retention_days: number
          max_login_attempts: number
          max_upload_mb: number
          mfa_required_admin: boolean
          min_password_length: number
          retention_days: number
          session_timeout_minutes: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alert_emails?: string[]
          created_at?: string
          extensoes_permitidas?: string[]
          id?: string
          link_expiration_seconds?: number
          log_retention_days?: number
          max_login_attempts?: number
          max_upload_mb?: number
          mfa_required_admin?: boolean
          min_password_length?: number
          retention_days?: number
          session_timeout_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alert_emails?: string[]
          created_at?: string
          extensoes_permitidas?: string[]
          id?: string
          link_expiration_seconds?: number
          log_retention_days?: number
          max_login_attempts?: number
          max_upload_mb?: number
          mfa_required_admin?: boolean
          min_password_length?: number
          retention_days?: number
          session_timeout_minutes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sessao_capitulo_itens: {
        Row: {
          campos: NonNullable<Json>
          company_id: string | null
          confianca_ia: number | null
          created_at: string
          id: string
          item_ref_id: string | null
          item_tipo: string | null
          origem: string
          revisado_humano: boolean
          sessao_capitulo_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campos?: NonNullable<Json>
          company_id?: string | null
          confianca_ia?: number | null
          created_at?: string
          id?: string
          item_ref_id?: string | null
          item_tipo?: string | null
          origem: string
          revisado_humano?: boolean
          sessao_capitulo_id: string
          updated_at?: string
        }
        Update: {
          campos?: NonNullable<Json>
          company_id?: string | null
          confianca_ia?: number | null
          created_at?: string
          id?: string
          item_ref_id?: string | null
          item_tipo?: string | null
          origem?: string
          revisado_humano?: boolean
          sessao_capitulo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessao_capitulo_itens_sessao_capitulo_id_fkey"
            columns: ["sessao_capitulo_id"]
            isOneToOne: false
            referencedRelation: "sessao_capitulos"
            referencedColumns: ["id"]
          },
        ]
      }
      sessao_capitulos: {
        Row: {
          capitulo_id: string
          company_id: string
          created_at: string
          id: string
          leitura_estrategica: string | null
          origem: string
          resposta_texto: string | null
          revisado_em: string | null
          revisado_por: string | null
          sessao_id: string
          sintese: NonNullable<Json>
          status_revisao: Database["public"]["Enums"]["capitulo_status_revisao"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          capitulo_id: string
          company_id: string
          created_at?: string
          id?: string
          leitura_estrategica?: string | null
          origem?: string
          resposta_texto?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          sessao_id: string
          sintese?: NonNullable<Json>
          status_revisao?: Database["public"]["Enums"]["capitulo_status_revisao"]
          updated_at?: string
        }
        Update: {
          capitulo_id?: string
          company_id?: string
          created_at?: string
          id?: string
          leitura_estrategica?: string | null
          origem?: string
          resposta_texto?: string | null
          revisado_em?: string | null
          revisado_por?: string | null
          sessao_id?: string
          sintese?: NonNullable<Json>
          status_revisao?: Database["public"]["Enums"]["capitulo_status_revisao"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessao_capitulos_capitulo_id_fkey"
            columns: ["capitulo_id"]
            isOneToOne: false
            referencedRelation: "capitulos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessao_capitulos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessao_capitulos_sessao_id_fkey"
            columns: ["sessao_id"]
            isOneToOne: false
            referencedRelation: "interviews"
            referencedColumns: ["id"]
          },
        ]
      }
      session_notes: {
        Row: {
          author_id: string
          author_name: string | null
          content: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name?: string | null
          content: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          author_name?: string | null
          content?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      terms_acceptances: {
        Row: {
          acceptance_type: string
          accepted_at: string
          created_at: string
          id: string
          ip_address: string | null
          revocation_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          session_id: string | null
          terms_version_id: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acceptance_type: string
          accepted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id?: string | null
          terms_version_id: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          acceptance_type?: string
          accepted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id?: string | null
          terms_version_id?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "terms_acceptances_terms_version_id_fkey"
            columns: ["terms_version_id"]
            isOneToOne: false
            referencedRelation: "terms_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      terms_versions: {
        Row: {
          change_summary: string | null
          content: string
          created_at: string
          created_by: string | null
          effective_at: string
          id: string
          is_active: boolean
          published_at: string
          published_by: string | null
          requires_new_acceptance: boolean
          summary_content: string | null
          title: string
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          change_summary?: string | null
          content: string
          created_at?: string
          created_by?: string | null
          effective_at?: string
          id?: string
          is_active?: boolean
          published_at?: string
          published_by?: string | null
          requires_new_acceptance?: boolean
          summary_content?: string | null
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          change_summary?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          effective_at?: string
          id?: string
          is_active?: boolean
          published_at?: string
          published_by?: string | null
          requires_new_acceptance?: boolean
          summary_content?: string | null
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      trade_action_clients: {
        Row: {
          action_id: string
          client_id: string
          company_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action_id: string
          client_id: string
          company_id?: string
          created_at?: string
          id?: string
        }
        Update: {
          action_id?: string
          client_id?: string
          company_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_action_clients_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "trade_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_action_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_actions: {
        Row: {
          cidade: string | null
          company_id: string
          cost_center_id: string | null
          created_at: string
          created_by: string
          data_fim: string | null
          data_inicio: string
          descricao: string | null
          horario: string | null
          id: string
          representative_id: string | null
          responsavel_id: string | null
          status: string
          tipo_acao: string
          tipo_acao_outro: string | null
          trip_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cidade?: string | null
          company_id?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string
          data_fim?: string | null
          data_inicio: string
          descricao?: string | null
          horario?: string | null
          id?: string
          representative_id?: string | null
          responsavel_id?: string | null
          status?: string
          tipo_acao: string
          tipo_acao_outro?: string | null
          trip_id?: string | null
          updated_at?: string
        }
        Update: {
          cidade?: string | null
          company_id?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string
          data_fim?: string | null
          data_inicio?: string
          descricao?: string | null
          horario?: string | null
          id?: string
          representative_id?: string | null
          responsavel_id?: string | null
          status?: string
          tipo_acao?: string
          tipo_acao_outro?: string | null
          trip_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trade_actions_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "trade_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_actions_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_actions_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trade_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_cost_centers: {
        Row: {
          ativo: boolean
          company_id: string
          created_at: string
          descricao: string | null
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          descricao?: string | null
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      trade_investment_allocations: {
        Row: {
          client_id: string
          company_id: string
          created_at: string
          id: string
          investment_id: string
          valor_planejado: number
          valor_realizado: number | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          company_id?: string
          created_at?: string
          id?: string
          investment_id: string
          valor_planejado?: number
          valor_realizado?: number | null
        }
        Update: {
          client_id?: string
          company_id?: string
          created_at?: string
          id?: string
          investment_id?: string
          valor_planejado?: number
          valor_realizado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trade_investment_allocations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_investment_allocations_investment_id_fkey"
            columns: ["investment_id"]
            isOneToOne: false
            referencedRelation: "trade_investments"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_investment_categories: {
        Row: {
          ativo: boolean
          company_id: string
          created_at: string
          id: string
          nome: string
          rateavel: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          id?: string
          nome: string
          rateavel?: boolean
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          company_id?: string
          created_at?: string
          id?: string
          nome?: string
          rateavel?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      trade_investments: {
        Row: {
          action_id: string | null
          anexo_path: string | null
          category_id: string | null
          company_id: string
          cost_center_id: string | null
          created_at: string
          created_by: string
          data: string | null
          descricao: string
          id: string
          observacao: string | null
          rateado: boolean
          status: string
          trip_id: string | null
          updated_at: string
          valor_planejado: number
          valor_realizado: number | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          anexo_path?: string | null
          category_id?: string | null
          company_id?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string
          data?: string | null
          descricao: string
          id?: string
          observacao?: string | null
          rateado?: boolean
          status?: string
          trip_id?: string | null
          updated_at?: string
          valor_planejado?: number
          valor_realizado?: number | null
        }
        Update: {
          action_id?: string | null
          anexo_path?: string | null
          category_id?: string | null
          company_id?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string
          data?: string | null
          descricao?: string
          id?: string
          observacao?: string | null
          rateado?: boolean
          status?: string
          trip_id?: string | null
          updated_at?: string
          valor_planejado?: number
          valor_realizado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trade_investments_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "trade_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_investments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "trade_investment_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_investments_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "trade_cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trade_investments_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trade_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trade_trips: {
        Row: {
          cidade: string | null
          company_id: string
          created_at: string
          created_by: string
          data_fim: string | null
          data_inicio: string
          id: string
          observacoes: string | null
          responsavel_id: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cidade?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          data_fim?: string | null
          data_inicio: string
          id?: string
          observacoes?: string | null
          responsavel_id?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          cidade?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          data_fim?: string | null
          data_inicio?: string
          id?: string
          observacoes?: string | null
          responsavel_id?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      transcricoes: {
        Row: {
          created_at: string
          id: string
          texto: string
          titulo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          texto: string
          titulo: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          texto?: string
          titulo?: string
          user_id?: string
        }
        Relationships: []
      }
      user_nav_permissions: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          nav_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          nav_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          nav_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
      visao_rep_reports: {
        Row: {
          company_id: string | null
          content_hash: string | null
          created_at: string
          created_by: string | null
          creation_mode: string
          data: NonNullable<Json>
          id: string
          import_date: string | null
          imported_by: string | null
          region: string | null
          representative_id: string | null
          representative_name: string
          schema_version: string
          source_file_kept: boolean
          source_file_name: string | null
          titulo: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          creation_mode?: string
          data?: NonNullable<Json>
          id?: string
          import_date?: string | null
          imported_by?: string | null
          region?: string | null
          representative_id?: string | null
          representative_name: string
          schema_version?: string
          source_file_kept?: boolean
          source_file_name?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          content_hash?: string | null
          created_at?: string
          created_by?: string | null
          creation_mode?: string
          data?: NonNullable<Json>
          id?: string
          import_date?: string | null
          imported_by?: string | null
          region?: string | null
          representative_id?: string | null
          representative_name?: string
          schema_version?: string
          source_file_kept?: boolean
          source_file_name?: string | null
          titulo?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visao_rep_reports_representative_id_fkey"
            columns: ["representative_id"]
            isOneToOne: false
            referencedRelation: "representatives"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_anonymize_profile: {
        Args: { _justificativa: string; _target_user_id: string }
        Returns: undefined
      }
      admin_conformidade_kpis: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_list_terms_conformidade: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_at: string
          accepted_version: string
          active_version: string
          email: string
          full_name: string
          last_login_ack_at: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          user_id: string
        }[]
      }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          banned_until: string
          created_at: string
          email: string
          full_name: string
          id: string
          last_sign_in_at: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      admin_log_purge_action: {
        Args: {
          _error?: string
          _justificativa: string
          _metadata?: Json
          _request_type: string
          _status?: string
          _target_user_id: string
        }
        Returns: string
      }
      admin_log_session_revocation: {
        Args: { _justificativa: string; _target_user_id: string }
        Returns: string
      }
      admin_mfa_start_enforcement: {
        Args: { _grace_days?: number }
        Returns: Json
      }
      assert_aal2: { Args: Record<PropertyKey, never>; Returns: boolean }
      brain_purge_expired: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      compute_bi_shares: { Args: { _rep_id: string }; Returns: Json }
      confirm_performance_goal_link: {
        Args: { _client_id: string; _row_id: string }
        Returns: Json
      }
      current_company_id: { Args: Record<PropertyKey, never>; Returns: string }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      edit_performance_goal_comment: {
        Args: {
          _comentario: string
          _contexto: string
          _data_input: string
          _id: string
          _inputado_por: string
        }
        Returns: {
          author_id: string
          author_name: string | null
          cliente_key: string
          comentario: string
          company_id: string
          contexto: string
          created_at: string
          data_input: string
          edicoes: NonNullable<Json>
          edited_at: string | null
          edited_by: string | null
          edited_by_name: string | null
          familia: string
          id: string
          inputado_por: string
          replaced_at: string | null
          replaced_by: string | null
          representative_id: string
        }
        SetofOptions: {
          from: "*"
          to: "performance_goal_comments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      extend_performance_goal_cycle: {
        Args: { _row_id: string }
        Returns: Json
      }
      get_active_form_by_slug: {
        Args: { _slug: string }
        Returns: {
          id: string
          schema: Json
          title: string
        }[]
      }
      get_admin_mfa_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          current_aal: string
          days_left: number
          deadline: string
          enforcement_started_at: string
          grace_active: boolean
          has_verified_factor: boolean
          is_admin: boolean
          must_enroll_now: boolean
        }[]
      }
      get_immersion_by_token: {
        Args: { _token: string }
        Returns: {
          already_submitted: boolean
          client_name: string
          expires_at: string
          immersion_id: string
          representative_name: string
          titulo: string
        }[]
      }
      get_my_terms_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_effective_at: string
          active_published_at: string
          active_version: string
          active_version_id: string
          last_accepted_at: string
          last_accepted_version: string
          status: string
        }[]
      }
      get_newline_carteira: {
        Args: {
          _fim: string
          _inicio: string
          _representative_id: string
          _upload_id?: string
        }
        Returns: Json
      }
      get_newline_performance: { Args: { _upload_id: string }; Returns: Json }
      get_performance_goal_categoria_base: {
        Args: { _row_id: string }
        Returns: Json
      }
      get_performance_goal_comments: {
        Args: { _row_id: string }
        Returns: {
          author_id: string
          author_name: string | null
          cliente_key: string
          comentario: string
          company_id: string
          contexto: string
          created_at: string
          data_input: string
          edicoes: NonNullable<Json>
          edited_at: string | null
          edited_by: string | null
          edited_by_name: string | null
          familia: string
          id: string
          inputado_por: string
          replaced_at: string | null
          replaced_by: string | null
          representative_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "performance_goal_comments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_performance_goal_investigation: {
        Args: { _row_id: string }
        Returns: Json
      }
      get_performance_goal_minimums: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_performance_goals: { Args: { _row_id: string }; Returns: Json }
      get_performance_goals_bi: { Args: { _row_ids: string[] }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      internal_ticket_apply_requester_validation: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      internal_ticket_can_access: {
        Args: { _ticket_id: string; _user_id: string }
        Returns: boolean
      }
      internal_ticket_claim_relay: {
        Args: { p_relay_id: string }
        Returns: Json
      }
      internal_ticket_claim_webhook: {
        Args: {
          p_event_type: string
          p_provider_email_id: string
          p_provider_event_id: string
          p_raw_payload: Json
        }
        Returns: Json
      }
      internal_ticket_create_atomic: {
        Args: {
          p_category_id: string
          p_client_id: string
          p_commercial_owner_user_id: string
          p_company_id: string
          p_description: string
          p_outbox_idempotency_key_prefix: string
          p_outbox_message_id: string
          p_outbox_sender: string
          p_priority: Database["public"]["Enums"]["internal_ticket_priority"]
          p_product_ids: string[]
          p_sector_id: string
          p_sla_first_response_due_at: string
          p_sla_first_response_minutes: number
          p_sla_resolution_due_at: string
          p_sla_resolution_minutes: number
          p_title: string
          p_user_id: string
        }
        Returns: Json
      }
      internal_ticket_create_atomic_authenticated: {
        Args: {
          p_category_id: string
          p_client_id: string
          p_commercial_owner_user_id: string
          p_description: string
          p_priority: Database["public"]["Enums"]["internal_ticket_priority"]
          p_product_ids: string[]
          p_sector_id: string
          p_title: string
        }
        Returns: Json
      }
      internal_ticket_email_outbox_increment_attempt: {
        Args: { p_idempotency_key: string }
        Returns: undefined
      }
      internal_ticket_fail_webhook: {
        Args: { p_error: string; p_event_id: string; p_lease_token: string }
        Returns: undefined
      }
      internal_ticket_finish_relay: {
        Args: {
          p_error?: string
          p_lease_token: string
          p_provider_message_id: string
          p_relay_id: string
        }
        Returns: Json
      }
      internal_ticket_issue_requester_validation_tokens: {
        Args: {
          p_confirm_token_hash: string
          p_expires_at: string
          p_ticket_id: string
          p_unresolved_token_hash: string
        }
        Returns: Json
      }
      internal_ticket_mark_send_failure_authenticated: {
        Args: {
          p_attempt_token: string
          p_error_message: string
          p_ticket_id: string
        }
        Returns: Json
      }
      internal_ticket_mark_send_success_authenticated: {
        Args: {
          p_attempt_token: string
          p_provider_message_id: string
          p_ticket_id: string
        }
        Returns: Json
      }
      internal_ticket_module_role: {
        Args: { _user_id: string }
        Returns: boolean
      }
      internal_ticket_prepare_send_authenticated: {
        Args: { p_ticket_id: string }
        Returns: Json
      }
      internal_ticket_prepare_send_authenticated_base: {
        Args: { p_ticket_id: string }
        Returns: Json
      }
      internal_ticket_process_inbound: {
        Args: {
          p_authentication: Json
          p_cc: string[]
          p_clean_text: string
          p_direct_participants: Json
          p_event_id: string
          p_headers: Json
          p_html_original: string
          p_html_sanitized: string
          p_in_reply_to: string
          p_lease_token: string
          p_message_id: string
          p_provider_email_id: string
          p_quarantine_reason: string
          p_received_at: string
          p_references: string[]
          p_reply_domain: string
          p_sender_email: string
          p_sender_name: string
          p_subject: string
          p_text: string
          p_ticket_id: string
          p_to: string[]
        }
        Returns: Json
      }
      internal_ticket_quarantine_webhook: {
        Args: { p_event_id: string; p_lease_token: string; p_reason: string }
        Returns: undefined
      }
      internal_ticket_reassign_authenticated: {
        Args: { p_reason?: string; p_ticket_id: string; p_to_sector_id: string }
        Returns: Json
      }
      internal_ticket_record_opening_message_authenticated: {
        Args: { p_ticket_id: string }
        Returns: undefined
      }
      internal_ticket_sync_sector_participants: {
        Args: { p_sector_id: string; p_ticket_id: string }
        Returns: undefined
      }
      internal_ticket_update_status_authenticated: {
        Args: {
          p_observation?: string
          p_ticket_id: string
          p_to_status: Database["public"]["Enums"]["internal_ticket_status"]
        }
        Returns: Json
      }
      is_admin_or_gestor: { Args: { _user_id: string }; Returns: boolean }
      is_external_rep: { Args: { _user_id: string }; Returns: boolean }
      is_total_row: { Args: { _name: string }; Returns: boolean }
      kanban_can_access_board: {
        Args: { _board_id: string; _user_id: string }
        Returns: boolean
      }
      kanban_can_access_card: {
        Args: { _card_id: string; _user_id: string }
        Returns: boolean
      }
      kanban_is_workspace_member: {
        Args: { _user_id: string; _workspace_id: string }
        Returns: boolean
      }
      kanban_notify: {
        Args: {
          _board_id: string
          _body: string
          _card_id: string
          _title: string
          _type: string
          _user_id: string
        }
        Returns: string
      }
      kanban_workspace_role: {
        Args: { _user_id: string; _workspace_id: string }
        Returns: Database["public"]["Enums"]["kanban_member_role"]
      }
      list_storage_objects: {
        Args: Record<PropertyKey, never>
        Returns: {
          bucket_id: string
          mimetype: string
          name: string
          size: number
          updated_at: string
        }[]
      }
      log_auth_failure: {
        Args: { _email: string; _metadata?: Json; _reason?: string }
        Returns: string
      }
      log_mfa_event: {
        Args: {
          _event: Database["public"]["Enums"]["admin_mfa_event"]
          _metadata?: Json
          _target_user?: string
        }
        Returns: string
      }
      log_performance_import: { Args: { _payload: Json }; Returns: string }
      log_security_event: {
        Args: {
          _acao?: string
          _metadata?: Json
          _nivel_risco?: string
          _recurso?: string
          _resultado?: string
          _tipo: string
        }
        Returns: string
      }
      log_sensitive_access: {
        Args: {
          _acao: string
          _metadata?: Json
          _nivel_risco?: string
          _recurso: string
        }
        Returns: string
      }
      metas_vincular_ciclos_lote: {
        Args: {
          _ator: string
          _company: string
          _decisoes: Json
          _vinculos: Json
        }
        Returns: Json
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      newline_admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      newline_apply_source: {
        Args: {
          _fonte: string
          _motivo?: string
          _representative_id: string
          _upload_id?: string
        }
        Returns: Json
      }
      newline_consolidadores: {
        Args: { _cod_representante?: number; _somente_pendentes?: boolean }
        Returns: Json
      }
      newline_request_sync: {
        Args: {
          _cod_representante?: number
          _fim: string
          _inicio: string
          _tipo: string
        }
        Returns: string
      }
      newline_set_client_link: {
        Args: {
          _agrupamento: string
          _client_id?: string
          _cod_cliente: number
          _observacao?: string
          _status: string
        }
        Returns: undefined
      }
      newline_set_config: {
        Args: { _regra_entrega_futura: string }
        Returns: undefined
      }
      newline_set_rep_map: {
        Args: {
          _ativo?: boolean
          _cod_representante: number
          _representative_id: string
        }
        Returns: undefined
      }
      newline_set_rep_tipo: {
        Args: { _cod_representante: number; _tipo: string }
        Returns: undefined
      }
      newline_svc_auto_enabled: { Args: { _company: string }; Returns: boolean }
      newline_svc_auto_map_reps: { Args: { _company: string }; Returns: Json }
      newline_svc_base_upload: { Args: { _upload_id: string }; Returns: Json }
      newline_svc_certificar_recorte: {
        Args: {
          _cod_representante: number
          _company: string
          _competencia: string
          _extraido_em: string
          _itens: Json
          _sha256: string
        }
        Returns: Json
      }
      newline_svc_claim_runs: {
        Args: { _worker: string }
        Returns: {
          clientes_gravados: number | null
          cod_representante: number | null
          company_id: string
          competencia_fim: string
          competencia_inicio: string
          erros: NonNullable<Json>
          finalizado_em: string | null
          id: string
          iniciado_em: string | null
          itens_alterados: number | null
          itens_ausentes: number | null
          itens_gravados: number | null
          linhas_lidas: number | null
          resultado: NonNullable<Json>
          solicitado_em: string
          solicitado_por: string | null
          status: string
          tipo: string
          uploads_regenerados: number | null
          worker: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "newline_sync_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      newline_svc_classificar_reps: {
        Args: { _company: string }
        Returns: number
      }
      newline_svc_clientes: { Args: { _company: string }; Returns: Json }
      newline_svc_clientes_pf: {
        Args: { _cod_representante: number; _representative_id: string }
        Returns: Json
      }
      newline_svc_create_run: {
        Args: {
          _cod_representante?: number
          _company: string
          _fim: string
          _inicio: string
          _tipo: string
          _worker: string
        }
        Returns: {
          clientes_gravados: number | null
          cod_representante: number | null
          company_id: string
          competencia_fim: string
          competencia_inicio: string
          erros: NonNullable<Json>
          finalizado_em: string | null
          id: string
          iniciado_em: string | null
          itens_alterados: number | null
          itens_ausentes: number | null
          itens_gravados: number | null
          linhas_lidas: number | null
          resultado: NonNullable<Json>
          solicitado_em: string
          solicitado_por: string | null
          status: string
          tipo: string
          uploads_regenerados: number | null
          worker: string | null
        }
        SetofOptions: {
          from: "*"
          to: "newline_sync_runs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      newline_svc_decisoes: { Args: { _company: string }; Returns: Json }
      newline_svc_entrega_futura: {
        Args: {
          _cod_representante: number
          _company: string
          _fim: string
          _inicio: string
        }
        Returns: {
          cod_cliente: number
          competencia: string
          entrega_futura: string
          filial: number
          pedidos: string
          tipo_doc: number
          valor: number
        }[]
      }
      newline_svc_fat_agregado: {
        Args: {
          _cod_representante: number
          _company: string
          _fim: string
          _inicio: string
          _regra?: string
        }
        Returns: {
          cod_cliente: number
          competencia: string
          familia: string
          itens: number
          valor: number
        }[]
      }
      newline_svc_fat_consolidado: {
        Args: {
          _cod_representante: number
          _company: string
          _fim: string
          _inicio: string
          _regra?: string
        }
        Returns: {
          cod_cliente: number
          cod_representante: number
          competencia: string
          consolidador: number
          corporativo: boolean
          familia: string
          sem_cadastro: boolean
          valor: number
        }[]
      }
      newline_svc_finish_run: {
        Args: { _resumo: Json; _run: string; _status: string }
        Returns: undefined
      }
      newline_svc_ingest_clientes: {
        Args: { _clientes: Json; _company: string }
        Returns: Json
      }
      newline_svc_ingest_itens: {
        Args: { _company: string; _itens: Json; _run: string }
        Returns: Json
      }
      newline_svc_mark_absent: {
        Args: {
          _cod_representante?: number
          _company: string
          _fim: string
          _inicio: string
          _run: string
        }
        Returns: number
      }
      newline_svc_monthly_goals: {
        Args: { _competencia: string; _upload_id: string }
        Returns: Json
      }
      newline_svc_reps_newline: {
        Args: { _company: string }
        Returns: {
          cod_representante: number
          representative_id: string
          upload_manual_id: string
        }[]
      }
      newline_svc_store_upload: { Args: { _payload: Json }; Returns: Json }
      newline_svc_totais: {
        Args: { _company: string; _fim: string; _inicio: string }
        Returns: {
          cod_representante: number
          competencia: string
          itens: number
          notas: number
          valor: number
        }[]
      }
      performance_goal_ai_comparaveis: {
        Args: { _cat: string; _company: string; _key: string; _regiao: string }
        Returns: Json
      }
      performance_goal_ai_context: { Args: { _row_id: string }; Returns: Json }
      performance_goal_comment_author: {
        Args: { _uid: string }
        Returns: string
      }
      performance_goal_current_cycle: {
        Args: { _ctx: Json }
        Returns: {
          categoria: string | null
          client_id: string | null
          cliente_key: string
          company_id: string
          created_at: string
          created_by: string | null
          fim: string
          id: string
          inicio: string
          razao_social: string
          renovado_de: string | null
          representative_id: string
          updated_at: string
          updated_by: string | null
          vinculo_confirmado_em: string | null
          vinculo_confirmado_por: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "performance_goal_cycles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      performance_goal_ensure_cycle: {
        Args: { _actor: string; _ctx: Json }
        Returns: {
          categoria: string | null
          client_id: string | null
          cliente_key: string
          company_id: string
          created_at: string
          created_by: string | null
          fim: string
          id: string
          inicio: string
          razao_social: string
          renovado_de: string | null
          representative_id: string
          updated_at: string
          updated_by: string | null
          vinculo_confirmado_em: string | null
          vinculo_confirmado_por: string | null
        }
        SetofOptions: {
          from: "*"
          to: "performance_goal_cycles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      performance_goal_lock: { Args: { _ctx: Json }; Returns: undefined }
      performance_goal_month: { Args: { _d?: string }; Returns: string }
      performance_goal_review_state: {
        Args: { _row_id: string }
        Returns: Json
      }
      performance_goal_row_context: { Args: { _row_id: string }; Returns: Json }
      performance_goal_semestre_inicio: {
        Args: { _d: string }
        Returns: string
      }
      performance_goal_staff_ctx: { Args: { _row_id: string }; Returns: Json }
      performance_goal_state: {
        Args: { _ctx: Json; _staff: boolean }
        Returns: Json
      }
      reactivate_last_performance_upload: {
        Args: { _rep_id: string }
        Returns: Json
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      record_login_acknowledgement: {
        Args: { _session_id?: string; _user_agent?: string }
        Returns: string
      }
      record_performance_goal_ai_suggestions: {
        Args: { _modelo: string; _row_id: string; _sugestoes: Json }
        Returns: Json
      }
      record_terms_acceptance: {
        Args: { _session_id?: string; _user_agent?: string }
        Returns: string
      }
      renew_performance_goal_cycle: {
        Args: { _meses: number; _row_id: string }
        Returns: Json
      }
      reopen_performance_goal_review: {
        Args: { _row_id: string }
        Returns: Json
      }
      rep_get_performance_goals: {
        Args: { _representative_id: string; _row_id: string }
        Returns: Json
      }
      rep_goal_revenue_ranks: {
        Args: { _representative_id: string; _row_ids: string[] }
        Returns: {
          row_id: string
          top10_rank: number
        }[]
      }
      rep_request_goal_review_reopen: {
        Args: { _note: string; _representative_id: string; _row_id: string }
        Returns: Json
      }
      rep_save_goal_suggestions: {
        Args: {
          _representative_id: string
          _row_id: string
          _sugestoes: Json
          _user_id: string
        }
        Returns: Json
      }
      reprocessar_fontes_entrevistas: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      require_admin_aal2: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      save_performance_goals: {
        Args: {
          _metas: Json
          _row_id: string
          _sugestoes_ia: Json
          _vigente_desde?: string
        }
        Returns: Json
      }
      sec_intrusion_summary: {
        Args: { _hours?: number }
        Returns: {
          bucket: string
          chave: string
          nivel_max: string
          total: number
          ultimo: string
        }[]
      }
      set_performance_goal_comment: {
        Args: {
          _comentario: string
          _contexto: string
          _data_input: string
          _familia: string
          _inputado_por: string
          _row_id: string
        }
        Returns: {
          author_id: string
          author_name: string | null
          cliente_key: string
          comentario: string
          company_id: string
          contexto: string
          created_at: string
          data_input: string
          edicoes: NonNullable<Json>
          edited_at: string | null
          edited_by: string | null
          edited_by_name: string | null
          familia: string
          id: string
          inputado_por: string
          replaced_at: string | null
          replaced_by: string | null
          representative_id: string
        }
        SetofOptions: {
          from: "*"
          to: "performance_goal_comments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_performance_goal_investigation: {
        Args: { _ativo: boolean; _row_id: string }
        Returns: Json
      }
      set_performance_goal_minimums: { Args: { _itens: Json }; Returns: Json }
      start_performance_goal_review: {
        Args: { _row_id: string }
        Returns: Json
      }
      submit_form_response: {
        Args: { _answers: Json; _slug: string; _user_agent?: string }
        Returns: string
      }
      submit_performance_upload: { Args: { _payload: Json }; Returns: Json }
      submit_representative_input: {
        Args: { _data: Json; _token: string }
        Returns: string
      }
    }
    Enums: {
      action_priority: "alta" | "media" | "baixa"
      action_status: "pendente" | "em_andamento" | "concluida" | "cancelada"
      admin_mfa_event:
        | "enroll_started"
        | "enroll_completed"
        | "enroll_abandoned"
        | "verify_failed"
        | "challenge_completed"
        | "admin_blocked_no_mfa"
        | "factor_removed_admin"
        | "recovery_executed"
        | "enroll_after_recovery"
        | "deadline_changed"
        | "policy_changed"
        | "admin_op_rejected_aal1"
      ai_compilation_type:
        | "representante"
        | "visita"
        | "price"
        | "diagnostico_final"
      app_role:
        | "admin"
        | "gestor"
        | "agente"
        | "comercial"
        | "gestor_comercial"
        | "diretoria"
        | "representante"
      capitulo_status_revisao:
        | "pendente"
        | "em_revisao"
        | "revisado"
        | "descartado"
      client_category: "Black" | "Gold" | "Silver"
      client_group: "G1" | "G2" | "G2+" | "Corporativo"
      client_status: "ativo" | "inativo" | "prospect"
      equivalence_grade: "igual" | "similar" | "substituto"
      familia_nivel:
        | "familia"
        | "sub_familia"
        | "linha"
        | "portfolio"
        | "sub_portfolio"
      immersion_status:
        | "planejada"
        | "antes_visita"
        | "visita_campo"
        | "em_diagnostico"
        | "diagnostico_gerado"
        | "plano_acao"
        | "concluida"
      insight_fonte_status: "pendente" | "processada" | "incluida_na_sintese"
      insight_fonte_tipo:
        | "entrevista"
        | "visita_campo"
        | "voz_loja"
        | "diretoria"
      insight_lente:
        | "marca_preco"
        | "mix"
        | "concorrencia"
        | "argumento"
        | "decisao"
        | "oportunidades"
        | "governanca"
        | "adicionais"
      internal_ticket_action:
        | "confirmar_recebimento"
        | "marcar_em_analise"
        | "solicitar_informacao"
        | "responder"
        | "marcar_concluido"
        | "indicar_conclusao"
        | "confirmar_conclusao"
        | "nao_resolvido"
      internal_ticket_event_origin:
        | "comercial"
        | "email"
        | "sistema"
        | "acao_publica"
      internal_ticket_message_origin:
        | "sistema"
        | "email"
        | "manual_presencial"
        | "manual_telefone"
      internal_ticket_priority: "baixa" | "normal" | "alta" | "urgente"
      internal_ticket_recipient_role: "principal" | "copia" | "escalonamento"
      internal_ticket_status:
        | "rascunho"
        | "aberto"
        | "enviado"
        | "recebido_pelo_setor"
        | "em_analise"
        | "aguardando_info_comercial"
        | "respondido"
        | "concluido"
        | "cancelado"
        | "aguardando_validacao"
        | "reaberto"
      kanban_activity_type:
        | "card_created"
        | "card_moved"
        | "card_updated"
        | "card_archived"
        | "card_restored"
        | "card_deleted"
        | "comment_added"
        | "comment_edited"
        | "comment_deleted"
        | "checklist_added"
        | "checklist_item_toggled"
        | "member_assigned"
        | "member_removed"
        | "label_added"
        | "label_removed"
        | "attachment_added"
        | "attachment_removed"
        | "due_date_changed"
        | "automation_run"
      kanban_automation_action:
        | "move_to_list"
        | "assign_member"
        | "add_label"
        | "set_due_date"
        | "send_notification"
        | "archive_card"
      kanban_automation_trigger:
        | "card_created"
        | "card_moved_to_list"
        | "due_date_approaching"
        | "card_archived"
        | "checklist_completed"
      kanban_card_priority: "baixa" | "media" | "alta" | "urgente"
      kanban_member_role: "owner" | "admin" | "member" | "observer"
      perspectiva_escopo: "cliente" | "familia" | "competidor" | "empresa"
      perspectiva_lente:
        | "percepcao_marca"
        | "mix"
        | "concorrencia"
        | "argumento"
        | "decisao"
        | "familias"
        | "promo_comercial"
        | "oportunidade"
        | "ameaca"
        | "cuidado"
        | "governanca"
      perspectiva_status:
        | "ia_sugerida"
        | "em_revisao"
        | "aprovada"
        | "descartada"
        | "aguardando_revisao"
      price_confidence:
        | "catalogo"
        | "tabela_precos"
        | "ficha_tecnica"
        | "fornecedor"
        | "excel"
        | "pdf"
        | "ocr"
        | "herdado"
        | "estimado"
        | "manual"
        | "nao_informado"
        | "pendente"
      price_equivalence_level:
        | "direto"
        | "aproximado"
        | "alternativo"
        | "incompativel"
        | "insuficiente"
      price_equivalence_status: "em_analise" | "validado" | "incompativel"
      price_import_status: "pendente" | "processando" | "processado" | "erro"
      price_review_status:
        | "pendente"
        | "aprovado"
        | "corrigido"
        | "rejeitado"
        | "ignorado"
      price_table_categoria: "normal" | "atacado" | "promocional" | "outra"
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
      action_priority: ["alta", "media", "baixa"],
      action_status: ["pendente", "em_andamento", "concluida", "cancelada"],
      admin_mfa_event: [
        "enroll_started",
        "enroll_completed",
        "enroll_abandoned",
        "verify_failed",
        "challenge_completed",
        "admin_blocked_no_mfa",
        "factor_removed_admin",
        "recovery_executed",
        "enroll_after_recovery",
        "deadline_changed",
        "policy_changed",
        "admin_op_rejected_aal1",
      ],
      ai_compilation_type: [
        "representante",
        "visita",
        "price",
        "diagnostico_final",
      ],
      app_role: [
        "admin",
        "gestor",
        "agente",
        "comercial",
        "gestor_comercial",
        "diretoria",
        "representante",
      ],
      capitulo_status_revisao: [
        "pendente",
        "em_revisao",
        "revisado",
        "descartado",
      ],
      client_category: ["Black", "Gold", "Silver"],
      client_group: ["G1", "G2", "G2+", "Corporativo"],
      client_status: ["ativo", "inativo", "prospect"],
      equivalence_grade: ["igual", "similar", "substituto"],
      familia_nivel: [
        "familia",
        "sub_familia",
        "linha",
        "portfolio",
        "sub_portfolio",
      ],
      immersion_status: [
        "planejada",
        "antes_visita",
        "visita_campo",
        "em_diagnostico",
        "diagnostico_gerado",
        "plano_acao",
        "concluida",
      ],
      insight_fonte_status: ["pendente", "processada", "incluida_na_sintese"],
      insight_fonte_tipo: [
        "entrevista",
        "visita_campo",
        "voz_loja",
        "diretoria",
      ],
      insight_lente: [
        "marca_preco",
        "mix",
        "concorrencia",
        "argumento",
        "decisao",
        "oportunidades",
        "governanca",
        "adicionais",
      ],
      internal_ticket_action: [
        "confirmar_recebimento",
        "marcar_em_analise",
        "solicitar_informacao",
        "responder",
        "marcar_concluido",
        "indicar_conclusao",
        "confirmar_conclusao",
        "nao_resolvido",
      ],
      internal_ticket_event_origin: [
        "comercial",
        "email",
        "sistema",
        "acao_publica",
      ],
      internal_ticket_message_origin: [
        "sistema",
        "email",
        "manual_presencial",
        "manual_telefone",
      ],
      internal_ticket_priority: ["baixa", "normal", "alta", "urgente"],
      internal_ticket_recipient_role: ["principal", "copia", "escalonamento"],
      internal_ticket_status: [
        "rascunho",
        "aberto",
        "enviado",
        "recebido_pelo_setor",
        "em_analise",
        "aguardando_info_comercial",
        "respondido",
        "concluido",
        "cancelado",
        "aguardando_validacao",
        "reaberto",
      ],
      kanban_activity_type: [
        "card_created",
        "card_moved",
        "card_updated",
        "card_archived",
        "card_restored",
        "card_deleted",
        "comment_added",
        "comment_edited",
        "comment_deleted",
        "checklist_added",
        "checklist_item_toggled",
        "member_assigned",
        "member_removed",
        "label_added",
        "label_removed",
        "attachment_added",
        "attachment_removed",
        "due_date_changed",
        "automation_run",
      ],
      kanban_automation_action: [
        "move_to_list",
        "assign_member",
        "add_label",
        "set_due_date",
        "send_notification",
        "archive_card",
      ],
      kanban_automation_trigger: [
        "card_created",
        "card_moved_to_list",
        "due_date_approaching",
        "card_archived",
        "checklist_completed",
      ],
      kanban_card_priority: ["baixa", "media", "alta", "urgente"],
      kanban_member_role: ["owner", "admin", "member", "observer"],
      perspectiva_escopo: ["cliente", "familia", "competidor", "empresa"],
      perspectiva_lente: [
        "percepcao_marca",
        "mix",
        "concorrencia",
        "argumento",
        "decisao",
        "familias",
        "promo_comercial",
        "oportunidade",
        "ameaca",
        "cuidado",
        "governanca",
      ],
      perspectiva_status: [
        "ia_sugerida",
        "em_revisao",
        "aprovada",
        "descartada",
        "aguardando_revisao",
      ],
      price_confidence: [
        "catalogo",
        "tabela_precos",
        "ficha_tecnica",
        "fornecedor",
        "excel",
        "pdf",
        "ocr",
        "herdado",
        "estimado",
        "manual",
        "nao_informado",
        "pendente",
      ],
      price_equivalence_level: [
        "direto",
        "aproximado",
        "alternativo",
        "incompativel",
        "insuficiente",
      ],
      price_equivalence_status: ["em_analise", "validado", "incompativel"],
      price_import_status: ["pendente", "processando", "processado", "erro"],
      price_review_status: [
        "pendente",
        "aprovado",
        "corrigido",
        "rejeitado",
        "ignorado",
      ],
      price_table_categoria: ["normal", "atacado", "promocional", "outra"],
    },
  },
} as const
