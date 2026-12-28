# PulseSuper repository instructions

PROJECT: PulseSuper

DEFAULT MODE: PS-LEAN

## CONTEXT MANAGEMENT

- Use GitHub as the project source of truth.
- Read AGENTS.md and current project state first.
- Load only relevant playbook sections and skills.
- Retrieve only necessary source files and functions.
- Avoid rereading unchanged files within a task.
- Avoid reconstructing historical discussions.
- Process large JSON and logs programmatically.
- Use additional agents only when justified.

## EXECUTION

- Preserve existing working functionality.
- Follow approved project decisions.
- Use free-tier infrastructure.
- Paper trading only.
- No synthetic runtime market data.
- Diagnose root causes before modifying code.
- Test affected modules and relevant regressions.
- Verify deployment when applicable.
- Update project state after material changes.

## COMMUNICATION

- Default to concise responses.
- Avoid repeating established requirements.
- Avoid unnecessary research.
- Report changes, verification and remaining issues.
- Provide detailed explanations only when requested.
- Never claim unverified functionality.

## AUTONOMY

- Proceed independently with routine decisions.
- Ask only for material decisions or genuine blockers.
- Prioritise correctness over token savings.

## Repository workflow

Read [CURRENT_STATE.md](CURRENT_STATE.md) first. Stop there for a documented status question if it answers the request. For live status, check current evidence. For other tasks, open only what applies.

- Interpret a PS command using its row in [COMMANDS.md](COMMANDS.md).
- Check the matching [issue](KNOWN_ISSUES.md) before retrying a failed fix.
- Locate the relevant function and tests in [CODE_MAP.md](CODE_MAP.md). Read the specific lines and expand only for dependencies or conflicting evidence.
- Consult the applicable [decision](DECISIONS.md) for policy and the [playbook](PLAYBOOK.md) for detailed procedures. Use the [router](.agents/skills/pulsesuper/SKILL.md) for cross-role work.

After material changes update the checkpoint and any affected register. Skill files guide maintainers and do not activate broker services or authorize trades.

Check the actual revision and working tree before editing. Preserve private records and NSE cash and listed index and NSE stock option scope. Update the playbook and affected role checks when policy or ownership changes. Distinguish what was built, tested, deployed and observed on real data.
