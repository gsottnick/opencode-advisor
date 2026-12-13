# Changelog

## 0.2.1

- **Tidier tool line for GLM and Qwen.** The tool now tells models to always write `ask` as a JSON object, even when they write tool arguments as text. Before, it said plain text was fine, and GLM sometimes took that, putting its whole question on the chat's tool line. Plain text still works as a fallback.

## 0.2.0

- **Advisor log.** `/advisor-log`, or a click on `⊙ advisor` in the footer, opens a panel listing every advisor call in the session: the question, what was sent, and the full advice.
- **Short chat line.** The tool now takes `topic` plus `ask: { question, context }`, so the chat shows `advisor [topic=…]` instead of the whole question. The old flat `{ question, context }` still works.
- **No length limits.** Questions and answers aren't capped. The advisor's answer reaches the agent in full; OpenCode's usual cut for long tool output doesn't apply to it.
- **Full mode fits the advisor's context window**, instead of a fixed 120,000 characters. Tool output is only shortened when the whole conversation doesn't fit.
- **Both sides know what happened.** The advisor is told what it was sent, what was left out, and roughly how long its reply can be. The agent gets a note with each answer saying what the advisor was sent, and whether the reply may have been cut off.
- **Better questions.** The agent is told the advisor can't see files or run commands, and to include the evidence it needs. In secure mode it describes code in its own words instead of pasting it.

## 0.1.0

- First release: the `advisor` tool, `/advisor` picker (off, full, secure), footer indicator, permission action `advisor`.
