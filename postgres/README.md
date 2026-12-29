# Private PostgreSQL order audit

The standalone Worker keeps its SQLite journals and queues filled paper orders for A, B, C, D and O. The separate foreground Site shows the same fields but has no Worker scheduler. Use a private free-tier PostgreSQL database with PostgREST. No broker access is needed.

1. Run [001_paper_orders.sql](001_paper_orders.sql) as database owner. Expose only the public RPC schema through PostgREST. Keep `pulse_private` private. If using a dedicated PostgREST login named `authenticator`, grant it `pulse_writer` with `GRANT pulse_writer TO authenticator`. Issue a restricted bearer token with the `pulse_writer` role through the database operator. Keep the signing key and database administrator credentials outside the Worker.
2. Configure encrypted Worker secrets `AUDIT_REST_URL` (HTTPS base including any REST path prefix, before /rpc), `AUDIT_WRITER_TOKEN` (bearer token) and optionally `AUDIT_API_KEY` if the gateway requires an apikey header. Deploy the standalone Worker and check the build header.
3. Open Daily trade audit and use Review day after scheduled wakes. The global queue count should decrease. Check a saved paper ID, prices, original units and all fills against the private report using an owner connection. A zero queue alone does not prove historical coverage.

```sql
SELECT book, instrument, started_at AT TIME ZONE 'Asia/Kolkata' AS start_ist,
       ended_at AT TIME ZONE 'Asia/Kolkata' AS end_ist, entry, target, initial_stop,
       trailed_stop, lot_size, units, remaining, amount_used, record->'fills' AS fills
FROM pulse_private.paper_orders
ORDER BY received_at DESC LIMIT 20;
```

Entry amount is price times original filled units including any recorded multiplier, excluding fees. Lot size comes from contract metadata. Times are fill times. The raw order is in `record`. Group snapshots by `order_ref`. Arrival order can differ from execution order during backfill. The event key deduplicates retries. Each configured scheduled wake stages today and one older available day and sends up to five batches of 100. Only acknowledged batches leave SQLite. Missing secrets or an outage leave the queue on disk. Monitor free-tier storage and rotate expiring tokens. Removing the secrets pauses delivery without deleting history. Historic snapshots cannot recover unsaved intermediate stops or missing trades.


The RPC inserts immutable events and upserts the current event pointer in the same transaction. Query `pulse_private.paper_orders` for one row per order or `pulse_private.paper_order_events` for all saved transitions. Replaying older snapshots cannot undo settlement, partial fills or raised stops. Each acknowledgement checks the normalized values, timestamps and fill list against the stored event.

For an isolated round trip, build with `node cloud/standalone.cjs` and run `node postgres/check.mjs` with PGlite installed locally or `PGLITE_MODULE` pointing to its ESM entry file. This test uses in-memory SQLite and PostgreSQL only.
