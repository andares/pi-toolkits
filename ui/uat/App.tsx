import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as api from "./api";
import { copyFor, localeOf, type Copy } from "./i18n";
import {
	featureMeta,
	formatDay,
	formatRelative,
	formatStamp,
	pickRoundItems,
	roundSpan,
	splitColumns,
	type FeatureRow,
} from "./round";
import {
	retainedRejectedEditors,
	terminalForServerClose,
	type Finished,
} from "./lifecycle";
import { PdTextarea, type PdTextareaHandle } from "../src/PdTextarea";

/**
 * The acceptance page.
 *
 * Two views on one state:
 *   - `Checklist` — tick what passes, send back what fails with a note;
 *   - `Shipped this round` — the short module-headline list the operator
 *     screenshots for people who did not watch the work.
 *
 * The note is written **once**, by an explicit action: `Hide note`, ticking the
 * item, withdrawing the send-back, `Send back` or `Close & exit`. There is no
 * autosave on a timer — it wrote a `reject` event per typing pause, and every
 * response rebuilt the row under the caret (caret to the end, IME composition
 * lost). `Send back` delivers that single item to the agent immediately and
 * leaves the page open for the next item. `Close & exit` is the silent way out
 * and never delivers anything.
 *
 * Everything visible is bilingual: `state.lang` picks the copy table, and the
 * header switch persists the choice in the project ledger.
 */
const NOTE_LIMIT = 2000;

/** 打回备注的内部 padding：走引擎 styles，不写外层 CSS。 */
const REJECT_STYLES: Record<string, string> = { padding: "10px 12px" };

