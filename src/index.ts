import { Plugin } from "@opencode/plugin"
import { Error as ToolError } from "@opencode/plugin/promise/tool"
import { PROMPT, SYSTEM, TOOL_FULL, TOOL_SECURE } from "./prompts.js"
import { Advisor } from "./rpc.js"
import { decode, modelName, type State } from "./state.js"
import { situation, transcript } from "./transcript.js"

const NAME = "advisor"
const KEY = "state"

const input = {
  type: "object",
  properties: {
    question: { type: "string", description: "What you want advice on right now" },
    context: {
      type: "string",
      description:
        "What the advisor needs to know, in your own words, with no secrets, paths, hostnames or pasted code",
    },
  },
  required: ["question"],
  additionalProperties: false,
}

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
      args: { question: string; context?: string },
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
      try {
        // Passing the signal stops the advisor request too when the user stops the step.
        const options = { signal: call.signal }
        const conversation =
          current.mode === "full"
            ? transcript(await ctx.session.context({ sessionID: call.sessionID }, options))
            : undefined
        const result = await ctx.experimental.generate.text(
          {
            model: current.model,
            prompt: PROMPT.replace("${situation}", () => situation(args.question, args.context, conversation)),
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
      return {
        content: declined ? "The advisor had nothing to add." : text,
        metadata: { model, mode: current.mode, status: declined ? "declined" : "reviewed" },
      }
    }

    await ctx.tool.transform((editor) => {
      editor.add({
        name: NAME,
        options: { codemode: false },
        description: TOOL_SECURE.replace("${model}", "the advisor"),
        input,
        execute: (args, call) => consult(args as { question: string; context?: string }, call),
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
        const schema = structuredClone(tool.input) as { properties?: Record<string, unknown>; required?: string[] }
        schema.properties ??= {}
        if (current.mode === "full") delete schema.properties.context
        else {
          schema.properties.context ??= input.properties.context
          schema.required = ["question", "context"]
        }
        tool.input = schema
        if (!note) return
        const visibility =
          current.mode === "full"
            ? "It sees this conversation, but not the step you are in the middle of, so ask a specific question."
            : "It never sees this conversation, only the question and context you write, so keep secrets, personal data, paths and hostnames out of them."
        event.system.push({
          type: "text",
          text: SYSTEM.replaceAll("${model}", model).replace("${visibility}", visibility),
        })
      }
    await ctx.session.hook("context", hook(true))
    await ctx.session.hook("compaction", hook(false))
    await ctx.session.hook("generate", hook(false))
  },
})
