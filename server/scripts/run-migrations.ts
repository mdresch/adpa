/**
 * Database Migration Runner
 * Consolidates all migrations into a clean baseline + incremental updates
 */

import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import db from '../src/lib/db';
import { prepareMigrationSql, describeMigrationError } from './lib/migration-sql';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Bypass SSL certificate validation for cloud databases
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

interface MigrationFile {
  number: number;
  name: string;
  filename: string;
  filepath: string;
}

/**
 * Drops and recreates the public schema to start fresh
 */
async function resetPublicSchema() {
  console.log('🧨 Resetting public schema...');
  await db.query('DROP SCHEMA public CASCADE');
  await db.query('CREATE SCHEMA public');
  await db.query('GRANT ALL ON SCHEMA public TO CURRENT_USER');
  await db.query('GRANT ALL ON SCHEMA public TO public');
  console.log('✅ Public schema reset successfully\n');
}

/**
 * Get all migration files from migrations directory
 */
function getMigrationFiles(): MigrationFile[] {
  const migrationsDir = path.resolve(__dirname, '../migrations');
  
  if (!fs.existsSync(migrationsDir)) {
    console.error(`❌ Migrations directory not found: ${migrationsDir}`);
    process.exit(1);
  }

  const files = fs.readdirSync(migrationsDir)
    .filter(file => file.endsWith('.sql'))
    .map(file => {
      // Matches both 000_baseline.sql and 001_some_migration.sql
      const match = file.match(/^(\d+)_(.+)\.sql$/);
      if (!match) return null;
      
      return {
        number: parseInt(match[1]),
        name: match[2],
        filename: file,
        filepath: path.join(migrationsDir, file)
      };
    })
    .filter((file): file is MigrationFile => file !== null)
    .sort((a, b) => a.number - b.number);

  return files;
}

/**
 * Create migrations tracking table if it doesn't exist
 */
async function ensureMigrationsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      migration_number INTEGER UNIQUE NOT NULL,
      migration_name VARCHAR(255) NOT NULL,
      executed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
}

/**
 * Check if migration has already been run
 */
async function isMigrationExecuted(migrationNumber: number): Promise<boolean> {
  const result = await db.query(
    'SELECT 1 FROM schema_migrations WHERE migration_number = $1',
    [migrationNumber]
  );
  return result && result.rows && result.rows.length > 0;
}

/**
 * Run a single migration inside one transaction.
 *
 * The file's SQL and the schema_migrations bookkeeping row commit together or
 * not at all. Any statement error rolls back the whole file, releases the
 * connection (so no aborted transaction is left in the pool), and reports the
 * failing file line and statement.
 */
async function runMigration(migration: MigrationFile, force: boolean = false) {
  const alreadyExecuted = await isMigrationExecuted(migration.number);

  if (alreadyExecuted && !force) {
    console.log(`⏭️  Skipping ${migration.filename} (already executed)`);
    return { success: true, skipped: true };
  }

  console.log(`\n🔄 Running migration: ${migration.filename}`);

  const sql = fs.readFileSync(migration.filepath, 'utf8');
  const prepared = prepareMigrationSql(sql);
  if (prepared.errors.length > 0) {
    console.error(`❌ Refusing to run ${migration.filename} (transaction control not allowed):`);
    prepared.errors.forEach(e => console.error(`  ${e}`));
    return { success: false, skipped: false, error: new Error(prepared.errors.join('; ')) };
  }
  if (prepared.neutralized > 0) {
    console.log(`   ℹ️  Disabled ${prepared.neutralized} BEGIN/COMMIT statement(s) in file; runner owns the transaction`);
  }

  const client = await db.getPool().connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    await client.query(prepared.sql);

    if (!alreadyExecuted) {
      await client.query(
        'INSERT INTO schema_migrations (migration_number, migration_name) VALUES ($1, $2)',
        [migration.number, migration.filename]
      );
    }

    await client.query('COMMIT');
    console.log(`✅ Successfully executed: ${migration.filename}`);
    return { success: true, skipped: false };
  } catch (error: any) {
    try {
      await client.query('ROLLBACK');
      console.error(`↩️  Rolled back ${migration.filename}; no statements from this file were applied`);
    } catch (rollbackError: any) {
      // Connection is unusable; drop it from the pool instead of reusing it.
      releaseError = rollbackError;
      console.error(`⚠️  ROLLBACK failed for ${migration.filename}: ${rollbackError?.message || rollbackError}`);
    }

    const report = describeMigrationError(error, prepared.sql, migration.filename);
    console.error(`❌ Failed to execute ${report.summary}`);
    report.lines.forEach(line => console.error(line));
    return { success: false, skipped: false, error };
  } finally {
    client.release(releaseError);
  }
}

/**
 * Main migration runner
 */
async function runMigrations() {
  console.log('🚀 ADPA Database Migration Runner\n');
  console.log('=' .repeat(60));
  
  try {
    // Get command line arguments
    const args = process.argv.slice(2);
    const isReset = args.includes('--reset');
    const forceAll = args.includes('--all') || args.includes('-a');
    
    // Initialize DB
    await db.initDb();

    if (isReset) {
      await resetPublicSchema();
    }

    // Ensure migrations tracking table exists
    await ensureMigrationsTable();

    // Get all migration files
    const migrations = getMigrationFiles();
    console.log(`📁 Found ${migrations.length} migration files`);

    if (migrations.length === 0) {
      console.log('⚠️  No migration files found');
      return;
    }

    // Run migrations
    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const migration of migrations) {
      const result = await runMigration(migration, forceAll);
      
      if (result.success) {
        if (result.skipped) {
          skippedCount++;
        } else {
          successCount++;
        }
      } else {
        failedCount++;
        // Stop on first error
        break;
      }
    }

    // Summary
    console.log('\n' + '=' .repeat(60));
    console.log('📊 Migration Summary:\n');
    console.log(`✅ Executed: ${successCount}`);
    console.log(`⏭️  Skipped:  ${skippedCount}`);
    console.log(`❌ Failed:   ${failedCount}`);
    
    if (failedCount === 0) {
      console.log('\n🎉 Database is up to date!');
    } else {
      console.log('\n⚠️  Migration failed. Please check errors above.');
      process.exit(1);
    }

  } catch (error) {
    console.error('\n❌ Migration runner failed:');
    console.error(error);
    process.exit(1);
  } finally {
    await db.end();
  }
}

// Run migrations
runMigrations();
