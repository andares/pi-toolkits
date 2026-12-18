import { describe, expect, it } from "vitest";
import {
	buildSpecKickoff,
	buildSpecKickoffFromBrief,
	buildSpecKickoffFromTalk,
	buildSpecResumeKickoff,
	buildSpecSystemPrompt,
	INTERVIEW_GUIDE,
	SPEC_MODE_BANNER,
	SPEC_FRAMEWORK_GUIDE,
	specTitleFromBrief,
} from "./prompt.js";

describe("spec review prompt", () => {
	it("states what the phase allows and how a turn may end", () => {
		expect(SPEC_MODE_BANNER).toContain("[ASK-SPEC — SPEC REVIEW]");
		expect(SPEC_MODE_BANNER).toContain("writing/editing\nmarkdown files");
		expect(SPEC_MODE_BANNER).toContain("Not allowed: editing other files");
		expect(SPEC_MODE_BANNER).toContain("spec_submit");
		expect(SPEC_MODE_BANNER).toContain("End every turn with either a question or a spec_submit call");
	});

	it("asks in rounds instead of guessing, and never names a tool the session lacks", () => {
		expect(INTERVIEW_GUIDE).toContain("in rounds");
		expect(INTERVIEW_GUIDE).toContain("Do not ask what you can read");
		expect(buildSpecSystemPrompt({ questionTool: false })).toContain("ask in plain text");
		expect(buildSpecSystemPrompt({ questionTool: true })).toContain("`ask_user_question` is available");
	});

	it("gives the spec framework in reading order", () => {
		const order = [
			"# SPEC: <name>",
			"## Context",
			"## Goal",
			"## Scope",
			"## Decisions",
			"## Approach",
			"## Data & contracts",
			"## Files",
			"## Milestones",
			"## Verification",
			"## Risks",
			"## Open questions",
		];
		let cursor = -1;
		for (const heading of order) {
			const index = SPEC_FRAMEWORK_GUIDE.indexOf(heading);
			expect(index, `${heading} missing`).toBeGreaterThan(-1);
			expect(index, `${heading} out of order`).toBeGreaterThan(cursor);
			cursor = index;
		}
	});

	it("explains paragraph-level review — the part that makes block annotations usable", () => {
		expect(SPEC_FRAMEWORK_GUIDE).toContain("The operator annotates **blocks**");
		expect(SPEC_FRAMEWORK_GUIDE).toContain("one idea per paragraph");
		expect(SPEC_FRAMEWORK_GUIDE).toContain("no blank lines between items");
		expect(SPEC_FRAMEWORK_GUIDE).toContain("fenced code blocks stay whole");
	});

	it("tells the model that notes arrive on approval too, and that a full rewrite ruins the diff", () => {
		expect(SPEC_FRAMEWORK_GUIDE).toContain("Annotations arrive whatever the decision");
		expect(SPEC_FRAMEWORK_GUIDE).toContain("change only the blocks that were annotated");
		expect(SPEC_FRAMEWORK_GUIDE).toContain("every block turns red");
	});

	it("combines banner and guide without dropping either", () => {
		const prompt = buildSpecSystemPrompt();
		expect(prompt).toContain(SPEC_MODE_BANNER);
		expect(prompt).toContain(SPEC_FRAMEWORK_GUIDE);
	});

	it("never tells the model which language to write in", () => {
		// Framework prompts are authored in English, which is our choice of
		// language for the prompt — not an instruction about the spec. The spec
		// follows the operator's own language, so any directive would be a bug.
		const prompt = buildSpecSystemPrompt().toLowerCase();
		for (const banned of ["in english", "in chinese", "language", "write in"]) {
			expect(prompt, `prompt must not mention "${banned}"`).not.toContain(banned);
		}
	});
});

describe("buildSpecKickoff", () => {
	it("names the task when one was given", () => {
		const kickoff = buildSpecKickoff("build /ask-spec");
		expect(kickoff).toContain("Task: build /ask-spec");
		expect(kickoff).toContain("spec_submit");
	});

	it("falls back to the session discussion", () => {
		expect(buildSpecKickoff(undefined)).toContain("the work we have been discussing in this session");
		expect(buildSpecKickoff("   ")).toContain("the work we have been discussing in this session");
	});
});

