---
name: pulsesuper-dashboard
description: "PulseSuper project. Change the orchestrator, table, instrument labels, mobile layout or stale-state display."
---

# Dashboard and execution tracker

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Change the orchestrator, table, instrument labels, mobile layout or stale-state display. Start with [cloud/mobile.html](../../../cloud/mobile.html) · [cloud/dashboard-feed.js](../../../cloud/dashboard-feed.js) · [cloud/lab-ui.js](../../../cloud/lab-ui.js) · [cloud/standalone.cjs](../../../cloud/standalone.cjs) · [cloud/ui_test.py](../../../cloud/ui_test.py).

## Procedure

1. Identify which deployment and build are visible. Inspect actual state shape and selected book. Place Parallel orchestrator first and keep collapsible sections accessible.
2. Use a compact table with instrument, entry, stop, target, current or exit and signed net. Green positive and red negative with explicit signs. Expand for side, quantity, thesis, fees, depth, fills and timestamps where present. Preserve filters, focus and expansion on refresh.
3. Report build, data source, mobile and desktop checks and any unavailable fields to release. Show estimated, stale, sampled and settled states distinctly.

## Acceptance check

Check O rows show the venue, strike, CE or PE, expiry and filled lots × lot size. Label historical shares accurately. Check exactly 13 underlyings, no new A–D entries and headline P&L defaulting to O. Verify O shows requested lots, sizing limit and initial distance. Review the daily audit on mobile, keep book totals separate and identify missing archives.

Verify 390 and 1376 px, keyboard toggles, no page overflow, an armed row without net, a partial exit and a missing strike without guessing. Cite the test or observed event and distinguish missing evidence from a pass.
