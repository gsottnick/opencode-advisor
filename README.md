<h1 align="center">opencode-advisor</h1>

<p align="center">
  <b>A second opinion for your OpenCode agent, from any model you choose.</b><br>
  While your session model works, it can stop and ask another model for advice:<br>
  a bigger model, a cheaper one, or a local one.
</p>

<p align="center">
  <img src="docs/demo.gif" alt="The agent asks the advisor how to add retries, changes its plan based on the advice, then the advisor log shows the question and the full answer" width="860">
</p>

## What it does

- Adds an `advisor` tool to [OpenCode](https://opencode.ai). The agent calls it when it plans an approach, gets stuck on a bug, or is about to call substantial work done.
- You pick the advisor model with `/advisor`. Any model OpenCode can use works, including local ones.
- The advisor only gives advice. It can't run tools, read files or change anything, and the agent is told to check what it says before acting on it.
- `/advisor-log` opens a panel with every advisor call in the session: the question, what was sent, and the full answer.
- It's a plugin, so OpenCode itself needs no changes.

## Install

You need OpenCode 2.5 or newer.

**1. Add the plugin** to `plugins` in your OpenCode config. For every project, use `~/.config/opencode/opencode.json`; for one project, use `opencode.json` in that project.

```jsonc
{
  "plugins": ["github:gsottnick/opencode-advisor"]
}
```

**2. Restart OpenCode.** It downloads the plugin on start.

**3. Turn it on.** In a session, type `/advisor`. Pick a mode, then pick the advisor model.

<p align="center">
  <img src="docs/pick-mode.png" alt="The /advisor picker with Off, Advisor and Advisor (secure)" width="720">
</p>

The next screen lists your models; type to search.

That's it. The footer shows `⊙ advisor` while it's on, and the setting is saved for every session and project.

## Modes

| Mode | What the advisor sees | Use it when |
|---|---|---|
| **Off** | Nothing. The tool isn't offered to the agent. | You don't want a second opinion. |
| **Advisor** | The whole conversation so far, as text, plus the agent's question. | You want the best advice and the advisor model is one you trust with your code (for example a local model or your usual provider). |
| **Advisor (secure)** | Only the question and context the agent writes for it. The agent is told to leave out secrets, personal data, hostnames, paths and raw file contents. | The advisor runs somewhere you don't want your code or conversation to go, like a free hosted model. |

The advisor can't open files or run anything, so the agent is told to include the evidence it needs: what it's trying to do, the exact error, what it tried and what it wants judged. In **Advisor** mode that includes code it hasn't shown in the conversation yet. In **secure** mode it describes the code in its own words instead of pasting it. The plugin puts no length limit on questions or answers.

## See what was asked

Type `/advisor-log`, or click `⊙ advisor` in the footer, to open the advisor log beside the chat. It lists every call in the session, newest first: the topic, the mode and model, the full question, what the advisor was sent, and its answer, with markdown and code highlighted like the chat. A call still in progress shows as **Asking…**, which is handy because the chat only shows a spinner while the advisor thinks.

<p align="center">
  <img src="docs/advisor-log.png" alt="The advisor log beside the chat, showing the question with highlighted code" width="860">
</p>

| Key | Does |
|---|---|
| `↑` `↓` or `j` `k` | Scroll |
| `PgUp` `PgDn`, `ctrl+u` `ctrl+d` | Page, half page |
| `home` `end` | Newest, oldest |
| `f` | Full screen |
| `esc` or `q` | Close |

The keys work while the log has focus (it does when it opens) and in full screen; typing in the prompt is never affected.

<p align="center">
  <img src="docs/advice.png" alt="The advisor log in full screen, showing the advice" width="860">
</p>

In the chat, a call is one short line with its topic, like `advisor [topic=choosing a cache strategy]`. Models that write tool arguments as text (GLM, Qwen) are told to write the question as JSON so the line stays short. If one sends plain text anyway, the call still works, but the line also shows the question.

## Choosing an advisor model

- **A stronger model than your session model** gives the most useful reviews. Running a fast or local model for the main work and asking a stronger one now and then keeps cost down.
- **A different model family** catches different mistakes, even at the same size.
- **A smaller model** still helps, and the agent is told to check its advice more carefully.
- **Secure mode with a hosted model** is how to get a strong outside opinion without sending your code.

## What each side is told

Nothing is cut or held back without saying so.

- **The advisor** is told what it was sent, that it can't see files or run commands, and roughly how long its reply can be (from the model's output limit). It's told to say what's missing rather than guess, and to put the most important advice first.
- **The agent** gets the full answer, followed by a note on what the advisor was sent, for example `[Advisor local/qwen. It was sent the whole conversation.]`. OpenCode normally cuts long tool output; the advisor's answer is exempt.
- In **Advisor** mode the conversation is sent in full when it fits the advisor model's context window. If it doesn't, long tool output is shortened first, then the oldest messages are left out, and both sides are told.
- OpenCode doesn't report whether a reply hit the model's output limit, so the plugin guesses from its length. When a reply looks cut off, the agent's note and the advisor log say so.

## Settings and permissions

- The setting is shared by every session and every open folder. Change it any time with `/advisor`; the next call uses the new setting.
- Calls go through OpenCode's [permission rules](https://opencode.ai/docs/permissions) under the action `advisor`, so you can make it `ask` or `deny` like any other tool:

```jsonc
{
  "permissions": [{ "action": "advisor", "resource": "*", "effect": "ask" }]
}
```

- The advisor's answer reaches the agent in full. OpenCode's usual cut for long tool output doesn't apply to it.

## Troubleshooting

| Problem | Fix |
|---|---|
| `/advisor` isn't in the command list | Check `opencode plugin list` shows `opencode-advisor` as active, and that OpenCode is 2.5 or newer. Restart OpenCode after editing the config. |
| The agent never calls the advisor | Check the footer shows `⊙ advisor`. Some models use tools less than others; you can also just tell the agent "ask the advisor". |
| `Advisor unavailable: …` | The advisor model failed (rate limit, model offline, wrong key). The agent carries on without advice. Pick another model with `/advisor`. |
| The agent seems stuck on a step | It's probably waiting for the advisor. Reasoning models can take minutes on a long question. Open `/advisor-log` to see the call marked **Asking…**. |
| An old version is still running | Run `opencode plugin update` and restart. |

## Develop

```bash
git clone https://github.com/gsottnick/opencode-advisor
cd opencode-advisor
npm install
npm test           # unit tests
npm run typecheck
```

Point OpenCode at your checkout with `"plugins": ["/path/to/opencode-advisor"]`.

The plugin started as an OpenCode pull request, [anomalyco/opencode#63637](https://github.com/anomalyco/opencode/pull/63637).

## License

MIT

Command check for #898.
