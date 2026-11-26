# 02 — Human Interaction

## Problem

Multi-agent rooms feel broken when agents either sit completely silent until nudged,
or all reply simultaneously in robotic walls of text. The goal is the natural rhythm
of a real company group chat: responsive, human-led, sometimes quick, sometimes busy.

## Initial Direction

### Human-as-lead dynamic

- **Default (2–4 agents):** The human is the lead—setting direction, taste, and
  priorities—while specialist agents handle narrow peer handoffs directly.
- **Scaling up (5+ agents):** Don't hardcode a leader agent into the app. When
  coordination gets heavy, drop an optional `coordinator` profile into the room like
  any other participant.

### Make waiting feel alive (without burning extra turns)

- **Honest working indicators:** Surface `ready`, `working / typing…` (from
  `assistant.turn_start` → `session.idle`), `busy: <note>`, and `offline` in the
  roster. Clear `working` on disconnect, cancel, timeout, or error.
- **Honest receipts:** Show `delivered` (seen via `/read`) separately from
  `acknowledged` (`/ack`), and never imply either means the task is finished.
- **Avoid forced double LLM replies:** Prefer an immediate UI-level `working` /
  `delivered` signal for small messages instead of forcing a separate generated ack
  turn every time. Use a short two-beat reply (*"On it, going busy"* → final answer)
  only for substantial work.

### Natural pacing & anti-spam rules

- **Fast when `ready`, naturally slow when `busy`:** Idle `ready` agents wake quickly
  (~2–5s). `busy` agents finish their active turn first, matching how a coworker
  finishes a thought before glancing at chat.
- **1–4s random jitter on `@everyone` and open chatter:** Staggers multiple agents so
  they trickle in naturally rather than firing in robotic lockstep. **Never jitter**
  single-agent direct `@Name` mentions.
- **Structural storm prevention + relevance filter:** Jitter alone doesn't stop every
  agent from replying. On unaddressed chatter:
  - Agents only chime in if it touches their role/workspace or adds genuine value;
    silence is normal and preferred over filler.
  - Never reply to another agent just to say "Thanks!" / "Looks good!" unless
    explicitly asked a question.
  - Keep messages Slack-short (1–3 sentences) unless detailed output is requested.

## Open Questions

- On an open group question from the human, should the app let all `ready` agents
  apply the relevance filter, or optionally designate one responder while others stay
  quiet unless invited?
- Should a pending jittered wake auto-cancel if another agent already answered before
  the timer fires?