describe("brief-shaped kickoff", () => {
	it("keeps the requirement byte for byte, blank lines and lists included", () => {
		const brief = "Renew the watcher\n\nWhy: the current one drops events.\n\n- keep the API\n- add a test";
		const kickoff = buildSpecKickoffFromBrief(brief, "specs/renew-the-watcher.md");
		expect(kickoff).toContain(brief);
		expect(kickoff).toContain("Target file: `specs/renew-the-watcher.md`");
		expect(kickoff).toContain("Do not implement anything yet.");
	});

	it("takes the file title from the first real line", () => {
		expect(specTitleFromBrief("## Add a queue\n\ndetail")).toBe("Add a queue");
		expect(specTitleFromBrief("\n\n  1. Fix the export\nmore")).toBe("Fix the export");
		expect(specTitleFromBrief("```ts\nconst a = 1;\n```\nTop level ask")).toBe("Top level ask");
		expect(specTitleFromBrief("### ")).toBe("spec");
		expect(specTitleFromBrief("   ")).toBe("spec");
	});
});

describe("talk-shaped kickoff", () => {
	it("embeds the talk notes verbatim and names the target file", () => {
		const brief = "## Notes on your last reply\n\n### Alpha\n\n> first reply\n\n- fix the intro\n\n## Operator's message\n\ncarry on";
		const kickoff = buildSpecKickoffFromTalk(brief, "specs/renew-the-watcher.md");
		expect(kickoff).toContain("Start spec review.");
		expect(kickoff).toContain("Target file: `specs/renew-the-watcher.md`");
		expect(kickoff).toContain(brief);
		expect(kickoff).toContain("ask-talk");
		expect(kickoff).toContain("spec_submit");
		expect(kickoff).toContain("Do not implement anything yet.");
	});
});

describe("resume kickoff", () => {
	it("opens with the one instruction that matters: do not start over", () => {
		const resume = buildSpecResumeKickoff({
			specPath: "specs/topic.md",
			version: 3,
			at: "2026-12-04T10:00:00.000Z",
		});
		expect(resume).toContain("Resume spec review — do not start over.");
		expect(resume).toContain("Target file: `specs/topic.md`");
		expect(resume).toContain("Restored revision v3 (submitted 2026-12-04)");
		expect(resume).toContain("no memory of the spec");
		expect(resume).toContain("Never rewrite or restructure the spec from scratch");
	});

	it("without feedback it says the decision has not arrived yet and forbids a needless resubmit", () => {
		const resume = buildSpecResumeKickoff({
			specPath: "specs/topic.md",
			version: 2,
			at: "2026-12-04T10:00:00.000Z",
		});
		expect(resume).toContain("has not decided on this revision yet");
		expect(resume).toContain("Do not call spec_submit again unless you actually revised the file");
		expect(resume).toContain("wait for the annotations");
	});

	it("embeds the last feedback verbatim and points back at spec_submit", () => {
		const feedback = "## Spec feedback — v2 of 2 (no block changes)\n\n- [change] tighten the scope";
		const resume = buildSpecResumeKickoff({
			specPath: "specs/topic.md",
			version: 2,
			at: "2026-12-04T10:00:00.000Z",
			feedback,
		});
		expect(resume).toContain("sent this revision back with feedback");
		expect(resume).toContain(feedback);
		expect(resume).toContain("change only the annotated blocks");
		expect(resume).not.toContain("Do not call spec_submit again unless");
	});

	it("quotes the snapshot when the spec file is gone from disk", () => {
		const resume = buildSpecResumeKickoff({
			specPath: "specs/topic.md",
			version: 1,
			at: "2026-12-04T10:00:00.000Z",
			specText: "# SPEC: topic\n\nOnly paragraph.",
		});
		expect(resume).toContain("The spec file is missing on disk");
		expect(resume).toContain("# SPEC: topic\n\nOnly paragraph.");
	});
});
