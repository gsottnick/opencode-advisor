export type ModelRef = { providerID: string; id: string }
export type State = { mode: "off" } | { mode: "full" | "secure"; model: ModelRef }

export const OFF: State = { mode: "off" }

/** Anything unreadable (old or hand-edited storage) counts as off. */
export function decode(value: unknown): State {
  if (typeof value !== "object" || value === null) return OFF
  const v = value as Record<string, unknown>
  if (v.mode !== "full" && v.mode !== "secure") return OFF
  const m = v.model as Record<string, unknown> | undefined
  if (typeof m?.providerID !== "string" || typeof m?.id !== "string" || !m.providerID || !m.id) return OFF
  return { mode: v.mode, model: { providerID: m.providerID, id: m.id } }
}

export const modelName = (state: Exclude<State, { mode: "off" }>) => `${state.model.providerID}/${state.model.id}`
