---
name: pulsesuper-positions
description: "PulseSuper project. Review open holdings, trailing protection, invalidation, pending exits and settlement."
---

# Position manager

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Review open holdings, trailing protection, invalidation, pending exits and settlement. Start with [dist/engine.js](../../../dist/engine.js) · [cloud/lab.mjs](../../../cloud/lab.mjs) · [runner.cjs](../../../runner.cjs) · [cloud/always.mjs](../../../cloud/always.mjs).

## Procedure

1. Load each holding's original fill, initial stop, current stop, target, high bid, remaining quantity and exit intent. Check valid bids independently across instruments.
2. Check session close, existing exit intent, stop and target first. Apply the book's own protection rule. In the lab inspect two weak assessments and the 30-minute nonpositive-net low-rank condition. Never loosen a long stop or replace levels with a new scanner plan.
3. Give execution the reason, time, remaining quantity and next valid bid requirement. Flag stale or carried risk to allocation and journal.

## Acceptance check

At 15:30 without a bid preserve pending status across restart. On recovery settle only available units. Verify a manual entry pause leaves protective exits active. Cite the test or observed event and distinguish missing evidence from a pass.
