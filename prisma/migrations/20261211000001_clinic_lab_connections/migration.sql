-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "partner_code" TEXT;

-- AlterTable
ALTER TABLE "lab_clinics" ADD COLUMN     "connection_id" TEXT,
ADD COLUMN     "disconnected_at" TIMESTAMP(3),
ADD COLUMN     "is_same_tenant" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "partner_code" TEXT,
ADD COLUMN     "rejected_reason" TEXT,
ADD COLUMN     "remote_branch_id" TEXT,
ADD COLUMN     "remote_tenant_id" TEXT,
ADD COLUMN     "requested_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "lab_clinic_connections" (
    "id" TEXT NOT NULL,
    "lab_tenant_id" TEXT NOT NULL,
    "lab_branch_id" TEXT NOT NULL,
    "clinic_tenant_id" TEXT NOT NULL,
    "clinic_branch_id" TEXT NOT NULL,
    "status" "LabClinicConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "initiated_by_side" "ConnectionSide" NOT NULL,
    "initiated_by_user_id" TEXT NOT NULL,
    "responded_by_user_id" TEXT,
    "disconnected_by_user_id" TEXT,
    "disconnected_by_side" "ConnectionSide",
    "is_same_tenant" BOOLEAN NOT NULL DEFAULT false,
    "rejection_reason" TEXT,
    "notes" TEXT,
    "metadata" JSONB DEFAULT '{}',
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),
    "connected_at" TIMESTAMP(3),
    "disconnected_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_clinic_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_labs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "module_key" TEXT NOT NULL DEFAULT 'CLINIC',
    "name" TEXT NOT NULL,
    "website_url" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "partner_code" TEXT,
    "connection_status" "LabClinicConnectionStatus" NOT NULL DEFAULT 'NOT_CONNECTED',
    "connection_id" TEXT,
    "remote_tenant_id" TEXT,
    "remote_branch_id" TEXT,
    "integration_date" TIMESTAMP(3),
    "external_lab_id" TEXT,
    "is_same_tenant" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "requested_at" TIMESTAMP(3),
    "rejected_reason" TEXT,
    "disconnected_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clinic_labs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lab_clinic_connections_lab_tenant_id_lab_branch_id_status_idx" ON "lab_clinic_connections"("lab_tenant_id", "lab_branch_id", "status");

-- CreateIndex
CREATE INDEX "lab_clinic_connections_clinic_tenant_id_clinic_branch_id_st_idx" ON "lab_clinic_connections"("clinic_tenant_id", "clinic_branch_id", "status");

-- CreateIndex
CREATE INDEX "lab_clinic_connections_status_idx" ON "lab_clinic_connections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "lab_clinic_connections_lab_branch_id_clinic_branch_id_key" ON "lab_clinic_connections"("lab_branch_id", "clinic_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_labs_connection_id_key" ON "clinic_labs"("connection_id");

-- CreateIndex
CREATE INDEX "clinic_labs_tenant_id_idx" ON "clinic_labs"("tenant_id");

-- CreateIndex
CREATE INDEX "clinic_labs_tenant_id_module_key_idx" ON "clinic_labs"("tenant_id", "module_key");

-- CreateIndex
CREATE INDEX "clinic_labs_tenant_id_branch_id_idx" ON "clinic_labs"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "clinic_labs_tenant_id_connection_status_idx" ON "clinic_labs"("tenant_id", "connection_status");

-- CreateIndex
CREATE INDEX "clinic_labs_connection_id_idx" ON "clinic_labs"("connection_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_labs_tenant_id_branch_id_name_key" ON "clinic_labs"("tenant_id", "branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_labs_tenant_id_branch_id_remote_branch_id_key" ON "clinic_labs"("tenant_id", "branch_id", "remote_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_partner_code_key" ON "branches"("partner_code");

-- CreateIndex
CREATE UNIQUE INDEX "lab_clinics_connection_id_key" ON "lab_clinics"("connection_id");

-- CreateIndex
CREATE INDEX "lab_clinics_connection_id_idx" ON "lab_clinics"("connection_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_clinics_tenant_id_branch_id_remote_branch_id_key" ON "lab_clinics"("tenant_id", "branch_id", "remote_branch_id");

-- CreateIndex
CREATE INDEX "doctors_clinic_id_external_id_idx" ON "doctors"("clinic_id", "external_id");

-- CreateIndex
CREATE INDEX "doctors_tenant_id_branch_id_external_id_idx" ON "doctors"("tenant_id", "branch_id", "external_id");

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_lab_tenant_id_fkey" FOREIGN KEY ("lab_tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_lab_branch_id_fkey" FOREIGN KEY ("lab_branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_clinic_tenant_id_fkey" FOREIGN KEY ("clinic_tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_clinic_branch_id_fkey" FOREIGN KEY ("clinic_branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_initiated_by_user_id_fkey" FOREIGN KEY ("initiated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_responded_by_user_id_fkey" FOREIGN KEY ("responded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_connections" ADD CONSTRAINT "lab_clinic_connections_disconnected_by_user_id_fkey" FOREIGN KEY ("disconnected_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_labs" ADD CONSTRAINT "clinic_labs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_labs" ADD CONSTRAINT "clinic_labs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_labs" ADD CONSTRAINT "clinic_labs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
