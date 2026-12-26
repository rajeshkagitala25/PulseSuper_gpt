---
name: pulsesuper-regime
description: "PulseSuper project. Investigate warm-up, closed bars, volatility, trend and multi-timeframe disagreement."
---

# Market regime analyst

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Investigate warm-up, closed bars, volatility, trend and multi-timeframe disagreement. Start with [runner.cjs](../../../runner.cjs) · [dist/engine.js](../../../dist/engine.js) · [cloud/lab.mjs](../../../cloud/lab.mjs).

## Procedure

1. Check symbol continuity, timestamps and completed one-minute closes. Trace the 30-close control warm-up and 31-close lab requirement for 30-minute returns.
2. Recompute direction, efficiency and volatility using past observations. In labSignal count positive 1, 3, 5, 15 and 30 minute moves. Identify weak or volatile conditions and any Reclaim exception.
3. Send state, lookback, cutoff, move vector and missing inputs to scanner and position manager. Distinguish unknown from declining.

## Acceptance check

Change an unfinished bar and confirm prior decisions stay fixed. With 30 closes the lab must still wait. Cite the test or observed event and distinguish missing evidence from a pass.
