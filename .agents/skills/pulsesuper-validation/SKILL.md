---
name: pulsesuper-validation
description: "PulseSuper project. Reconcile a session, assess agent effectiveness, train or evaluate a challenger."
---

# Journal and validation service

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Reconcile a session, assess agent effectiveness, train or evaluate a challenger. Start with [cloud/model.cjs](../../../cloud/model.cjs) · [cloud/train.cjs](../../../cloud/train.cjs) · [cloud/lab.mjs](../../../cloud/lab.mjs) · [VALIDATION.md](../../../VALIDATION.md).

## Procedure

1. Load private dated exports offline. Join by book, symbol, immutable ID and event order. Separate decisions, shadow samples, opens, partials and closes. Report missing intervals, duplicates and dropped outcomes.
2. Reconcile net, fees and remaining exposure. Trace candidate denominators and model version. Split chronologically, purge overlaps, compare a frozen forward challenger against rules and cash. Keep B trade outcomes separate from control candidate labels.
3. Report sample days, coverage, acceptance, net per risk unit, drawdown, calibration, uncertainty and review status. Feed unresolved discrepancies to release. Never promote automatically.

## Acceptance check

Reject duplicate dates, future features and fixtures in training. A profitable rejected sample is never booked revenue. Missing attribution means effectiveness is unknown. Cite the test or observed event and distinguish missing evidence from a pass.
