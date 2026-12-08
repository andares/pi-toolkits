/**
 * restore finder — which stored reviews a lost session left behind.
 *
 * Pure disk logic: sessions are fabricated directly in the store, no server,
 * no harness. The one git-touching branch (worktrees of the same checkout)
 * is covered by the integration round in index.test.ts's worktree fixture.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findRestorableSpecs, resolvesInsideWorkspace, restoreLabel } from "./restore.js";
import {
	appendSpecVersion,
	createSpecSession,
	recordSpecDecision,
	type SpecSession,
} from "./store.js";

let agentDir: string;
let workDir: string;

beforeEach(() => {
	agentDir = mkdtempSync(join(tmpdir(), "pi-restore-agent-"));
	workDir = mkdtempSync(join(tmpdir(), "pi-restore-work-"));
});

afterEach(() => {
	rmSync(agentDir, { recursive: true, force: true });
	rmSync(workDir, { recursive: true, force: true });
});

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 4, 10, 0, seconds));

interface Seed {
	slug: string;
	text?: string;
	source?: string;
	projectRoot?: string;
	approve?: boolean;
	atSeconds?: number;
}

/** A session in the store with one revision, decided or not. */
function seed(options: Seed): SpecSession {
	const source = options.source ?? `specs/${options.slug}.md`;
	const session = createSpecSession({
		agentDir,
		slug: options.slug,
		text: options.text ?? `# SPEC: ${options.slug}`,
		source,
		projectRoot: options.projectRoot,
		now: at(options.atSeconds ?? 0),
	});
	if (options.approve) recordSpecDecision(session, 1, "approve", at(60));
	return session;
}

describe("findRestorableSpecs", () => {
	it("offers the unfinished reviews of this workspace, newest first", () => {
		seed({ slug: "old", projectRoot: workDir, atSeconds: 0 });
		seed({ slug: "new", projectRoot: workDir, atSeconds: 30 });
		const found = findRestorableSpecs(agentDir, workDir);
		expect(found.map((spec) => spec.session.slug)).toEqual(["new", "old"]);
	});

	it("keeps a denied round — the revision loop was still under way", () => {
		const denied = seed({ slug: "denied", projectRoot: workDir });
		recordSpecDecision(denied, 1, "deny", at(60));
		const found = findRestorableSpecs(agentDir, workDir);
		expect(found.map((spec) => spec.session.slug)).toEqual(["denied"]);
	});

	it("leaves approved reviews alone: their continuation is implementation", () => {
		seed({ slug: "approved", projectRoot: workDir, approve: true });
		expect(findRestorableSpecs(agentDir, workDir)).toEqual([]);
	});

	it("ignores reviews that belong to another project", () => {
		const other = mkdtempSync(join(tmpdir(), "pi-restore-other-"));
		try {
			seed({ slug: "elsewhere", projectRoot: other });
			expect(findRestorableSpecs(agentDir, workDir)).toEqual([]);
			expect(findRestorableSpecs(agentDir, other).map((spec) => spec.session.slug)).toEqual([
				"elsewhere",
			]);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it("matches a worktree of the same checkout as this project", () => {
		const worktrees = mkdtempSync(join(tmpdir(), "pi-restore-wts-"));
		const main = join(worktrees, "main");
		const linked = join(worktrees, "linked");
		mkdirSync(main, { recursive: true });
		const git = (args: string[]) =>
			execFileSync("git", ["-C", main, ...args], { stdio: "ignore" });
		git(["init", "-q"]);
		writeFileSync(join(main, "tracked.txt"), "one\n", "utf8");
		git(["add", "tracked.txt"]);
		git(["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "init"]);
		git(["worktree", "add", "-qb", "branch", linked]);
		try {
			seed({ slug: "worktree", projectRoot: linked });
			expect(findRestorableSpecs(agentDir, main).map((spec) => spec.session.slug)).toEqual([
				"worktree",
			]);
		} finally {
			rmSync(worktrees, { recursive: true, force: true });
		}
	});

	it("offers a legacy session only when its spec file lives in this workspace", () => {
		mkdirSync(join(workDir, "specs"), { recursive: true });
		writeFileSync(join(workDir, "specs/legacy.md"), "# SPEC: legacy\n", "utf8");
		seed({ slug: "legacy-no-marker-no-file", source: "specs/gone.md" });
		seed({ slug: "legacy-matched", source: "specs/legacy.md" });
		const found = findRestorableSpecs(agentDir, workDir);
		expect(found.map((spec) => spec.session.slug)).toEqual(["legacy-matched"]);
	});

	it("skips sessions with no revisions and corrupt state files", () => {
		const empty = join(agentDir, "ask-spec", "empty");
		mkdirSync(empty, { recursive: true });
		writeFileSync(join(empty, "state.json"), JSON.stringify({ slug: "empty", versions: [] }));
		const broken = join(agentDir, "ask-spec", "broken");
		mkdirSync(broken, { recursive: true });
		writeFileSync(join(broken, "state.json"), "{ not json");
		seed({ slug: "fine", projectRoot: workDir });
		expect(findRestorableSpecs(agentDir, workDir).map((spec) => spec.session.slug)).toEqual([
			"fine",
		]);
	});

	it("reports the latest revision of a multi-round review", () => {
		const session = seed({ slug: "rounds", projectRoot: workDir, atSeconds: 0 });
		appendSpecVersion(session, { text: "# SPEC: rounds\n\nSecond.", now: at(30) });
		const [found] = findRestorableSpecs(agentDir, workDir);
		expect(found?.latest.n).toBe(2);
	});
});

describe("resolvesInsideWorkspace", () => {
	it("accepts a relative source that exists here and rejects the rest", () => {
		mkdirSync(join(workDir, "specs"), { recursive: true });
		writeFileSync(join(workDir, "specs/here.md"), "x\n", "utf8");
		expect(resolvesInsideWorkspace("specs/here.md", workDir)).toBe(true);
		expect(resolvesInsideWorkspace("specs/missing.md", workDir)).toBe(false);
		expect(resolvesInsideWorkspace("", workDir)).toBe(false);
		expect(resolvesInsideWorkspace(join(tmpdir(), "elsewhere.md"), workDir)).toBe(false);
	});
});

describe("restoreLabel", () => {
	it("names the slug, revision, date and pending state", () => {
		const session = seed({ slug: "labelled", projectRoot: workDir, atSeconds: 0 });
		expect(restoreLabel({ session, latest: session.versions[0]! })).toBe(
			"labelled — v1, 2026-12-04, awaiting decision",
		);
		recordSpecDecision(session, 1, "deny", at(60));
		expect(restoreLabel({ session, latest: session.versions[0]! })).toBe(
			"labelled — v1, 2026-12-04, feedback pending",
		);
	});
});
