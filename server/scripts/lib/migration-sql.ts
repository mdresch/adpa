/**
 * Pure SQL helpers for the migration runner.
 *
 * Kept free of imports and of TypeScript-only syntax (no enums, no parameter
 * properties) so the logic can be exercised directly with Node's built-in
 * type stripping, without installing the server dependency tree.
 *
 * Three jobs:
 *  1. splitSqlStatements  - find statement boundaries and their line numbers,
 *                           respecting quotes, comments and dollar-quoting.
 *  2. prepareMigrationSql - neutralise the file's own top-level BEGIN/COMMIT so
 *                           the runner's transaction is the only one. Line
 *                           numbers and character offsets are preserved.
 *  3. describeMigrationError - turn a Postgres error into file/line/statement.
 */

export interface SqlStatement {
  index: number;
  start: number; // offset of first significant character
  end: number; // offset just past the terminating ';' (or end of input)
  startLine: number; // 1-based
  endLine: number; // 1-based
  text: string;
}

export interface PreparedMigrationSql {
  sql: string;
  neutralized: number; // number of top-level BEGIN/COMMIT statements disabled
  errors: string[]; // problems that make the file unsafe to run in the runner's transaction
}

const TX_CONTROL = /^(BEGIN|START\s+TRANSACTION|COMMIT|END)(\s+(WORK|TRANSACTION))?\s*;$/i;
const TX_ESCAPE = /^(ROLLBACK|ABORT)(\s+(WORK|TRANSACTION))?\s*;$/i;

function isIdentChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

function buildLineStarts(sql: string): number[] {
  const starts = [0];
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

/** 1-based line number containing the character at `offset`. */
export function lineOfOffset(lineStarts: number[], offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * Split SQL into top-level statements. Semicolons inside string literals,
 * quoted identifiers, comments and dollar-quoted bodies do not terminate a
 * statement. Comments and whitespace before the first token are excluded
 * from `start`, so `startLine` points at the first real token.
 */
export function splitSqlStatements(sql: string): SqlStatement[] {
  const lineStarts = buildLineStarts(sql);
  const statements: SqlStatement[] = [];
  const n = sql.length;
  let i = 0;
  let stmtStart = -1;

  const push = (start: number, end: number) => {
    const text = sql.slice(start, end);
    statements.push({
      index: statements.length,
      start,
      end,
      startLine: lineOfOffset(lineStarts, start),
      endLine: lineOfOffset(lineStarts, Math.max(start, end - 1)),
      text,
    });
  };

  while (i < n) {
    const c = sql[i];

    // Line comment
    if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') i++;
      continue;
    }

    // Block comment (Postgres allows nesting)
    if (c === '/' && sql[i + 1] === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }

    if (/\s/.test(c)) {
      i++;
      continue;
    }

    if (stmtStart < 0) stmtStart = i;

    // String literal. E'...' strings honour backslash escapes.
    if (c === "'") {
      const backslashEscapes = (sql[i - 1] === 'E' || sql[i - 1] === 'e') && !isIdentChar(sql[i - 2]);
      i++;
      while (i < n) {
        if (backslashEscapes && sql[i] === '\\') {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Quoted identifier
    if (c === '"') {
      i++;
      while (i < n && sql[i] !== '"') i++;
      i++;
      continue;
    }

    // Dollar quoting: $$ ... $$ or $tag$ ... $tag$
    if (c === '$' && !isIdentChar(sql[i - 1])) {
      const match = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 128));
      if (match) {
        const tag = match[0];
        const close = sql.indexOf(tag, i + tag.length);
        i = close < 0 ? n : close + tag.length;
        continue;
      }
    }

    if (c === ';') {
      push(stmtStart, i + 1);
      stmtStart = -1;
      i++;
      continue;
    }

    i++;
  }

  if (stmtStart >= 0) push(stmtStart, n);
  return statements;
}

/**
 * Disable the file's own top-level transaction control so the runner can wrap
 * the whole file in one transaction. Disabled statements are overwritten with
 * spaces (newlines kept), so every remaining statement keeps its line number
 * and character offset for error reporting.
 *
 * ROLLBACK/ABORT cannot be disabled safely (the runner would then record a
 * migration that partly rolled back), so such a file is reported in `errors`.
 */
export function prepareMigrationSql(sql: string): PreparedMigrationSql {
  const statements = splitSqlStatements(sql);
  const errors: string[] = [];
  let out = sql;
  let neutralized = 0;

  // Walk from the end so earlier offsets stay valid.
  for (let k = statements.length - 1; k >= 0; k--) {
    const stmt = statements[k];
    const core = stmt.text.trim();
    if (TX_CONTROL.test(core)) {
      const blanked = stmt.text.replace(/[^\n]/g, ' ');
      out = out.slice(0, stmt.start) + blanked + out.slice(stmt.end);
      neutralized++;
    } else if (TX_ESCAPE.test(core)) {
      errors.push(`line ${stmt.startLine}: ${core} is not allowed; the runner owns the transaction`);
    }
  }

  return { sql: out, neutralized, errors };
}

export interface MigrationErrorReport {
  summary: string;
  lines: string[];
}

/**
 * Describe a failed migration: the file line and statement that failed,
 * with a few lines of source around it. Falls back to Postgres' `where`
 * context when the error has no position (e.g. errors raised inside PL/pgSQL).
 */
export function describeMigrationError(err: any, sql: string, filename: string): MigrationErrorReport {
  const statements = splitSqlStatements(sql);
  const lineStarts = buildLineStarts(sql);
  const totalLines = lineStarts.length;
  const pgPosition = Number(err && err.position);
  const message = (err && err.message) || String(err);

  const out: string[] = [];
  let summary: string;

  if (Number.isFinite(pgPosition) && pgPosition >= 1 && pgPosition <= sql.length + 1) {
    const offset = Math.min(pgPosition - 1, Math.max(0, sql.length - 1));
    const line = lineOfOffset(lineStarts, offset);
    const column = offset - lineStarts[line - 1] + 1;
    const stmt = statements.find(s => offset >= s.start && offset < s.end);
    const stmtNo = stmt ? stmt.index + 1 : undefined;
    const stmtRange = stmt ? `, statement #${stmtNo} (lines ${stmt.startLine}-${stmt.endLine})` : '';
    summary = `${filename}: line ${line}, column ${column}${stmtRange}`;
    out.push(`  Source around line ${line}:`);
    const from = Math.max(1, line - 2);
    const to = Math.min(totalLines, line + 2);
    for (let ln = from; ln <= to; ln++) {
      const start = lineStarts[ln - 1];
      const end = ln < totalLines ? lineStarts[ln] - 1 : sql.length;
      const marker = ln === line ? '>' : ' ';
      out.push(`  ${marker} ${String(ln).padStart(5)} | ${sql.slice(start, end).replace(/\r$/, '')}`);
    }
  } else if (err && err.where) {
    summary = `${filename}: error inside a PL/pgSQL body (no source position available)`;
    out.push(`  Context: ${err.where}`);
  } else {
    summary = `${filename}: error with no source position`;
  }

  out.unshift(`  ${message}`);
  if (err && err.code) out.push(`  SQLSTATE: ${err.code}`);
  if (err && err.detail) out.push(`  Detail: ${err.detail}`);
  if (err && err.hint) out.push(`  Hint: ${err.hint}`);

  return { summary, lines: out };
}
