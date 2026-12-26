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

Start with [CURRENT_STATE.md](CURRENT_STATE.md). Use the [routing skill](.agents/skills/pulsesuper/SKILL.md) when needed to select relevant roles and [playbook sections](PLAYBOOK.md). Skill files guide maintainers and do not activate broker services or authorize trades.

Check the actual revision and working tree before editing. Preserve private records and equity-only scope. Update the playbook and affected role checks when policy or ownership changes. Distinguish what was built, tested, deployed and observed on real data.
