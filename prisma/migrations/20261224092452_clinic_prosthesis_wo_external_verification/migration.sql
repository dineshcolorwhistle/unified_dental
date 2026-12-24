-- CreateEnum
CREATE TYPE "ExternalVerificationResult" AS ENUM ('SUCCESS', 'FAILURE');

-- AlterTable
ALTER TABLE "work_order_processes" ADD COLUMN     "external_completed_at" TIMESTAMP(3),
ADD COLUMN     "external_completed_by_id" TEXT,
ADD COLUMN     "external_notes" TEXT,
ADD COLUMN     "external_result" "ExternalVerificationResult";

-- AlterTable
ALTER TABLE "work_orders" ADD COLUMN     "source_clinic_branch_id" TEXT,
ADD COLUMN     "source_clinic_tenant_id" TEXT,
ADD COLUMN     "source_connection_id" TEXT,
ADD COLUMN     "source_patient_id" TEXT;

-- CreateTable
CREATE TABLE "lab_clinic_prostheses" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "lab_clinic_id" TEXT NOT NULL,
    "prosthesis_type_id" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_clinic_prostheses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lab_clinic_prostheses_tenant_id_branch_id_idx" ON "lab_clinic_prostheses"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "lab_clinic_prostheses_lab_clinic_id_idx" ON "lab_clinic_prostheses"("lab_clinic_id");

-- CreateIndex
CREATE INDEX "lab_clinic_prostheses_prosthesis_type_id_idx" ON "lab_clinic_prostheses"("prosthesis_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_clinic_prostheses_lab_clinic_id_prosthesis_type_id_key" ON "lab_clinic_prostheses"("lab_clinic_id", "prosthesis_type_id");

-- CreateIndex
CREATE INDEX "work_order_processes_external_completed_by_id_idx" ON "work_order_processes"("external_completed_by_id");

-- CreateIndex
CREATE INDEX "work_orders_source_clinic_tenant_id_source_clinic_branch_id_idx" ON "work_orders"("source_clinic_tenant_id", "source_clinic_branch_id");

-- CreateIndex
CREATE INDEX "work_orders_source_connection_id_idx" ON "work_orders"("source_connection_id");

-- AddForeignKey
ALTER TABLE "lab_clinic_prostheses" ADD CONSTRAINT "lab_clinic_prostheses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_prostheses" ADD CONSTRAINT "lab_clinic_prostheses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_prostheses" ADD CONSTRAINT "lab_clinic_prostheses_lab_clinic_id_fkey" FOREIGN KEY ("lab_clinic_id") REFERENCES "lab_clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_prostheses" ADD CONSTRAINT "lab_clinic_prostheses_prosthesis_type_id_fkey" FOREIGN KEY ("prosthesis_type_id") REFERENCES "prosthesis_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_clinic_prostheses" ADD CONSTRAINT "lab_clinic_prostheses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_processes" ADD CONSTRAINT "work_order_processes_external_completed_by_id_fkey" FOREIGN KEY ("external_completed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
