---
name: pulsesuper-release
description: "PulseSuper project. Plan, test, publish, verify or roll back a PulseSuper change."
---

# Release and incident owner

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Plan, test, publish, verify or roll back a PulseSuper change. Start with [PLAYBOOK.md](../../../PLAYBOOK.md) · [UNATTENDED.md](../../../UNATTENDED.md) · [wrangler.jsonc](../../../wrangler.jsonc) · [cloud/standalone.cjs](../../../cloud/standalone.cjs) · [cloud/build.cjs](../../../cloud/build.cjs).

## Procedure

1. Confirm target, current main SHA, changed paths, known-good build, session state and rollback compatibility. Separate documentation checks from runtime gates.
2. Run the release checklist in PLAYBOOK.md. Inspect diffs for secrets and deleted checks. Use a guarded fast-forward. Verify the served build and separately report authenticated and live evidence. Preserve SQLite on rollback.
3. Return revision, scope, commands and results, production evidence, unresolved blockers and the smallest next test. Update affected skills when responsibilities change.

## Acceptance check

A successful build with an old production header remains unverified. A matching header with no broker frames proves deployment only. Cite the test or observed event and distinguish missing evidence from a pass.
