import { formatSkillsForPrompt, type Skill } from "@earendil-works/pi-coding-agent";

export const MCP_SERVER_NAME = "custom-tools";
export const MCP_TOOL_PREFIX = `mcp__${MCP_SERVER_NAME}__`;

/** "codemode": `read` is not declared and is reachable only from a codemode script. */
export type SkillReadTool = "mcp" | "codemode" | "native" | "none";

const READ_HINT = "Use the read tool to load a skill's file";

export function renderSkillsBlock(skills: Skill[], readTool: SkillReadTool): string | undefined {
	if (readTool === "none" || skills.length === 0) return undefined;
	const block = formatSkillsForPrompt(skills).trim();
	if (!block) return undefined;
	switch (readTool) {
		case "mcp":
			return block.replace(READ_HINT, `Use the read tool (${MCP_TOOL_PREFIX}read) to load a skill's file`);
		case "codemode":
			return block.replace(READ_HINT, `Use \`await tools.read({ path })\` in a ${MCP_TOOL_PREFIX}codemode script to load a skill's file`);
		default:
			return block;
	}
}
