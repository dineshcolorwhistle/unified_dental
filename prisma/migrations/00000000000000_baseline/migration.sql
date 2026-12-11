-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'PENDING');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'INVITED');

-- CreateEnum
CREATE TYPE "BranchStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PatientStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ProcessType" AS ENUM ('PRODUCTION', 'INTERNAL_VERIFICATION', 'EXTERNAL_VERIFICATION');

-- CreateEnum
CREATE TYPE "DoctorType" AS ENUM ('LOCAL', 'INTEGRATED');

-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('CREATED', 'ASSIGNED', 'IN_PROGRESS', 'INTERNAL_VERIFICATION', 'EXTERNAL_VERIFICATION', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ProcessStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SpecializationStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ServiceStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "LabClinicConnectionStatus" AS ENUM ('CONNECTED', 'NOT_CONNECTED');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('INCOME', 'EXPENSE', 'BOTH');

-- CreateEnum
CREATE TYPE "WhatsappTemplateStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ReminderPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ReminderRecurrence" AS ENUM ('ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "ReminderEndType" AS ENUM ('ON_DATE', 'AFTER_OCCURRENCES', 'NEVER');

-- CreateEnum
CREATE TYPE "ReminderExecutionStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReminderAlertType" AS ENUM ('ASSIGNED', 'PRE_2H', 'OVERDUE');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('CREATED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AdvancePaymentStatus" AS ENUM ('AVAILABLE', 'PARTIALLY_USED', 'CONSUMED', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TeethModel" AS ENUM ('ADULT', 'CHILD', 'COMPLETE');

-- CreateEnum
CREATE TYPE "OdontogramTreatmentStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "IncomeType" AS ENUM ('APPOINTMENT', 'INVENTORY');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "TenantStatus" NOT NULL DEFAULT 'ACTIVE',
    "settings" JSONB DEFAULT '{}',
    "plan_id" TEXT,
    "clinic_type_id" TEXT,
    "price" DECIMAL(10,2),
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "max_branches" INTEGER,
    "max_members" INTEGER,
    "max_upload_file_size_mb" INTEGER,
    "max_modules" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_modules" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_types" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT DEFAULT 'Stethoscope',
    "features" TEXT[] DEFAULT ARRAY['dashboard']::TEXT[],
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "module_count" INTEGER NOT NULL DEFAULT 1,
    "branch_count" INTEGER NOT NULL DEFAULT 3,
    "member_count" INTEGER NOT NULL DEFAULT 10,
    "max_upload_file_size_mb" INTEGER NOT NULL DEFAULT 25,
    "modules" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_modules" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "enabled_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "config" JSONB DEFAULT '{}',

    CONSTRAINT "tenant_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'CLINIC',
    "name" TEXT NOT NULL,
    "code" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "status" "BranchStatus" NOT NULL DEFAULT 'ACTIVE',
    "default_technician_id" TEXT,
    "settings" JSONB DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "avatar_url" TEXT,
    "color_code" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_super_admin" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_memberships" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_branches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "user_branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_module_access" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "user_module_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT,
    "module_key" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" TEXT NOT NULL,
    "module_key" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "role_id" TEXT NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_exchange_tokens" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_exchange_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT,
    "branch_id" TEXT,
    "module_key" TEXT,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "storage_path" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploaded_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT,
    "user_id" TEXT NOT NULL,
    "module_key" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB DEFAULT '{}',
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "process_areas" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "process_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processes" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "type" "ProcessType" NOT NULL DEFAULT 'PRODUCTION',
    "process_area_id" TEXT,
    "default_technician_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prosthesis_types" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prosthesis_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prosthesis_type_processes" (
    "id" TEXT NOT NULL,
    "prosthesis_type_id" TEXT NOT NULL,
    "process_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prosthesis_type_processes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_clinics" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "website_url" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "connection_status" "LabClinicConnectionStatus" NOT NULL DEFAULT 'NOT_CONNECTED',
    "integration_date" TIMESTAMP(3),
    "external_clinic_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_clinics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctors" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "clinic_name" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "specialization" TEXT,
    "qualification" TEXT,
    "color_code" TEXT,
    "type" "DoctorType" NOT NULL DEFAULT 'LOCAL',
    "clinic_id" TEXT,
    "external_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_lists" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_list_members" (
    "id" TEXT NOT NULL,
    "doctor_list_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "doctor_list_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_methods" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "PaymentMethodType" NOT NULL DEFAULT 'BOTH',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_templates" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "name" TEXT NOT NULL,
    "status" "WhatsappTemplateStatus" NOT NULL DEFAULT 'ACTIVE',
    "message" TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "folio_number" TEXT NOT NULL,
    "file_number" TEXT,
    "box_number" TEXT,
    "patient" TEXT,
    "doctor_id" TEXT NOT NULL,
    "prosthesis_type_id" TEXT NOT NULL,
    "specification" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'A1',
    "notes" TEXT,
    "delivery_date" TIMESTAMP(3),
    "total_quote" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "initial_payment" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "paid_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "outstanding_balance" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "completed_wo_outstanding" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "payment_reference_numbers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "WorkOrderStatus" NOT NULL DEFAULT 'CREATED',
    "completed_at" TIMESTAMP(3),
    "qr_token" TEXT NOT NULL,
    "repetition_count" INTEGER NOT NULL DEFAULT 0,
    "repetition_active" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_processes" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "process_id" TEXT,
    "process_name" TEXT NOT NULL,
    "process_type" "ProcessType" NOT NULL DEFAULT 'PRODUCTION',
    "technician_id" TEXT,
    "doctor_id" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "is_verification" BOOLEAN NOT NULL DEFAULT false,
    "status" "ProcessStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "started_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "last_paused_at" TIMESTAMP(3),
    "total_active_duration" INTEGER NOT NULL DEFAULT 0,
    "prior_active_duration" INTEGER NOT NULL DEFAULT 0,
    "prior_completed_count" INTEGER NOT NULL DEFAULT 0,
    "pause_count" INTEGER NOT NULL DEFAULT 0,
    "total_pause_duration" INTEGER NOT NULL DEFAULT 0,
    "rework_count" INTEGER NOT NULL DEFAULT 0,
    "rework_active" BOOLEAN NOT NULL DEFAULT false,
    "repetition_count" INTEGER NOT NULL DEFAULT 0,
    "repetition_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_processes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_repetitions" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "triggering_process_id" TEXT,
    "triggering_stage" TEXT NOT NULL,
    "initiated_by_id" TEXT,
    "step1_process_name" TEXT,
    "step1_technician_id" TEXT,
    "responsible_technician_id" TEXT,
    "affected_technician_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reset_process_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reset_steps" JSONB DEFAULT '[]',
    "repetition_scope" TEXT NOT NULL DEFAULT 'WORK_ORDER',
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Not Started',
    "initiated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_repetitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_notes" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "process_activity_logs" (
    "id" TEXT NOT NULL,
    "work_order_process_id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "notes" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "process_activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_payments" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "notes" TEXT,
    "reference" TEXT,
    "payment_method" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SETTLED',
    "recorded_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_chat_messages" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "message" TEXT,
    "attachments" JSONB DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_chat_reads" (
    "id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "last_read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_order_chat_reads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_subcategories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_subcategories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "category_id" TEXT NOT NULL,
    "subcategory_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(10,2) NOT NULL,
    "expense_date" TIMESTAMP(3) NOT NULL,
    "payment_method" TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_categories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "product_type" TEXT NOT NULL DEFAULT 'FOR_USE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "category_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_STOCK',
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "min_quantity" INTEGER NOT NULL DEFAULT 5,
    "unit_price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "brand" TEXT,
    "supplier" TEXT,
    "expiry_date" TIMESTAMP(3),
    "description" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_activities" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "quantity_changed" INTEGER,
    "previous_quantity" INTEGER,
    "new_quantity" INTEGER,
    "reason" TEXT,
    "changes" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qr_inquiries" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "work_order_folio" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qr_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "title" TEXT NOT NULL,
    "priority" "ReminderPriority" NOT NULL DEFAULT 'MEDIUM',
    "category" TEXT,
    "description" TEXT,
    "recurrence" "ReminderRecurrence" NOT NULL DEFAULT 'ONE_TIME',
    "start_date" TIMESTAMP(3) NOT NULL,
    "reminder_time" TEXT NOT NULL,
    "recurrence_config" JSONB DEFAULT '{}',
    "end_type" "ReminderEndType",
    "end_date" TIMESTAMP(3),
    "end_occurrences" INTEGER,
    "status" "ReminderExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "completed_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "completion_note" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_assignees" (
    "id" TEXT NOT NULL,
    "reminder_id" TEXT NOT NULL,
    "user_id" TEXT,
    "doctor_id" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "profession" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_assignees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_occurrences" (
    "id" TEXT NOT NULL,
    "reminder_id" TEXT NOT NULL,
    "occurrence_key" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "status" "ReminderExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "started_at" TIMESTAMP(3),
    "started_by_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "proxy_for_assignee_id" TEXT,
    "completion_note" TEXT,
    "completed_late" BOOLEAN NOT NULL DEFAULT false,
    "notified_2h_at" TIMESTAMP(3),
    "overdue_notified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_occurrence_completions" (
    "id" TEXT NOT NULL,
    "occurrence_id" TEXT NOT NULL,
    "assignee_id" TEXT NOT NULL,
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completion_note" TEXT,
    "completed_late" BOOLEAN NOT NULL DEFAULT false,
    "is_proxy" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_occurrence_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_notification_logs" (
    "id" TEXT NOT NULL,
    "reminder_id" TEXT NOT NULL,
    "occurrence_key" TEXT NOT NULL,
    "alert_type" "ReminderAlertType" NOT NULL DEFAULT 'PRE_2H',
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "notified_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SENT',

    CONSTRAINT "reminder_notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" TEXT NOT NULL,
    "ticket_number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'CREATED',
    "images" JSONB DEFAULT '[]',
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_messages" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "attachments" JSONB DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "record_number" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "father_last_name" TEXT,
    "mother_last_name" TEXT,
    "gender" TEXT,
    "date_of_birth" TIMESTAMP(3),
    "height" DOUBLE PRECISION,
    "weight" DOUBLE PRECISION,
    "email" TEXT,
    "phone_country_code" TEXT DEFAULT '+52',
    "phone_number" TEXT,
    "address" TEXT,
    "emergency_contact_name" TEXT,
    "emergency_contact_relation" TEXT,
    "emergency_contact_country_code" TEXT DEFAULT '+52',
    "emergency_contact_phone" TEXT,
    "medications" TEXT,
    "allergies" TEXT,
    "referral_source" TEXT,
    "status" "PatientStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_notes" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "note_date" TIMESTAMP(3) NOT NULL,
    "topic" TEXT,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_advance_payments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT,
    "receipt_number" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "balance_remaining" DECIMAL(10,2) NOT NULL,
    "payment_method" TEXT,
    "payment_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "AdvancePaymentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_advance_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_working_hours" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "day_of_week" INTEGER NOT NULL,
    "is_open" BOOLEAN NOT NULL DEFAULT true,
    "start_time" TEXT NOT NULL DEFAULT '09:00',
    "end_time" TEXT NOT NULL DEFAULT '18:00',
    "has_lunch_break" BOOLEAN NOT NULL DEFAULT true,
    "lunch_start_time" TEXT DEFAULT '13:00',
    "lunch_end_time" TEXT DEFAULT '14:00',
    "slot_duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_working_hours" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "doctor_id" TEXT NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "is_working" BOOLEAN NOT NULL DEFAULT true,
    "start_time" TEXT NOT NULL DEFAULT '09:00',
    "end_time" TEXT NOT NULL DEFAULT '17:00',
    "has_lunch_break" BOOLEAN NOT NULL DEFAULT true,
    "lunch_start_time" TEXT DEFAULT '13:00',
    "lunch_end_time" TEXT DEFAULT '14:00',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "appointment_number" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "actual_start_time" TIMESTAMP(3),
    "actual_end_time" TIMESTAMP(3),
    "type" TEXT NOT NULL DEFAULT 'CONSULTATION',
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "reason" TEXT,
    "notes" TEXT,
    "cancellation_reason" TEXT,
    "expected_amount" DECIMAL(10,2),
    "patient_odontogram_id" TEXT,
    "treatment_plan_group_id" TEXT,
    "treatment_plan_group_name" TEXT,
    "treatment_plan_item_ids" JSONB,
    "treatment_plan_scope" TEXT,
    "started_by_id" TEXT,
    "ended_by_id" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specializations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "SpecializationStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(10,2) NOT NULL,
    "status" "ServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_services" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "custom_price" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_odontogram_configs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "default_teeth_model" "TeethModel" NOT NULL DEFAULT 'ADULT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_odontogram_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_odontogram_treatments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL,
    "applies_to_whole_tooth" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_odontogram_treatments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_odontogram_diagnostics" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL,
    "applies_to_whole_tooth" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_odontogram_diagnostics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_odontograms" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "teeth_model" "TeethModel" NOT NULL DEFAULT 'ADULT',
    "notes" TEXT,
    "proposed_plan" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_odontograms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_odontogram_diagnostics" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "odontogram_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "tooth_number" INTEGER NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'WHOLE',
    "diagnostic_id" TEXT,
    "diagnostic_name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#EF4444',
    "notes" TEXT,
    "diagnosed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diagnosed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_odontogram_diagnostics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_odontogram_treatments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "odontogram_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "tooth_number" INTEGER NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'WHOLE',
    "treatment_id" TEXT,
    "treatment_name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#3B82F6',
    "status" "OdontogramTreatmentStatus" NOT NULL DEFAULT 'PLANNED',
    "cost" DECIMAL(10,2),
    "notes" TEXT,
    "planned_date" TIMESTAMP(3),
    "completed_date" TIMESTAMP(3),
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_odontogram_treatments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_services" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_records" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "income_number" TEXT,
    "income_type" "IncomeType" NOT NULL DEFAULT 'APPOINTMENT',
    "income_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appointment_id" TEXT,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "total_services" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total_products" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total_discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "total_paid" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "balance_due" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "income_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_service_lines" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "income_record_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "discount_type" TEXT NOT NULL DEFAULT 'PERCENTAGE',
    "discount_value" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(10,2) NOT NULL,
    "is_from_appointment" BOOLEAN NOT NULL DEFAULT false,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "payment_status" TEXT NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "income_service_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_product_lines" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "income_record_id" TEXT NOT NULL,
    "inventory_item_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "line_total" DECIMAL(10,2) NOT NULL,
    "payment_status" TEXT NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "income_product_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_payments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "income_record_id" TEXT NOT NULL,
    "payment_date" TIMESTAMP(3) NOT NULL,
    "payment_method_id" TEXT,
    "payment_method_name" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "advance_used" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "advance_payment_id" TEXT,
    "allocation" TEXT NOT NULL DEFAULT 'BOTH',
    "notes" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "income_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_payment_advance_usages" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "income_record_id" TEXT NOT NULL,
    "income_payment_id" TEXT NOT NULL,
    "advance_payment_id" TEXT NOT NULL,
    "amount_used" DECIMAL(10,2) NOT NULL,
    "balance_before" DECIMAL(10,2) NOT NULL,
    "balance_after" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "income_payment_advance_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "income_audits" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "income_record_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "income_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treatment_plan_audits" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "patient_id" TEXT NOT NULL,
    "odontogram_id" TEXT NOT NULL,
    "treatment_plan_group_id" TEXT NOT NULL,
    "treatment_plan_name" TEXT,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treatment_plan_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_odontogram_configs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "default_teeth_model" "TeethModel" NOT NULL DEFAULT 'ADULT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_odontogram_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_odontogram_treatments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL,
    "applies_to_whole_tooth" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_odontogram_treatments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_odontogram_diagnostics" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL,
    "applies_to_whole_tooth" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_odontogram_diagnostics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_odontograms" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "teeth_model" "TeethModel" NOT NULL DEFAULT 'ADULT',
    "notes" TEXT,
    "created_by_id" TEXT,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_odontograms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_odontogram_diagnostics" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "odontogram_id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "tooth_number" INTEGER NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'WHOLE',
    "diagnostic_id" TEXT,
    "diagnostic_name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#EF4444',
    "notes" TEXT,
    "diagnosed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "diagnosed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_odontogram_diagnostics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_odontogram_treatments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "odontogram_id" TEXT NOT NULL,
    "work_order_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "tooth_number" INTEGER NOT NULL,
    "surface" TEXT NOT NULL DEFAULT 'WHOLE',
    "treatment_id" TEXT,
    "treatment_name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#3B82F6',
    "notes" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_odontogram_treatments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "system_modules_code_key" ON "system_modules"("code");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_types_code_key" ON "clinic_types"("code");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_modules_tenant_id_module_key_key" ON "tenant_modules"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "branches_tenant_id_idx" ON "branches"("tenant_id");

-- CreateIndex
CREATE INDEX "branches_tenant_id_module_key_idx" ON "branches"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "branches_default_technician_id_idx" ON "branches"("default_technician_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "tenant_memberships_tenant_id_idx" ON "tenant_memberships"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_memberships_user_id_tenant_id_key" ON "tenant_memberships"("user_id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_branches_user_id_branch_id_key" ON "user_branches"("user_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_module_access_user_id_tenant_id_module_key_key" ON "user_module_access"("user_id", "tenant_id", "module_key");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_slug_key" ON "roles"("tenant_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_tenant_id_branch_id_role_id_key" ON "user_roles"("user_id", "tenant_id", "branch_id", "role_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "portal_exchange_tokens_token_key" ON "portal_exchange_tokens"("token");

-- CreateIndex
CREATE INDEX "portal_exchange_tokens_token_idx" ON "portal_exchange_tokens"("token");

-- CreateIndex
CREATE INDEX "portal_exchange_tokens_user_id_idx" ON "portal_exchange_tokens"("user_id");

-- CreateIndex
CREATE INDEX "portal_exchange_tokens_tenant_id_idx" ON "portal_exchange_tokens"("tenant_id");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_idx" ON "audit_logs"("tenant_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "files_tenant_id_idx" ON "files"("tenant_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_idx" ON "notifications"("user_id", "read_at");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_idx" ON "notifications"("tenant_id");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "process_areas_tenant_id_idx" ON "process_areas"("tenant_id");

-- CreateIndex
CREATE INDEX "process_areas_tenant_id_module_key_idx" ON "process_areas"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "process_areas_tenant_id_branch_id_idx" ON "process_areas"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "process_areas_tenant_id_branch_id_name_key" ON "process_areas"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "processes_tenant_id_idx" ON "processes"("tenant_id");

-- CreateIndex
CREATE INDEX "processes_tenant_id_module_key_idx" ON "processes"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "processes_tenant_id_branch_id_idx" ON "processes"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "processes_tenant_id_branch_id_name_key" ON "processes"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "prosthesis_types_tenant_id_idx" ON "prosthesis_types"("tenant_id");

-- CreateIndex
CREATE INDEX "prosthesis_types_tenant_id_module_key_idx" ON "prosthesis_types"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "prosthesis_types_tenant_id_branch_id_idx" ON "prosthesis_types"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "prosthesis_types_tenant_id_branch_id_name_key" ON "prosthesis_types"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "prosthesis_type_processes_prosthesis_type_id_sequence_idx" ON "prosthesis_type_processes"("prosthesis_type_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "prosthesis_type_processes_prosthesis_type_id_process_id_key" ON "prosthesis_type_processes"("prosthesis_type_id", "process_id");

-- CreateIndex
CREATE INDEX "lab_clinics_tenant_id_idx" ON "lab_clinics"("tenant_id");

-- CreateIndex
CREATE INDEX "lab_clinics_tenant_id_module_key_idx" ON "lab_clinics"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "lab_clinics_tenant_id_branch_id_idx" ON "lab_clinics"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "lab_clinics_tenant_id_connection_status_idx" ON "lab_clinics"("tenant_id", "connection_status");

-- CreateIndex
CREATE UNIQUE INDEX "lab_clinics_tenant_id_branch_id_name_key" ON "lab_clinics"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "doctors_tenant_id_idx" ON "doctors"("tenant_id");

-- CreateIndex
CREATE INDEX "doctors_tenant_id_module_key_idx" ON "doctors"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "doctors_tenant_id_branch_id_idx" ON "doctors"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "doctors_tenant_id_type_idx" ON "doctors"("tenant_id", "type");

-- CreateIndex
CREATE INDEX "doctors_clinic_id_idx" ON "doctors"("clinic_id");

-- CreateIndex
CREATE INDEX "doctor_lists_tenant_id_idx" ON "doctor_lists"("tenant_id");

-- CreateIndex
CREATE INDEX "doctor_lists_tenant_id_module_key_idx" ON "doctor_lists"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "doctor_lists_tenant_id_branch_id_idx" ON "doctor_lists"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_lists_tenant_id_branch_id_name_key" ON "doctor_lists"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "doctor_list_members_doctor_list_id_idx" ON "doctor_list_members"("doctor_list_id");

-- CreateIndex
CREATE INDEX "doctor_list_members_doctor_id_idx" ON "doctor_list_members"("doctor_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_list_members_doctor_list_id_doctor_id_key" ON "doctor_list_members"("doctor_list_id", "doctor_id");

-- CreateIndex
CREATE INDEX "payment_methods_tenant_id_idx" ON "payment_methods"("tenant_id");

-- CreateIndex
CREATE INDEX "payment_methods_tenant_id_module_key_idx" ON "payment_methods"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "payment_methods_tenant_id_branch_id_idx" ON "payment_methods"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "payment_methods_tenant_id_type_idx" ON "payment_methods"("tenant_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "payment_methods_tenant_id_branch_id_name_key" ON "payment_methods"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "whatsapp_templates_tenant_id_idx" ON "whatsapp_templates"("tenant_id");

-- CreateIndex
CREATE INDEX "whatsapp_templates_tenant_id_branch_id_idx" ON "whatsapp_templates"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "whatsapp_templates_tenant_id_status_idx" ON "whatsapp_templates"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_templates_tenant_id_branch_id_name_key" ON "whatsapp_templates"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_qr_token_key" ON "work_orders"("qr_token");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_idx" ON "work_orders"("tenant_id");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_branch_id_idx" ON "work_orders"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_status_idx" ON "work_orders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_module_key_status_idx" ON "work_orders"("tenant_id", "module_key", "status");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_branch_id_status_idx" ON "work_orders"("tenant_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "work_orders_tenant_id_completed_wo_outstanding_idx" ON "work_orders"("tenant_id", "completed_wo_outstanding");

-- CreateIndex
CREATE INDEX "work_orders_doctor_id_idx" ON "work_orders"("doctor_id");

-- CreateIndex
CREATE INDEX "work_orders_prosthesis_type_id_idx" ON "work_orders"("prosthesis_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_tenant_id_folio_number_key" ON "work_orders"("tenant_id", "folio_number");

-- CreateIndex
CREATE INDEX "work_order_processes_work_order_id_idx" ON "work_order_processes"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_processes_technician_id_idx" ON "work_order_processes"("technician_id");

-- CreateIndex
CREATE INDEX "work_order_processes_doctor_id_idx" ON "work_order_processes"("doctor_id");

-- CreateIndex
CREATE INDEX "work_order_repetitions_work_order_id_idx" ON "work_order_repetitions"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_repetitions_responsible_technician_id_idx" ON "work_order_repetitions"("responsible_technician_id");

-- CreateIndex
CREATE INDEX "work_order_notes_work_order_id_idx" ON "work_order_notes"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_notes_user_id_idx" ON "work_order_notes"("user_id");

-- CreateIndex
CREATE INDEX "process_activity_logs_work_order_process_id_idx" ON "process_activity_logs"("work_order_process_id");

-- CreateIndex
CREATE INDEX "work_order_payments_work_order_id_idx" ON "work_order_payments"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_chat_messages_work_order_id_created_at_idx" ON "work_order_chat_messages"("work_order_id", "created_at");

-- CreateIndex
CREATE INDEX "work_order_chat_messages_sender_id_idx" ON "work_order_chat_messages"("sender_id");

-- CreateIndex
CREATE INDEX "work_order_chat_reads_work_order_id_idx" ON "work_order_chat_reads"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_chat_reads_user_id_idx" ON "work_order_chat_reads"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_chat_reads_work_order_id_user_id_key" ON "work_order_chat_reads"("work_order_id", "user_id");

-- CreateIndex
CREATE INDEX "expense_categories_tenant_id_idx" ON "expense_categories"("tenant_id");

-- CreateIndex
CREATE INDEX "expense_categories_tenant_id_module_key_idx" ON "expense_categories"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "expense_categories_tenant_id_branch_id_idx" ON "expense_categories"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenant_id_branch_id_name_key" ON "expense_categories"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "expense_subcategories_tenant_id_idx" ON "expense_subcategories"("tenant_id");

-- CreateIndex
CREATE INDEX "expense_subcategories_category_id_idx" ON "expense_subcategories"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_subcategories_tenant_id_category_id_name_key" ON "expense_subcategories"("tenant_id", "category_id", "name");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_idx" ON "expenses"("tenant_id");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_branch_id_idx" ON "expenses"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_module_key_idx" ON "expenses"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_expense_date_idx" ON "expenses"("tenant_id", "expense_date");

-- CreateIndex
CREATE INDEX "expenses_category_id_idx" ON "expenses"("category_id");

-- CreateIndex
CREATE INDEX "expenses_subcategory_id_idx" ON "expenses"("subcategory_id");

-- CreateIndex
CREATE INDEX "inventory_categories_tenant_id_idx" ON "inventory_categories"("tenant_id");

-- CreateIndex
CREATE INDEX "inventory_categories_tenant_id_module_key_idx" ON "inventory_categories"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "inventory_categories_tenant_id_branch_id_idx" ON "inventory_categories"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_categories_tenant_id_branch_id_name_key" ON "inventory_categories"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "inventory_items_tenant_id_idx" ON "inventory_items"("tenant_id");

-- CreateIndex
CREATE INDEX "inventory_items_tenant_id_branch_id_idx" ON "inventory_items"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "inventory_items_tenant_id_module_key_idx" ON "inventory_items"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "inventory_items_category_id_idx" ON "inventory_items"("category_id");

-- CreateIndex
CREATE INDEX "inventory_items_tenant_id_status_idx" ON "inventory_items"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_tenant_id_sku_key" ON "inventory_items"("tenant_id", "sku");

-- CreateIndex
CREATE INDEX "inventory_activities_tenant_id_idx" ON "inventory_activities"("tenant_id");

-- CreateIndex
CREATE INDEX "inventory_activities_item_id_idx" ON "inventory_activities"("item_id");

-- CreateIndex
CREATE INDEX "inventory_activities_created_at_idx" ON "inventory_activities"("created_at");

-- CreateIndex
CREATE INDEX "qr_inquiries_tenant_id_idx" ON "qr_inquiries"("tenant_id");

-- CreateIndex
CREATE INDEX "qr_inquiries_work_order_id_idx" ON "qr_inquiries"("work_order_id");

-- CreateIndex
CREATE INDEX "qr_inquiries_status_idx" ON "qr_inquiries"("status");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_idx" ON "reminders"("tenant_id");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_module_key_idx" ON "reminders"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_branch_id_idx" ON "reminders"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_is_active_idx" ON "reminders"("tenant_id", "is_active");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_status_idx" ON "reminders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "reminder_assignees_reminder_id_idx" ON "reminder_assignees"("reminder_id");

-- CreateIndex
CREATE INDEX "reminder_assignees_user_id_idx" ON "reminder_assignees"("user_id");

-- CreateIndex
CREATE INDEX "reminder_assignees_doctor_id_idx" ON "reminder_assignees"("doctor_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_assignees_reminder_id_user_id_doctor_id_key" ON "reminder_assignees"("reminder_id", "user_id", "doctor_id");

-- CreateIndex
CREATE INDEX "reminder_occurrences_reminder_id_status_idx" ON "reminder_occurrences"("reminder_id", "status");

-- CreateIndex
CREATE INDEX "reminder_occurrences_scheduled_at_status_idx" ON "reminder_occurrences"("scheduled_at", "status");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_occurrences_reminder_id_occurrence_key_key" ON "reminder_occurrences"("reminder_id", "occurrence_key");

-- CreateIndex
CREATE INDEX "reminder_occurrence_completions_occurrence_id_idx" ON "reminder_occurrence_completions"("occurrence_id");

-- CreateIndex
CREATE INDEX "reminder_occurrence_completions_assignee_id_idx" ON "reminder_occurrence_completions"("assignee_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_occurrence_completions_occurrence_id_assignee_id_key" ON "reminder_occurrence_completions"("occurrence_id", "assignee_id");

-- CreateIndex
CREATE INDEX "reminder_notification_logs_reminder_id_idx" ON "reminder_notification_logs"("reminder_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_notification_logs_reminder_id_occurrence_key_alert_key" ON "reminder_notification_logs"("reminder_id", "occurrence_key", "alert_type");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_ticket_number_key" ON "support_tickets"("ticket_number");

-- CreateIndex
CREATE INDEX "support_tickets_tenant_id_idx" ON "support_tickets"("tenant_id");

-- CreateIndex
CREATE INDEX "support_tickets_tenant_id_branch_id_idx" ON "support_tickets"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "support_tickets_tenant_id_status_idx" ON "support_tickets"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "support_tickets_created_by_id_idx" ON "support_tickets"("created_by_id");

-- CreateIndex
CREATE INDEX "support_tickets_status_idx" ON "support_tickets"("status");

-- CreateIndex
CREATE INDEX "support_ticket_messages_ticket_id_created_at_idx" ON "support_ticket_messages"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_ticket_messages_sender_id_idx" ON "support_ticket_messages"("sender_id");

-- CreateIndex
CREATE INDEX "patients_tenant_id_idx" ON "patients"("tenant_id");

-- CreateIndex
CREATE INDEX "patients_tenant_id_status_idx" ON "patients"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "patients_tenant_id_branch_id_idx" ON "patients"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "patients_tenant_id_record_number_idx" ON "patients"("tenant_id", "record_number");

-- CreateIndex
CREATE INDEX "patient_notes_tenant_id_patient_id_idx" ON "patient_notes"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "patient_notes_patient_id_note_date_idx" ON "patient_notes"("patient_id", "note_date");

-- CreateIndex
CREATE INDEX "patient_notes_created_by_id_idx" ON "patient_notes"("created_by_id");

-- CreateIndex
CREATE INDEX "patient_advance_payments_tenant_id_patient_id_idx" ON "patient_advance_payments"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "patient_advance_payments_patient_id_payment_date_idx" ON "patient_advance_payments"("patient_id", "payment_date");

-- CreateIndex
CREATE INDEX "patient_advance_payments_tenant_id_doctor_id_idx" ON "patient_advance_payments"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "patient_advance_payments_tenant_id_status_idx" ON "patient_advance_payments"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "patient_advance_payments_receipt_number_idx" ON "patient_advance_payments"("receipt_number");

-- CreateIndex
CREATE INDEX "clinic_working_hours_tenant_id_branch_id_idx" ON "clinic_working_hours"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_working_hours_tenant_id_branch_id_day_of_week_key" ON "clinic_working_hours"("tenant_id", "branch_id", "day_of_week");

-- CreateIndex
CREATE INDEX "doctor_working_hours_tenant_id_doctor_id_idx" ON "doctor_working_hours"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "doctor_working_hours_tenant_id_branch_id_idx" ON "doctor_working_hours"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_working_hours_tenant_id_doctor_id_day_of_week_branch_key" ON "doctor_working_hours"("tenant_id", "doctor_id", "day_of_week", "branch_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_idx" ON "appointments"("tenant_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_branch_id_idx" ON "appointments"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_doctor_id_idx" ON "appointments"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_date_idx" ON "appointments"("tenant_id", "date");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_status_idx" ON "appointments"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_appointment_number_idx" ON "appointments"("tenant_id", "appointment_number");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_patient_odontogram_id_idx" ON "appointments"("tenant_id", "patient_odontogram_id");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_treatment_plan_group_id_idx" ON "appointments"("tenant_id", "treatment_plan_group_id");

-- CreateIndex
CREATE INDEX "specializations_tenant_id_idx" ON "specializations"("tenant_id");

-- CreateIndex
CREATE INDEX "specializations_tenant_id_status_idx" ON "specializations"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "specializations_tenant_id_name_key" ON "specializations"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "services_tenant_id_idx" ON "services"("tenant_id");

-- CreateIndex
CREATE INDEX "services_tenant_id_branch_id_idx" ON "services"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "services_tenant_id_status_idx" ON "services"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "services_tenant_id_branch_id_name_key" ON "services"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "doctor_services_tenant_id_doctor_id_idx" ON "doctor_services"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "doctor_services_tenant_id_service_id_idx" ON "doctor_services"("tenant_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "doctor_services_tenant_id_doctor_id_service_id_key" ON "doctor_services"("tenant_id", "doctor_id", "service_id");

-- CreateIndex
CREATE INDEX "clinic_odontogram_configs_tenant_id_idx" ON "clinic_odontogram_configs"("tenant_id");

-- CreateIndex
CREATE INDEX "clinic_odontogram_configs_tenant_id_branch_id_idx" ON "clinic_odontogram_configs"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_odontogram_configs_tenant_id_branch_id_key" ON "clinic_odontogram_configs"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "clinic_odontogram_treatments_tenant_id_idx" ON "clinic_odontogram_treatments"("tenant_id");

-- CreateIndex
CREATE INDEX "clinic_odontogram_treatments_tenant_id_branch_id_idx" ON "clinic_odontogram_treatments"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_odontogram_treatments_tenant_id_branch_id_name_key" ON "clinic_odontogram_treatments"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "clinic_odontogram_diagnostics_tenant_id_idx" ON "clinic_odontogram_diagnostics"("tenant_id");

-- CreateIndex
CREATE INDEX "clinic_odontogram_diagnostics_tenant_id_branch_id_idx" ON "clinic_odontogram_diagnostics"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_odontogram_diagnostics_tenant_id_branch_id_name_key" ON "clinic_odontogram_diagnostics"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "patient_odontograms_patient_id_key" ON "patient_odontograms"("patient_id");

-- CreateIndex
CREATE INDEX "patient_odontograms_tenant_id_idx" ON "patient_odontograms"("tenant_id");

-- CreateIndex
CREATE INDEX "patient_odontograms_tenant_id_branch_id_idx" ON "patient_odontograms"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "patient_odontograms_patient_id_idx" ON "patient_odontograms"("patient_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_diagnostics_tenant_id_idx" ON "patient_odontogram_diagnostics"("tenant_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_diagnostics_tenant_id_patient_id_idx" ON "patient_odontogram_diagnostics"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_diagnostics_odontogram_id_idx" ON "patient_odontogram_diagnostics"("odontogram_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_diagnostics_tooth_number_idx" ON "patient_odontogram_diagnostics"("tooth_number");

-- CreateIndex
CREATE INDEX "patient_odontogram_treatments_tenant_id_idx" ON "patient_odontogram_treatments"("tenant_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_treatments_tenant_id_patient_id_idx" ON "patient_odontogram_treatments"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_treatments_odontogram_id_idx" ON "patient_odontogram_treatments"("odontogram_id");

-- CreateIndex
CREATE INDEX "patient_odontogram_treatments_tooth_number_idx" ON "patient_odontogram_treatments"("tooth_number");

-- CreateIndex
CREATE INDEX "patient_odontogram_treatments_status_idx" ON "patient_odontogram_treatments"("status");

-- CreateIndex
CREATE INDEX "appointment_services_tenant_id_appointment_id_idx" ON "appointment_services"("tenant_id", "appointment_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_services_appointment_id_service_id_key" ON "appointment_services"("appointment_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "income_records_appointment_id_key" ON "income_records"("appointment_id");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_idx" ON "income_records"("tenant_id");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_income_type_idx" ON "income_records"("tenant_id", "income_type");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_income_date_idx" ON "income_records"("tenant_id", "income_date");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_income_number_idx" ON "income_records"("tenant_id", "income_number");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_appointment_id_idx" ON "income_records"("tenant_id", "appointment_id");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_patient_id_idx" ON "income_records"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_doctor_id_idx" ON "income_records"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "income_records_tenant_id_status_idx" ON "income_records"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "income_service_lines_tenant_id_income_record_id_idx" ON "income_service_lines"("tenant_id", "income_record_id");

-- CreateIndex
CREATE INDEX "income_service_lines_income_record_id_is_completed_idx" ON "income_service_lines"("income_record_id", "is_completed");

-- CreateIndex
CREATE INDEX "income_product_lines_tenant_id_income_record_id_idx" ON "income_product_lines"("tenant_id", "income_record_id");

-- CreateIndex
CREATE INDEX "income_payments_tenant_id_income_record_id_idx" ON "income_payments"("tenant_id", "income_record_id");

-- CreateIndex
CREATE INDEX "income_payment_advance_usages_tenant_id_advance_payment_id_idx" ON "income_payment_advance_usages"("tenant_id", "advance_payment_id");

-- CreateIndex
CREATE INDEX "income_payment_advance_usages_tenant_id_income_record_id_idx" ON "income_payment_advance_usages"("tenant_id", "income_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "income_payment_advance_usages_income_payment_id_advance_pay_key" ON "income_payment_advance_usages"("income_payment_id", "advance_payment_id");

-- CreateIndex
CREATE INDEX "income_audits_tenant_id_income_record_id_idx" ON "income_audits"("tenant_id", "income_record_id");

-- CreateIndex
CREATE INDEX "income_audits_created_at_idx" ON "income_audits"("created_at");

-- CreateIndex
CREATE INDEX "treatment_plan_audits_tenant_id_patient_id_idx" ON "treatment_plan_audits"("tenant_id", "patient_id");

-- CreateIndex
CREATE INDEX "treatment_plan_audits_tenant_id_treatment_plan_group_id_idx" ON "treatment_plan_audits"("tenant_id", "treatment_plan_group_id");

-- CreateIndex
CREATE INDEX "treatment_plan_audits_odontogram_id_created_at_idx" ON "treatment_plan_audits"("odontogram_id", "created_at");

-- CreateIndex
CREATE INDEX "treatment_plan_audits_created_at_idx" ON "treatment_plan_audits"("created_at");

-- CreateIndex
CREATE INDEX "lab_odontogram_configs_tenant_id_idx" ON "lab_odontogram_configs"("tenant_id");

-- CreateIndex
CREATE INDEX "lab_odontogram_configs_tenant_id_branch_id_idx" ON "lab_odontogram_configs"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_odontogram_configs_tenant_id_branch_id_key" ON "lab_odontogram_configs"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "lab_odontogram_treatments_tenant_id_idx" ON "lab_odontogram_treatments"("tenant_id");

-- CreateIndex
CREATE INDEX "lab_odontogram_treatments_tenant_id_branch_id_idx" ON "lab_odontogram_treatments"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_odontogram_treatments_tenant_id_branch_id_name_key" ON "lab_odontogram_treatments"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE INDEX "lab_odontogram_diagnostics_tenant_id_idx" ON "lab_odontogram_diagnostics"("tenant_id");

-- CreateIndex
CREATE INDEX "lab_odontogram_diagnostics_tenant_id_branch_id_idx" ON "lab_odontogram_diagnostics"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_odontogram_diagnostics_tenant_id_branch_id_name_key" ON "lab_odontogram_diagnostics"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_odontograms_work_order_id_key" ON "work_order_odontograms"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_odontograms_tenant_id_idx" ON "work_order_odontograms"("tenant_id");

-- CreateIndex
CREATE INDEX "work_order_odontograms_tenant_id_branch_id_idx" ON "work_order_odontograms"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "work_order_odontograms_work_order_id_idx" ON "work_order_odontograms"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_diagnostics_tenant_id_idx" ON "work_order_odontogram_diagnostics"("tenant_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_diagnostics_tenant_id_work_order_id_idx" ON "work_order_odontogram_diagnostics"("tenant_id", "work_order_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_diagnostics_odontogram_id_idx" ON "work_order_odontogram_diagnostics"("odontogram_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_diagnostics_tooth_number_idx" ON "work_order_odontogram_diagnostics"("tooth_number");

-- CreateIndex
CREATE INDEX "work_order_odontogram_treatments_tenant_id_idx" ON "work_order_odontogram_treatments"("tenant_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_treatments_tenant_id_work_order_id_idx" ON "work_order_odontogram_treatments"("tenant_id", "work_order_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_treatments_odontogram_id_idx" ON "work_order_odontogram_treatments"("odontogram_id");

-- CreateIndex
CREATE INDEX "work_order_odontogram_treatments_tooth_number_idx" ON "work_order_odontogram_treatments"("tooth_number");

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_clinic_type_id_fkey" FOREIGN KEY ("clinic_type_id") REFERENCES "clinic_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_modules" ADD CONSTRAINT "tenant_modules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_default_technician_id_fkey" FOREIGN KEY ("default_technician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_module_access" ADD CONSTRAINT "user_module_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_module_access" ADD CONSTRAINT "user_module_access_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_exchange_tokens" ADD CONSTRAINT "portal_exchange_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_exchange_tokens" ADD CONSTRAINT "portal_exchange_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_areas" ADD CONSTRAINT "process_areas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_areas" ADD CONSTRAINT "process_areas_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processes" ADD CONSTRAINT "processes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processes" ADD CONSTRAINT "processes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processes" ADD CONSTRAINT "processes_process_area_id_fkey" FOREIGN KEY ("process_area_id") REFERENCES "process_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processes" ADD CONSTRAINT "processes_default_technician_id_fkey" FOREIGN KEY ("default_technician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prosthesis_types" ADD CONSTRAINT "prosthesis_types_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prosthesis_types" ADD CONSTRAINT "prosthesis_types_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prosthesis_type_processes" ADD CONSTRAINT "prosthesis_type_processes_prosthesis_type_id_fkey" FOREIGN KEY ("prosthesis_type_id") REFERENCES "prosthesis_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prosthesis_type_processes" ADD CONSTRAINT "prosthesis_type_processes_process_id_fkey" FOREIGN KEY ("process_id") REFERENCES "processes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinics" ADD CONSTRAINT "lab_clinics_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinics" ADD CONSTRAINT "lab_clinics_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinics" ADD CONSTRAINT "lab_clinics_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "lab_clinics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_lists" ADD CONSTRAINT "doctor_lists_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_lists" ADD CONSTRAINT "doctor_lists_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_list_members" ADD CONSTRAINT "doctor_list_members_doctor_list_id_fkey" FOREIGN KEY ("doctor_list_id") REFERENCES "doctor_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_list_members" ADD CONSTRAINT "doctor_list_members_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_methods" ADD CONSTRAINT "payment_methods_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_prosthesis_type_id_fkey" FOREIGN KEY ("prosthesis_type_id") REFERENCES "prosthesis_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_processes" ADD CONSTRAINT "work_order_processes_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_processes" ADD CONSTRAINT "work_order_processes_process_id_fkey" FOREIGN KEY ("process_id") REFERENCES "processes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_processes" ADD CONSTRAINT "work_order_processes_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_processes" ADD CONSTRAINT "work_order_processes_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_repetitions" ADD CONSTRAINT "work_order_repetitions_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_repetitions" ADD CONSTRAINT "work_order_repetitions_initiated_by_id_fkey" FOREIGN KEY ("initiated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_repetitions" ADD CONSTRAINT "work_order_repetitions_step1_technician_id_fkey" FOREIGN KEY ("step1_technician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_repetitions" ADD CONSTRAINT "work_order_repetitions_responsible_technician_id_fkey" FOREIGN KEY ("responsible_technician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_notes" ADD CONSTRAINT "work_order_notes_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_notes" ADD CONSTRAINT "work_order_notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_activity_logs" ADD CONSTRAINT "process_activity_logs_work_order_process_id_fkey" FOREIGN KEY ("work_order_process_id") REFERENCES "work_order_processes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "process_activity_logs" ADD CONSTRAINT "process_activity_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_payments" ADD CONSTRAINT "work_order_payments_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_payments" ADD CONSTRAINT "work_order_payments_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_chat_messages" ADD CONSTRAINT "work_order_chat_messages_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_chat_messages" ADD CONSTRAINT "work_order_chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_chat_reads" ADD CONSTRAINT "work_order_chat_reads_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_chat_reads" ADD CONSTRAINT "work_order_chat_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_subcategories" ADD CONSTRAINT "expense_subcategories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_subcategories" ADD CONSTRAINT "expense_subcategories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "expense_subcategories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "inventory_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_activities" ADD CONSTRAINT "inventory_activities_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_activities" ADD CONSTRAINT "inventory_activities_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_activities" ADD CONSTRAINT "inventory_activities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qr_inquiries" ADD CONSTRAINT "qr_inquiries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qr_inquiries" ADD CONSTRAINT "qr_inquiries_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_assignees" ADD CONSTRAINT "reminder_assignees_reminder_id_fkey" FOREIGN KEY ("reminder_id") REFERENCES "reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_assignees" ADD CONSTRAINT "reminder_assignees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_assignees" ADD CONSTRAINT "reminder_assignees_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_reminder_id_fkey" FOREIGN KEY ("reminder_id") REFERENCES "reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrences" ADD CONSTRAINT "reminder_occurrences_proxy_for_assignee_id_fkey" FOREIGN KEY ("proxy_for_assignee_id") REFERENCES "reminder_assignees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrence_completions" ADD CONSTRAINT "reminder_occurrence_completions_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "reminder_occurrences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrence_completions" ADD CONSTRAINT "reminder_occurrence_completions_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "reminder_assignees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_occurrence_completions" ADD CONSTRAINT "reminder_occurrence_completions_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_notification_logs" ADD CONSTRAINT "reminder_notification_logs_reminder_id_fkey" FOREIGN KEY ("reminder_id") REFERENCES "reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_notes" ADD CONSTRAINT "patient_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_notes" ADD CONSTRAINT "patient_notes_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_notes" ADD CONSTRAINT "patient_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_advance_payments" ADD CONSTRAINT "patient_advance_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_advance_payments" ADD CONSTRAINT "patient_advance_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_advance_payments" ADD CONSTRAINT "patient_advance_payments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_advance_payments" ADD CONSTRAINT "patient_advance_payments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_advance_payments" ADD CONSTRAINT "patient_advance_payments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_working_hours" ADD CONSTRAINT "clinic_working_hours_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_working_hours" ADD CONSTRAINT "clinic_working_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_working_hours" ADD CONSTRAINT "doctor_working_hours_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_working_hours" ADD CONSTRAINT "doctor_working_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_working_hours" ADD CONSTRAINT "doctor_working_hours_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_started_by_id_fkey" FOREIGN KEY ("started_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_ended_by_id_fkey" FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_odontogram_id_fkey" FOREIGN KEY ("patient_odontogram_id") REFERENCES "patient_odontograms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specializations" ADD CONSTRAINT "specializations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_services" ADD CONSTRAINT "doctor_services_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_services" ADD CONSTRAINT "doctor_services_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_services" ADD CONSTRAINT "doctor_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_configs" ADD CONSTRAINT "clinic_odontogram_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_configs" ADD CONSTRAINT "clinic_odontogram_configs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_treatments" ADD CONSTRAINT "clinic_odontogram_treatments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_treatments" ADD CONSTRAINT "clinic_odontogram_treatments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_diagnostics" ADD CONSTRAINT "clinic_odontogram_diagnostics_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_odontogram_diagnostics" ADD CONSTRAINT "clinic_odontogram_diagnostics_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontograms" ADD CONSTRAINT "patient_odontograms_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_odontogram_id_fkey" FOREIGN KEY ("odontogram_id") REFERENCES "patient_odontograms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_diagnostic_id_fkey" FOREIGN KEY ("diagnostic_id") REFERENCES "clinic_odontogram_diagnostics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_diagnostics" ADD CONSTRAINT "patient_odontogram_diagnostics_diagnosed_by_id_fkey" FOREIGN KEY ("diagnosed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_odontogram_id_fkey" FOREIGN KEY ("odontogram_id") REFERENCES "patient_odontograms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_treatment_id_fkey" FOREIGN KEY ("treatment_id") REFERENCES "clinic_odontogram_treatments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_odontogram_treatments" ADD CONSTRAINT "patient_odontogram_treatments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_records" ADD CONSTRAINT "income_records_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_service_lines" ADD CONSTRAINT "income_service_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_service_lines" ADD CONSTRAINT "income_service_lines_income_record_id_fkey" FOREIGN KEY ("income_record_id") REFERENCES "income_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_service_lines" ADD CONSTRAINT "income_service_lines_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_service_lines" ADD CONSTRAINT "income_service_lines_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_service_lines" ADD CONSTRAINT "income_service_lines_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_product_lines" ADD CONSTRAINT "income_product_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_product_lines" ADD CONSTRAINT "income_product_lines_income_record_id_fkey" FOREIGN KEY ("income_record_id") REFERENCES "income_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_product_lines" ADD CONSTRAINT "income_product_lines_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payments" ADD CONSTRAINT "income_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payments" ADD CONSTRAINT "income_payments_income_record_id_fkey" FOREIGN KEY ("income_record_id") REFERENCES "income_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payments" ADD CONSTRAINT "income_payments_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payments" ADD CONSTRAINT "income_payments_advance_payment_id_fkey" FOREIGN KEY ("advance_payment_id") REFERENCES "patient_advance_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payments" ADD CONSTRAINT "income_payments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payment_advance_usages" ADD CONSTRAINT "income_payment_advance_usages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payment_advance_usages" ADD CONSTRAINT "income_payment_advance_usages_income_record_id_fkey" FOREIGN KEY ("income_record_id") REFERENCES "income_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payment_advance_usages" ADD CONSTRAINT "income_payment_advance_usages_income_payment_id_fkey" FOREIGN KEY ("income_payment_id") REFERENCES "income_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_payment_advance_usages" ADD CONSTRAINT "income_payment_advance_usages_advance_payment_id_fkey" FOREIGN KEY ("advance_payment_id") REFERENCES "patient_advance_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_audits" ADD CONSTRAINT "income_audits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_audits" ADD CONSTRAINT "income_audits_income_record_id_fkey" FOREIGN KEY ("income_record_id") REFERENCES "income_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "income_audits" ADD CONSTRAINT "income_audits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_plan_audits" ADD CONSTRAINT "treatment_plan_audits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_plan_audits" ADD CONSTRAINT "treatment_plan_audits_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_plan_audits" ADD CONSTRAINT "treatment_plan_audits_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_plan_audits" ADD CONSTRAINT "treatment_plan_audits_odontogram_id_fkey" FOREIGN KEY ("odontogram_id") REFERENCES "patient_odontograms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_plan_audits" ADD CONSTRAINT "treatment_plan_audits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_configs" ADD CONSTRAINT "lab_odontogram_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_configs" ADD CONSTRAINT "lab_odontogram_configs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_treatments" ADD CONSTRAINT "lab_odontogram_treatments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_treatments" ADD CONSTRAINT "lab_odontogram_treatments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_diagnostics" ADD CONSTRAINT "lab_odontogram_diagnostics_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_odontogram_diagnostics" ADD CONSTRAINT "lab_odontogram_diagnostics_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontograms" ADD CONSTRAINT "work_order_odontograms_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontograms" ADD CONSTRAINT "work_order_odontograms_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontograms" ADD CONSTRAINT "work_order_odontograms_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontograms" ADD CONSTRAINT "work_order_odontograms_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontograms" ADD CONSTRAINT "work_order_odontograms_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_odontogram_id_fkey" FOREIGN KEY ("odontogram_id") REFERENCES "work_order_odontograms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_diagnostic_id_fkey" FOREIGN KEY ("diagnostic_id") REFERENCES "lab_odontogram_diagnostics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_diagnostics" ADD CONSTRAINT "work_order_odontogram_diagnostics_diagnosed_by_id_fkey" FOREIGN KEY ("diagnosed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_odontogram_id_fkey" FOREIGN KEY ("odontogram_id") REFERENCES "work_order_odontograms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_treatment_id_fkey" FOREIGN KEY ("treatment_id") REFERENCES "lab_odontogram_treatments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_odontogram_treatments" ADD CONSTRAINT "work_order_odontogram_treatments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
