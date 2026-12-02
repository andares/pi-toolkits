import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as api from "./api";

/**
 * The acceptance page.
 *
 * One job: show what was shipped but not yet verified, and let the operator
 * tick it off. Everything else is deliberately absent — no editing, no submit,
 * no ordering, no comments. Clustering quality is the agent's problem and is
 * fixed by asking in chat, not by a form.
 *
 * The queue has two lanes and the page says so out loud: new records (with a
 * behaviour sentence) are the normal work, records without one are listed
 * separately and only enter a run through `/ask-uat legacy`. Retired records
 * are gone from the queue but still counted, so a shrinking number never looks
 * like lost work.
 */
export function App() {
	const [state, setState] = createSignal<api.UatPayload>();
	const [error, setError] = createSignal<string>();
	const [live, setLive] = createSignal(true);
	const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [evidenceExpanded, setEvidenceExpanded] = createSignal<ReadonlySet<string>>(new Set());
	const [report, setReport] = createSignal<{ id: string; text: string }>();
	const [busy, setBusy] = createSignal<string>();
	const [showAccepted, setShowAccepted] = createSignal(false);
	const [showRetired, setShowRetired] = createSignal(false);

	async function load(): Promise<void> {
		try {
			setState(await api.fetchState());
			setError(undefined);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}

	onMount(() => {
		void load();
		const stop = api.subscribe(
			() => void load(),
			(message) => setError(message),
			(connected) => setLive(connected),
		);
		onCleanup(stop);
	});

	const open = createMemo(() => state()?.open ?? []);
	const checked = createMemo(() => state()?.checked ?? []);
	const counts = createMemo(
		() =>
			state()?.counts ?? {
				items: 0,
				open: 0,
				checked: 0,
				pending: 0,
				pendingNew: 0,
				pendingLegacy: 0,
				retired: 0,
				totalRecords: 0,
			},
	);
	const total = createMemo(() => counts().open + counts().checked);
	const percent = createMemo(() => {
		const all = total();
		return all === 0 ? 0 : Math.round((counts().checked / all) * 100);
	});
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
	const waiting = createMemo(() => counts().pendingNew + counts().pendingLegacy);
	const projectName = createMemo(() => {
		const root = state()?.root ?? "";
		return root.split(/[\\/]/).filter(Boolean).pop() ?? root;
	});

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

	async function setChecked(id: string, value: boolean): Promise<void> {
		setBusy(id);
		try {
			const next = await api.toggle(id, value);
			setState(next);
			setError(undefined);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(undefined);
		}
	}

	async function showReport(id: string): Promise<void> {
		try {
			setReport(await api.fetchReport(id));
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}

	return (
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
								<span class="dot" />
								<span class="meta-strong">{counts().checked} accepted</span>
								<span class="dot" />
								<span>{waiting()} waiting</span>
							</p>
						</div>
						<button class="ghost" onClick={() => void load()}>
							<svg viewBox="0 0 24 24" aria-hidden="true" class="icon">
								<path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" />
							</svg>
							refresh
						</button>
					</div>
				</header>

				<Show when={error()}>
					<p class="banner error">{error()}</p>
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
						</div>
						<div class="legend">
							<span class="legend-item">
								<i class="legend-dot" />
								{counts().open} still open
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
								{counts().open} item{counts().open === 1 ? "" : "s"}
							</span>
						</div>

						<Show when={state() && open().length === 0}>
							<p class="empty">
								Nothing to verify. Run <code>/ask-uat</code> after the next round of
								changes lands.
							</p>
						</Show>

						<ul class="items">
							<For each={open()}>
								{(item) => (
									<li class="item">
										<label class="check">
											<input
												type="checkbox"
												checked={false}
												disabled={busy() === item.id}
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
													<span class="badge">
														{item.reports.length} record
														{item.reports.length === 1 ? "" : "s"}
													</span>
													<Show when={item.area}>
														<span class="badge area">{item.area}</span>
													</Show>
													<span class="badge">{dateOf(item.createdAt)}</span>
												</span>
											</div>
											<p class="summary">{item.summary}</p>
											<button class="more" onClick={() => toggleExpanded(item.id)}>
												{expanded().has(item.id) ? "hide test plan" : "show test plan"}
												{expanded().has(item.id) ? "" : ` · ${item.steps.length} steps`}
											</button>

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
															<button
																class="chip chip-more"
																onClick={() => toggleEvidence(item.id)}
															>
																{evidenceExpanded().has(item.id)
																	? "less"
																	: `+${item.reports.length - 6}`}
															</button>
														</Show>
													</div>
												</div>
											</Show>
										</div>
									</li>
								)}
							</For>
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
												<label class="check">
													<input
														type="checkbox"
														checked={true}
														disabled={busy() === item.id}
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
								<li>A tick writes the ledger immediately — there is no submit step.</li>
								<li>Closing the page keeps every decision.</li>
								<li>A ticked item can be unticked; the ledger just gets another event.</li>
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
							<p class="drawer-note">Read-only evidence — ticking happens on the item above.</p>
						</div>
					</div>
				)}
			</Show>
		</div>
	);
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
