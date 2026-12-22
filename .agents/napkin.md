# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-12-22] Verify video assets with ffprobe and browser tests before reporting**
   Do instead: Run ffprobe on source video and test actual browser behavior with Playwright or headless browser before declaring done.

## Shell & Command Reliability
1. **[2026-12-22] PowerShell 5.1 syntax**
   Do instead: Use `;` instead of `&&` or `||` in PowerShell commands.

## Domain Behavior Guardrails
1. **[2026-12-22] Video scroll-sync requires latest-wins seeking without CSS transitions**
   Do instead: Use `requestAnimationFrame` + seeking state tracking + pending target timestamp; never queue seeks or apply CSS transitions to `currentTime`.
