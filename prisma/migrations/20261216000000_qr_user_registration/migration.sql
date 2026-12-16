-- CreateEnum
CREATE TYPE "RegistrationTargetRole" AS ENUM ('LAB_ADMIN', 'CLINIC_ADMIN', 'LAB_TECHNICIAN', 'CLINIC_STAFF');

-- CreateEnum
CREATE TYPE "RegistrationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "user_registration_qrs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL,
    "target_role" "RegistrationTargetRole" NOT NULL,
    "scope_key" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "regenerated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_registration_qrs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_registration_requests" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "qr_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL,
    "target_role" "RegistrationTargetRole" NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "email" TEXT NOT NULL,
    "phone_country_code" TEXT DEFAULT '+52',
    "phone_number" TEXT,
    "role_title" TEXT,
    "preferred_locale" TEXT NOT NULL DEFAULT 'en',
    "status" "RegistrationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_user_id" TEXT,
    "submitted_ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_registration_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_registration_qrs_scope_key_key" ON "user_registration_qrs"("scope_key");

-- CreateIndex
CREATE UNIQUE INDEX "user_registration_qrs_token_key" ON "user_registration_qrs"("token");

-- CreateIndex
CREATE INDEX "user_registration_qrs_tenant_id_target_role_idx" ON "user_registration_qrs"("tenant_id", "target_role");

-- CreateIndex
CREATE INDEX "user_registration_qrs_tenant_id_branch_id_target_role_idx" ON "user_registration_qrs"("tenant_id", "branch_id", "target_role");

-- CreateIndex
CREATE INDEX "user_registration_requests_tenant_id_target_role_status_idx" ON "user_registration_requests"("tenant_id", "target_role", "status");

-- CreateIndex
CREATE INDEX "user_registration_requests_tenant_id_branch_id_target_role__idx" ON "user_registration_requests"("tenant_id", "branch_id", "target_role", "status");

-- CreateIndex
CREATE INDEX "user_registration_requests_tenant_id_email_status_idx" ON "user_registration_requests"("tenant_id", "email", "status");

-- CreateIndex
CREATE INDEX "user_registration_requests_created_at_idx" ON "user_registration_requests"("created_at");

-- AddForeignKey
ALTER TABLE "user_registration_qrs" ADD CONSTRAINT "user_registration_qrs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_qrs" ADD CONSTRAINT "user_registration_qrs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_qrs" ADD CONSTRAINT "user_registration_qrs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_requests" ADD CONSTRAINT "user_registration_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_requests" ADD CONSTRAINT "user_registration_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_requests" ADD CONSTRAINT "user_registration_requests_qr_id_fkey" FOREIGN KEY ("qr_id") REFERENCES "user_registration_qrs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_requests" ADD CONSTRAINT "user_registration_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_registration_requests" ADD CONSTRAINT "user_registration_requests_created_user_id_fkey" FOREIGN KEY ("created_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
