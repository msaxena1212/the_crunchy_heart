import fs from 'fs';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;

const pool = new pg.Pool({ connectionString });

async function main() {
  const file = process.argv[2] || 'database/migrations/update_bulk_suta_grades.sql';
  console.log(`Running migration from ${file}...`);
  const sql = fs.readFileSync(file, 'utf8');
  await pool.query(sql);
  console.log('MIGRATION_SUCCESS');
  await pool.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
