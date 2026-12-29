---
name: pulsesuper-execution
description: "PulseSuper project. Investigate paper fills, slippage, partial exits, duplicate events and restart recovery."
---

# Execution simulator

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Investigate paper fills, slippage, partial exits, duplicate events and restart recovery. Start with [dist/engine.js](../../../dist/engine.js) · [runner.cjs](../../../runner.cjs) · [cloud/lab.mjs](../../../cloud/lab.mjs) · [cloud/always.mjs](../../../cloud/always.mjs).

## Procedure

1. Match the proposal ID, book, key and creation time to a later eligible quote. Check depth, trigger, expiry, owner controls and current affordability again.
2. Use observable ask and size for buys and bid and size for exits. Respect book-specific age limits. Serialize ledger updates, retain residual quantity and checkpoint transitions. Never call a broker order endpoint.
3. Send actual paper fill time, price, quantity, proceeds, remaining quantity, slippage and status to manager and journal. Separate cancelled from rejected.

## Acceptance check

Block stock purchases on arm and fill in A–D. Preserve legacy exits and ETF entries. Verify O uses a later contract ask, never spot. Replay a partial bid through restart and prevent expired-key reuse. Verify dated trade records retain partial exit quantities and prices after restart and rollover.

Reject same-frame entries and stale replay. A gap through a stop uses executable price. A partial exit followed by restart must preserve exactly the unsold balance. Cite the test or observed event and distinguish missing evidence from a pass.
