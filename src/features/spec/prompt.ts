/**
 * spec prompt — what the agent is told when spec review opens.
 *
 * Two parts, both injected as a system-prompt block on every spec-review turn:
 *
 *   1. the framing: what the phase allows (write markdown, read everything,
 *      ask questions) and the one rule that has no exception — the turn ends by
 *      asking a question or by submitting the spec, never by going quiet;
 *   2. the spec framework: a skill-style guide to the shape of a reviewable
 *      spec. It is deliberately a *default* shape, not a template to fill in:
 *      the operator reviews paragraphs, so the guide also explains how to write
 *      for paragraph-level review (one idea per block, headings on their own
 *      line, no blank lines inside a list) — that is the part models get wrong
 *      and the part that makes the browser review usable.
 *
 * Kept as a string constant rather than a bundled SKILL.md on purpose: a skill
 * description would be paid for on every request in every session, while this
 * text is only ever sent while spec review is on.
 */

export const SPEC_MODE_BANNER = [
	"[ASK-SPEC — SPEC REVIEW]",
	"You are writing a spec with the operator before any code is written.",
	"",
	"Allowed now: reading tools, bash for inspection, and writing/editing",
	"markdown files inside the project. Not allowed: editing other files, destructive commands,",
	"or starting the implementation — that begins only after the spec is approved.",
	"",
	"Loop: explore → ask what the code cannot tell you → write the spec file → spec_submit.",
	"End every turn with either a question or a spec_submit call. Do not end it silently.",
].join("\n");

/**
 * The interview half of the review. Deliberately capability-neutral: the session's
 * question tool is a third-party extension in most installs, so the prompt says
 * "the session's question tool" and the caller adds a line about availability —
 * naming a tool the harness does not have sends the model into an empty call.
 */
export const INTERVIEW_GUIDE = [
	"[ASK-SPEC — INTERVIEW]",
	"Settle ambiguity by asking, in rounds, before you write the spec — not after.",
	"Use the session's question tool when one is available; otherwise ask in plain text and wait.",
	"One round = 1-4 questions, each with concrete options when the choice is enumerable.",
	"Ask about what the code cannot tell you: scope, precedence between existing behaviours,",
	"error handling, and what must not change. Do not ask what you can read from the repo.",
	"Stop asking when the next answer would not change the spec you are about to write.",
].join("\n");

export const SPEC_FRAMEWORK_GUIDE = [
	"[ASK-SPEC — SPEC FRAMEWORK]",
	"Write the spec as one markdown file (convention: `specs/<slug>.md`) using roughly this shape.",
	"Adapt it: drop sections that do not apply, merge two when they are thin, but keep the order —",
	"the operator reads it top to bottom and reviews it paragraph by paragraph.",
	"",
	"1. `# SPEC: <name>` — one title line, what this change is.",
	"2. `## Context` — why now: the problem, what breaks without it.",
	"3. `## Goal` — the observable outcome, one paragraph, no implementation detail.",
	"4. `## Scope` — what is in and, explicitly, what is **not** (the cheapest way to avoid",
	"   scope creep in review).",
	"5. `## Decisions` — the points already settled, one line each with the reason (D1, D2, …).",
	"   A decision the operator made stays a decision; do not relitigate it in a later revision.",
	"6. `## Approach` — the design you recommend. One option, the one you would build.",
	"7. `## Data & contracts` — only when there is a schema, file format, endpoint or state machine.",
	"8. `## Files` — the files you will add or change, each with one line of responsibility.",
	"9. `## Milestones` — M1…Mn in build order, each with its own acceptance check, sized so that",
	"   one milestone is reviewable on its own.",
	"10. `## Verification` — how the result will be proven: tests to add, commands to run, manual",
	"    checks that must pass.",
	"11. `## Risks` — the three that actually worry you, each with the mitigation.",
	"12. `## Open questions` — numbered, each saying who has to answer it. An empty section is fine",
	"    and better than inventing questions.",
	"",
	"### Write for paragraph-level review",
	"The operator annotates **blocks** (paragraphs separated by a blank line), so the shape of the",
	"text is the shape of the review:",
	"- one idea per paragraph; if a paragraph needs two comments, it should be two paragraphs;",
	"- a heading sits alone on its line, never glued to the paragraph under it;",
	"- keep a list tight — no blank lines between items, so it stays one reviewable block;",
	"- fenced code blocks stay whole (they are one block, blank lines and all);",
	"- prefer direct statements over hedges: \"use X\" beats \"we could consider X\".",
	"",
	"### Revising after feedback",
	"Annotations arrive whatever the decision — approving means \"go\", not \"notes ignored\".",
	"When revising: change only the blocks that were annotated, keep the rest byte for byte, then",
	"call spec_submit again. A full rewrite makes the diff useless: every block turns red and the",
	"operator has to re-read the whole spec to find your three changes.",
].join("\n");

/** The complete spec-review system-prompt block. */
export function buildSpecSystemPrompt(options: { questionTool?: boolean } = {}): string {
	const questionLine = options.questionTool
		? "`ask_user_question` is available in this session and is the preferred way to ask."
		: "This session exposes no question tool: ask in plain text and wait for the reply.";
	return `${SPEC_MODE_BANNER}\n${questionLine}\n\n${INTERVIEW_GUIDE}\n\n${SPEC_FRAMEWORK_GUIDE}`;
}

