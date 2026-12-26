# PulseSuper commands

Use one action, an optional modifier and the outcome you need. These are prompts for project work. They grant no additional permissions and have no shell or Slack integration.

| Prompt | Scope | Expected result |
|---|---|---|
| PS-STATUS | Read [current state](CURRENT_STATE.md) and relevant issues | Last verified build, blocker and next step. Verify live status separately if requested. |
| PS-CHECK | Inspect one behaviour without edits | Source evidence and verdict |
| PS-AUDIT | Review implementation against requirements without edits | Prioritised findings, affected paths and missing checks |
| PS-PLAN | Design only | Approach, dependencies, cost and acceptance checks |
| PS-REVIEW | Analyse a dated session privately | Reconciliation, decision evidence and limitations |
| PS-FIX | Reproduce and correct a defect | Cause, tested fix, applicable deployment verification and residual risks |
| PS-BUILD | Implement a feature | Change, regressions, applicable deployment verification and updated state |
| PS-UI | Implement a dashboard change | Mobile and desktop checks, build and release status |
| PS-SYNC | Refresh project documentation | Verified state, changed registers and remaining uncertainty |
| PS-LEAN | Default modifier | Focused context, concise results and necessary checks |
| PS-DEEP | Detailed modifier | Expand investigation and explanation where justified |

Example — `PS-CHECK PS-LEAN — Trace FEED-001 through the Worker. Report the first failure and one next test.`

If no command is supplied, follow the plain-language request. Explicit instructions such as “review only” take precedence over defaults.
