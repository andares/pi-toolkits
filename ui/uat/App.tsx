import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as api from "./api";
import {
	retainedRejectedEditors,
	terminalForServerClose,
	type Finished,
} from "./lifecycle";

/**
 * The acceptance page.
 *
 * Two jobs, one page:
 *   - tick what passes (the old behaviour, still one event per click);
 *   - send back what fails, with the remediation note the agent needs.
 *
 * The note is saved as it is typed, so closing the page never costs a
 * decision. `Continue` is the only submit: it flushes open notes, delivers
 * every rejection, closes the page and leaves `/ask-uat`. `Close & exit` is
 * the silent way out and never sends anything.
 */
const NOTE_LIMIT = 2000;
const SAVE_DELAY_MS = 500;

export function App() {
	const [state, setState] = createSignal<api.UatPayload>();
	const [error, setError] = createSignal<string>();
	const [saveError, setSaveError] = createSignal<string>();
	const [live, setLive] = createSignal(true);
	const [finished, setFinished] = createSignal<Finished>();
	const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [evidenceExpanded, setEvidenceExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [report, setReport] = createSignal<{ id: string; text: string }>();
	const [busy, setBusy] = createSignal<string>();
	const [showAccepted, setShowAccepted] = createSignal(false);
	const [showRetired, setShowRetired] = createSignal(false);
	const [editing, setEditing] = createSignal<ReadonlySet<string>>(new Set());
	const [drafts, setDrafts] = createSignal<Record<string, string>>({});
	const [saving, setSaving] = createSignal<ReadonlySet<string>>(new Set());

	// Timers and save order are deliberately plain maps: they are side channels,
	// not render state. `saveChains` serializes writes per item so an earlier
	// autosave can never land after the note that replaced it.
	const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
	const saveChains = new Map<string, Promise<boolean>>();
	const lastSaved = new Map<string, string>();
	let unsubscribe: (() => void) | undefined;

	async function load(): Promise<void> {
		if (finished()) return;
		try {
			applyState(await api.fetchState());
			setError(undefined);
		} catch (cause) {
			if (finished()) return;
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}

	onMount(() => {
		void load();
		unsubscribe = api.subscribe(
			() => {
				if (!finished()) void load();
			},
			(message) => {
				if (!finished()) setError(message);
			},
			(connected) => setLive(connected),
			(reason) => {
				const terminal = terminalForServerClose(reason);
				finish(terminal.kind, terminal.reason);
			},
		);
		onCleanup(() => {
			unsubscribe?.();
			clearSaveTimers();
		});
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
	const review = createMemo(() => state()?.review ?? []);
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

	function effectiveNote(item: api.UatItem): string {
		if (editing().has(item.id)) return drafts()[item.id] ?? "";
		return item.rejectNote ?? "";
	}

	const missingNotes = createMemo(() =>
		review().filter(
			(item) => item.rejectedAt !== undefined && effectiveNote(item).trim() === "",
		).length,
	);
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

	function toggleEvidence(id: string): void {
		const next = new Set(evidenceExpanded());
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setEvidenceExpanded(next);
	}

	function clearSaveTimers(): void {
		for (const timer of saveTimers.values()) clearTimeout(timer);
		saveTimers.clear();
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
				cancelSave(id);
				lastSaved.delete(id);
				delete nextDrafts[id];
			}
			setDrafts(nextDrafts);
			setEditing(retained);
		}
		setState(next);
	}

	function cancelSave(id: string): void {
		const timer = saveTimers.get(id);
		if (!timer) return;
		clearTimeout(timer);
		saveTimers.delete(id);
	}

	function scheduleSave(id: string): void {
		cancelSave(id);
		saveTimers.set(
			id,
			setTimeout(() => {
				saveTimers.delete(id);
				void queueSave(id, drafts()[id] ?? "");
			}, SAVE_DELAY_MS),
		);
	}

	async function persistNote(id: string, note: string): Promise<boolean> {
		setSaving(new Set([...saving(), id]));
		try {
			const next = await api.reject(id, note);
			lastSaved.set(id, note);
			applyState(next);
			setSaveError(undefined);
			return true;
		} catch (cause) {
			if (!finished()) {
				setSaveError(cause instanceof Error ? cause.message : String(cause));
			}
			return false;
		} finally {
			setSaving(new Set([...saving()].filter((value) => value !== id)));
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

	async function flushNote(id: string): Promise<boolean> {
		cancelSave(id);
		return queueSave(id, drafts()[id] ?? "");
	}

	async function flushAll(): Promise<boolean> {
		const results = await Promise.all([...editing()].map((id) => flushNote(id)));
		return results.every(Boolean);
	}

	function openEditor(item: api.UatItem): void {
		cancelSave(item.id);
		lastSaved.set(item.id, item.rejectNote ?? "");
		setDrafts({ ...drafts(), [item.id]: item.rejectNote ?? "" });
		setEditing(new Set([...editing(), item.id]));
	}

	function closeEditor(id: string): void {
		cancelSave(id);
		lastSaved.delete(id);
		const nextDrafts = { ...drafts() };
		delete nextDrafts[id];
		setDrafts(nextDrafts);
		setEditing(new Set([...editing()].filter((value) => value !== id)));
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
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function hideEditor(id: string): Promise<void> {
		if (!(await flushNote(id))) return;
		closeEditor(id);
	}

	async function undoRejection(item: api.UatItem): Promise<void> {
		cancelSave(item.id);
		const pending = saveChains.get(item.id);
		if (pending && !(await pending)) return;
		setBusy(item.id);
		try {
			const next = await api.unreject(item.id);
			applyState(next);
			closeEditor(item.id);
			setError(undefined);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function setChecked(id: string, value: boolean): Promise<void> {
		if (value) {
			cancelSave(id);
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
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function continuePage(): Promise<void> {
		if (busy() !== undefined || missingNotes() > 0 || finished()) return;
		setBusy("continue");
		setError(undefined);
		try {
			if (!(await flushAll())) {
				setBusy(undefined);
				return;
			}
			await api.continueUat();
			finish("continue");
		} catch (cause) {
			if (cause instanceof api.ApiError) {
				setError(cause.message);
				setBusy(undefined);
			} else {
				finish("unreachable");
			}
		}
	}

	async function closePage(): Promise<void> {
		if (busy() !== undefined || finished()) return;
		const draftsToSave = [...editing()].filter(
			(id) => (drafts()[id] ?? "").trim() !== "",
		).length;
		const message = [
			"Close this page and leave /ask-uat?",
			undelivered() > 0
				? `${undelivered()} rejected note${undelivered() === 1 ? " is" : "s are"} saved but not delivered; ${
						undelivered() === 1 ? "it stays" : "they stay"
					} for the next run.`
				: "Nothing will be sent to the agent.",
			draftsToSave > 0
				? `${draftsToSave} open note${draftsToSave === 1 ? "" : "s"} will be saved before closing.`
				: "",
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
				setError(cause.message);
				setBusy(undefined);
			} else {
				finish("unreachable");
			}
		}
	}

	function finish(kind: Finished["kind"], reason?: string): void {
		if (finished()) return;
		setFinished({ kind, reason });
		clearSaveTimers();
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
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}

	function renderItem(item: api.UatItem) {
		const rejected = item.rejectedAt !== undefined;
		const isEditing = () => editing().has(item.id);
		const isSaving = () => saving().has(item.id);
		const draft = () => drafts()[item.id] ?? item.rejectNote ?? "";
		const noteMissing = () => rejected && effectiveNote(item).trim() === "";

		return (
			<li class={`item${rejected ? " rejected" : ""}`}>
				<label class="check" title="Accept this item">
					<input
						type="checkbox"
						checked={false}
						disabled={busy() !== undefined}
						onChange={() => void setChecked(item.id, true)}
					/>
					<span class="check-box" />
				</label>
				<div class="body">
					<div class="row">
						<h2>{item.title}</h2>
						<span class="badges">
							<Show when={item.reopened}>
								<span class="badge reopened">reopened</span>
							</Show>
							<Show when={rejected}>
								<span class="badge rejected">Rejected</span>
							</Show>
							<span class="badge">
								{item.reports.length} record{item.reports.length === 1 ? "" : "s"}
							</span>
							<Show when={item.area}>
								<span class="badge area">{item.area}</span>
							</Show>
							<span class="badge">{dateOf(item.createdAt)}</span>
						</span>
					</div>
					<p class="summary">{item.summary}</p>

					<Show when={rejected && !isEditing()}>
						<div class={`reject-note${noteMissing() ? " missing" : ""}`}>
							<span class="reject-note-label">Note</span>
							<span class="reject-note-text">
								{item.rejectNote?.trim() ? item.rejectNote : "note required"}
							</span>
						</div>
					</Show>

					<div class="item-foot">
						<div class="item-foot-left">
							<button class="more" onClick={() => toggleExpanded(item.id)}>
								{expanded().has(item.id) ? "hide test plan" : "show test plan"}
								{expanded().has(item.id) ? "" : ` · ${item.steps.length} steps`}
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
										<path d="M9 14 4 9l5-5" />
										<path d="M4 9h10a6 6 0 0 1 0 12h-3" />
									</svg>
									Send back
								</button>
							</Show>
							<Show when={rejected && !isEditing()}>
								<span class={`reject-when${item.deliveredAt ? "" : " pending"}`}>
									rejected {relativeOf(item.rejectedAt ?? "")} ·{" "}
									{item.deliveredAt ? "delivered" : "not delivered"}
								</span>
								<button
									class="link"
									disabled={busy() !== undefined}
									onClick={() => openEditor(item)}
								>
									Edit note
								</button>
								<span class="foot-dot">·</span>
								<button
									class="link"
									disabled={busy() !== undefined}
									onClick={() => void undoRejection(item)}
								>
									Reopen
								</button>
							</Show>
							<Show when={rejected && isEditing()}>
								<span class="editing-hint">
									{isSaving() ? "saving the note…" : "editing the note"}
								</span>
							</Show>
						</div>
					</div>

					<Show when={expanded().has(item.id)}>
						<div class="details">
							<Show when={item.steps.length > 0}>
								<span class="kicker">Test plan</span>
								<ol class="steps">
									<For each={item.steps}>{(step) => <li>{step}</li>}</For>
								</ol>
							</Show>
							<Show when={item.edge.length > 0}>
								<span class="kicker">Edge cases</span>
								<ul class="edge">
									<For each={item.edge}>{(edge) => <li>{edge}</li>}</For>
								</ul>
							</Show>
							<Show when={item.skip}>
								<div class="skip">
									<span class="kicker">Not under test</span>
									<p>{item.skip}</p>
								</div>
							</Show>
							<Show when={item.spec}>
								<div class="skip">
									<span class="kicker">Spec</span>
									<p class="mono">{item.spec}</p>
								</div>
							</Show>
							<p class="kicker">Evidence</p>
							<div class="chips">
								<For
									each={
										evidenceExpanded().has(item.id)
											? item.reports
											: item.reports.slice(0, 6)
									}
								>
									{(id) => (
										<button class="chip" onClick={() => void showReport(id)}>
											{shortId(id)}
										</button>
									)}
								</For>
								<Show when={item.reports.length > 6}>
									<button class="chip chip-more" onClick={() => toggleEvidence(item.id)}>
										{evidenceExpanded().has(item.id)
											? "less"
											: `+${item.reports.length - 6}`}
									</button>
								</Show>
							</div>
						</div>
					</Show>

					<Show when={rejected && isEditing()}>
						<div class="reject-editor">
							<div class="reject-editor-head">
								<span class="reject-editor-label">SEND BACK · WHAT MUST CHANGE</span>
								<span
									class={`reject-editor-state${
										isSaving() ? " saving" : noteMissing() ? " missing" : ""
									}`}
								>
									{isSaving() ? "saving…" : noteMissing() ? "note required" : "saved"}
								</span>
							</div>
							<textarea
								class="reject-input"
								maxlength={NOTE_LIMIT}
								rows={1}
								placeholder="What failed, and what must change?"
								disabled={busy() !== undefined}
								value={draft()}
								ref={(field) => {
									queueMicrotask(() => {
										resizeField(field);
										field.focus();
									});
								}}
								onInput={(event) => {
									const value = event.currentTarget.value.slice(0, NOTE_LIMIT);
									setDrafts({ ...drafts(), [item.id]: value });
									scheduleSave(item.id);
									resizeField(event.currentTarget);
								}}
								onBlur={() => void flushNote(item.id)}
							/>
							<div class="reject-editor-foot">
								<span class="reject-editor-hint">
									Saved as you type · delivered by Continue
								</span>
								<span class="reject-editor-count">
									{draft().length} / {NOTE_LIMIT}
								</span>
								<div class="reject-editor-actions">
									<button
										class="link danger"
										disabled={busy() !== undefined}
										onClick={() => void undoRejection(item)}
									>
										Undo rejection
									</button>
									<button
										class="ghost small dark"
										disabled={busy() !== undefined}
										onClick={() => void hideEditor(item.id)}
									>
										Hide note
									</button>
								</div>
							</div>
						</div>
					</Show>
				</div>
			</li>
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
						<span class="brand-label">Acceptance · UAT</span>
					</div>
					<div class="head-row">
						<div>
							<h1>Acceptance</h1>
							<p class="meta">
								<span class="mono">{projectName()}</span>
								<span class="dot" />
								<span>{counts().open} open</span>
								<Show when={counts().sentBack > 0}>
									<>
										<span class="dot" />
										<span class="meta-danger">{counts().sentBack} rejected</span>
									</>
								</Show>
								<span class="dot" />
								<span class="meta-strong">{counts().checked} accepted</span>
								<span class="dot" />
								<span>{waiting()} waiting</span>
							</p>
						</div>
						<div class="head-actions">
							<button class="ghost" onClick={() => void load()}>
								<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
									<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" />
								</svg>
								refresh
							</button>
							<span class="action-divider" />
							<button
								class="ghost close-exit"
								disabled={busy() !== undefined}
								onClick={() => void closePage()}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true" class="icon danger">
									<path d="M6 6l12 12M18 6 6 18" />
								</svg>
								Close &amp; exit
							</button>
						</div>
					</div>
				</header>

				<Show when={error()}>
					<p class="banner error">{error()}</p>
				</Show>

				<Show when={saveError()}>
					<p class="banner error">Note not saved: {saveError()}</p>
				</Show>

				<Show when={state()?.skipped}>
					{(count) => (
						<p class="banner error">
							{count()} malformed ledger line(s) were skipped — check .agents/uat/ledger.jsonl.
						</p>
					)}
				</Show>

				<section class="progress" aria-label="Acceptance progress">
					<div class="score">
						<span class="score-num">{counts().checked}</span>
						<span class="score-label">of {total()} verified</span>
					</div>
					<div class="track-wrap">
						<div class="track">
							<div class="track-fill" style={`width:${percent()}%`} />
							<div class="track-sent" style={`width:${rejectedPercent()}%`} />
						</div>
						<div class="legend">
							<span class="legend-item">
								<i class="legend-dot" />
								{counts().open} still open
							</span>
							<span class="legend-item legend-danger">
								<i class="legend-dot danger" />
								{counts().sentBack} rejected
							</span>
							<span class="legend-item legend-ok">
								<i class="legend-dot leaf" />
								{counts().checked} accepted
							</span>
							<span class="legend-item">
								<i class="legend-dot amber" />
								{waiting()} not clustered
							</span>
						</div>
					</div>
					<div class="live">
						<span class="live-label">SSE</span>
						<span class={live() ? "live-state" : "live-state down"}>
							<i class={live() ? "legend-dot leaf" : "legend-dot amber"} />
							{live() ? "live" : "offline"}
						</span>
					</div>
				</section>

				<Show when={waiting() > 0}>
					<div class="banner pending">
						<Show when={counts().pendingNew > 0}>
							<p>
								<strong>{counts().pendingNew}</strong> new change record
								{counts().pendingNew === 1 ? "" : "s"} waiting to be clustered — run{" "}
								<code>/ask-uat</code>.
							</p>
						</Show>
						<Show when={counts().pendingLegacy > 0}>
							<p>
								<strong>{counts().pendingLegacy}</strong> record
								{counts().pendingLegacy === 1 ? " has" : "s have"} no behaviour line;
								clustering them means reading the files — <code>/ask-uat legacy</code>{" "}
								includes them.
							</p>
						</Show>
					</div>
				</Show>

				<div class="layout">
					<main class="board">
						<div class="list-head">
							<span class="kicker">Needs verification</span>
							<span class="list-count">
								{review().length} item{review().length === 1 ? "" : "s"}
							</span>
						</div>

						<Show when={state() && review().length === 0}>
							<p class="empty">
								Nothing to verify. Run <code>/ask-uat</code> after the next round of
								changes lands.
							</p>
						</Show>

						<ul class="items">
							<For each={review()}>{(item) => renderItem(item)}</For>
						</ul>

						<Show when={counts().checked > 0}>
							<button class="accepted" onClick={() => setShowAccepted(!showAccepted())}>
								<span class="accepted-left">
									<svg viewBox="0 0 24 24" aria-hidden="true" class="icon ok">
										<circle cx="12" cy="12" r="9" />
										<path d="M8 12.5 11 15.5 16.5 9" />
									</svg>
									<strong>{counts().checked} accepted</strong>
									<span class="muted">— expand to undo a tick</span>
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
												<label class="check" title="Undo this acceptance">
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
														accepted {stampOf(item.checkedAt ?? item.createdAt)}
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
									<span class="kicker">This batch</span>
									<span class="mono batch-id">{current().id}</span>
									<div class="rule" />
									<div class="kv">
										<span>Items</span>
										<strong>{batchItems().length}</strong>
									</div>
									<div class="kv">
										<span>Records linked</span>
										<strong>{batchRecords()}</strong>
									</div>
									<div class="kv">
										<span>Clustered in</span>
										<strong>{batchMinutes() === undefined ? "—" : `${batchMinutes()} min`}</strong>
									</div>
									<p class="note">
										Items stream in while the agent clusters; this page never needs a
										reload.
									</p>
								</section>
							)}
						</Show>

						<section class="card">
							<span class="kicker">How this works</span>
							<ul class="bullets">
								<li>A tick writes the ledger immediately — there is still no submit step.</li>
								<li>Send back marks the item rejected; the note saves as you type.</li>
								<li>Continue delivers every rejected note, then leaves /ask-uat.</li>
								<li>Close &amp; exit leaves without sending; saved notes stay for the next run.</li>
							</ul>
						</section>

						<section class="card wash">
							<span class="kicker">Queue</span>
							<Show when={waiting() === 0}>
								<p class="note">Nothing waiting — the queue is caught up.</p>
							</Show>
							<Show when={waiting() > 0}>
								<p class="note">
									{counts().pendingNew} new · {counts().pendingLegacy} unlabeled. The next
									run clusters up to 12 items from 40 records.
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
								<span class="kicker">Recently accepted</span>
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
								<button class="card-toggle" onClick={() => setShowRetired(!showRetired())}>
									<span class="kicker">Retired · {counts().retired}</span>
									<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
										<path d={showRetired() ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
									</svg>
								</button>
								<p class="note">
									{"No user-visible behaviour ("}
									<code>none:</code>
									{") or retired by the agent. They stay on disk and never come back as pending."}
								</p>
								<Show when={showRetired()}>
									<ul class="retired">
										<For each={(state()?.retired ?? []).slice(0, 40)}>
											{(entry) => (
												<li>
													<span class="mono">{shortId(entry.id)}</span>
													<span class="retired-reason">
														{entry.reason === "none" ? "none:" : "dropped"}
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
			</div>

			<footer class="action-bar">
				<div class="action-bar-inner">
					<div class="action-bar-left">
						<div class="action-pills">
							<span class="pill pill-good">{counts().checked} accepted</span>
							<span class="pill pill-bad">{counts().sentBack} rejected</span>
							<span class="pill pill-neutral">{counts().open} open</span>
						</div>
						<p class="action-hint">
							{missingNotes() > 0
								? `${missingNotes()} rejected note${missingNotes() === 1 ? "" : "s"} still ${
									missingNotes() === 1 ? "needs" : "need"
								} text.`
								: "Rejected notes are saved as you type; Continue delivers them."}
						</p>
					</div>
					<div class="action-bar-right">
						<p class="action-note">
							{counts().sentBack > 0
								? `Continue closes this page, leaves /ask-uat, and sends ${counts().sentBack} note${
										counts().sentBack === 1 ? "" : "s"
									}.`
								: "Continue closes this page and leaves /ask-uat."}
						</p>
						<button
							class="primary continue"
							disabled={missingNotes() > 0 || busy() !== undefined}
							onClick={() => void continuePage()}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
								<path d="M5 12h14M13 6l6 6-6 6" />
							</svg>
							{counts().sentBack > 0 ? "Send feedback & continue" : "Continue"}
						</button>
					</div>
				</div>
			</footer>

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
									close
								</button>
							</div>
							<pre>{current().text}</pre>
							<p class="drawer-note">
								Read-only evidence — decisions happen on the item above.
							</p>
						</div>
					</div>
				)}
			</Show>

			<Show when={finished()}>
				{(done) => {
					const copy = closedCopy(done());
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
								<h2>{copy.title}</h2>
								<p>{copy.hint}</p>
								<p class="closed-hint">You can close this tab.</p>
							</div>
						</div>
					);
				}}
			</Show>
		</div>
	);

	return page;
}

function closedCopy(done: Finished): { title: string; hint: string } {
	switch (done.kind) {
		case "continue":
			return {
				title: "Feedback sent",
				hint: "The agent is continuing. Acceptance mode has ended.",
			};
		case "exit":
			return {
				title: "Acceptance closed",
				hint: "Nothing was sent to the agent. Saved rejected notes stay in the ledger for the next run.",
			};
		case "unreachable":
			return {
				title: "Page closed",
				hint: "The extension could not be reached. Check the terminal before assuming acceptance is still open; nothing is claimed here.",
			};
		case "closed": {
			const reasons: Record<string, string> = {
				off: "The page was closed from the terminal.",
				idle: "The page closed after inactivity.",
				session: "The session changed; acceptance mode has ended.",
				shutdown: "The session ended; acceptance mode has ended.",
			};
			return {
				title: "Acceptance closed",
				hint: reasons[done.reason ?? ""] ?? "The page server was closed.",
			};
		}
	}
}

/** Grow a note field up to a readable height, then let it scroll. */
function resizeField(field: HTMLTextAreaElement): void {
	field.style.height = "auto";
	const height = Math.min(Math.max(field.scrollHeight, 72), 180);
	field.style.height = `${height}px`;
	field.style.overflowY = field.scrollHeight > 180 ? "auto" : "hidden";
}

/** `2 min ago` for the rejection stamp; the page re-renders on every state load. */
function relativeOf(value: string): string {
	const elapsed = Date.now() - Date.parse(value);
	if (!Number.isFinite(elapsed) || elapsed < 0) return "just now";
	const minutes = Math.floor(elapsed / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	return `${Math.floor(hours / 24)} d ago`;
}

function dateOf(value: string): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString(undefined, { month: "2-digit", day: "2-digit" });
}

function stampOf(value: string): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return date.toLocaleString();
}

/** `2026-11-28_1042_sales-list-mode` → `11-28_1042`, keep the drawer readable. */
function shortId(id: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})_(\d{4})/.exec(id);
	if (match) return `${match[2]}-${match[3]}_${match[4]}`;
	return id.length > 22 ? `${id.slice(0, 20)}…` : id;
}