/**
 * One-shot kickoff text for `/ask-spec <topic>`: sets the task and points at the
 * framework without repeating it (it is already in the system prompt).
 */
export function buildSpecKickoff(topic: string | undefined): string {
	const subject = topic?.trim();
	return [
		"Start spec review.",
		subject ? `Task: ${subject}` : "Task: the work we have been discussing in this session.",
		"",
		"Explore the code before writing, ask me what you cannot infer, then write the spec file and",
		"submit it with spec_submit. Do not implement anything yet.",
	].join("\n");
}

/**
 * First line of a message-shaped brief, stripped of markdown markers, for the
 * default file name. A requirement usually opens with the line that names the
 * work; the rest is detail that makes a poor file name and would be truncated
 * anyway.
 */
export function specTitleFromBrief(brief: string): string {
	let inFence = false;
	for (const raw of brief.split(/\r?\n/)) {
		const line = raw.trim();
		if (line.startsWith("```") || line.startsWith("~~~")) {
			inFence = !inFence;
			continue;
		}
		if (inFence || line === "") continue;
		const stripped = line
			.replace(/^#{1,6}\s*/, "")
			.replace(/^([-*+>]|\d+[.)])\s+/, "")
			.trim();
		// A line that is nothing but list/quote markers names nothing.
		if (stripped === "" || /^[-*+>#]+$/.test(stripped)) continue;
		return stripped;
	}
	return "spec";
}

/**
 * Kickoff for the armed bare command. Here the requirement is the operator's
 * whole message, so it is embedded verbatim instead of being compressed into a
 * one-line topic: the point of that entry is that a long, pasted, multi-paragraph
 * brief arrives intact.
 */
export function buildSpecKickoffFromBrief(brief: string, specPath: string): string {
	return [
		"Start spec review.",
		`Target file: \`${specPath}\`.`,
		"",
		"## Operator's requirement",
		"",
		brief.trim(),
		"",
		"Explore the code before writing, ask me what you cannot infer, then write the spec file and",
		"submit it with spec_submit. Do not implement anything yet.",
	].join("\n");
}

/**
 * Kickoff when `/ask-talk` continues with its "Spec mode" switch on.
 *
 * The brief is the complete talk message (block notes plus the operator's
 * message), so it is embedded verbatim — those annotations are the requirement
 * the spec has to answer. The target file is explicit for the same reason the
 * bare-command kickoff makes it explicit: the agent writes the file named here.
 */
export function buildSpecKickoffFromTalk(brief: string, specPath: string): string {
	return [
		"Start spec review.",
		`Target file: \`${specPath}\`.`,
		"",
		"The operator annotated your last reply with ask-talk. Use the notes and message below",
		"as the requirement for the spec:",
		"",
		brief.trim(),
		"",
		"Explore the code before writing, ask me what you cannot infer, then write the spec file and",
		"submit it with spec_submit. Do not implement anything yet.",
	].join("\n");
}

export interface SpecResumeInput {
	/** Spec file the interrupted review was writing, relative to the workspace. */
	specPath: string;
	/** Revision number being restored (also the total — the latest is the max). */
	version: number;
	/** ISO timestamp of that revision. */
	at: string;
	/** Feedback markdown for the last decision, when the interruption followed one. */
	feedback?: string;
	/** Snapshot text, included when the spec file is missing from disk. */
	specText?: string;
}

/**
 * Kickoff for `/ask-spec --restore`. The load-bearing line is the first one:
 * a fresh session has no memory of the spec, and the failure mode of handing
 * it a normal "start spec review" kickoff is a full rewrite that destroys the
 * review history's block anchoring. Everything else tells the model what state
 * the review is in and how to continue it.
 */
export function buildSpecResumeKickoff(input: SpecResumeInput): string {
	const lines: string[] = [
		"Resume spec review — do not start over.",
		`Target file: \`${input.specPath}\`. Restored revision v${input.version} (submitted ${input.at.slice(0, 10)}); the previous session ended before this review did.`,
		"",
		"This session has no memory of the spec: re-read the target file (and the notes below) before touching anything.",
	];
	if (input.specText !== undefined) {
		lines.push(
			"",
			"The spec file is missing on disk. Its latest reviewed text follows — recreate the file at the target path exactly, then continue:",
			"",
			input.specText.trimEnd(),
		);
	}
	if (input.feedback !== undefined) {
		lines.push(
			"",
			"The operator already sent this revision back with feedback; it is repeated below in full:",
			"",
			input.feedback.trimEnd(),
		);
	} else {
		lines.push(
			"",
			"The operator has not decided on this revision yet: the review page is open in the browser, and the",
			"decision and annotations will arrive as a new message.",
		);
	}
	lines.push(
		"",
		input.feedback !== undefined
			? "Address the annotations above: change only the annotated blocks, keep everything else byte for byte, then call spec_submit again."
			: "Do not call spec_submit again unless you actually revised the file. Ask now if anything about the current state is unclear; otherwise end your turn and wait for the annotations.",
		"Never rewrite or restructure the spec from scratch — the review history and the annotations are anchored to its blocks.",
	);
	return lines.join("\n");
}
