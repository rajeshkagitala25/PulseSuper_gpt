---
name: pulsesuper-feed
description: "PulseSuper project. Diagnose missing ticks, token renewal, HTTP 403, polling volume and reconnects."
---

# Feed monitor

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Diagnose missing ticks, token renewal, HTTP 403, polling volume and reconnects. Start with [cloud/always.mjs](../../../cloud/always.mjs) · [cloud/notifier.mjs](../../../cloud/notifier.mjs) · [cloud/depth.mjs](../../../cloud/depth.mjs) · [cloud/quotes.cjs](../../../cloud/quotes.cjs).

## Procedure

1. Read runner state, token source and expiry without values, quote source and last decoded exchange time. Separate dashboard connectivity, authorization, upgrade, subscription and usable depth.
2. Follow the incident procedure in PLAYBOOK.md. Compare a single fresh signed connection with REST paused against normal operation. Preserve owner pauses and pending exits. Check one shared upstream survives tab closure and restarts.
3. Return stage, time, HTTP code, safe trace, attempts by endpoint, last good frame and next test to the instrument validator and release owner.

## Acceptance check

A successful authorization followed by 403 must stay disconnected. A display snapshot cannot reset stream freshness. Cite the test or observed event and distinguish missing evidence from a pass.
