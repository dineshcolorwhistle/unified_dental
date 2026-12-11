-- CreateEnum
CREATE TYPE "ConnectionSide" AS ENUM ('LAB', 'CLINIC');

-- AlterEnum
-- Split into its own migration so PostgreSQL commits the new enum values
-- before subsequent migrations reference 'PENDING' as a column default.
ALTER TYPE "LabClinicConnectionStatus" ADD VALUE IF NOT EXISTS 'PENDING';
ALTER TYPE "LabClinicConnectionStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
ALTER TYPE "LabClinicConnectionStatus" ADD VALUE IF NOT EXISTS 'DISCONNECTED';
