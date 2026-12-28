---
name: pulsesuper
description: "PulseSuper project. Route a multi-role change, session review or incident to the relevant project skills."
---

# PulseSuper workflow

Start with [AGENTS.md](../../../AGENTS.md) and [current state](../../../CURRENT_STATE.md) if not already loaded. Use the [code map](../../../CODE_MAP.md) to select one relevant role first. Follow the paths below only as evidence requires. Read the matching [playbook](../../../PLAYBOOK.md) section for detailed checks. Keep the project paper-only, limited to NSE cash and listed index and NSE stock options and free to run. Never include credentials or private journals in a commit.

- Missing prices or 403 → feed, then instrument. Stop before strategy analysis if quote evidence is missing.
- Missing entry → regime, breadth, scanner, cost, opposition, lead, allocation and execution. Stop at the first binding rejection.
- Exit or P&L mismatch → positions, execution, cost and validation. Check dashboard presentation last.
- Accuracy → validation and lead. Require unseen observations.
- Presentation or alerts → dashboard or Slack. Inspect the originating journal first.
- Cross-cutting changes → release. Check the build, run relevant gates and separate deployment from live verification.

Report finding, evidence, change, checks and unresolved risks. Use the smallest relevant context. Do not start extra services or delegate simply because multiple roles apply.
