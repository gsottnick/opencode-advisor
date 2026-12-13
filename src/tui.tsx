import { Plugin } from "@opencode/plugin/tui"
import { createEffect, createMemo, createSignal, on, Show } from "solid-js"
import { Advisor } from "./rpc.js"
import { decode, type State } from "./state.js"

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
                onMouseUp={() => context.keymap.dispatch("advisor.pick")}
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
                { title: "Off", value: "off" as const },
                { title: "Advisor", value: "full" as const, description: "Sees the conversation; uses more tokens" },
                { title: "Advisor (secure)", value: "secure" as const, description: "Sees only the agent's brief" },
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
