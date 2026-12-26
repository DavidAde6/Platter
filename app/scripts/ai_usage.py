"""Print Claude tokens and cost, per day and per stage.

Read-only. Run from app/ with DATABASE_URL set in the repository .env:

    python scripts/ai_usage.py

Each stage saves its own usage in analysis_artifacts.payload -> 'usage'. Scans
made before 2026-12-26 have none and are not counted.
"""

from __future__ import annotations

import sys
from pathlib import Path

from dotenv import load_dotenv

APP_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP_DIR))

from db import connect_direct  # noqa: E402

USAGE_SQL = """
SELECT created_at::date AS day,
       stage,
       payload->'usage'->>'model' AS model,
       COUNT(*) AS calls,
       SUM((payload->'usage'->>'input_tokens')::bigint) AS input_tokens,
       SUM((payload->'usage'->>'output_tokens')::bigint) AS output_tokens,
       SUM((payload->'usage'->>'cost_usd')::numeric) AS cost_usd,
       COUNT(*) FILTER (WHERE payload->'usage'->>'cost_usd' IS NULL) AS unpriced
FROM analysis_artifacts
WHERE payload ? 'usage'
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3
"""


def main() -> None:
    load_dotenv(APP_DIR.parent / ".env")
    with connect_direct() as conn:
        conn.read_only = True
        with conn.cursor() as cur:
            cur.execute(USAGE_SQL)
            rows = cur.fetchall()
    if not rows:
        print("No usage recorded yet. It is saved with each new scan.")
        return
    for r in rows:
        note = f"  ({r['unpriced']} calls have no price)" if r["unpriced"] else ""
        print(f"{r['day']}  {r['stage']:<15} {r['model']:<18} {r['calls']:>5} calls "
              f"{r['input_tokens']:>9} in {r['output_tokens']:>8} out  ${r['cost_usd'] or 0:.4f}{note}")
    print(f"Total: ${sum(r['cost_usd'] or 0 for r in rows):.4f}")


if __name__ == "__main__":
    main()
