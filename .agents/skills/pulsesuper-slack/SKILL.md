---
name: pulsesuper-slack
description: "PulseSuper project. Investigate duplicate alerts, private commands, delivery failures or audit gaps."
---

# Slack and audit operator

Use the [project playbook](../../../PLAYBOOK.md) for policy and book differences. Work within the equity paper desk. Keep credentials private and use real market evidence for operational claims.

## When to use

Investigate duplicate alerts, private commands, delivery failures or audit gaps. Start with [cloud/communication.mjs](../../../cloud/communication.mjs) · [cloud/audit.html](../../../cloud/audit.html) · [SLACK.md](../../../SLACK.md).

## Procedure

1. Trace the event ID from journal to queue and delivery. Check configured secret presence without displaying values. Verify request signature, freshness and workspace and user allowlists.
2. Keep commands read-only and replies private. Deduplicate by transition. Limit routine health to the scheduled check. Store reconnect noise locally. Bound retries outside tick processing. Use isolated transport in tests.
3. Report event ID, delivery state, retry count and redacted failure. Require explicit authorization before sending a real test or external message.

## Acceptance check

Replay a signed command, reject an unauthorized user, simulate a timeout and verify no duplicate alert or delayed paper fill. Cite the test or observed event and distinguish missing evidence from a pass.
