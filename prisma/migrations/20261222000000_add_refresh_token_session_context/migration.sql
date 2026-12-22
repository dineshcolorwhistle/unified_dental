-- AlterTable: refresh_tokens
ALTER TABLE "refresh_tokens"
ADD COLUMN "tenant_id" TEXT,
ADD COLUMN "branch_id" TEXT,
ADD COLUMN "session_context" JSONB;
