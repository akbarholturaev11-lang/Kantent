# Kantent: autonomous cloud runtime migration

## Why
Owner request 2026-12-28: move every Mac-bound step to a separate Cloudflare account, accessible remotely via MCP like SHOP, with no quality loss and ideally better quality. Current `unify-kantent-hsk-growth` plan retains business and quality rules; this change supplies the runtime only and supersedes its local-only assumption after explicit acceptance. Production, existing calendars, approved media and publishing permissions remain unchanged until proven cutover.

## What Changes
- Separate Cloudflare control plane: authenticated Streamable HTTP MCP, bounded typed jobs, durable status/checkpoints, object manifests and audit receipts.
- Linux execution for exactly the existing Node/Remotion/Chromium/FFmpeg and approved Whisper/voice settings; no rewriting renderer to fit Workers.
- Cloud CI or separately approved container compute, priced and capped before activation. No new paid subscription by this proposal.
- Source/asset parity, language-specific voice/cue/render review and independent QA; expose actual preview, blocked cause and resume status.
- Single scheduler lease and explicit handover, including rollback; preserve published and approved records and avoid duplicate calls.

## Capabilities
### New Capabilities
- `cloud-runtime`: remote MCP, portable execution, immutable artifacts, recovery, approvals, measurable quality and cost, single scheduler.

## Impact
Kantent repository only. Reuse SHOP security patterns but never its credentials/customer data/account or privileges. No public deployment or secrets transfer under Phase 0. No professional video preparation restarted while held. No music generation, asset fetching, voice-generation, media export or publish during audit.
