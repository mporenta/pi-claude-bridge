/**
 * What the provider path hands Claude Code as its system prompt, driven through
 * streamSimple with a query() double. The tool set mirrors pi 1.12 with codemode, where
 * `read` is selected but its declaration is hidden from the request.
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Config and log paths resolve from the agent dir, so point it at a throwaway one.
const tmpRoot = mkdtempSync(join(tmpdir(), "claude-bridge-custom-prompt-"));
const agentDir = join(tmpRoot, "agent");
mkdirSync(agentDir, { recursive: true });
process.env.PI_CODING_AGENT_DIR = agentDir;
const originalCwd = process.cwd();
process.chdir(tmpRoot);
process.on("exit", () => {
	process.chdir(originalCwd);
	rmSync(tmpRoot, { recursive: true, force: true });
});

const { default: activate, __test } = await import("../src/index.js");

const PI_PROMPT = "You are a coding assistant running inside pi, a coding agent harness.\n\nassembled";
const skill = {
	name: "browser",
	description: "browser description",
	filePath: "/skills/browser/SKILL.md",
	baseDir: "/skills/browser",
	sourceInfo: { source: "test", scope: "temporary", origin: "top-level" },
	disableModelInvocation: false,
};
const tool = (name) => ({ name, description: name, parameters: { type: "object", properties: {} } });

// The bridge registers its provider once per process; later activations only reload settings.
let provider;

/** Run one turn and return the options the bridge passed to query(). */
async function queryOptions(mode, { tools = ["codemode"], promptOptions = {} } = {}) {
	writeFileSync(join(agentDir, "claude-bridge.json"), JSON.stringify({ provider: mode ? { systemPrompt: mode } : {} }));
	const handlers = new Map();
	activate({
		on: (event, handler) => handlers.set(event, handler),
		registerProvider: (_name, config) => { provider = config; },
		registerTool: () => {},
	});
	const systemPromptOptions = {
		selectedTools: ["read", "bash", "codemode"],
		contextFiles: [{ path: "/AGENTS.md", content: "project rules" }],
		skills: [skill],
		appendSystemPrompt: "appended rules",
		sections: {},
		...promptOptions,
	};
	handlers.get("before_agent_start")({ systemPrompt: PI_PROMPT, systemPromptOptions });
	// pi's MCP extension can add its section after the bridge's before_agent_start ran.
	systemPromptOptions.sections.mcp_servers = "- warehouse: needs sign-in";
	handlers.get("agent_start")({}, { getSystemPrompt: () => PI_PROMPT });

	let captured;
	__test.setQuery(({ options }) => { captured = options; throw new Error("stop before spawning"); });
	try {
		await provider.streamSimple(
			provider.models[0],
			{ systemPrompt: PI_PROMPT, messages: [{ role: "user", content: "hi", timestamp: 0 }], tools: tools.map(tool) },
			{ sessionId: "pi-session" },
		).result();
	} catch (error) {
		assert.match(String(error), /stop before spawning/);
	}
	return captured;
}

afterEach(() => {
	__test.setQuery(null);
	__test.resetSharedSession();
	__test.activeQueryContexts.clear();
});

describe("provider system prompt", () => {
	it("custom mode replaces the preset and keeps every portable part", async () => {
		const { systemPrompt } = await queryOptions("custom");
		assert.equal(systemPrompt.type, "custom");
		assert.equal(systemPrompt.preset, undefined);
		for (const part of ["project rules", "appended rules", "/skills/browser/SKILL.md", "warehouse: needs sign-in", "system reminders"]) {
			assert.equal(systemPrompt.prompt.split(part).length - 1, 1, `expected exactly one "${part}"`);
		}
		assert.doesNotMatch(systemPrompt.prompt, /inside pi/);
	});

	it("keeps the preset by default, with the same portable parts appended", async () => {
		const { systemPrompt } = await queryOptions(undefined);
		assert.equal(systemPrompt.preset, "claude_code");
		assert.match(systemPrompt.append, /project rules/);
		assert.match(systemPrompt.append, /\/skills\/browser\/SKILL\.md/);
	});

	it("tells the model how to open a skill file through whichever tool is declared", async () => {
		const viaCodemode = (await queryOptions("custom")).systemPrompt.prompt;
		assert.match(viaCodemode, /tools\.read\(\{ path \}\)/);
		assert.doesNotMatch(viaCodemode, /mcp__custom-tools__read/);

		const direct = (await queryOptions("custom", { tools: ["read", "codemode"] })).systemPrompt.prompt;
		assert.match(direct, /Use the read tool \(mcp__custom-tools__read\)/);
	});

	it("leaves skills and codemode guidance out when neither tool is available", async () => {
		const { systemPrompt } = await queryOptions("custom", { tools: ["bash"] });
		assert.doesNotMatch(systemPrompt.prompt, /browser|codemode/);
		assert.match(systemPrompt.prompt, /project rules/);
	});

	it("sends no skills when pi has no read tool behind codemode", async () => {
		const { systemPrompt } = await queryOptions("custom", { promptOptions: { selectedTools: ["codemode"] } });
		assert.doesNotMatch(systemPrompt.prompt, /\/skills\/browser/);
	});

	it("still refuses pi's own prompt text in custom mode", async () => {
		const options = await queryOptions("custom", { promptOptions: { customPrompt: `wrapper\n${PI_PROMPT}` } });
		assert.equal(options, undefined, "no query may start with pi's preamble in the prompt");
	});

	it("stops Claude Code loading the context files pi already supplies", async () => {
		const { settings } = await queryOptions("custom");
		assert.ok(settings.claudeMdExcludes.includes("**/AGENTS.md"));
		assert.ok(settings.claudeMdExcludes.includes("**/CLAUDE.md"));
	});
});
