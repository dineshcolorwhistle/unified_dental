-- CreateEnum
CREATE TYPE "WorkOrderPublicLinkStatus" AS ENUM ('ACTIVE', 'USED', 'EXPIRED', 'REVOKED');

-- AlterTable: work_orders
ALTER TABLE "work_orders" DROP CONSTRAINT "work_orders_created_by_id_fkey";
ALTER TABLE "work_orders" ALTER COLUMN "created_by_id" DROP NOT NULL;
ALTER TABLE "work_orders" ADD COLUMN "created_by_doctor_id" TEXT;

-- AlterTable: work_order_notes
ALTER TABLE "work_order_notes" ALTER COLUMN "user_id" DROP NOT NULL;
ALTER TABLE "work_order_notes" ADD COLUMN "doctor_id" TEXT;

-- CreateTable: work_order_public_links
CREATE TABLE "work_order_public_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL DEFAULT 'LAB',
    "doctor_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" "WorkOrderPublicLinkStatus" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "work_order_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "submitted_ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_order_public_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_orders_created_by_doctor_id_idx" ON "work_orders"("created_by_doctor_id");

-- CreateIndex
CREATE INDEX "work_order_notes_doctor_id_idx" ON "work_order_notes"("doctor_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_public_links_token_key" ON "work_order_public_links"("token");

-- CreateIndex
CREATE UNIQUE INDEX "work_order_public_links_work_order_id_key" ON "work_order_public_links"("work_order_id");

-- CreateIndex
CREATE INDEX "work_order_public_links_tenant_id_branch_id_idx" ON "work_order_public_links"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "work_order_public_links_tenant_id_doctor_id_idx" ON "work_order_public_links"("tenant_id", "doctor_id");

-- CreateIndex
CREATE INDEX "work_order_public_links_expires_at_idx" ON "work_order_public_links"("expires_at");

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_created_by_doctor_id_fkey" FOREIGN KEY ("created_by_doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_notes" ADD CONSTRAINT "work_order_notes_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_public_links" ADD CONSTRAINT "work_order_public_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_public_links" ADD CONSTRAINT "work_order_public_links_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_public_links" ADD CONSTRAINT "work_order_public_links_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_public_links" ADD CONSTRAINT "work_order_public_links_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_public_links" ADD CONSTRAINT "work_order_public_links_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
