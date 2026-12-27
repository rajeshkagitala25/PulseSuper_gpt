# Known issues

Track confirmed symptoms separately from hypotheses. Record the affected build, last observation, attempted remedies, next test and closure evidence. Redact private data. Move resolved entries to Git history after updating [current state](CURRENT_STATE.md).

## FEED-001

**P0 · Open · Upstox V3 WebSocket upgrade HTTP 403**

- Evidence from 24 December 2026 shows successful authorization followed by a rejected socket upgrade before subscription. Dashboard connectivity and REST snapshots were available. The live outcome after v19 remains unverified.
- Token renewal did not clear the reported error. The Worker supports a redirect fallback. v19 retired MCX and added rolling REST counters. None of these establishes the cause or verifies recovery.
- Unconfirmed possibilities include overlapping sessions, signed address handling, the Worker network path and broker restrictions. No evidence establishes V2 traffic as the cause.
- v20 on 26 December adds a native WSS attempt after both fetch routes return 403, using new authorization and a five-minute fallback cooldown. Concurrent verifications share a check. Off-hours verification sends only a NIFTY subscription and closes without waiting for market data. Settings reports the latest failed route, current stream route, connection attempts and last stream depth on this instance. A subsequent user screenshot shows one successful off-hours Signed upgrade. It cannot establish in-session stability.
- v21 adds per-connection tick and depth timestamps and a continuous depth timer in Settings. Only decoded stream frames count. REST snapshots do not advance the timer.
- Next test — follow the [incident procedure](PLAYBOOK.md#incident-procedure-for-authorisation-followed-by-http-403) and [feed skill](.agents/skills/pulsesuper-feed/SKILL.md). Isolate one socket with polling paused in a controlled window without active paper exposure. Compare sequentially with the official SDK if an approved free runtime is available. Restore prior controls.
- Close only after recording HTTP 101, fresh decoded stock depth, 60 minutes of in-session continuity, shared connections across tabs, closed-tab operation, successful reconnect and stale-fill protection. Record the build and time. Never attach tokens or signed URLs.
