---
name: pulsesuper-instrument
description: "PulseSuper project. Check broker identity, weekly or monthly expiry, quote freshness, spread and executable size."
---

# Instrument and liquidity validator

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Check broker identity, weekly or monthly expiry, quote freshness, spread and executable size. Start with [cloud/quotes.cjs](../../../cloud/quotes.cjs) · [runner.cjs](../../../runner.cjs) · [cloud/lab.mjs](../../../cloud/lab.mjs) · [cloud/mobile.html](../../../cloud/mobile.html).

## Procedure

1. Resolve the original key against the correct instrument universe. Keep underlying, product, expiry, strike, CE or PE and buy or sell side distinct. Quarantine conflicting metadata.
2. Compare receive and exchange times, ordering, both sides and available units. Apply the book's entry checks including 10 bps maximum spread. Evaluate a valid exit bid separately when the ask is absent.
3. Pass validated key, source, timestamp, side prices, sizes and entry or exit eligibility to the scanner and simulator. Identify the first failed check.

## Acceptance check

Validate O against the original underlying and NSE_FO for NIFTY, BANKNIFTY and eligible NSE equities or BSE_FO for SENSEX. Reject incorrect rights, keys and expiries.

Reject expired or next-period substitutes, crossed quotes and duplicate timestamps. A spot index cannot become a call based on trend. Cite the test or observed event and distinguish missing evidence from a pass.
