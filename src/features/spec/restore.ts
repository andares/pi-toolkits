/**
 * spec restore — which stored reviews are worth resuming, and how to name them.
 *
 * A lost session (dropped terminal, network, restart) takes the in-memory phase
 * with it, but the store keeps everything: revisions, annotations, decisions.
 * `/ask-spec --restore` turns that store back into an active review instead of
 * making the operator start over — which, with a fresh "start spec review"
 * kickoff, is exactly how a half-reviewed spec gets rewritten from scratch.
 *
 * "Unfinished" means the latest revision was not approved: either undecided
 * (the operator was still annotating) or denied (the revision round was under
 * way). An approved review is done; its continuation is implementation, not
 * spec review, and restore deliberately leaves it alone.
 *
 * Project matching matters because the store is per-operator, not per-project:
 * without it the newest unfinished review from any repository would be offered
 * here and its relative `source` path would silently point at *this* project's
 * files. Sessions record the canonicalized workspace they ran in; sessions
 * that predate the marker are only offered when their spec file still resolves
 * inside the current workspace — the one signal tying them to this project.
 */
import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { canonicalize, isWithin } from "../permission/paths.js";
import { resolveProjectRoot } from "../uat/state.js";
import {
	latestVersion,
	listSpecSessions,
	loadSpecSession,
	type SpecSession,
	type SpecVersionMeta,
} from "./store.js";

export interface RestorableSpec {
	session: SpecSession;
	latest: SpecVersionMeta;
}

/** Same checkout, or two worktrees of it. */
function sameProject(recorded: string, cwd: string): boolean {
	if (canonicalize(recorded) === canonicalize(cwd)) return true;
	try {
		return resolveProjectRoot(recorded) === resolveProjectRoot(cwd);
	} catch {
		return false;
	}
}

/** True when a stored source path resolves to an existing file inside the workspace. */
export function resolvesInsideWorkspace(source: string, cwd: string): boolean {
	if (source === "") return false;
	const absolute = canonicalize(isAbsolute(source) ? source : resolve(cwd, source));
	return absolute !== canonicalize(cwd) && isWithin(cwd, absolute) && existsSync(absolute);
}

/** Sessions in the store whose review never concluded, newest first. */
export function findRestorableSpecs(agentDir: string, cwd: string): RestorableSpec[] {
	const sessions: SpecSession[] = [];
	for (const dir of listSpecSessions(agentDir)) {
		try {
			sessions.push(loadSpecSession(dir));
		} catch {
			// A corrupt state file fails on its own error path (loadSpecSession
			// names the file); it is simply not a restorable review.
		}
	}
	const restorable: RestorableSpec[] = [];
	for (const session of sessions) {
		if (session.versions.length === 0) continue;
		const latest = latestVersion(session);
		if (latest.decision?.action === "approve") continue;
		if (session.projectRoot !== undefined) {
			if (!sameProject(session.projectRoot, cwd)) continue;
		} else {
			const source = latest.source;
			if (source === undefined || !resolvesInsideWorkspace(source, cwd)) continue;
		}
		restorable.push({ session, latest });
	}
	return restorable.sort((a, b) => b.latest.at.localeCompare(a.latest.at));
}

/** One line for the restore picker. */
export function restoreLabel(spec: RestorableSpec): string {
	const date = spec.latest.at.slice(0, 10);
	const state = spec.latest.decision ? "feedback pending" : "awaiting decision";
	return `${spec.session.slug} — v${spec.latest.n}, ${date}, ${state}`;
}
