# opencode-advisor

An `advisor` tool for [OpenCode](https://opencode.ai). While the session model works, it can ask a second model you pick for a second opinion. It works with any provider OpenCode can use, including local models.

It's a plugin, so it needs no OpenCode changes. It started as [anomalyco/opencode#63637](https://github.com/anomalyco/opencode/pull/63637).

## Install

Add it to `plugins` in your `opencode.json` (global or per project), then restart OpenCode:

```jsonc
{
  "plugins": ["github:gsottnick/opencode-advisor"]
}
```

Needs OpenCode 2.5 or newer.

## Use

Run `/advisor` in the TUI. Pick a mode, then a model from your model list.

- **Off.** The tool isn't sent to the model.
- **Advisor.** The advisor sees the conversation so far, as text. Uses more tokens.
- **Advisor (secure).** The advisor never sees the conversation. The agent writes a short brief, and is told to keep secrets, personal data, paths and hostnames out of it.

The choice is saved and applies to every session and every open folder. The footer shows `⊙ advisor` or `⊙ advisor (secure)` while it's on; click it to change the setting.

While it's on, the agent gets a short note saying the advisor exists and when to ask. Each call is one request to the advisor model with no tools. The advisor can reply `DECLINE` when it has nothing to add. Calls go through OpenCode's permission rules under the action `advisor`.

## Limits

- Full mode sends at most the last 120,000 characters of the conversation. Older messages are dropped first.
- Tool results in the transcript are cut to 2,000 characters each, and tool inputs to 500.
- The advisor call shows up as a plain tool call in the chat. The built-in version in the PR had its own card.

## Develop

```bash
npm install
npm test          # unit tests (node --test)
npm run typecheck
```

Load a local checkout with `"plugins": ["/path/to/opencode-advisor"]`.

## License

MIT
