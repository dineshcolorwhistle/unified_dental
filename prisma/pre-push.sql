-- Idempotent pre-push preparation for safe non-interactive `prisma db push` deployments.
-- Ensures `ReminderAlertType` and `reminder_notification_logs` unique constraint migration
-- succeed cleanly without requiring `--accept-data-loss`.

DO $$
DECLARE
  rec record;
BEGIN
  IF to_regclass('public.reminder_notification_logs') IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'ReminderAlertType'
  ) THEN
    CREATE TYPE "public"."ReminderAlertType" AS ENUM ('ASSIGNED', 'PRE_2H', 'OVERDUE');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'reminder_notification_logs'
      AND column_name = 'alert_type'
  ) THEN
    ALTER TABLE "public"."reminder_notification_logs"
    ADD COLUMN "alert_type" "public"."ReminderAlertType" NOT NULL DEFAULT 'PRE_2H';
  END IF;

  DELETE FROM "public"."reminder_notification_logs" a
  USING "public"."reminder_notification_logs" b
  WHERE a.ctid < b.ctid
    AND a."reminder_id" = b."reminder_id"
    AND a."occurrence_key" = b."occurrence_key"
    AND a."alert_type" = b."alert_type";

  FOR rec IN (
    SELECT
      i.relname AS index_name,
      c.conname AS constraint_name
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    LEFT JOIN pg_constraint c ON c.conindid = ix.indexrelid AND c.contype = 'u'
    WHERE n.nspname = 'public'
      AND t.relname = 'reminder_notification_logs'
      AND ix.indisunique = true
      AND (
        SELECT array_agg(a.attname::text ORDER BY u.ord)
        FROM unnest(ix.indkey) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
      ) = ARRAY['reminder_id', 'occurrence_key']
  ) LOOP
    IF rec.constraint_name IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE "public"."reminder_notification_logs" DROP CONSTRAINT IF EXISTS %I',
        rec.constraint_name
      );
    ELSE
      EXECUTE format('DROP INDEX IF EXISTS "public".%I', rec.index_name);
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'reminder_notification_logs'
      AND ix.indisunique = true
      AND (
        SELECT array_agg(a.attname::text ORDER BY u.ord)
        FROM unnest(ix.indkey) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = u.attnum
      ) = ARRAY['reminder_id', 'occurrence_key', 'alert_type']
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS "reminder_notification_logs_reminder_id_occurrence_key_alert_type_key" ON "public"."reminder_notification_logs"("reminder_id", "occurrence_key", "alert_type")';
  END IF;
END $$;
