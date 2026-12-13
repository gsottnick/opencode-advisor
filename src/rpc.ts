import { Rpc } from "@opencode/plugin/rpc"

const model = {
  type: "object",
  properties: { providerID: { type: "string" }, id: { type: "string" } },
  required: ["providerID", "id"],
  additionalProperties: false,
} as const

// One flat object: event schemas must be `type: "object"`. `decode` in state.ts requires `model` unless the mode is off.
const state = {
  type: "object",
  properties: { mode: { enum: ["off", "full", "secure"] }, model },
  required: ["mode"],
  additionalProperties: false,
} as const

/** One setting for the whole server, kept in plugin storage and shared by every open folder. */
export const Advisor = Rpc.define({
  id: "opencode-advisor",
  methods: {
    get: { input: { type: "object", additionalProperties: false }, output: state },
    set: { input: state, output: state },
  },
  events: { changed: { schema: state } },
})
