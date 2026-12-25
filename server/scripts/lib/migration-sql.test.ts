/**
 * Unit checks for the migration runner's SQL helpers.
 * Run with: node --test scripts/lib/migration-sql.test.ts
 * (Pure logic only: no database needed. Jest does not scan scripts/.)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSqlStatements, prepareMigrationSql, describeMigrationError } from './migration-sql.ts';

test('splitter ignores semicolons in strings, comments and dollar-quoted bodies', () => {
  const sql = [
    '-- header; with semicolon',
    'BEGIN;',
    'CREATE TABLE a (id int); -- trailing; comment',
    "INSERT INTO a VALUES ('x;y''z');",
    "DO $$ BEGIN RAISE NOTICE 'a;b'; END $$;",
    '/* block; comment */ CREATE TABLE b (id int);',
    'COMMIT;',
    '',
  ].join('\n');

  const stmts = splitSqlStatements(sql);
  assert.equal(stmts.length, 6);
  assert.deepEqual(
    stmts.map(s => s.startLine),
    [2, 3, 4, 5, 6, 7],
  );
});

test('top-level BEGIN/COMMIT are neutralised and line numbers are preserved', () => {
  const sql = 'BEGIN;\nCREATE TABLE a (id int);\nCOMMIT;\n';
  const prepared = prepareMigrationSql(sql);

  assert.equal(prepared.neutralized, 2);
  assert.deepEqual(prepared.errors, []);
  assert.equal(prepared.sql.split('\n').length, sql.split('\n').length);
  assert.doesNotMatch(prepared.sql, /BEGIN|COMMIT/);
  assert.match(prepared.sql, /CREATE TABLE a/);
});

test('ROLLBACK/ABORT inside a migration file is refused, not silently run', () => {
  const prepared = prepareMigrationSql('CREATE TABLE z (id int);\nROLLBACK;\n');
  assert.equal(prepared.errors.length, 1);
  assert.match(prepared.errors[0], /line 2/);
});

test('error report maps a Postgres position to file line, column and statement', () => {
  const sql = 'CREATE TABLE q (id int);\n\nINSERT INTO nope VALUES (1);\n';
  const err: any = new Error('relation "nope" does not exist');
  err.position = String(sql.indexOf('nope') + 1);

  const report = describeMigrationError(err, sql, '006_x.sql');
  assert.equal(report.summary, '006_x.sql: line 3, column 13, statement #2 (lines 3-3)');
  assert.ok(report.lines.some(l => l.includes('INSERT INTO nope')));
});
