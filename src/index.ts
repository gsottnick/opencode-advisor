import { Plugin } from "@opencode/plugin"
import { Error as ToolError } from "@opencode/plugin/promise/tool"
import { conversationBudget, parseArgs, replyLimit } from "./call.js"
import {
  ASK_DESCRIPTION,
  ASK_TEXT,
  CONTEXT,
  EVIDENCE_FULL,
  EVIDENCE_SECURE,
  PROMPT,
  QUESTION,
  SYSTEM,
  TOOL_FULL,
  TOOL_SECURE,
  TOPIC,
  VISIBILITY_FULL,
  VISIBILITY_SECURE,
} from "./prompts.js"
import { Advisor } from "./rpc.js"
import { decode, modelName, type State } from "./state.js"
import { sentNote, situation, transcript, type Transcript } from "./transcript.js"

const NAME = "advisor"
const KEY = "state"

// Only `topic` is a top-level text field, so the chat's generic tool line shows the topic and not the whole question.
const ASK_OBJECT = {
  type: "object",
  properties: {
    question: { type: "string", description: QUESTION },
    context: { type: "string", description: CONTEXT },
  },
  required: ["question"],
  additionalProperties: false,
}
// Plain text is allowed too, for models that can only write text arguments (see parseArgs).
const ASK = {
  description: ASK_DESCRIPTION,
  anyOf: [ASK_OBJECT, { type: "string", description: ASK_TEXT }],
}
const input = {
  type: "object",
  properties: { topic: { type: "string", description: TOPIC }, ask: ASK },
  required: ["topic", "ask"],
  additionalProperties: false,
}

type Schema = { properties?: Record<string, Schema>; required?: string[] } & Record<string, unknown>

export default Plugin.define({
  id: "opencode-advisor",
  async setup(ctx) {
    // Every open folder runs its own copy of this plugin over shared storage, so read the setting each time.
    const read = async (): Promise<State> => decode(await ctx.storage.get(KEY))

    const registration = await ctx.rpc.register(Advisor, {
      get: async () => read(),
      set: async (value) => {
        const next = decode(value)
        await ctx.storage.set(KEY, next)
        await registration.events.emit("changed", next).catch(() => {})
        return next
      },
    })

    const consult = async (
      raw: unknown,
      call: {
        sessionID: string
        agent: string
        messageID: string
        id: string
        signal: AbortSignal
        progress: (m: object) => Promise<void>
      },
    ) => {
      // Read at call time, so switching it off or to secure applies even to a call planned under the old setting.
      const current = await read()
      if (current.mode === "off") throw new ToolError({ message: "The advisor is off." })
      let args: ReturnType<typeof parseArgs>
      try {
        args = parseArgs(raw)
      } catch (error) {
        throw new ToolError({ message: error instanceof Error ? error.message : String(error) })
      }
      const model = modelName(current)
      await ctx.permission.assert({
        sessionID: call.sessionID,
        agent: call.agent,
        source: { type: "tool", messageID: call.messageID, id: call.id },
        action: NAME,
        resources: ["*"],
        save: ["*"],
      })
      await call.progress({ model, mode: current.mode })
      let text: string
      let conversation: Transcript | undefined
      let reply: number | undefined
      let limit: { context?: number; output?: number } | undefined
      try {
        // Passing the signal stops the advisor request too when the user stops the step.
        const options = { signal: call.signal }
        const models = await ctx.model.list().catch(() => undefined)
        const info = models?.data.find((m) => m.providerID === current.model.providerID && m.id === current.model.id)
        limit = info?.limit
        reply = replyLimit(limit)
        if (current.mode === "full") {
          const messages = await ctx.session.context({ sessionID: call.sessionID }, options)
          // Send as much of the conversation as the advisor model's context window holds.
          conversation = transcript(messages, conversationBudget(info?.limit, PROMPT.length + args.question.length))
        }
        const result = await ctx.experimental.generate.text(
          {
            model: current.model,
            prompt: PROMPT.replace("${situation}", () => situation(args.question, args.context, conversation, reply)),
          },
          options,
        )
        text = result.text.trim()
      } catch (error) {
        if (call.signal.aborted) throw error
        const reason = error instanceof Error ? error.message : String(error)
        throw new ToolError({ message: `Advisor unavailable: ${reason}. Continue without advice.` })
      }
      const declined = text === "" || text.startsWith("DECLINE")
      // Tell the agent what the advisor worked from, and when its reply may have hit the output limit.
      // shortcut: OpenCode doesn't report the finish reason, so "may have been cut off" is a length guess.
      const nearLimit = reply !== undefined && text.length / 3 >= reply * 0.9
      const note = `[Advisor ${model}. ${sentNote(conversation)}${nearLimit ? " Its reply is near its output limit and may have been cut off." : ""}]`
      return {
        content: `${declined ? "The advisor had nothing to add." : text}\n\n${note}`,
        // Setting `truncated` ourselves tells OpenCode not to cut long tool output, so the agent gets the whole reply.
        metadata: {
          model,
          mode: current.mode,
          topic: args.topic ?? null,
          status: declined ? "declined" : "reviewed",
          note,
          sent: sentNote(conversation),
          cutoff: nearLimit,
          // The advisor model's limits as OpenCode reports them; absent when it reports none.
          limit: limit ? { context: limit.context, output: limit.output } : null,
          truncated: false,
        },
      }
    }

    await ctx.tool.transform((editor) => {
      editor.add({
        name: NAME,
        options: { codemode: false },
        description: TOOL_SECURE.replace("${model}", "the advisor"),
        input,
        execute: (args, call) => consult(args, call),
      })
    })

    // Off removes the tool from every request. On, each request gets the current mode's description and schema, and
    // the agent loop also gets a short system note saying the advisor is there.
    const hook =
      (note: boolean) =>
      async (event: { tools: Record<string, { description: string; input: unknown }>; system: { type: "text"; text: string }[] }) => {
        const tool = event.tools[NAME]
        if (!tool) return
        const current = await read()
        if (current.mode === "off") {
          delete event.tools[NAME]
          return
        }
        const model = modelName(current)
        tool.description = (current.mode === "full" ? TOOL_FULL : TOOL_SECURE).replace("${model}", model)
        // Start from this request's schema, so changes the host or other plugins made to it are kept.
        const schema = structuredClone(tool.input) as Schema
        schema.properties ??= {}
        const field = (schema.properties.ask ??= structuredClone(ASK) as Schema)
        const variants = (field.anyOf as Schema[] | undefined) ?? [field]
        const ask = variants.find((variant) => variant.type === "object") ?? field
        ask.properties ??= {}
        if (current.mode === "full") {
          delete ask.properties.context
          ask.required = ["question"]
        } else {
          ask.properties.context ??= structuredClone(ASK_OBJECT.properties.context)
          ask.required = ["question", "context"]
        }
        tool.input = schema
        if (!note) return
        const visibility = current.mode === "full" ? VISIBILITY_FULL : VISIBILITY_SECURE
        event.system.push({
          type: "text",
          text: SYSTEM.replaceAll("${model}", model)
            .replace("${visibility}", visibility)
            .replace("${evidence}", current.mode === "full" ? EVIDENCE_FULL : EVIDENCE_SECURE),
        })
      }
    await ctx.session.hook("context", hook(true))
    await ctx.session.hook("compaction", hook(false))
    await ctx.session.hook("generate", hook(false))
  },
})
