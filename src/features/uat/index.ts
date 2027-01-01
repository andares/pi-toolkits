/**
 * ask-uat — the acceptance phase.
 *
 * `/ask-uat` opens a page that answers one question: *"what did I ship that I
 * have not verified yet?"* The flow is deliberately shallow:
 *
 *   pending change records ──cluster──▶ acceptance items ──check──▶ accepted
 *
 *   - the page opens first, then the clustering work order is dispatched, so
 *     items stream into the page while the agent works;
 *   - `uat_item` is the only writer of item identity, and it is active only in
 *     this phase; `record_change` is active in framework projects outside the
 *     read-only consult and spec-review phases;
 *   - nothing here edits code, and there is no submit: a checkbox appends one
 *     event to `.agents/uat/ledger.jsonl` and that is the whole decision.
 *
 * The phase ends on `/ask-uat off`, on a session switch, or after the configured
 * idle timeout.
 */
import type { ExtensionAPI, ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { getAskControl } from "../../lib/ask-control.js";
import type { GateHub } from "../../lib/gates.js";
import { SPEC_PHASE_TOOL, LEGACY_SPEC_PHASE_TOOL } from "../../lib/phases.js";
import { openInBrowser } from "../../lib/opener.js";
import {
	MAX_CANDIDATES_PER_RUN,
	MAX_CHANGELOG_FILE_CHARS,
	MAX_ITEMS_PER_RUN,
	RECORD_CHANGE_TOOL,
	UAT_CHANGELOG_TOOL,
	UAT_COMMAND,
	UAT_FEATURES_TOOL,
	UAT_IDLE_CLOSE_MS,
	UAT_ITEM_TOOL,
} from "./constants.js";
import { registerUatItemTool } from "./item-tool.js";
import { registerUatFeaturesTool } from "./features-tool.js";
import { registerUatChangelogTool } from "./changelog-tool.js";
import { describeExistingChangelog } from "./changelog.js";
import { parseLang } from "./language.js";
import { buildUatSendBack } from "./feedback.js";
import {
	cleanPlanIsEmpty,
	deriveState,
	ledgerPath,
	planClean,
	readEvents,
	appendEvent,
	newEventId,
	roundItems,
	type PendingCandidate,
} from "./ledger.js";
import { listRecords } from "./records.js";
import {
	buildChangelogKickoff,
	buildRoundSummaryKickoff,
	buildUatKickoff,
	describeCounts,
	UAT_MODE_BANNER,
	type ChangelogCandidateInput,
} from "./prompt.js";
import { registerRecordTool } from "./record-tool.js";
import { startUatServer, type UatServerHandle } from "./server.js";
import { frameworkInstalled, frameworkMissing, loadSnapshot, resolveProjectRoot } from "./state.js";

export interface UatOptions {
	/** Opening the browser is injectable so tests never spawn one. */
	openBrowser?: (url: string) => unknown;
	portStart?: number;
	portAttempts?: number;
	idleCloseMs?: number;
	now?: () => Date;
	root?: (cwd: string) => string;
	maxCandidates?: number;
	maxItems?: number;
}

function sessionIdOf(ctx: ExtensionContext): string {
	try {
		return ctx.sessionManager.getSessionId();
	} catch {
		return `pid-${process.pid}`;
	}
}

export function registerUat(pi: ExtensionAPI, gates: GateHub, options: UatOptions = {}): void {
	const open = options.openBrowser ?? openInBrowser;
	const now = options.now ?? (() => new Date());
	const rootOf = options.root ?? resolveProjectRoot;
	const idleCloseMs = options.idleCloseMs ?? UAT_IDLE_CLOSE_MS;
	const maxCandidates = options.maxCandidates ?? MAX_CANDIDATES_PER_RUN;
	const maxItems = options.maxItems ?? MAX_ITEMS_PER_RUN;

	let active = false;
	let server: UatServerHandle | undefined;
	let batch: string | undefined;
	let root: string | undefined;
	let ctxRef: ExtensionContext | undefined;
	/** True while a `/ask-uat summary` turn may write the summary with the phase closed. */
	let summaryTurn = false;
	/** True while a changelog draft turn may write the draft with the phase closed. */
	let changelogTurn = false;
	let uatSessionId: string | undefined;
	let lastActivity = Date.now();
	let idleTimer: NodeJS.Timeout | undefined;

	// `spec_submit` is the owning feature's phase marker. Detecting the active
	// tool avoids a second global control registry while still keeping the two
	// phases' write surfaces disjoint.
	const specTools = new Set([SPEC_PHASE_TOOL, LEGACY_SPEC_PHASE_TOOL]);

	function recordChangeAllowed(tools: readonly string[] = pi.getActiveTools()): boolean {
		return !getAskControl()?.isActive() && !tools.some((name) => specTools.has(name));
	}

	function syncRecordTool(installed: boolean): void {
		const current = pi.getActiveTools();
		const present = current.includes(RECORD_CHANGE_TOOL);
		const wanted = installed && recordChangeAllowed(current);
		if (present === wanted) return;
		pi.setActiveTools(
			wanted
				? [...current, RECORD_CHANGE_TOOL]
				: current.filter((name) => name !== RECORD_CHANGE_TOOL),
		);
	}

	registerRecordTool(pi, { now, root: rootOf, canRecord: () => recordChangeAllowed() });
	registerUatItemTool(pi, {
		isActive: () => active,
		currentBatch: () => batch,
		now,
		root: rootOf,
	});
	registerUatFeaturesTool(pi, {
		// The phase owns item identity; a summary turn may only write the list,
		// which is why it is a separate grant rather than `active`.
		isActive: () => active || summaryTurn,
		currentBatch: () => batch,
		now,
		root: rootOf,
	});
	registerUatChangelogTool(pi, {
		// The Changelog tab is independent of clustering: it can be drafted while
		// the phase is open or through a one-turn grant from the page.
		isActive: () => active || changelogTurn,
		now,
		root: rootOf,
	});

	function toolsWith(names: readonly string[], remove: readonly string[] = []): string[] {
		const current = pi.getActiveTools().filter((name) => !remove.includes(name));
		for (const name of names) if (!current.includes(name)) current.push(name);
		return current;
	}

	function closeServer(reason = "closed"): void {
		if (!server) return;
		const handle = server;
		server = undefined;
		void handle.close(reason);
	}

	function clearIdle(): void {
		if (idleTimer) clearInterval(idleTimer);
		idleTimer = undefined;
	}

	function touch(): void {
		lastActivity = Date.now();
	}

	function leave(ctx: ExtensionContext, reason: string, code = "closed"): void {
		if (!active && !server) return;
		active = false;
		batch = undefined;
		clearIdle();
		closeServer(code);
		pi.setActiveTools(toolsWith([], [UAT_ITEM_TOOL, UAT_FEATURES_TOOL, UAT_CHANGELOG_TOOL]));
		ctx.ui.notify(`ask-uat: ${reason}`, "info");
	}

	function startIdleTimer(): void {
		clearIdle();
		if (idleCloseMs <= 0) return;
		idleTimer = setInterval(() => {
			if (!active || !server) return;
			if (Date.now() - lastActivity < idleCloseMs) return;
			const ctx = ctxRef;
			if (ctx) leave(ctx, "page closed after inactivity.", "idle");
		}, Math.min(60_000, Math.max(1_000, Math.floor(idleCloseMs / 4))));
		idleTimer.unref();
	}

	/** One `batch` event per clustering run (only when there is something to cluster). */
	function openBatch(candidates: number): string | undefined {
		if (candidates === 0) return undefined;
		const at = now();
		const eventId = newEventId(at);
		const id = `B-${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, "0")}${String(
			at.getDate(),
		).padStart(2, "0")}-${String(at.getHours()).padStart(2, "0")}${String(
			at.getMinutes(),
		).padStart(2, "0")}-${eventId.slice(-6)}`;
		appendEvent(ledgerPath(root ?? process.cwd()), {
			v: 1,
			id: eventId,
			ts: at.toISOString(),
			type: "batch",
			batch: id,
			candidates,
		});
		return id;
	}

	/** Dispatch one clustering turn; the open page streams the resulting items. */
	function planCandidates(
		pending: readonly PendingCandidate[],
		includeLegacy: boolean,
		limit: number,
	): { picked: PendingCandidate[]; legacyRemaining: number } {
		const fresh = pending.filter((entry) => entry.hasBehavior);
		const historical = pending.filter((entry) => !entry.hasBehavior);
		// New records first: they are cheap to cluster and carry the operator's
		// actual behaviour sentence. Historical files only fill what is left.
		const picked = fresh.slice(0, limit);
		if (includeLegacy) {
			picked.push(...historical.slice(0, Math.max(0, limit - picked.length)));
		}
		const included = picked.filter((entry) => !entry.hasBehavior).length;
		return { picked, legacyRemaining: historical.length - included };
	}

	function dispatchClustering(includeLegacy = false): void {
		if (!root) return;
		const state = loadSnapshot(root).state;
		const planned = planCandidates(state.pending, includeLegacy, maxCandidates);
		if (planned.picked.length === 0) return;
		batch = openBatch(planned.picked.length);
		const fresh = loadSnapshot(root).state;
		pi.sendUserMessage(
			buildUatKickoff({
				pending: planned.picked,
				// Rejected items are still open for acceptance and must stay in
				// the "do not duplicate" list; the agent got their notes already.
				openItems: fresh.review,
				maxCandidates,
				maxItems,
				legacy: includeLegacy,
				legacyRemaining: planned.legacyRemaining,
				lang: fresh.lang,
			}),
		);
	}

	/**
	 * Ask the model to rewrite the round summary. Returns false when the round has
	 * no items to describe, so callers can say so instead of queueing a turn.
	 */
	function dispatchRoundSummary(projectRoot: string): boolean {
		const state = loadSnapshot(projectRoot).state;
		// The previous summary may belong to an older round. Prefer the batch
		// being clustered now, then the newest batch event, and only then the
		// batch named by the previous summary (legacy ledgers).
		const targetBatch = batch ?? state.batches[0]?.id ?? state.round.batch;
		const items = roundItems(state.items, targetBatch);
		if (items.length === 0) return false;
		summaryTurn = true;
		try {
			const current = pi.getActiveTools();
			if (!current.includes(UAT_FEATURES_TOOL)) {
				pi.setActiveTools([...current, UAT_FEATURES_TOOL]);
			}
			pi.sendUserMessage(buildRoundSummaryKickoff({ items, lang: state.lang }));
		} catch (error) {
			// A failed dispatch starts no run, so `agent_end` cannot revoke the
			// one-turn grant. Roll it back here instead of leaving a writer active.
			summaryTurn = false;
			if (!active) pi.setActiveTools(toolsWith([], [UAT_FEATURES_TOOL]));
			throw error;
		}
		return true;
	}

	/** Candidate rows for the changelog work order: record facts + candidate metadata. */
	function changelogCandidates(projectRoot: string, ids: readonly string[]): ChangelogCandidateInput[] {
		const snapshot = loadSnapshot(projectRoot);
		const meta = new Map<string, { behavior?: string; hint?: string; area?: string }>();
		for (const event of readEvents(ledgerPath(projectRoot)).events) {
			if (event.type === "candidate") meta.set(event.report, event);
		}
		const records = new Map(snapshot.records.map((record) => [record.id, record]));
		return ids.map((id) => {
			const record = records.get(id);
			const details = meta.get(id);
			return {
				id,
				title: record?.title ?? id,
				behavior: details?.behavior,
				hint: details?.hint,
				area: details?.area,
			};
		});
	}

	/**
	 * Ask the model to draft changelog entries from the clustered records that are
	 * not yet in a changelog. Returns false when there is nothing to draft.
	 */
	function dispatchChangelogDraft(projectRoot: string): boolean {
		const state = loadSnapshot(projectRoot).state;
		const ids = state.changelog.candidates;
		if (ids.length === 0) return false;
		changelogTurn = true;
		try {
			const current = pi.getActiveTools();
			if (!current.includes(UAT_CHANGELOG_TOOL)) {
				pi.setActiveTools([...current, UAT_CHANGELOG_TOOL]);
			}
			pi.sendUserMessage(
				buildChangelogKickoff({
					candidates: changelogCandidates(projectRoot, ids),
					existing: describeExistingChangelog(projectRoot, MAX_CHANGELOG_FILE_CHARS),
				}),
			);
		} catch (error) {
			// A failed dispatch starts no run, so `agent_end` cannot revoke the
			// one-turn grant. Roll it back here instead of leaving a writer active.
			changelogTurn = false;
			if (!active) pi.setActiveTools(toolsWith([], [UAT_CHANGELOG_TOOL]));
			throw error;
		}
		return true;
	}

	async function start(ctx: ExtensionContext, includeLegacy = false): Promise<void> {
		const projectRoot = rootOf(ctx.cwd || process.cwd());
		if (!frameworkInstalled(projectRoot)) {
			const missing = frameworkMissing(projectRoot);
			ctx.ui.notify(
				`ask-uat: the agent framework is incomplete (missing: ${missing.join(", ")}) — run /ask-init first.`,
				"error",
			);
			return;
		}
		root = projectRoot;
		ctxRef = ctx;

		if (pi.getActiveTools().some((name) => specTools.has(name))) {
			ctx.ui.notify("ask-uat: finish or approve the spec before acceptance.", "warning");
			return;
		}

		if (active && server) {
			open(server.url);
			const state = loadSnapshot(projectRoot).state;
			ctx.ui.notify(`ask-uat: page reopened — ${describeCounts(state)}.`, "info");
			// A second /ask-uat is the explicit "cluster what arrived since then"
			// action; merely reopening must not leave new records stuck forever.
			if (state.pending.length > 0 && ctx.isIdle()) dispatchClustering(includeLegacy);
			return;
		}

		if (!ctx.isIdle()) {
			ctx.ui.notify("ask-uat: the agent is still running — finish or abort first.", "warning");
			return;
		}

		// UAT legitimately writes ledger events, so it cannot run inside the
		// read-only consult phase. Match /ask-spec: the explicit phase command
		// exits consult mode through its owner, preserving its tool snapshot.
		const ask = getAskControl();
		if (ask?.isActive()) ask.exit(ctx);

		const snapshot = loadSnapshot(projectRoot);
		server = await startUatServer({
			root: projectRoot,
			portStart: options.portStart,
			portAttempts: options.portAttempts,
			now,
			onActivity: touch,
			isBusy: () => (ctxRef ? !ctxRef.isIdle() : true),
			onSend: (item) => {
				if (!ctxRef) throw new Error("no active session");
				const message = buildUatSendBack(item, {
					subagentAvailable: pi.getAllTools().some((tool) => tool.name === "subagent"),
				});
				pi.sendUserMessage(message, { deliverAs: "steer" });
			},
			onClose: (reason) => {
				const activeCtx = ctxRef;
				if (!activeCtx) return;
				leave(activeCtx, "closed.", reason);
			},
			onRegenerate: () => {
				if (!root) throw new Error("no project root");
				if (!dispatchRoundSummary(root)) throw new Error("nothing to summarize");
			},
			onChangelogGenerate: () => {
				if (!root) throw new Error("no project root");
				if (!dispatchChangelogDraft(root)) throw new Error("nothing to draft");
			},
		});
		active = true;
		touch();
		startIdleTimer();
		// The framework is installed here, so all three tools belong in the request:
		// clustering writes items, the same turn may record a change, and the round
		// summary is written last.
		pi.setActiveTools(
			toolsWith(["record_change", UAT_ITEM_TOOL, UAT_FEATURES_TOOL, UAT_CHANGELOG_TOOL]),
		);
		open(server.url);

		const pending = snapshot.state.pending;
		const state = snapshot.state;
		ctx.ui.notify(
			`ask-uat: ${server.url} — ${describeCounts(state)}.`,
			"info",
		);
		if (snapshot.skipped > 0) {
			ctx.ui.notify(
				`ask-uat: ${snapshot.skipped} malformed ledger line(s) were skipped — check .agents/uat/ledger.jsonl.`,
				"warning",
			);
		}

		if (pending.length === 0) return;
		dispatchClustering(includeLegacy);
	}

	/**
	 * `/ask-uat --clean`: retire everything the page still asks the operator to
	 * confirm — unchecked, reopened and sent-back items, the records that were
	 * never clustered, and the shipped list. Checked items stay. The ledger is
	 * append-only, so these drop/features events are the only record; the page
	 * then opens (or refreshes) on the cleaned queue.
	 */
	async function cleanQueue(ctx: ExtensionContext): Promise<void> {
		const projectRoot = rootOf(ctx.cwd || process.cwd());
		if (!frameworkInstalled(projectRoot)) {
			ctx.ui.notify(
				`ask-uat: the agent framework is incomplete (missing: ${frameworkMissing(projectRoot).join(", ")}) — run /ask-init first.`,
				"error",
			);
			return;
		}
		if (pi.getActiveTools().some((name) => specTools.has(name))) {
			ctx.ui.notify("ask-uat: finish or approve the spec before acceptance.", "warning");
			return;
		}
		if (!ctx.isIdle()) {
			ctx.ui.notify("ask-uat: the agent is still running — finish or abort first.", "warning");
			return;
		}
		const plan = planClean(loadSnapshot(projectRoot).state);
		if (cleanPlanIsEmpty(plan)) {
			ctx.ui.notify(
				"ask-uat: nothing to clean — no unchecked items or unclustered records.",
				"info",
			);
			return;
		}
		if (!ctx.hasUI) {
			ctx.ui.notify(
				"ask-uat: --clean needs a confirmation dialog — run it in the interactive UI.",
				"warning",
			);
			return;
		}
		const confirmed = await ctx.ui.confirm(
			"Clean acceptance queue",
			`Drop ${plan.items.length} unchecked item(s) and retire ${plan.reports.length} unclustered record(s), and clear the shipped list. Checked items stay. The ledger is append-only, so this cannot be undone from the page.`,
		);
		if (!confirmed) {
			ctx.ui.notify("ask-uat: clean cancelled — nothing was written.", "info");
			return;
		}
		const at = now();
		const file = ledgerPath(projectRoot);
		for (const item of plan.items) {
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "drop",
				item,
				reason: "clean",
			});
		}
		if (plan.reports.length > 0) {
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "drop",
				reports: [...plan.reports],
				reason: "clean",
			});
		}
		if (plan.features) {
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "features",
				features: [],
			});
		}
		if (plan.changelog) {
			// Clearing the draft must not erase the write ledger: records already
			// written to a changelog stay written.
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "changelog",
				entries: [],
			});
		}
		ctx.ui.notify(
			`ask-uat: cleaned — ${plan.items.length} item(s) dropped, ${plan.reports.length} record(s) retired.`,
			"info",
		);
		await start(ctx, false);
	}

	// While the acceptance page is open the main session must stay available for
	// the next send-back: background subagents wake it when they finish, so
	// blocking waits and foreground launches are refused. The gate only fires
	// while this phase is active; subagents run in their own session where
	// `active` is false.
	gates.register({
		name: "uat",
		order: 30,
		evaluate(event: ToolCallEvent) {
			if (!active) return undefined;
			if (event.toolName === "subagent_wait") {
				return {
					kind: "block" as const,
					reason:
						"The acceptance page is open: do not block the main session with subagent_wait. " +
						"Background subagents wake this session when they finish — end your turn and handle the completion when it arrives.",
				};
			}
			if (event.toolName === "subagent" || event.toolName === "subagent_workflow") {
				const input = event.input as Record<string, unknown>;
				if (input.async === false) {
					return {
						kind: "block" as const,
						reason:
							"/ask-uat is active: launch subagents in the background so the main session stays free for the next send-back. " +
							"Omit `async` or pass `async: true` (do not use `async: false`).",
					};
				}
			}
			return undefined;
		},
	});

	pi.registerCommand(UAT_COMMAND, {
		description:
			"Acceptance: cluster unaccepted change records into user-facing items, then open the page. `legacy` also includes records without a behaviour line, `summary` rewrites the shipped list, `--clean` retires every unchecked item and unclustered record, `--lang cn|en` sets the page language, `open` reopens it, `off` closes it.",
		handler: async (args: string, ctx: ExtensionContext) => {
			const arg = args.trim();
			ctxRef = ctx;

			const langArg = /^--lang(?:=|\s+)(\S+)$/.exec(arg);
			if (langArg) {
				const projectRoot = rootOf(ctx.cwd || process.cwd());
				if (!frameworkInstalled(projectRoot)) {
					ctx.ui.notify(
						`ask-uat: the agent framework is incomplete (missing: ${frameworkMissing(projectRoot).join(", ")}) — run /ask-init first.`,
						"error",
					);
					return;
				}
				const lang = parseLang(langArg[1]);
				if (!lang) {
					ctx.ui.notify("ask-uat: --lang takes cn or en.", "warning");
					return;
				}
				const at = now();
				appendEvent(ledgerPath(projectRoot), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "lang",
					lang,
				});
				ctx.ui.notify(
					`ask-uat: page language → ${lang === "cn" ? "Simplified Chinese" : "English"}.`,
					"info",
				);
				return;
			}

			if (arg === "off") {
				if (!active && !server) {
					ctx.ui.notify("ask-uat: not open.", "info");
					return;
				}
				leave(ctx, "closed.", "off");
				return;
			}
			if (arg === "open") {
				if (!server) {
					ctx.ui.notify("ask-uat: no page is open — run /ask-uat first.", "warning");
					return;
				}
				open(server.url);
				ctx.ui.notify(`ask-uat: ${server.url}`, "info");
				return;
			}
			if (arg === "summary") {
				const projectRoot = rootOf(ctx.cwd || process.cwd());
				if (!frameworkInstalled(projectRoot)) {
					ctx.ui.notify(
						`ask-uat: the agent framework is incomplete (missing: ${frameworkMissing(projectRoot).join(", ")}) — run /ask-init first.`,
						"error",
					);
					return;
				}
				if (!ctx.isIdle()) {
					ctx.ui.notify("ask-uat: the agent is still running — finish or abort first.", "warning");
					return;
				}
				root = projectRoot;
				if (!dispatchRoundSummary(projectRoot)) {
					ctx.ui.notify("ask-uat: nothing to summarize — run /ask-uat first.", "info");
					return;
				}
				ctx.ui.notify("ask-uat: writing the round summary.", "info");
				return;
			}
			if (arg === "--clean") {
				await cleanQueue(ctx);
				return;
			}
			if (arg !== "" && arg !== "legacy") {
				ctx.ui.notify(
					"ask-uat: usage — /ask-uat | /ask-uat legacy | /ask-uat summary | /ask-uat --clean | /ask-uat --lang cn|en | /ask-uat open | /ask-uat off",
					"warning",
				);
				return;
			}
			await start(ctx, arg === "legacy");
		},
	});

	// Re-assert the tool surface every turn: the host rebuilds the loadout at the
	// start of a run, so a `setActiveTools` done in `session_start` alone loses.
	pi.on("before_agent_start", (event, ctx) => {
		const projectRoot = root ?? rootOf(ctx.cwd || process.cwd());
		syncRecordTool(frameworkInstalled(projectRoot));
		if (active) {
			const current = pi.getActiveTools();
			if (!current.includes(UAT_ITEM_TOOL)) pi.setActiveTools([...current, UAT_ITEM_TOOL]);
		}
		if (active || summaryTurn) {
			const current = pi.getActiveTools();
			if (!current.includes(UAT_FEATURES_TOOL)) {
				pi.setActiveTools([...current, UAT_FEATURES_TOOL]);
			}
		}
		if (active || changelogTurn) {
			const current = pi.getActiveTools();
			if (!current.includes(UAT_CHANGELOG_TOOL)) {
				pi.setActiveTools([...current, UAT_CHANGELOG_TOOL]);
			}
		}
		if (!active) return undefined;
		return { systemPrompt: `${event.systemPrompt}\n\n${UAT_MODE_BANNER}` };
	});

	// A summary or changelog-draft turn outside the phase is a one-turn grant:
	// take it back as soon as the run settles, so the tool does not linger in
	// the next turn.
	pi.on("agent_end", () => {
		if (!summaryTurn && !changelogTurn) return;
		summaryTurn = false;
		changelogTurn = false;
		if (active) return;
		pi.setActiveTools(toolsWith([], [UAT_FEATURES_TOOL, UAT_CHANGELOG_TOOL]));
	});

	pi.on("session_start", (_event, ctx) => {
		const next = sessionIdOf(ctx);
		ctxRef = ctx;
		if (next === uatSessionId) return;
		// A different session must not inherit the previous page or phase.
		uatSessionId = next;
		active = false;
		batch = undefined;
		summaryTurn = false;
		changelogTurn = false;
		clearIdle();
		closeServer("session");
		// Session state never leaks: remove the phase tools unconditionally, then
		// recompute the record tool from the new project's framework and phase.
		pi.setActiveTools(toolsWith([], [UAT_ITEM_TOOL, UAT_FEATURES_TOOL, UAT_CHANGELOG_TOOL]));
		root = rootOf(ctx.cwd || process.cwd());
		syncRecordTool(frameworkInstalled(root));
	});

	pi.on("session_shutdown", () => {
		clearIdle();
		closeServer("shutdown");
		active = false;
		summaryTurn = false;
		changelogTurn = false;
	});
}

/** Exported for tests: what the page would show right now, without a server. */
export function uatSummary(root: string): ReturnType<typeof deriveState> {
	const records = listRecords(root);
	return deriveState(records, readEvents(ledgerPath(root)).events);
}
