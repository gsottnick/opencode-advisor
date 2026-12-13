import { SyntaxStyle, type NativeResourceOwner } from "@opentui/core"
import type { ResolvedTheme } from "@opencode/theme/tui"

type Color = ResolvedTheme["text"]["base"]

const rule = (scope: string[], foreground: Color, style: Record<string, unknown> = {}) => ({
  scope,
  style: { foreground, ...style },
})

/**
 * Markdown and code colors from the current OpenCode theme, so the advisor log reads like the chat.
 * Adapted from `generateSyntax` in `@opencode/theme` (MIT). That package isn't a dependency: it pins its own
 * `@opentui/core`, which would load a second copy of the renderer next to the host's.
 */
export function markdownStyle(theme: ResolvedTheme, owner: NativeResourceOwner): SyntaxStyle {
  const { syntax, markdown } = theme
  const feedback = theme.text.feedback
  return SyntaxStyle.fromTheme(
    [
      rule(["default"], theme.text.base),
      rule(["comment", "comment.documentation"], syntax.comment, { italic: true }),
      rule(["string", "symbol", "character.special", "character"], syntax.string),
      rule(["number", "boolean", "constant", "float"], syntax.number),
      rule(["keyword.return", "keyword.conditional", "keyword.repeat", "keyword.coroutine"], syntax.keyword, {
        italic: true,
      }),
      rule(["keyword.type"], syntax.type, { bold: true, italic: true }),
      rule(["keyword.function", "function.method"], syntax.function),
      rule(["keyword"], syntax.keyword, { italic: true }),
      rule(["keyword.import", "string.escape", "string.regexp", "tag.attribute", "keyword.export"], syntax.keyword),
      rule(["operator", "keyword.operator", "punctuation.delimiter", "keyword.conditional.ternary"], syntax.operator),
      rule(
        ["variable", "variable.parameter", "function.method.call", "function.call", "property", "parameter", "field"],
        syntax.variable,
      ),
      rule(["variable.member", "function", "constructor"], syntax.function),
      rule(["type", "module", "class", "namespace"], syntax.type),
      rule(["type.definition"], syntax.type, { bold: true }),
      rule(["punctuation", "punctuation.bracket"], syntax.punctuation),
      rule(
        ["variable.builtin", "type.builtin", "function.builtin", "module.builtin", "constant.builtin", "variable.super"],
        feedback.error.base,
      ),
      rule(["keyword.directive", "keyword.modifier", "keyword.exception"], syntax.keyword, { italic: true }),
      rule(["punctuation.special", "tag.delimiter"], syntax.operator),
      rule(
        ["markup.heading", "markup.heading.2", "markup.heading.3", "markup.heading.4", "markup.heading.5", "markup.heading.6"],
        markdown.heading,
        { bold: true },
      ),
      rule(["markup.heading.1"], markdown.heading, { bold: true, underline: true }),
      rule(["markup.bold", "markup.strong"], markdown.strong, { bold: true }),
      rule(["markup.italic"], markdown.emphasis, { italic: true }),
      rule(["markup.list"], markdown.listItem),
      rule(["markup.quote"], markdown.blockQuote, { italic: true }),
      rule(["markup.raw", "markup.raw.block"], markdown.code),
      rule(["markup.raw.inline"], markdown.code, { background: theme.background.base }),
      rule(["markup.link", "markup.link.url", "string.special", "string.special.url"], markdown.link, { underline: true }),
      rule(["markup.link.label"], markdown.linkText, { underline: true }),
      rule(["label"], markdown.linkText),
      rule(["markup.underline"], theme.text.base, { underline: true }),
      rule(["markup.strikethrough", "markup.list.unchecked"], theme.text.muted),
      rule(["markup.list.checked"], feedback.success.base),
      rule(["tag"], feedback.error.base),
      rule(["attribute", "annotation"], feedback.warning.base),
    ],
    owner,
  )
}
