"""First line of defence for the read-only query tool.

This check exists to give the model a clear, early error message. It is NOT the security boundary:
queries always run inside a READ ONLY transaction with a statement timeout, and the database role you
connect with should have SELECT-only grants. Defence in depth.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

ALLOWED_FIRST = {"SELECT", "WITH", "VALUES", "TABLE"}

# Kept deliberately short: a long blocklist rejects harmless column names such as "comment" or "lock".
# Anything that slips through still hits the READ ONLY transaction.
FORBIDDEN = {"INSERT", "UPDATE", "DELETE", "MERGE", "TRUNCATE", "INTO", "CREATE", "ALTER", "DROP", "GRANT", "REVOKE", "COPY"}

_ROW_LOCK = re.compile(r"\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b", re.IGNORECASE)
_DOLLAR_TAG = re.compile(r"\$[A-Za-z_]*\$")


@dataclass(frozen=True)
class GuardResult:
    ok: bool
    sql: str = ""
    reason: str = ""


def strip_literals(sql: str) -> str:
    """Replaces comments, string literals, dollar-quoted bodies and quoted identifiers with blanks."""
    out: list[str] = []
    i, n = 0, len(sql)
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        if ch == "-" and nxt == "-":
            end = sql.find("\n", i)
            i = n if end == -1 else end
            out.append(" ")
        elif ch == "/" and nxt == "*":
            end = sql.find("*/", i + 2)
            i = n if end == -1 else end + 2
            out.append(" ")
        elif ch in ("'", '"'):
            i += 1
            while i < n:
                if sql[i] == ch and i + 1 < n and sql[i + 1] == ch:
                    i += 2
                elif sql[i] == ch:
                    break
                else:
                    i += 1
            i += 1
            out.append(" '' " if ch == "'" else ' "x" ')
        elif ch == "$" and (m := _DOLLAR_TAG.match(sql, i)):
            tag = m.group(0)
            end = sql.find(tag, i + len(tag))
            i = n if end == -1 else end + len(tag)
            out.append(" '' ")
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def check_read_only_sql(text: str) -> GuardResult:
    sql = re.sub(r";\s*$", "", text.strip())
    if not sql:
        return GuardResult(False, reason="Query is empty.")

    bare = strip_literals(sql)
    if ";" in bare:
        return GuardResult(False, reason='Only a single statement is allowed (remove the extra ";").')

    words = re.findall(r"[A-Z_]+", bare.upper())
    first = words[0] if words else ""
    if first not in ALLOWED_FIRST:
        return GuardResult(
            False, reason=f'Only read queries are allowed (SELECT / WITH / VALUES / TABLE), got "{first}".'
        )
    if _ROW_LOCK.search(bare):
        return GuardResult(False, reason="Row-locking clauses (FOR UPDATE / FOR SHARE) are not allowed.")
    bad = next((w for w in words if w in FORBIDDEN), None)
    if bad:
        return GuardResult(False, reason=f'Keyword "{bad}" is not allowed in a read-only query.')
    return GuardResult(True, sql=sql)
