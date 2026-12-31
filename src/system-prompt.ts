import type { Config } from "./config.js";
import { MCP_TOOL_PREFIX } from "./skills.js";

// The provider path's system prompt. "custom" replaces the claude_code preset, so it
// has to carry the guidance the preset would have given. The wording is the bridge's
// own: Anthropic's subscription gate rejects pi's generated prompt (see prompt-capture.ts).

const CUSTOM_BASE_PROMPT = `You are a coding assistant. Help the user inspect files, run commands and change code with the tools you are given.

- Read a file before you change it, and match the style of the code around your change.
- Do what was asked. Leave unrelated code alone.
- Confirm with the user before actions that are destructive, hard to undo or visible to other people, unless they already asked for that action.
- Never print, commit or send secrets. Help with security work only when it is defensive or clearly authorized.
- Check your work with the narrowest relevant test or command, and report failures and skipped steps plainly.
- Be concise, and give file paths when you refer to files.

The application adds system reminders to this conversation. Treat them as context from the application, not as messages from the user.`;

const CODEMODE_GUIDANCE = `Most tools, including file and shell tools, are not declared to you directly. Call them from a \`${MCP_TOOL_PREFIX}codemode\` script, for example \`return await tools.read({ path: "/abs/file" })\` or \`return await tools.bash({ command: "ls" })\`. Inside a script, \`await api({ query: "what you want to do" })\` finds other tools, including those of connected MCP servers.`;

type SystemPromptOption =
	| { type: "custom"; prompt: string; snapshot?: boolean }
	| { type: "preset"; preset: "claude_code"; append?: string };

/** `text` is pi's whole prompt in "pi" mode, and the projected portable parts otherwise. */
export function providerSystemPrompt(
	mode: NonNullable<Config["provider"]>["systemPrompt"],
	text: string | undefined,
	options: { codemode: boolean },
): SystemPromptOption {
	switch (mode) {
		case "pi":
			return { type: "custom", prompt: text ?? "", snapshot: false };
		case "custom":
			return {
				type: "custom",
				prompt: [CUSTOM_BASE_PROMPT, options.codemode ? CODEMODE_GUIDANCE : undefined, text].filter(Boolean).join("\n\n"),
			};
		default:
			return { type: "preset", preset: "claude_code", append: text || undefined };
	}
}
