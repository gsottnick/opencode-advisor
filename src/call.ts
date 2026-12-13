export type Args = { topic?: string; question: string; context?: string }

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined)

/**
 * The tool takes `{ topic, ask: { question, context } }`: the chat's generic tool line prints only top-level text
 * fields, so the long text sits in `ask` and the line shows just the topic. `ask` may also be plain text, because
 * models whose tool calls write every argument as text (GLM, Qwen's XML format) can't reliably send an object; a
 * JSON object that arrives as text is unpacked. The flat `{ question, context }` of 0.1 is still accepted.
 */
export function parseArgs(raw: unknown): Args {
  const input = (raw ?? {}) as Record<string, unknown>
  let ask: unknown = input.ask
  if (typeof ask === "string" && ask.trim().startsWith("{")) {
    try {
      ask = JSON.parse(ask)
    } catch {}
  }
  const fields = (typeof ask === "object" && ask !== null ? ask : {}) as Record<string, unknown>
  const question = text(fields.question) ?? text(ask) ?? text(input.question)
  if (!question) throw new Error("ask.question is required")
  return { topic: text(input.topic), question, context: text(fields.context) ?? text(input.context) }
}

export type Limit = { context?: number; input?: number; output?: number }

// Conservative: code and logs run nearer 3 characters per token than the usual 4.
const CHARS_PER_TOKEN = 3
// Room left for the advisor's reply when the model doesn't report its output limit.
const REPLY_TOKENS = 8_192
// Used when the model reports no context size.
export const DEFAULT_BUDGET = 120_000

/**
 * How many characters of conversation fit in the advisor model's context next to the rest of the prompt.
 * shortcut: estimates tokens from characters; switch to a real tokenizer if large sessions still overflow.
 */
export function conversationBudget(limit: Limit | undefined, promptChars: number): number {
  // The reply gets the model's whole output allowance, unless that would take more than half the context.
  const reply = limit?.context ? Math.min(limit.output || REPLY_TOKENS, Math.floor(limit.context / 2)) : 0
  const window = limit?.input || (limit?.context ? limit.context - reply : 0)
  if (!window || window <= 0) return DEFAULT_BUDGET
  const tokens = window - Math.ceil(promptChars / CHARS_PER_TOKEN) - 1_000
  return Math.max(4_000, tokens * CHARS_PER_TOKEN)
}

// Anthropic-style APIs default to this when no cap is sent, and the advisor call sends none.
const PROVIDER_DEFAULT_REPLY = 32_000

/** The advisor's likely reply limit in tokens: its reported output limit, at most the common provider default. */
export function replyLimit(limit: Limit | undefined): number | undefined {
  return limit?.output ? Math.min(limit.output, PROVIDER_DEFAULT_REPLY) : undefined
}

export type Consultation = {
  id: string
  time: number
  topic?: string
  question: string
  context?: string
  mode?: string
  model?: string
  status: "running" | "reviewed" | "declined" | "error"
  advice?: string
  /** What the advisor was sent, in a sentence. */
  sent?: string
  /** The reply was near the advisor's output limit and may have been cut off. */
  cutoff?: boolean
  error?: string
}

type ToolPart = {
  type: string
  id: string
  name: string
  time?: { created?: number }
  state: {
    status: string
    input?: unknown
    content?: { type: string; text?: string }[]
    metadata?: Record<string, unknown>
    error?: { message?: string }
  }
}

// The panel shows the note separately, so take it off the end of the advice.
function withoutNote(part: ToolPart, note: unknown) {
  const text = (part.state.content ?? []).map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("\n").trim()
  return typeof note === "string" && text.endsWith(note) ? text.slice(0, -note.length).trim() : text
}

/** Every advisor call in a session's messages, newest first, for the TUI's advisor panel. */
export function consultations(messages: readonly unknown[]): Consultation[] {
  const found: Consultation[] = []
  for (const message of messages as { type: string; content?: ToolPart[]; time?: { created?: number } }[]) {
    if (message.type !== "assistant") continue
    for (const part of message.content ?? []) {
      if (part.type !== "tool" || part.name !== "advisor") continue
      let args: Args
      try {
        args = parseArgs(part.state.input)
      } catch {
        // Still streaming its input, or malformed: show what there is.
        args = { question: "", topic: text((part.state.input as Record<string, unknown> | undefined)?.topic) }
      }
      const meta = part.state.metadata ?? {}
      const status =
        part.state.status === "error"
          ? "error"
          : part.state.status === "completed"
            ? meta.status === "declined"
              ? "declined"
              : "reviewed"
            : "running"
      found.push({
        id: part.id,
        time: part.time?.created ?? message.time?.created ?? 0,
        ...args,
        mode: typeof meta.mode === "string" ? meta.mode : undefined,
        model: typeof meta.model === "string" ? meta.model : undefined,
        status,
        advice: status === "reviewed" ? withoutNote(part, meta.note) : undefined,
        sent: typeof meta.sent === "string" ? meta.sent : undefined,
        cutoff: meta.cutoff === true,
        error: status === "error" ? (part.state.error?.message ?? "The advisor call failed.") : undefined,
      })
    }
  }
  return found.reverse()
}
