---
name: pulsesuper-allocation
description: "PulseSuper project. Review competing proposals, exposure overlap, position limits and cash allocation."
---

# Portfolio allocator

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Review competing proposals, exposure overlap, position limits and cash allocation. Start with [dist/engine.js](../../../dist/engine.js) · [cloud/lab.mjs](../../../cloud/lab.mjs) · [runner.cjs](../../../runner.cjs).

## Procedure

1. Read the specific book's cash, commitments, open quantities, groups, cooldowns, locks and selected limits. Process exits first. Never pool experimental cash.
2. Sort pending candidates using the book's tie rules. Recompute feasible whole units from available ask quantity, fees, free cash and any enabled cap. Recheck group, stale holdings and capacity after each reservation under one writer.
3. Send approved units, reservation, book and ID to execution. Record the limiting constraint or outranked candidate. Release a cancelled reservation once.

## Acceptance check

Test O under simultaneous signals. Compare desired lots and filled units against contract size, freeze, depth, cash and risk caps.

Race two bank proposals and two orders competing for the last cash. Verify no double spend, no duplicate group and no new entry after cutoff. Cite the test or observed event and distinguish missing evidence from a pass.
