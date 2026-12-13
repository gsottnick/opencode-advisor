import { Plugin } from "@opencode/plugin/tui"
import type { PanelInput } from "@opencode/plugin/tui/context"
import { type ScrollBoxRenderable, type SyntaxStyle, TextAttributes } from "@opentui/core"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js"
import { consultations, type Consultation } from "./call.js"
import { markdownStyle } from "./syntax.js"
import { Advisor } from "./rpc.js"
import { decode, type State } from "./state.js"

const PANEL = "opencode-advisor.log"

export default Plugin.define({
  id: "opencode-advisor",
  setup(context) {
    // `null` until the server answers (or when it doesn't have this plugin): the command and indicator stay hidden.
    const [state, setState] = createSignal<State | null>(null)
    const rpc = context.client.rpc(Advisor)
    const locationOption = () => (context.location ? { location: context.location } : undefined)
    const load = () =>
      rpc.get({}, locationOption()).then(
        (next) => setState(decode(next)),
        () => setState(null),
      )
    void load()

    // Only inside a session: the home screen stays clean.
    context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => {
        const [hovered, setHovered] = createSignal(false)
        // The setting is shared by every open folder, but `changed` only reaches this one, so re-read it when the
        // session changes.
        createEffect(
          on(
            () => input.sessionID,
            () => void load(),
            { defer: true },
          ),
        )
        const label = createMemo(() => {
          const current = state()
          if (!input.sessionID || !current || current.mode === "off") return undefined
          return current.mode === "secure" ? "advisor (secure)" : "advisor"
        })
        return (
          <Show when={label()}>
            {(value) => (
              <box
                flexShrink={0}
                onMouseOver={() => setHovered(true)}
                onMouseOut={() => setHovered(false)}
                onMouseUp={() => context.ui.panel.open(PANEL)}
              >
                <text fg={hovered() ? context.theme.text.base : context.theme.text.muted} wrapMode="none">
                  ⊙ {value()}
                </text>
              </box>
            )}
          </Show>
        )
      },
    })

    context.ui.slot({
      append: "session.panel",
      render: (panel) => (
        <Show when={panel.name === PANEL}>
          <AdvisorLog panel={panel} />
        </Show>
      ),
    })

    function AdvisorLog(props: { panel: PanelInput }) {
      // Built per opening, so a theme change shows the next time the log opens. The renderer owns the style, so it is
      // freed once the renderer is idle.
      const markdown = markdownStyle(context.theme, context.renderer.nativeScene)
      onCleanup(() => void context.renderer.idle().then(() => markdown.destroy()))
      createEffect(on(() => props.panel.sessionID, (id) => void context.data.session.message.sync(id)))
      const calls = createMemo(() => consultations(context.data.session.message.list(props.panel.sessionID) ?? []))
      // Full screen has no pane beside it, so it is always the active one; docked, only when the panel has focus.
      // Without this, esc (which also stops the agent) and f would be taken from the prompt.
      const active = () => props.panel.presentation === "fullscreen" || props.panel.focused
      // The panel host only passes keys to a focused docked panel, so scrolling is done with commands, as the diff
      // viewer does, and uses the same keys.
      let scroll: ScrollBoxRenderable | undefined
      const page = (fraction: number) => scroll?.scrollBy(Math.max(1, Math.floor(scroll.viewport.height * fraction)))
      context.keymap.layer(() => ({
        enabled: active,
        commands: [
          { title: "Close advisor log", bind: "escape,q", run: () => props.panel.close() },
          { title: "Advisor log full screen", bind: "f", run: () => props.panel.toggleFullscreen() },
          { title: "Scroll down", bind: "j,down", run: () => void scroll?.scrollBy(1) },
          { title: "Scroll up", bind: "k,up", run: () => void scroll?.scrollBy(-1) },
          { title: "Page down", bind: "pagedown,ctrl+f,space", run: () => void page(1) },
          { title: "Page up", bind: "pageup,ctrl+b", run: () => void page(-1) },
          { title: "Half page down", bind: "ctrl+d", run: () => void page(0.5) },
          { title: "Half page up", bind: "ctrl+u", run: () => void page(-0.5) },
          { title: "Go to newest", bind: "home,g", run: () => void scroll?.scrollTo(0) },
          { title: "Go to oldest", bind: "end,shift+g", run: () => void scroll?.scrollTo(scroll.scrollHeight) },
        ],
      }))
      const muted = () => context.theme.text.muted
      return (
        <box flexDirection="column" flexGrow={1} paddingLeft={1} paddingRight={1}>
          <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
            <text fg={context.theme.text.base}>
              Advisor · {calls().length} {calls().length === 1 ? "call" : "calls"}
            </text>
            <text fg={muted()}>↑↓ scroll · f full screen · esc close</text>
          </box>
          <Show
            when={calls().length > 0}
            fallback={<text fg={muted()}>No advisor calls in this session yet.</text>}
          >
            <scrollbox ref={(element: ScrollBoxRenderable) => (scroll = element)} flexGrow={1} scrollY>
              <For each={calls()}>{(call) => <Entry call={call} markdown={markdown} />}</For>
            </scrollbox>
          </Show>
        </box>
      )
    }

    function Entry(props: { call: Consultation; markdown: SyntaxStyle }) {
      const theme = context.theme
      const status = () =>
        ({
          running: ["Asking…", theme.text.muted],
          reviewed: ["Reviewed", theme.text.feedback.success.base],
          declined: ["Nothing to add", theme.text.muted],
          error: ["Unavailable", theme.text.feedback.error.base],
        })[props.call.status] as [string, typeof theme.text.base]
      const when = () => (props.call.time ? new Date(props.call.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "")
      const details = () =>
        [props.call.mode ? `${props.call.mode} mode` : undefined, props.call.model, when()]
          .filter(Boolean)
          .join(" · ")
      const Label = (p: { children: string }) => (
        <text fg={theme.text.muted} attributes={TextAttributes.BOLD} marginTop={1}>
          {p.children}
        </text>
      )
      const Markdown = (p: { content: string }) => (
        <markdown content={p.content} syntaxStyle={props.markdown} conceal fg={theme.text.base} />
      )
      return (
        <box flexDirection="column" marginTop={1} paddingLeft={1} border={["left"]} borderColor={theme.border.base}>
          <box flexDirection="row" justifyContent="space-between">
            <text fg={theme.text.base} wrapMode="word">
              ⊙ {props.call.topic ?? "Advisor"}
            </text>
            <text fg={status()[1]} wrapMode="none" flexShrink={0}>
              {status()[0]}
            </text>
          </box>
          <text fg={theme.text.faint}>{details()}</text>
          <Show when={props.call.question}>
            <Label>Question</Label>
            <Markdown content={props.call.question} />
          </Show>
          <Show when={props.call.context}>
            <Label>Context</Label>
            <Markdown content={props.call.context!} />
          </Show>
          <Show when={props.call.sent}>
            <text fg={theme.text.faint} wrapMode="word" marginTop={1}>
              {props.call.sent}
            </text>
          </Show>
          <Show when={props.call.advice}>
            <Label>Advice</Label>
            <Markdown content={props.call.advice!} />
          </Show>
          <Show when={props.call.cutoff}>
            <text fg={theme.text.feedback.warning.base} wrapMode="word">
              The reply reached the advisor's output limit and may have been cut off.
            </text>
          </Show>
          <Show when={props.call.error}>
            <text fg={theme.text.feedback.error.base} wrapMode="word">
              {props.call.error}
            </text>
          </Show>
        </box>
      )
    }

    const stopChanged = rpc.events.on("changed", (event) => {
      setState(decode(event.data))
    })
    const stopConnected = context.data.on("server.connected", () => void load())

    const set = (next: State, label?: string) =>
      rpc.set(next, locationOption()).then(
        () =>
          context.ui.toast.show({
            message: label ? `${next.mode === "secure" ? "Advisor (secure)" : "Advisor"}: ${label}` : "Advisor off",
            variant: "info",
          }),
        (error: unknown) =>
          context.ui.toast.show({
            message: `Couldn't save the advisor: ${error instanceof Error ? error.message : String(error)}`,
            variant: "error",
          }),
      )

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "advisor.log",
          title: "Advisor log",
          description: "Every advisor call in this session, with the question, what was sent and the advice",
          group: "Agent",
          palette: true,
          slash: { name: "advisor-log" },
          enabled: () => state() !== null,
          run: () => {
            if (!context.ui.panel.open(PANEL))
              context.ui.toast.show({ message: "Open a session first.", variant: "info" })
          },
        },
        {
          id: "advisor.pick",
          title: "Set advisor",
          description: "Choose a second model the session model can consult, and what it may see",
          group: "Agent",
          palette: true,
          slash: { name: "advisor" },
          enabled: () => state() !== null,
          async run() {
            // Another folder may have changed it since this one last looked.
            await load()
            const selected = state()
            if (!selected) return
            const mode = await context.ui.dialog.select({
              title: "Advisor",
              current: selected.mode,
              options: [
                { title: "Off", value: "off" as const, description: "The agent works alone" },
                { title: "Advisor", value: "full" as const, description: "Sees the whole conversation; more tokens" },
                { title: "Advisor (secure)", value: "secure" as const, description: "Sees only what the agent writes" },
              ],
            })
            if (!mode) return
            if (mode === "off") return set({ mode: "off" })
            const location = context.location ?? context.data.location.default()
            const providers = new Map((context.data.location.provider.list(location) ?? []).map((p) => [p.id, p]))
            const models = (context.data.location.model.list(location) ?? []).filter(
              (m) => m.status !== "deprecated" && (m.type ?? "chat") === "chat",
            )
            if (models.length === 0) {
              context.ui.toast.show({ message: "No models available. Connect a provider first.", variant: "warning" })
              return
            }
            const model = await context.ui.dialog.select({
              title: "Advisor model",
              placeholder: "Search models",
              current: selected.mode === "off" ? undefined : selected.model,
              options: models.map((m) => ({
                title: m.name,
                value: { providerID: m.providerID, id: m.id },
                category: providers.get(m.providerID)?.name ?? m.providerID,
              })),
            })
            if (!model) return
            return set(
              { mode, model },
              models.find((m) => m.providerID === model.providerID && m.id === model.id)?.name ??
                `${model.providerID}/${model.id}`,
            )
          },
        },
      ],
    }))

    return () => {
      stopChanged()
      stopConnected()
    }
  },
})