export function App() {
	const [state, setState] = createSignal<api.UatPayload>();
	const [view, setView] = createSignal<"checklist" | "round" | "changelog">("checklist");
	const [error, setError] = createSignal<string>();
	const [saveError, setSaveError] = createSignal<string>();
	const [live, setLive] = createSignal(true);
	const [finished, setFinished] = createSignal<Finished>();
	const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [roundOpen, setRoundOpen] = createSignal<ReadonlySet<string>>(new Set());
	const [evidenceExpanded, setEvidenceExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [report, setReport] = createSignal<{ id: string; text: string }>();
	const [busy, setBusy] = createSignal<string>();
	const [sending, setSending] = createSignal<ReadonlySet<string>>(new Set());
	const [showAccepted, setShowAccepted] = createSignal(false);
	const [showRetired, setShowRetired] = createSignal(false);
	const [editing, setEditing] = createSignal<ReadonlySet<string>>(new Set());
	const [drafts, setDrafts] = createSignal<Record<string, string>>({});
	const [changelogExisting, setChangelogExisting] = createSignal(true);
	const [changelogTarget, setChangelogTarget] = createSignal<string>("unreleased");
	const [excludedChangelog, setExcludedChangelog] = createSignal<ReadonlySet<string>>(new Set());
	const [changelogBusy, setChangelogBusy] = createSignal<"generate" | "write">();

	// Write order is a side channel, not render state. `saveChains` serializes
	// writes per item so two clicks in a row can never land out of order.
	const saveChains = new Map<string, Promise<boolean>>();
	const lastSaved = new Map<string, string>();
	let unsubscribe: (() => void) | undefined;

	const lang = createMemo(() => state()?.lang ?? "en");
	const copy = createMemo(() => copyFor(lang()));

	function describeError(cause: unknown): string {
		if (cause instanceof api.ApiError) {
			const mapped = copy().errors[cause.code ?? ""];
			if (mapped) return mapped;
		}
		return cause instanceof Error ? cause.message : String(cause);
	}

	async function load(): Promise<void> {
		if (finished()) return;
		try {
			applyState(await api.fetchState());
			setError(undefined);
		} catch (cause) {
			if (finished()) return;
			setError(describeError(cause));
		}
	}

	onMount(() => {
		void load();
		unsubscribe = api.subscribe(
			() => {
				if (!finished()) void load();
			},
			() => {
				if (!finished()) setError(copy().connectionLost);
			},
			(connected) => setLive(connected),
			(reason) => {
				const terminal = terminalForServerClose(reason);
				finish(terminal.kind, terminal.reason);
			},
		);
		onCleanup(() => {
			unsubscribe?.();
		});
	});

	createEffect(() => {
		document.title = copy().pageTitle;
		document.documentElement.lang = localeOf(lang());
	});

	const counts = createMemo(
		() =>
			state()?.counts ?? {
				items: 0,
				open: 0,
				sentBack: 0,
				checked: 0,
				pending: 0,
				pendingNew: 0,
				pendingLegacy: 0,
				retired: 0,
				totalRecords: 0,
			},
	);
	/**
	 * Rows are keyed by object identity, and every server snapshot builds new
	 * objects — one refresh replaces the whole list. For the item being typed in
	 * that means a new `<pd-editor>`: caret to the end, an IME composition lost
	 * (measured in Playwright: caret 5 → 62 after a save). An open editor owns
	 * its note (`drafts`), so pin the item object for as long as its editor is
	 * open; the row keeps its DOM and the box keeps the operator's caret. Other
	 * fields of a pinned row are the ones loaded when the editor opened.
	 */
	const rowsById = new Map<string, api.UatItem>();
	const review = createMemo(() => {
		const open = editing();
		const rows = state()?.review ?? [];
		const seen = new Set<string>();
		const out = rows.map((item) => {
			seen.add(item.id);
			const previous = open.has(item.id) ? rowsById.get(item.id) : undefined;
			const row = previous ?? item;
			rowsById.set(item.id, row);
			return row;
		});
		for (const id of rowsById.keys()) {
			if (!seen.has(id)) rowsById.delete(id);
		}
		return out;
	});
	const checked = createMemo(() => state()?.checked ?? []);
	const total = createMemo(() => counts().open + counts().sentBack + counts().checked);
	const percent = createMemo(() => {
		const all = total();
		return all === 0 ? 0 : Math.round((counts().checked / all) * 100);
	});
	const rejectedPercent = createMemo(() => {
		const all = total();
		return all === 0 ? 0 : (counts().sentBack / all) * 100;
	});
	const waiting = createMemo(() => counts().pendingNew + counts().pendingLegacy);
	const deliveredCount = createMemo(
		() => (state()?.sentBack ?? []).filter((item) => item.deliveredAt !== undefined).length,
	);
	const batch = createMemo(() => state()?.batches?.[0]);
	const batchItems = createMemo(() => {
		const id = batch()?.id;
		if (!id) return [];
		return (state()?.items ?? []).filter((entry) => entry.batch === id);
	});
	const batchRecords = createMemo(() =>
		batchItems().reduce((sum, entry) => sum + entry.reports.length, 0),
	);
	const batchMinutes = createMemo(() => {
		const started = batch()?.at;
		if (!started) return undefined;
		const last = batchItems()
			.map((entry) => Date.parse(entry.createdAt))
			.filter((value) => Number.isFinite(value))
			.reduce((max, value) => Math.max(max, value), Date.parse(started));
		const minutes = Math.round((last - Date.parse(started)) / 60_000);
		return Number.isFinite(minutes) ? Math.max(0, minutes) : undefined;
	});
	const projectName = createMemo(() => {
		const root = state()?.root ?? "";
		return root.split(/[\\/]/).filter(Boolean).pop() ?? root;
	});

	// ---------- round summary ----------

	const round = createMemo(() => state()?.round);
	const roundItems = createMemo(() => pickRoundItems(state()?.items ?? [], round()?.batch));
	const roundCounts = createMemo(
		() => round()?.counts ?? { features: 0, details: 0, items: 0, records: 0, verified: 0 },
	);
	const roundCountLabel = createMemo(() => {
		const { features, details } = roundCounts();
		const areas = copy().roundAreas(features);
		return details > 0 ? `${areas} · ${copy().roundDetails(details)}` : areas;
	});
	const roundColumns = createMemo(() => splitColumns<api.UatFeature>(round()?.features ?? []));
	const roundFirstToLast = createMemo(() => {
		const ids = new Set(roundItems().flatMap((item) => item.reports));
		return roundSpan((state()?.records ?? []).filter((record) => ids.has(record.id)));
	});
	const canRegenerate = createMemo(
		() => roundItems().length > 0 && busy() === undefined && finished() === undefined,
	);

	async function chooseLang(next: "en" | "cn"): Promise<void> {
		if (finished() !== undefined || next === lang()) return;
		try {
			applyState(await api.setLang(next));
			setError(undefined);
		} catch (cause) {
			setError(describeError(cause));
		}
	}

	async function regenerateRound(): Promise<void> {
		if (!canRegenerate()) return;
		setBusy("regenerate");
		setError(undefined);
		try {
			await api.regenerateRound();
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			setBusy(undefined);
		}
	}

	// ---------- changelog tab ----------

	const changelog = createMemo(() => state()?.changelog);
	/** Stable identity for one draft entry (matches the server's stale check). */
	function changelogKey(entry: api.ChangelogEntry): string {
		return JSON.stringify([entry.zh, entry.en, entry.reports]);
	}
	const changelogDraft = createMemo(() => changelog()?.draft ?? []);
	const changelogVersions = createMemo(() => changelog()?.files.main.versions ?? []);
	const changelogHasFiles = createMemo(() => {
		const files = changelog()?.files;
		return files !== undefined && (files.main.exists || files.dev.exists);
	});
	const changelogExistingCount = createMemo(() => {
		const files = changelog()?.files;
		if (!files) return 0;
		return (
			files.dev.entries.length +
			files.main.unreleased.entries.length +
			files.main.versions.reduce((sum, version) => sum + version.entries.length, 0)
		);
	});
	const changelogSelected = createMemo(() =>
		changelogDraft().filter((entry) => !excludedChangelog().has(changelogKey(entry))),
	);
	/** The select value always names a target the server can resolve right now. */
	const effectiveChangelogTarget = createMemo(() => {
		const target = changelogTarget();
		if (target === "unreleased") return "unreleased";
		return changelogVersions().some((row) => row.version === target) ? target : "unreleased";
	});
	const canGenerateChangelog = createMemo(
		() =>
			(changelog()?.candidates ?? 0) > 0 &&
			changelogBusy() === undefined &&
			busy() === undefined &&
			finished() === undefined,
	);
	const changelogEmptyMessage = createMemo(() => {
		const data = changelog();
		if (!data) return "";
		if (changelogBusy() === "generate") return copy().changelogGenerating;
		if (!data.hasDraft && data.candidates > 0) return copy().changelogGenerating;
		if (data.hasDraft) return copy().changelogEmptyDraft;
		return copy().changelogEmptyNoCandidates;
	});

	function toggleChangelogEntry(entry: api.ChangelogEntry): void {
		const key = changelogKey(entry);
		const next = new Set(excludedChangelog());
		if (next.has(key)) next.delete(key);
		else next.add(key);
		setExcludedChangelog(next);
	}

	async function generateChangelogDraft(): Promise<void> {
		if (!canGenerateChangelog()) return;
		setChangelogBusy("generate");
		setError(undefined);
		try {
			await api.generateChangelog();
		} catch (cause) {
			if (finished() === undefined) setError(describeError(cause));
		} finally {
			setChangelogBusy(undefined);
		}
	}

	async function updateChangelog(): Promise<void> {
		if (changelogBusy() !== undefined) return;
		const entries = changelogSelected();
		if (entries.length === 0) return;
		const target = effectiveChangelogTarget();
		setChangelogBusy("write");
		setError(undefined);
		try {
			const next = await api.writeChangelog(
				target === "unreleased" ? "unreleased" : "version",
				target === "unreleased" ? undefined : target,
				entries,
			);
			applyState(next);
			// Written entries leave the draft; keep exclusions only for what is left.
			const remaining = new Set(next.changelog.draft.map(changelogKey));
			setExcludedChangelog(
				new Set([...excludedChangelog()].filter((key) => remaining.has(key))),
			);
		} catch (cause) {
			if (finished() === undefined) setError(describeError(cause));
		} finally {
			setChangelogBusy(undefined);
		}
	}

	// First open of the tab drafts once when no draft exists yet and there is
	// something to draft; a failed or empty draft does not re-trigger until the
	// operator presses Regenerate.
	let changelogAutoRequested = false;
	createEffect(() => {
		const data = changelog();
		if (view() !== "changelog" || data === undefined) return;
		if (data.hasDraft || data.candidates === 0) return;
		if (changelogAutoRequested || changelogBusy() !== undefined || busy() !== undefined) return;
		changelogAutoRequested = true;
		void generateChangelogDraft();
	});

	// ---------- note editing ----------

	function effectiveNote(item: api.UatItem): string {
		if (editing().has(item.id)) return drafts()[item.id] ?? "";
		return item.rejectNote ?? "";
	}

	const undelivered = createMemo(
		() =>
			review().filter(
				(item) => item.rejectedAt !== undefined && item.deliveredAt === undefined,
			).length,
	);

	function toggleExpanded(id: string): void {
		const next = new Set(expanded());
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setExpanded(next);
	}

	/** Position plus headline keeps duplicate texts independent and collapses moved/rewritten rows. */
	function toggleRoundGroup(key: string): void {
		const next = new Set(roundOpen());
		if (next.has(key)) next.delete(key);
		else next.add(key);
		setRoundOpen(next);
	}

	function toggleEvidence(id: string): void {
		const next = new Set(evidenceExpanded());
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setEvidenceExpanded(next);
	}

	/**
	 * Apply a server snapshot and discard editors whose item is no longer
	 * rejected. Otherwise a dropped/merged item leaves an invisible draft that
	 * `flushAll` keeps posting, and both terminal actions fail with a 404.
	 */
	function applyState(next: api.UatPayload): void {
		const retained = retainedRejectedEditors(editing(), next.sentBack);
		if (retained.size !== editing().size) {
			const nextDrafts = { ...drafts() };
			for (const id of editing()) {
				if (retained.has(id)) continue;
				lastSaved.delete(id);
				delete nextDrafts[id];
			}
			setDrafts(nextDrafts);
			setEditing(retained);
		}
		setState(next);
	}

	async function persistNote(id: string, note: string): Promise<boolean> {
		try {
			const next = await api.reject(id, note);
			lastSaved.set(id, note);
			applyState(next);
			setSaveError(undefined);
			return true;
		} catch (cause) {
			if (finished() === undefined) setSaveError(describeError(cause));
			return false;
		}
	}

	function queueSave(id: string, note: string): Promise<boolean> {
		if (lastSaved.get(id) === note) return Promise.resolve(true);
		const previous = saveChains.get(id) ?? Promise.resolve(true);
		const next = previous.then(
			() => persistNote(id, note),
			() => persistNote(id, note),
		);
		saveChains.set(id, next);
		void next.finally(() => {
			if (saveChains.get(id) === next) saveChains.delete(id);
		});
		return next;
	}

	/**
	 * Write the note in the box once, now. Called by explicit actions only — the
	 * box itself never writes while the operator types.
	 */
	async function flushNote(id: string): Promise<boolean> {
		return queueSave(id, drafts()[id] ?? "");
	}

	async function flushAll(): Promise<boolean> {
		const results = await Promise.all([...editing()].map((id) => flushNote(id)));
		return results.every(Boolean);
	}

	function openEditor(item: api.UatItem): void {
		lastSaved.set(item.id, item.rejectNote ?? "");
		setDrafts({ ...drafts(), [item.id]: item.rejectNote ?? "" });
		setEditing(new Set([...editing(), item.id]));
	}

	function closeEditor(id: string): void {
		lastSaved.delete(id);
		const nextDrafts = { ...drafts() };
		delete nextDrafts[id];
		setDrafts(nextDrafts);
		setEditing(new Set([...editing()].filter((value) => value !== id)));
	}

	async function sendItem(itemId: string, note: string): Promise<void> {
		if (sending().has(itemId) || busy() !== undefined) return;
		if (note.trim() === "") return;
		setSending(new Set([...sending(), itemId]));
		setError(undefined);
		try {
			// A hide/save click already in flight must land before Send back;
			// otherwise its later `reject` would clear this delivery's mark.
			const pending = saveChains.get(itemId);
			if (pending && !(await pending)) return;
			const next = await api.send(itemId, note);
			applyState(next);
			setError(undefined);
			setSaveError(undefined);
			closeEditor(itemId);
		} catch (cause) {
			if (finished() === undefined) setError(describeError(cause));
		} finally {
			const next = new Set(sending());
			next.delete(itemId);
			setSending(next);
		}
	}

	async function sendBack(item: api.UatItem): Promise<void> {
		setBusy(item.id);
		try {
			const next = await api.reject(item.id, "");
			applyState(next);
			setError(undefined);
			lastSaved.set(item.id, "");
			setDrafts({ ...drafts(), [item.id]: "" });
			setEditing(new Set([...editing(), item.id]));
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function hideEditor(id: string): Promise<void> {
		if (!(await flushNote(id))) return;
		closeEditor(id);
	}

	async function undoRejection(item: api.UatItem): Promise<void> {
		const pending = saveChains.get(item.id);
		if (pending && !(await pending)) return;
		setBusy(item.id);
		try {
			const next = await api.unreject(item.id);
			applyState(next);
			closeEditor(item.id);
			setError(undefined);
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function setChecked(id: string, value: boolean): Promise<void> {
		if (value) {
			const pending = saveChains.get(id);
			if (pending && !(await pending)) return;
			closeEditor(id);
		}
		setBusy(id);
		try {
			const next = await api.toggle(id, value);
			applyState(next);
			setError(undefined);
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function closePage(): Promise<void> {
		if (busy() !== undefined || sending().size > 0 || finished() !== undefined) return;
		const c = copy();
		const draftsToSave = [...editing()].filter(
			(id) => (drafts()[id] ?? "").trim() !== "",
		).length;
		const message = [
			c.closeConfirmTitle,
			undelivered() > 0
				? c.closeConfirmUndelivered(undelivered())
				: c.closeConfirmNothingSent,
			draftsToSave > 0 ? c.closeConfirmDrafts(draftsToSave) : "",
		]
			.filter(Boolean)
			.join("\n\n");
		if (!window.confirm(message)) return;
		setBusy("exit");
		setError(undefined);
		try {
			if (!(await flushAll())) {
				setBusy(undefined);
				return;
			}
			await api.exitUat();
			finish("exit");
		} catch (cause) {
			if (cause instanceof api.ApiError) {
				setError(describeError(cause));
				setBusy(undefined);
			} else {
				finish("unreachable");
			}
		}
	}

	function finish(kind: Finished["kind"], reason?: string): void {
		if (finished() !== undefined) return;
		setFinished({ kind, reason });
		unsubscribe?.();
		// A tab opened by an external launcher may refuse this; the terminal
		// notice is the real fallback. An unreachable host must stay visible,
		// because the terminal is the only place that knows what happened.
		if (kind !== "unreachable") window.setTimeout(() => window.close(), 80);
	}

	async function showReport(id: string): Promise<void> {
		try {
			setReport(await api.fetchReport(id));
		} catch (cause) {
			setError(describeError(cause));
		}
	}

	function renderItem(item: api.UatItem) {
		const c = copy();
		const rejected = item.rejectedAt !== undefined;
		const delivered = item.deliveredAt !== undefined;
		const isEditing = () => editing().has(item.id);
		const draft = () => drafts()[item.id] ?? item.rejectNote ?? "";
		const noteMissing = () => rejected && effectiveNote(item).trim() === "";
		/** 本项的输入框句柄（只有它在编辑时才有） */
		let field: PdTextareaHandle | undefined;

		return (
			<li class={`item${rejected ? " rejected" : ""}`}>
				<label class="check" title={c.acceptItem}>
					<input
						type="checkbox"
						checked={false}
						disabled={busy() !== undefined || sending().has(item.id)}
						onChange={() => void setChecked(item.id, true)}
					/>
					<span class="check-box" />
				</label>
				<div class="body">
					<div class="row">
						<h2>{item.title}</h2>
						<span class="badges">
							<Show when={item.reopened}>
								<span class="badge reopened">{c.reopened}</span>
							</Show>
							<Show when={rejected}>
								<span class="badge rejected">{c.rejected}</span>
							</Show>
							<Show when={delivered}>
								<span class="badge delivered">{c.delivered}</span>
							</Show>
							<span class="badge">{c.records(item.reports.length)}</span>
							<Show when={item.area}>
								<span class="badge area">{item.area}</span>
							</Show>
							<span class="badge">{formatDay(item.createdAt, lang())}</span>
						</span>
					</div>
					<p class="summary">{item.summary}</p>

					<Show when={rejected && !isEditing()}>
						<div class={`reject-note${noteMissing() ? " missing" : ""}`}>
							<span class="reject-note-label">{c.note}</span>
							<span class="reject-note-text">
								{item.rejectNote?.trim() ? item.rejectNote : c.noteRequired}
							</span>
						</div>
					</Show>

					<div class="item-foot">
						<div class="item-foot-left">
							<button class="more" onClick={() => toggleExpanded(item.id)}>
								{expanded().has(item.id) ? c.hidePlan : c.showPlan(item.steps.length)}
							</button>
						</div>
						<div class="item-foot-right">
							<Show when={!rejected}>
								<button
									class="send-back"
									disabled={busy() !== undefined}
									onClick={() => void sendBack(item)}
								>
									<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
										<path d="m22 2-7 20-4-9-9-4Z" />
										<path d="M22 2 11 13" />
									</svg>
									{c.sendBack}
								</button>
							</Show>
							<Show when={rejected && !isEditing()}>
								<span class={`reject-when${delivered ? " delivered" : " pending"}`}>
									{delivered
										? c.deliveredWhen(formatRelative(item.rejectedAt, lang()))
										: c.draftWhen(formatRelative(item.rejectedAt, lang()))}
								</span>
								<Show when={!delivered}>
									<button
										class="send-back small"
										disabled={busy() !== undefined || sending().has(item.id)}
										onClick={() => {
											const note = item.rejectNote ?? "";
											if (note.trim() === "") openEditor(item);
											else void sendItem(item.id, note);
										}}
									>
										<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
											<path d="m22 2-7 20-4-9-9-4Z" />
											<path d="M22 2 11 13" />
										</svg>
										{sending().has(item.id) ? c.sending : c.sendBack}
									</button>
								</Show>
								<button
									class="link"
									disabled={busy() !== undefined || sending().has(item.id)}
									onClick={() => openEditor(item)}
								>
									{c.editNote}
								</button>
								<span class="foot-dot">·</span>
								<button
									class="link"
									disabled={busy() !== undefined || sending().has(item.id)}
									onClick={() => void undoRejection(item)}
								>
									{c.reopenItem}
								</button>
							</Show>
							<Show when={rejected && isEditing()}>
								<span class="editing-hint">
									{c.editingNote}
								</span>
							</Show>
						</div>
					</div>

					<Show when={expanded().has(item.id)}>
						<div class="details">
							<Show when={item.steps.length > 0}>
								<span class="kicker">{c.testPlan}</span>
								<ol class="steps">
									<For each={item.steps}>{(step) => <li>{step}</li>}</For>
								</ol>
							</Show>
							<Show when={item.edge.length > 0}>
								<span class="kicker">{c.edgeCases}</span>
								<ul class="edge">
									<For each={item.edge}>{(edge) => <li>{edge}</li>}</For>
								</ul>
							</Show>
							<Show when={item.skip}>
								<div class="skip">
									<span class="kicker">{c.notUnderTest}</span>
									<p>{item.skip}</p>
								</div>
							</Show>
							<Show when={item.spec}>
								<div class="skip">
									<span class="kicker">{c.specLabel}</span>
									<p class="mono">{item.spec}</p>
								</div>
							</Show>
							<span class="kicker">{c.evidence}</span>
							<div class="chips">
								<For
									each={
										evidenceExpanded().has(item.id)
											? item.reports
											: item.reports.slice(0, 4)
									}
								>
									{(id) => (
										<button class="chip" onClick={() => void showReport(id)}>
											{shortId(id)}
										</button>
									)}
								</For>
								<Show when={item.reports.length > 4}>
									<button
										class="chip chip-more"
										onClick={() => toggleEvidence(item.id)}
									>
										{evidenceExpanded().has(item.id)
											? c.hide
											: c.more(item.reports.length - 4)}
									</button>
								</Show>
							</div>
						</div>
					</Show>

					<Show when={rejected && isEditing()}>
						<div class="reject-editor">
							<div class="reject-editor-head">
								<span class="reject-editor-label">{c.editorLabel}</span>
								<span
									class={`reject-editor-state${noteMissing() ? " missing" : " pending"}`}
								>
									{noteMissing() ? c.noteRequired : c.notSentYet}
								</span>
							</div>
							<PdTextarea
								class="reject-input"
								maxLength={NOTE_LIMIT}
								placeholder={c.notePlaceholder}
								disabled={busy() !== undefined || sending().has(item.id)}
								value={draft}
								styles={REJECT_STYLES}
								handle={(next) => {
									field = next;
									if (!next) return;
									queueMicrotask(() => {
										resizeField(next);
										next.focus();
									});
								}}
								onInput={(value) => {
									setDrafts({ ...drafts(), [item.id]: value.slice(0, NOTE_LIMIT) });
									if (field) resizeField(field);
								}}
								onBlur={() => {
									// 组合输入刚结束时 signal 可能晚一拍：以元素当前值为准，点击落到
									// 按钮上时 `flushNote` 读到的就是元素里真正的内容。不在这里写盘。
									const latest = field?.value();
									if (latest !== undefined && latest !== draft()) {
										setDrafts({ ...drafts(), [item.id]: latest.slice(0, NOTE_LIMIT) });
									}
								}}
							/>
							<div class="reject-editor-foot">
								<span class="reject-editor-hint">{c.noteHint}</span>
								<span class="reject-editor-count">
									{draft().length} / {NOTE_LIMIT}
								</span>
								<div class="reject-editor-actions">
									<button
										class="link danger"
										disabled={busy() !== undefined || sending().has(item.id)}
										onClick={() => void undoRejection(item)}
									>
										{c.undoRejection}
									</button>
									<button
										class="ghost small"
										disabled={busy() !== undefined || sending().has(item.id)}
										onClick={() => void hideEditor(item.id)}
									>
										{c.hideNote}
									</button>
									<button
										class="send-now"
										disabled={
											noteMissing() ||
											busy() !== undefined ||
											sending().has(item.id)
										}
										onClick={() => {
											const latest = field?.value();
											const raw = latest ?? drafts()[item.id] ?? item.rejectNote ?? "";
											const note = raw.slice(0, NOTE_LIMIT);
											if (latest !== undefined && latest !== draft()) {
												setDrafts({ ...drafts(), [item.id]: latest.slice(0, NOTE_LIMIT) });
											}
											void sendItem(item.id, note);
										}}
									>
										<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
											<path d="m22 2-7 20-4-9-9-4Z" />
											<path d="M22 2 11 13" />
										</svg>
										{sending().has(item.id) ? c.sending : c.sendBack}
									</button>
								</div>
							</div>
						</div>
					</Show>
				</div>
			</li>
		);
	}

	function renderRound() {
		const c = copy();
		const data = round();
		const [left, right] = roundColumns();
		const feature = (row: FeatureRow, index: number) => {
			const meta = featureMeta(row, lang());
			const expandable = row.details.length > 0;
			const rowKey = `${index}:${row.text}`;
			const isOpen = () => expandable && roundOpen().has(rowKey);
			return (
				<li class="round-row">
					<span class="round-n">{String(index).padStart(2, "0")}</span>
					<div class="round-body">
						<Show
							when={expandable}
							fallback={
								<>
									<p class="round-text">{row.text}</p>
									<Show when={meta}>
										<p class="round-tag">{meta}</p>
									</Show>
								</>
							}
						>
							<button
								type="button"
								class="round-head"
								aria-expanded={isOpen()}
								title={
									isOpen()
										? c.hideDetails(row.details.length)
										: c.showDetails(row.details.length)
								}
								onClick={() => toggleRoundGroup(rowKey)}
							>
								<span class="round-text">{row.text}</span>
								<span class="round-meta">
									<Show when={meta}>
										<span class="round-tag">{meta}</span>
									</Show>
									<span class="round-toggle">
										<span class="round-dcount">
											{c.roundDetails(row.details.length)}
										</span>
										<svg viewBox="0 0 24 24" aria-hidden="true" class="round-chev">
											<path d="m6 9 6 6 6-6" />
										</svg>
									</span>
								</span>
							</button>
							<Show when={isOpen()}>
								<ul class="round-details">
									<For each={row.details}>{(detail) => <li>{detail}</li>}</For>
								</ul>
							</Show>
						</Show>
					</div>
				</li>
			);
		};

		return (
			<section class="round">
				<div class="round-sheet">
					<div class="round-sheet-head">
						<span class="kicker">{c.roundKicker}</span>
						<span class="round-count">{roundCountLabel()}</span>
						<span class="round-spacer" />
						<Show when={data?.at}>
							<span class="round-generated">
								{c.generatedAgo(formatRelative(data?.at, lang()))}
							</span>
						</Show>
						<button
							class="round-regen"
							title={c.regenerateTitle}
							disabled={!canRegenerate()}
							onClick={() => void regenerateRound()}
						>
							{busy() === "regenerate" ? c.regenerating : c.regenerate}
						</button>
					</div>
					<div class="round-rule" />
					<Show
						when={roundCounts().features > 0}
						fallback={<p class="round-empty">{c.roundEmpty}</p>}
					>
						<div class="round-cols">
							<ol class="round-col">
								<For each={left}>{(row, index) => feature(row, index() + 1)}</For>
							</ol>
							<ol class="round-col">
								<For each={right}>
									{(row, index) => feature(row, left.length + index() + 1)}
								</For>
							</ol>
						</div>
					</Show>
				</div>
				<div class="round-foot">
					<span>{c.roundFooter(projectName())}</span>
					<span class="mono">
						{data?.at ? formatStamp(data.at, lang()) : ""}
					</span>
				</div>
			</section>
		);
	}

	function renderChangelog() {
		const c = copy();
		const data = changelog();
		const files = data?.files;
		return (
			<>
				<section class="round changelog-existing">
					<div class="round-sheet">
						<div class="round-sheet-head">
							<span class="kicker">{c.changelogExistingKicker}</span>
							<span class="round-count">
								{c.changelogEntriesCount(changelogExistingCount())}
							</span>
							<span class="round-spacer" />
							<button
								class="round-regen"
								onClick={() => setChangelogExisting(!changelogExisting())}
							>
								{changelogExisting()
									? c.changelogExistingHide
									: c.changelogExistingShow(changelogExistingCount())}
							</button>
						</div>
						<div class="round-rule" />
						<Show when={!changelogHasFiles()}>
							<p class="round-empty">{c.changelogNoFiles}</p>
						</Show>
						<Show when={changelogHasFiles() && changelogExisting()}>
							<Show
								when={changelogExistingCount() > 0}
								fallback={<p class="round-empty">{c.changelogExistingEmpty}</p>}
							>
								<div class="changelog-files">
									<Show when={files?.dev.exists}>
										<div class="changelog-file">
											<span class="changelog-file-name mono">
												{files?.dev.path}
											</span>
											<ul class="changelog-lines">
												<For each={files?.dev.entries ?? []}>
													{(entry) => <li>{entry}</li>}
												</For>
											</ul>
										</div>
									</Show>
									<Show when={files?.main.exists}>
										<div class="changelog-file">
											<span class="changelog-file-name mono">
												{files?.main.path}
											</span>
											<Show when={files?.main.unreleased.exists}>
												<div class="changelog-section">
													<span class="changelog-section-name">
														{c.changelogUnreleased}
													</span>
													<ul class="changelog-lines">
														<For
															each={files?.main.unreleased.entries ?? []}
														>
															{(entry) => <li>{entry}</li>}
														</For>
													</ul>
												</div>
											</Show>
											<For each={files?.main.versions ?? []}>
												{(version) => (
													<div class="changelog-section">
														<span class="changelog-section-name">
															{version.version}
														</span>
														<ul class="changelog-lines">
															<For each={version.entries}>
																{(entry) => <li>{entry}</li>}
															</For>
														</ul>
													</div>
												)}
											</For>
										</div>
									</Show>
								</div>
							</Show>
						</Show>
					</div>
				</section>

				<section class="round changelog-draft">
					<div class="round-sheet">
						<div class="round-sheet-head">
							<span class="kicker">{c.changelogDraftKicker}</span>
							<span class="round-count">
								{c.changelogEntriesCount(changelogDraft().length)}{" · "}
								{c.changelogSelectedCount(changelogSelected().length)}
							</span>
							<span class="round-spacer" />
							<Show when={data?.generatedAt}>
								<span class="round-generated">
									{c.changelogGeneratedAgo(
										formatRelative(data?.generatedAt, lang()),
									)}
								</span>
							</Show>
							<button
								class="round-regen"
								title={c.changelogGenerateTitle}
								disabled={!canGenerateChangelog()}
								onClick={() => void generateChangelogDraft()}
							>
								{changelogBusy() === "generate"
									? c.changelogGenerating
									: c.changelogRegenerate}
							</button>
						</div>
						<div class="round-rule" />
						<Show
							when={changelogDraft().length > 0}
							fallback={<p class="round-empty">{changelogEmptyMessage()}</p>}
						>
							<ul class="changelog-list">
								<For each={changelogDraft()}>
									{(entry) => {
										const key = changelogKey(entry);
										const isExcluded = () => excludedChangelog().has(key);
										return (
											<li class={`changelog-row${isExcluded() ? " excluded" : ""}`}>
												<button
													type="button"
													class="changelog-toggle"
													role="checkbox"
													aria-checked={!isExcluded()}
													title={
														isExcluded()
															? c.changelogInclude
															: c.changelogExclude
													}
													onClick={() => toggleChangelogEntry(entry)}
												>
													<span class="changelog-box">
														<Show when={!isExcluded()}>
															<svg
																viewBox="0 0 24 24"
																aria-hidden="true"
															>
																<path d="M5 12.5 10 17.5 19 7.5" />
															</svg>
														</Show>
													</span>
												</button>
												<div class="changelog-body">
													<p class="changelog-zh">{entry.zh}</p>
													<p class="changelog-en">{entry.en}</p>
												</div>
											</li>
										);
									}}
								</For>
							</ul>
						</Show>
						<div class="changelog-actions">
							<label class="changelog-target">
								<span>{c.changelogTargetLabel}</span>
								<select
									value={effectiveChangelogTarget()}
									disabled={changelogBusy() !== undefined || !changelogHasFiles()}
									onChange={(event) => setChangelogTarget(event.currentTarget.value)}
								>
									<option value="unreleased">{c.changelogTargetUnreleased}</option>
									<For each={changelogVersions()}>
										{(version) => (
											<option value={version.version}>{version.heading}</option>
										)}
									</For>
								</select>
							</label>
							<button
								class="changelog-update"
								disabled={
									changelogSelected().length === 0 ||
									!changelogHasFiles() ||
									changelogBusy() !== undefined ||
									finished() !== undefined
								}
								onClick={() => void updateChangelog()}
							>
								{changelogBusy() === "write"
									? c.changelogUpdating
									: c.changelogUpdate}
							</button>
						</div>
					</div>
					<div class="round-foot">
						<span>{c.changelogFooter(projectName())}</span>
						<span class="mono">
							{data?.generatedAt ? formatStamp(data.generatedAt, lang()) : ""}
						</span>
					</div>
				</section>
			</>
		);
	}

	const page = (
		<div class="page">
			<div class="glow glow-a" />
			<div class="glow glow-b" />
			<div class="glow glow-c" />

			<div class="shell">
				<header class="head">
					<div class="brand">
						<div class="mark">
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M5 12.5 10 17.5 19 7.5" />
							</svg>
						</div>
						<span class="brand-label">{copy().brand}</span>
					</div>
					<div class="head-row">
						<div>
							<h1>
								{view() === "round"
									? copy().titleRound
									: view() === "changelog"
										? copy().titleChangelog
										: copy().titleChecklist}
							</h1>
							<Show
								when={view() === "round"}
								fallback={
									<Show
										when={view() === "changelog"}
										fallback={
											<p class="meta">
												<span class="mono">{projectName()}</span>
												<span class="dot" />
												<span>{copy().openCount(counts().open)}</span>
												<Show when={counts().sentBack > 0}>
													<>
														<span class="dot" />
														<span class="meta-danger">
															{copy().rejectedCount(counts().sentBack)}
														</span>
													</>
												</Show>
												<span class="dot" />
												<span class="meta-strong">
													{copy().acceptedCount(counts().checked)}
												</span>
												<span class="dot" />
												<span>{copy().waitingCount(waiting())}</span>
											</p>
										}
									>
										<p class="meta">
											<span class="mono">{projectName()}</span>
											<span class="dot" />
											<span>
												{copy().changelogEntriesCount(
													changelogDraft().length,
												)}
											</span>
											<span class="dot" />
											<span class="meta-strong">
												{copy().changelogSelectedCount(
													changelogSelected().length,
												)}
											</span>
										</p>
									</Show>
								}
							>
								<p class="meta">
									<span class="mono">{projectName()}</span>
									<Show when={roundFirstToLast()}>
										<>
											<span class="dot" />
											<span>{roundFirstToLast()}</span>
										</>
									</Show>
									<span class="dot" />
									<span>{copy().changeRecords(roundCounts().records)}</span>
									<span class="dot" />
									<span>{copy().itemsCount(roundCounts().items)}</span>
									<span class="dot" />
									<span class="meta-strong">
										{copy().verifiedCount(roundCounts().verified)}
									</span>
									<Show when={round()?.batch}>
										<>
											<span class="dot" />
											<span class="mono">{round()?.batch}</span>
										</>
									</Show>
								</p>
							</Show>
						</div>
						<div class="head-actions">
							<button class="ghost" onClick={() => void load()}>
								<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
									<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" />
								</svg>
								{copy().refresh}
							</button>
							<div class="langs" role="group" aria-label={copy().languageLabel}>
								<button
									class={`lang${lang() === "cn" ? " on" : ""}`}
									aria-pressed={lang() === "cn"}
									onClick={() => void chooseLang("cn")}
								>
									中文
								</button>
								<button
									class={`lang${lang() === "en" ? " on" : ""}`}
									aria-pressed={lang() === "en"}
									onClick={() => void chooseLang("en")}
								>
									EN
								</button>
							</div>
							<span class="action-divider" />
							<button
								class="ghost close-exit"
								disabled={busy() !== undefined || sending().size > 0}
								onClick={() => void closePage()}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true" class="icon danger">
									<path d="M6 6l12 12M18 6 6 18" />
								</svg>
								{copy().closeExit}
							</button>
							<div class="viewtabs" role="tablist">
								<button
									role="tab"
									class={`viewtab${view() === "checklist" ? " on" : ""}`}
									aria-selected={view() === "checklist"}
									onClick={() => setView("checklist")}
								>
									{copy().tabChecklist}
								</button>
								<button
									role="tab"
									class={`viewtab${view() === "round" ? " on" : ""}`}
									aria-selected={view() === "round"}
									onClick={() => setView("round")}
								>
									{copy().tabRound}
								</button>
								<button
									role="tab"
									class={`viewtab${view() === "changelog" ? " on" : ""}`}
									aria-selected={view() === "changelog"}
									onClick={() => setView("changelog")}
								>
									{copy().tabChangelog}
								</button>
							</div>
						</div>
					</div>
				</header>

				<Show when={error()}>
					<p class="banner error">{error()}</p>
				</Show>

				<Show when={saveError()}>
					<p class="banner error">{copy().noteNotSaved(saveError() ?? "")}</p>
				</Show>

				<Show when={state()?.skipped}>
					{(count) => <p class="banner error">{copy().malformed(count())}</p>}
				</Show>

				<Show when={view() === "checklist"}>
					<section class="progress" aria-label={copy().progressLabel}>
						<div class="score">
							<span class="score-num">{counts().checked}</span>
							<span class="score-label">{copy().forOfVerified(total())}</span>
						</div>
						<div class="track-wrap">
							<div class="track">
								<div class="track-fill" style={`width:${percent()}%`} />
								<div class="track-sent" style={`width:${rejectedPercent()}%`} />
							</div>
							<div class="legend">
								<span class="legend-item">
									<i class="legend-dot" />
									{copy().stillOpen(counts().open)}
								</span>
								<span class="legend-item legend-danger">
									<i class="legend-dot danger" />
									{copy().rejectedCount(counts().sentBack)}
								</span>
								<span class="legend-item legend-ok">
									<i class="legend-dot leaf" />
									{copy().acceptedCount(counts().checked)}
								</span>
								<span class="legend-item">
									<i class="legend-dot amber" />
									{copy().notClustered(waiting())}
								</span>
							</div>
						</div>
						<div class="live">
							<span class="live-label">SSE</span>
							<span class={live() ? "live-state" : "live-state down"}>
								<i class={live() ? "legend-dot leaf" : "legend-dot amber"} />
								{live() ? copy().live : copy().offline}
							</span>
						</div>
					</section>

					<Show when={waiting() > 0}>
						<div class="banner pending">
							<Show when={counts().pendingNew > 0}>
								<p>
									<strong>{counts().pendingNew}</strong>{" "}
									{copy().pendingNewRest(counts().pendingNew)}
									<code>/ask-uat</code>
									{copy().pendingNewAfter}
								</p>
							</Show>
							<Show when={counts().pendingLegacy > 0}>
								<p>
									<strong>{counts().pendingLegacy}</strong>{" "}
									{copy().pendingLegacyRest(counts().pendingLegacy)}
									<code>/ask-uat legacy</code>
									{copy().pendingLegacyAfter}
								</p>
							</Show>
						</div>
					</Show>

					<div class="layout">
						<main class="board">
							<div class="list-head">
								<span class="kicker">{copy().needsVerification}</span>
								<span class="list-count">{copy().listCount(review().length)}</span>
							</div>

							<Show when={state() && review().length === 0}>
								<p class="empty">{copy().nothingToVerify}</p>
							</Show>

							<ul class="items">
								<For each={review()}>{(item) => renderItem(item)}</For>
							</ul>

							<Show when={counts().checked > 0}>
								<button
									class="accepted"
									onClick={() => setShowAccepted(!showAccepted())}
								>
									<span class="accepted-left">
										<svg viewBox="0 0 24 24" aria-hidden="true" class="icon ok">
											<circle cx="12" cy="12" r="9" />
											<path d="M8 12.5 11 15.5 16.5 9" />
										</svg>
										<strong>{copy().acceptedCount(counts().checked)}</strong>
										<span class="muted">{copy().expandToUndo}</span>
									</span>
									<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
										<path d={showAccepted() ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
									</svg>
								</button>

								<Show when={showAccepted()}>
									<ul class="items accepted-list">
										<For each={checked()}>
											{(item) => (
												<li class="item done">
													<label class="check" title={copy().undoAccept}>
														<input
															type="checkbox"
															checked={true}
															disabled={busy() !== undefined}
															onChange={() => void setChecked(item.id, false)}
														/>
														<span class="check-box checked">
															<svg viewBox="0 0 24 24" aria-hidden="true">
																<path d="M5 12.5 10 17.5 19 7.5" />
															</svg>
														</span>
													</label>
													<div class="body">
														<h2>{item.title}</h2>
														<p class="summary">{item.summary}</p>
														<p class="stamp">
															{copy().acceptedAt(
																formatStamp(
																	item.checkedAt ?? item.createdAt,
																	lang(),
																),
															)}
														</p>
													</div>
												</li>
											)}
										</For>
									</ul>
								</Show>
							</Show>
						</main>

						<aside class="rail">
							<Show when={batch()}>
								{(current) => (
									<section class="card">
										<span class="kicker">{copy().thisBatch}</span>
										<span class="mono batch-id">{current().id}</span>
										<div class="rule" />
										<div class="kv">
											<span>{copy().itemsLabel}</span>
											<strong>{batchItems().length}</strong>
										</div>
										<div class="kv">
											<span>{copy().recordsLinked}</span>
											<strong>{batchRecords()}</strong>
										</div>
										<div class="kv">
											<span>{copy().clusteredIn}</span>
											<strong>
												{batchMinutes() === undefined
													? "—"
													: copy().minutes(batchMinutes() ?? 0)}
											</strong>
										</div>
										<p class="note">{copy().batchNote}</p>
									</section>
								)}
							</Show>

							<section class="card">
								<span class="kicker">{copy().howItWorks}</span>
								<ul class="bullets">
									<For each={copy().howItWorksSteps}>{(step) => <li>{step}</li>}</For>
								</ul>
							</section>

							<section class="card wash">
								<span class="kicker">{copy().queue}</span>
								<Show when={waiting() === 0}>
									<p class="note">{copy().nothingWaiting}</p>
								</Show>
								<Show when={waiting() > 0}>
									<p class="note">
										{copy().queueNote(counts().pendingNew, counts().pendingLegacy)}
									</p>
								</Show>
								<div class="commands">
									<code>/ask-uat</code>
									<Show when={counts().pendingLegacy > 0}>
										<code>/ask-uat legacy</code>
									</Show>
								</div>
							</section>

							<Show when={counts().checked > 0}>
								<section class="card">
									<span class="kicker">{copy().recentlyAccepted}</span>
									<ul class="recents">
										<For each={checked().slice(0, 3)}>
											{(item) => (
												<li>
													<svg viewBox="0 0 24 24" aria-hidden="true" class="icon ok">
														<circle cx="12" cy="12" r="9" />
														<path d="M8 12.5 11 15.5 16.5 9" />
													</svg>
													<span>{item.title}</span>
												</li>
											)}
										</For>
									</ul>
								</section>
							</Show>

							<Show when={counts().retired > 0}>
								<section class="card">
									<button
										class="card-toggle"
										onClick={() => setShowRetired(!showRetired())}
									>
										<span class="kicker">{copy().retiredLabel(counts().retired)}</span>
										<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
											<path d={showRetired() ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
										</svg>
									</button>
									<p class="note">
										{copy().retiredNoteBefore}
										<code>none:</code>
										{copy().retiredNoteAfter}
									</p>
									<Show when={showRetired()}>
										<ul class="retired">
											<For each={(state()?.retired ?? []).slice(0, 40)}>
												{(entry) => (
													<li>
														<span class="mono">{shortId(entry.id)}</span>
														<span class="retired-reason">
															{entry.reason === "none" ? "none:" : copy().retiredDropped}
														</span>
														<span>{entry.title}</span>
													</li>
												)}
											</For>
										</ul>
									</Show>
								</section>
							</Show>

							<p class="root mono">{state()?.root}</p>
						</aside>
					</div>
				</Show>

				<Show when={view() === "round"}>{renderRound()}</Show>
				<Show when={view() === "changelog"}>{renderChangelog()}</Show>
			</div>

			<Show when={view() === "checklist"}>
				<footer class="action-bar">
					<div class="action-bar-inner">
						<div class="action-bar-left">
							<div class="action-pills">
								<span class="pill pill-good">
									{copy().acceptedCount(counts().checked)}
								</span>
								<span class="pill pill-bad">
									{copy().rejectedCount(counts().sentBack)}
								</span>
								<span class="pill pill-neutral">{copy().openCount(counts().open)}</span>
							</div>
							<p class="action-hint">{copy().footerHint}</p>
						</div>
						<div class="action-bar-right">
							<div class={`agent-status${state()?.agentBusy ? " busy" : ""}`}>
								<div class="agent-status-row">
									<i class="agent-dot" />
									<strong>
										{state()?.agentBusy
											? copy().agentWorking
											: copy().agentIdle}
									</strong>
								</div>
								<span class="agent-sub">
									{copy().agentSummary(counts().sentBack, deliveredCount())}
								</span>
							</div>
						</div>
					</div>
				</footer>
			</Show>

			<Show when={report()}>
				{(current) => (
					<div class="drawer">
						<div class="drawer-inner">
							<div class="drawer-head">
								<span class="drawer-title mono">
									<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
										<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
										<path d="M14 3v5h5" />
									</svg>
									{current().id}.md
								</span>
								<button class="link" onClick={() => setReport(undefined)}>
									{copy().close}
								</button>
							</div>
							<pre>{current().text}</pre>
							<p class="drawer-note">{copy().readOnlyEvidence}</p>
						</div>
					</div>
				)}
			</Show>

			<Show when={finished()}>
				{(done) => {
					const closed = closedCopy(done(), copy());
					return (
						<div class="closed-overlay">
							<div class="closed-card">
								<div class={`closed-mark${done().kind === "unreachable" ? " warn" : ""}`}>
									<Show
										when={done().kind === "unreachable"}
										fallback={
											<svg viewBox="0 0 24 24" aria-hidden="true">
												<path d="M5 12.5 10 17.5 19 7.5" />
											</svg>
										}
									>
										<svg viewBox="0 0 24 24" aria-hidden="true">
											<path d="M12 8v5M12 16.5v.5" />
											<circle cx="12" cy="12" r="9" />
										</svg>
									</Show>
								</div>
								<h2>{closed.title}</h2>
								<p>{closed.hint}</p>
								<p class="closed-hint">{copy().youCanClose}</p>
							</div>
						</div>
					);
				}}
			</Show>
		</div>
	);

	return page;
}

function closedCopy(done: Finished, c: Copy): { title: string; hint: string } {
	switch (done.kind) {
		case "exit":
			return { title: c.closedTitle, hint: c.closedNothingSent };
		case "unreachable":
			return { title: c.closedUnreachableTitle, hint: c.closedUnreachableHint };
		case "closed": {
			const reasons: Record<string, string> = {
				off: c.closedReasonOff,
				idle: c.closedReasonIdle,
				session: c.closedReasonSession,
				shutdown: c.closedReasonShutdown,
			};
			return {
				title: c.closedTitle,
				hint: reasons[done.reason ?? ""] ?? c.closedReasonFallback,
			};
		}
	}
}

/** Grow a note field up to a readable height, then let it scroll. */
function resizeField(field: PdTextareaHandle): void {
	const element = field.element();
	if (!element) return;
	// 先回到 auto，引擎才会用真实内容高回答；否则内滚状态只会回报被压住的高度。
	element.style.height = "auto";
	field.refreshLayout();
	const { content } = field.measure();
	const height = Math.min(Math.max(content, 72), 180);
	element.style.height = `${height}px`;
	field.refreshLayout();
}

/** `2026-11-28_1042_sales-list-mode` → `11-28_1042`, keep the drawer readable. */
function shortId(id: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})_(\d{4})/.exec(id);
	if (match) return `${match[2]}-${match[3]}_${match[4]}`;
	return id.length > 22 ? `${id.slice(0, 20)}…` : id;
}
