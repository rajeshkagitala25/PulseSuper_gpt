---
name: pulsesuper-breadth
description: "PulseSuper project. Explain benchmark, breadth or relative-volume vetoes."
---

# Breadth and benchmark analyst

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Explain benchmark, breadth or relative-volume vetoes. Start with [runner.cjs](../../../runner.cjs) · [cloud/quotes.cjs](../../../cloud/quotes.cjs) · [cloud/lab.mjs](../../../cloud/lab.mjs).

## Procedure

1. Trace index mapping and use the same decision timestamp for all comparisons. Count fresh stocks in slots 3 through 12 within five seconds, excluding ETFs and indices.
2. Require at least six constituents with six closes. Compare latest against sixth-last, then compute advancing fraction. Check benchmark latest against tenth-last and volume against ten prior positive observations.
3. Send benchmark direction and age, numerator, denominator, relative volume and missing reasons to scanner. Flag breadth below 0.5 or relative volume below 1.

## Acceptance check

Five fresh stocks yield unavailable breadth. Three advances out of six pass breadth alone. Missing volume cannot count as confirmation. Cite the test or observed event and distinguish missing evidence from a pass.
