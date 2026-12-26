---
name: pulsesuper-scanner
description: "PulseSuper project. Trace breakout, pullback, momentum, reclaim and competing setup proposals."
---

# Setup scanner

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Trace breakout, pullback, momentum, reclaim and competing setup proposals. Start with [dist/engine.js](../../../dist/engine.js) · [runner.cjs](../../../runner.cjs) · [cloud/lab.mjs](../../../cloud/lab.mjs).

## Procedure

1. Read regime, breadth, spread, closed prices, volume and support. Trace control eligibility separately from labSignal. Log each contributing strategy and which one ranked first.
2. Check breakout votes, pullback recovery, momentum across windows and range reclaim against code. Rebuild levels from past-only neighbours. Require stop below entry and target above it. Keep the original proposal time.
3. Provide the estimator with symbol, setup, supporting evidence, trigger, initial stop, target, expiry and invalidation. Return Wait with failed checks when unavailable.

## Acceptance check

A perfect vote score with a failed breadth check must not bypass the gate. Confirm one proposal per book and key. Cite the test or observed event and distinguish missing evidence from a pass.
