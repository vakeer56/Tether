## 5. Development Workflow and Change Management

Work in clearly defined phases.

For every phase:

1. Inspect the existing codebase.
2. Read relevant project documentation.
3. Identify what is already implemented and working.
4. Identify the requirements for the current phase.
5. Propose a short implementation plan.
6. Implement only the requested phase.
7. Preserve existing working functionality.
8. Run relevant tests and checks.
9. Fix errors before declaring completion.
10. Update documentation where necessary.
11. Summarize completed work and remaining issues.

### Change Management Rules

Before modifying existing code:

- Inspect the relevant files and understand their dependencies.
- Never assume a feature is broken without verifying it.
- Preserve existing working functionality.
- Make the smallest necessary changes.
- Do not rewrite working modules unnecessarily.
- Do not change the architecture without explaining the reason.
- Do not silently remove existing features.
- Check for regressions after modifications.
- Run relevant tests after every significant change.

### Phase Control

- Implement only the phase explicitly requested by the user.
- Do not automatically proceed to the next phase.
- Do not introduce features belonging to future phases unless required by the current implementation.
- If a requirement conflicts with the existing architecture, explain the conflict before making major changes.
- Ask for clarification only when a genuinely important decision cannot be made safely.

### Completion Reporting

Never claim a feature is complete without testing it.

At the end of every phase, report:

1. What was implemented.
2. Important files created or modified.
3. APIs implemented.
4. Tests performed and their results.
5. Known limitations.
6. Recommended next phase.