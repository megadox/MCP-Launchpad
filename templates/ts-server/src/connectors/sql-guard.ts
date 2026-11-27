/**
 * First line of defence for the read-only query tool.
 *
 * This check exists to give the model a clear, early error message. It is NOT the security
 * boundary: queries always run inside `BEGIN READ ONLY` with a statement timeout, and the
 * database role you connect with should have SELECT-only grants. Defence in depth.
 */

const ALLOWED_FIRST = new Set(['SELECT', 'WITH', 'VALUES', 'TABLE']);

// Kept deliberately short: a long blocklist rejects harmless column names such as "comment" or "lock".
// Anything that slips through still hits the READ ONLY transaction.
const FORBIDDEN = [
  'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'TRUNCATE', 'INTO',
  'CREATE', 'ALTER', 'DROP', 'GRANT', 'REVOKE', 'COPY',
];

export type GuardResult = { ok: true; sql: string } | { ok: false; reason: string };

/** Replaces comments, string literals, dollar-quoted bodies and quoted identifiers with blanks. */
export function stripLiterals(sql: string): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += ' ';
    } else if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
      out += ' ';
    } else if (ch === "'" || ch === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] === ch && sql[i + 1] === ch) i += 2;
        else if (sql[i] === ch) break;
        else i++;
      }
      i++;
      out += ch === "'" ? " '' " : ' "x" ';
    } else if (ch === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? sql.length : end + tag.length;
        out += " '' ";
      } else {
        out += ch;
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

export function checkReadOnlySql(input: string): GuardResult {
  const sql = input.trim().replace(/;\s*$/, '');
  if (!sql) return { ok: false, reason: 'Query is empty.' };

  const bare = stripLiterals(sql);
  if (bare.includes(';')) {
    return { ok: false, reason: 'Only a single statement is allowed (remove the extra ";").' };
  }

  const words = bare.toUpperCase().match(/[A-Z_]+/g) ?? [];
  const first = words[0];
  if (!first || !ALLOWED_FIRST.has(first)) {
    return { ok: false, reason: `Only read queries are allowed (SELECT / WITH / VALUES / TABLE), got "${first ?? ''}".` };
  }
  if (/\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b/i.test(bare)) {
    return { ok: false, reason: 'Row-locking clauses (FOR UPDATE / FOR SHARE) are not allowed.' };
  }
  const bad = words.find((w) => FORBIDDEN.includes(w));
  if (bad) {
    return { ok: false, reason: `Keyword "${bad}" is not allowed in a read-only query.` };
  }
  return { ok: true, sql };
}
