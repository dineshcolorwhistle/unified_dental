const path = require('path');
const { execFileSync } = require('child_process');
const { PrismaClient } = require('@prisma/client');

const BASELINE_MIGRATION = '00000000000000_baseline';
const ROOT_DIR = path.join(__dirname, '..');
const PRISMA_CLI = path.join(ROOT_DIR, 'node_modules', 'prisma', 'build', 'index.js');

function runPrisma(args) {
  execFileSync(process.execPath, [PRISMA_CLI, ...args], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
}

async function inspectDatabaseState() {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRaw`
      SELECT
        to_regclass('public._prisma_migrations')::text AS migrations_table,
        to_regclass('public.tenants')::text AS tenants_table,
        to_regclass('public.lab_clinic_connections')::text AS connections_table,
        to_regclass('public.clinic_labs')::text AS clinic_labs_table,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'branches'
            AND column_name = 'partner_code'
        ) AS has_branch_partner_code,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'lab_clinics'
            AND column_name = 'connection_id'
        ) AS has_lab_clinic_connection_id
    `;
    return rows[0];
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const state = await inspectDatabaseState();

  // First-time transition on an existing db-push database (no _prisma_migrations yet)
  if (!state.migrations_table && state.tenants_table) {
    const hasAnyConnectionSchema =
      Boolean(state.connections_table) ||
      Boolean(state.clinic_labs_table) ||
      Boolean(state.has_branch_partner_code) ||
      Boolean(state.has_lab_clinic_connection_id);

    if (hasAnyConnectionSchema) {
      throw new Error(
        [
          'Database already has tables and partial/full connection schema without _prisma_migrations.',
          'Please inspect the database and run `npx prisma migrate resolve --applied <migration>` explicitly before deploying.',
        ].join(' '),
      );
    }

    console.log(
      `Existing schema detected without _prisma_migrations. Marking ${BASELINE_MIGRATION} as applied...`,
    );
    runPrisma(['migrate', 'resolve', '--applied', BASELINE_MIGRATION]);
  }

  console.log('Applying Prisma migrations via `prisma migrate deploy`...');
  runPrisma(['migrate', 'deploy']);
}

main().catch((err) => {
  console.error('❌ Prisma migration deployment failed:', err);
  process.exit(1);
});
