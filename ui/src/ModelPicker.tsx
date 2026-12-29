/**
 * The model trigger + popover shared by the ask-talk and ask-spec footers.
 *
 * Picking a row posts `/api/model` and updates the page's selection only; the
 * session model is switched by the host when the review is submitted. The
 * all-models list and favorites come from the server already split — favorites
 * are never repeated in the list above.
 */
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import * as api from "./api";
import { translate, type Lang, type MessageKey } from "./i18n";

export interface ModelPickerProps {
	picker?: api.ModelPickerPayload;
	disabled?: boolean;
	lang: Lang;
	onError?: (message: string) => void;
	/** Keeps the parent state in sync as soon as a row is accepted. */
	onSelected?: (option: api.ModelOption) => void;
	/** The submit buttons must wait for the selection POST to settle. */
	onBusyChange?: (busy: boolean) => void;
}

function SparkleIcon() {
	return (
		<svg class="model-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
			<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
			<path d="M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" />
		</svg>
	);
}

function ChevronIcon(props: { up: boolean }) {
	return (
		<svg class="model-trigger-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
			<path d={props.up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
		</svg>
	);
}

function StarIcon(props: { small?: boolean }) {
	return (
		<svg
			class={props.small ? "model-star-small" : "model-star"}
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45L2.6 9.45l6.5-.95z" />
		</svg>
	);
}

function CheckIcon() {
	return (
		<svg class="model-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
			<path d="M5 12.5l4.5 4.5L19 6.5" />
		</svg>
	);
}

export function ModelPicker(props: ModelPickerProps) {
	const t = (key: MessageKey) => translate(props.lang, key);
	const [open, setOpen] = createSignal(false);
	const [busy, setBusy] = createSignal(false);
	const [selected, setSelected] = createSignal<api.ModelOption | null>(props.picker?.selected ?? null);
	let root: HTMLDivElement | undefined;

	createEffect(() => {
		if (busy()) return;
		const next = props.picker?.selected ?? null;
		setSelected(next);
	});

	createEffect(() => {
		if (props.disabled) setOpen(false);
	});

	const groups = createMemo(() => {
		const map = new Map<string, api.ModelOption[]>();
		for (const option of props.picker?.models ?? []) {
			const list = map.get(option.provider);
			if (list) list.push(option);
			else map.set(option.provider, [option]);
		}
		return [...map.entries()].map(([provider, models]) => ({ provider, models }));
	});

	const favorites = createMemo(() => props.picker?.favorites ?? []);
	const visible = createMemo(() => {
		if (!selected()) return false;
		return (props.picker?.models.length ?? 0) > 0 || favorites().length > 0;
	});

	function updateBusy(next: boolean): void {
		if (busy() === next) return;
		setBusy(next);
		props.onBusyChange?.(next);
	}

	async function choose(option: api.ModelOption): Promise<void> {
		if (props.disabled || busy()) return;
		if (option.key === selected()?.key) {
			setOpen(false);
			return;
		}
		updateBusy(true);
		try {
			const result = await api.postModel(option.key);
			setSelected(result.selected);
			props.onSelected?.(result.selected);
			setOpen(false);
		} catch (cause) {
			props.onError?.(cause instanceof Error ? cause.message : String(cause));
		} finally {
			updateBusy(false);
		}
	}

	onMount(() => {
		const outside = (event: PointerEvent) => {
			if (!open()) return;
			if (root && event.target instanceof Node && root.contains(event.target)) return;
			setOpen(false);
		};
		const escape = (event: KeyboardEvent) => {
			if (open() && event.key === "Escape") setOpen(false);
		};
		document.addEventListener("pointerdown", outside, true);
		document.addEventListener("keydown", escape);
		onCleanup(() => {
			document.removeEventListener("pointerdown", outside, true);
			document.removeEventListener("keydown", escape);
		});
	});

	return (
		<Show when={visible()}>
			<div class="model-picker" ref={(node) => (root = node)}>
				<button
					type="button"
					class="model-trigger"
					classList={{ "is-open": open() }}
					disabled={props.disabled}
					aria-haspopup="listbox"
					aria-expanded={open()}
					aria-label={t("modelPickerLabel")}
					title={selected()?.id}
					onClick={() => {
						if (props.disabled) return;
						setOpen(!open());
					}}
				>
					<SparkleIcon />
					<span class="model-trigger-name">
						<span class="model-trigger-text">{selected()?.id}</span>
					</span>
					<ChevronIcon up={open()} />
				</button>

				<Show when={open()}>
					<div class="model-popover" role="dialog" aria-label={t("modelPickerLabel")}>
						<Show when={groups().length > 0}>
							<div class="model-list" role="listbox" aria-label={t("modelPickerLabel")}>
								<For each={groups()}>
									{(group) => (
										<>
											<div class="model-provider">{group.provider.toUpperCase()}</div>
											<For each={group.models}>
												{(option) => (
													<button
														type="button"
														class="model-row"
														classList={{ "is-selected": selected()?.key === option.key }}
														role="option"
														aria-selected={selected()?.key === option.key}
														disabled={busy()}
														onClick={() => void choose(option)}
													>
														<span class="model-row-name">{option.id}</span>
														<Show when={selected()?.key === option.key}>
															<CheckIcon />
														</Show>
													</button>
												)}
											</For>
										</>
									)}
								</For>
							</div>
						</Show>

						<Show when={favorites().length > 0}>
							<div class="model-favorites">
								<div class="model-favorites-head">
									<StarIcon small />
									<span>{t("modelFavorites")}</span>
								</div>
								<div class="model-favorites-list" role="listbox" aria-label={t("modelFavorites")}>
									<For each={favorites()}>
										{(option) => (
											<button
												type="button"
												class="model-row model-row-favorite"
												classList={{ "is-selected": selected()?.key === option.key }}
												role="option"
												aria-selected={selected()?.key === option.key}
												disabled={busy()}
												onClick={() => void choose(option)}
											>
												<StarIcon />
												<span class="model-row-name">{option.id}</span>
												<span class="model-row-provider">{option.provider}</span>
												<Show when={selected()?.key === option.key}>
													<CheckIcon />
												</Show>
											</button>
										)}
									</For>
								</div>
							</div>
						</Show>
					</div>
				</Show>
			</div>
		</Show>
	);
}
