/**
 * favorites feature — ModelSelectorComponent patches.
 *
 * pi's extension API has no hook to render inside the built-in model
 * selector, so we patch the component prototype at runtime. Three hooks:
 *
 *  1. handleInput  — intercept the favorites keys (see constants.ts for why
 *                    they are ctrl+a / ctrl+j) BEFORE the original
 *                    forwards them to the search box. Scoped to the
 *                    selector: outside it, ctrl+j keeps pi's default editor
 *                    binding untouched.
 *  2. updateList   — inject a hint row at the top of the selector and render
 *                    favorited model ids in bold bright yellow.
 *  3. filterModels — when "only favorites" is on, temporarily swap
 *                    activeModels for the favorites subset so the original
 *                    fuzzy-filter/selection logic runs on it (zero
 *                    duplication); every path (search typing, scope toggle,
 *                    catalog refresh) converges here.
 *
 * Version guard: if the prototype no longer has the expected methods (pi
 * upgraded internals), patches are skipped with a warning — the extension
 * keeps loading and ctrl+p falls back to stock behavior. The prototype
 * shape touched here (handleInput/updateList/filterModels and the instance
 * fields below) is unchanged across the mandatory window
 * pi 1.8.0 → 1.11.0 (and exercised by the 1.2.0 → 1.7.0 backward probes).
 * updateList gained two layout changes — the disambiguating model name after
 * the id (1.5.0) and the model's `label` note before the provider badge
 * (1.9.0) — mirrored here; see distinctModelName and the labelText line.
 * filterModels gained a second `preferredModel` argument in 1.5.1 (keep the
 * selection when a background catalog refresh lands, #9109). The override
 * forwards it as-is: hosts before 1.5.1 ignore the extra argument, hosts from
 * 1.5.1 keep the highlighted row instead of jumping back to the top.
 * 1.9.0 also passes a third `getPenalty` argument to the list's fuzzy filter
 * (model `rank` demotes secondary entries); that lives inside the stock
 * filterModels we delegate to, so the override needs no change.
 * 1.6.0 changed the *call site* only: the stock handleInput re-filters just
 * when the query text actually changed (cursor keys no longer move the
 * selection). Our override is on filterModels, which that path still calls,
 * and the favorites keys are intercepted before the original handleInput runs.
 */
import {
	ModelSelectorComponent,
	rawKeyHint,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import { matchesKey, Spacer, Text } from "@earendil-works/pi-tui";
import {
	FAVORITES_ONLY_KEY,
	FAVORITE_TOGGLE_KEY,
	styleFavorite,
} from "./constants.js";
import { getFavoritesStore } from "./store.js";

/** Minimal structural views of the built-in internals we touch. */
interface ModelRef {
	provider: string;
	id: string;
	name?: string;
	/** pi 1.9.0+: short note shown next to the model ("preset", "hf cache"). */
	label?: string;
}
interface ModelItem {
	provider: string;
	id: string;
	model: ModelRef;
}
interface SearchInputLike {
	getValue(): string;
}
interface ListContainerLike {
	clear(): void;
	addChild(child: unknown): void;
}

/** The patched prototype surface (public structural view, no private clash). */
interface SelectorPatchTarget {
	handleInput(keyData: string): void;
	updateList(): void;
	/** pi 1.5.1+: `preferredModel` is forwarded to the built-in implementation. */
	filterModels(query: string, preferredModel?: ModelRef): void;
	/** pi 1.0–1.5: default-model badge source. */
	isDefaultModel(model: ModelRef): boolean;
	listContainer: ListContainerLike;
	searchInput: SearchInputLike;
	filteredModels: ModelItem[];
	activeModels: ModelItem[];
	selectedIndex: number;
	currentModel: ModelRef | undefined;
	errorMessage?: string;
	refreshStatusMessage?: string;
	refreshStatusSuccess?: boolean;
	tui: { requestRender(): void };
	children: unknown[];
	// favorites state injected onto instances
	__favoritesOnly?: boolean;
	__favoritesHint?: Text;
	ensureFavoritesHint(): void;
	handleFavoriteToggle(): void;
	toggleFavoritesOnly(): void;
}

let themeProvider: () => Theme | undefined = () => undefined;

/** The slice of the selector the "only favorites" swap reads and writes. */
export interface FilterModelsScope {
	activeModels: Array<{ model: ModelRef }>;
	__favoritesOnly?: boolean;
}

/**
 * Core of the `filterModels` override, kept callable so the favorites-only
 * swap and the `preferredModel` forwarding can be tested without depending
 * on which host is installed.
 *
 * `preferredModel` is pi 1.5.1's second argument (#9109: keep the highlighted
 * row when a background catalog refresh lands). It is forwarded unconditionally
 * because every host before 1.5.1 declares one parameter and ignores the extra
 * argument; dropping it here would silently restore the jump-to-top behavior
 * on 1.5.1+.
 */
export function runFilterModels(
	target: FilterModelsScope,
	original: (query: string, preferredModel?: ModelRef) => void,
	query: string,
	preferredModel?: ModelRef,
): void {
	if (!target.__favoritesOnly) {
		original.call(target, query, preferredModel);
		return;
	}
	const saved = target.activeModels;
	target.activeModels = saved.filter((item) =>
		getFavoritesStore().has(item.model),
	);
	try {
		original.call(target, query, preferredModel);
	} finally {
		target.activeModels = saved;
	}
}

/** Called by registerFavorites once the live theme proxy is available. */
export function setSelectorThemeProvider(
	provider: () => Theme | undefined,
): void {
	themeProvider = provider;
}

function sameModel(a: ModelRef, b: ModelRef): boolean {
	return a.provider === b.provider && a.id === b.id;
}

/** Lowercase a label and split it into word tokens (pi's splitModelLabel). */
function splitModelLabel(value: string): string[] {
	return value
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);
}

/**
 * Replica of pi 1.5.0's internal `getDistinctModelName`
 * (`dist/modes/interactive/model-search.js`). It is not reachable from the
 * package's `.` entry, so the rule is copied instead of imported: show the
 * model name only when it has words the id does not already convey, which
 * keeps renamed overrides visible without repeating `claude-sonnet-4` after
 * `claude-sonnet-4-20250514`. Mirrored for every host in the window — the
 * model `name` field exists across it, and one rendering rule is better than
 * a version branch.
 */
function distinctModelName(id: string, name?: string): string | undefined {
	const trimmed = name?.trim();
	if (!trimmed) return undefined;
	const idWords = splitModelLabel(id);
	const idTokens = new Set(idWords);
	const compactId = idWords.join("");
	// Single-character words must match a whole id token: "4" is not covered
	// by "mistral-small-2603".
	const isCovered = (word: string): boolean =>
		idTokens.has(word) || (word.length > 1 && compactId.includes(word));
	return splitModelLabel(trimmed).every(isCovered) ? undefined : trimmed;
}

/** pi 1.9.0's model `label` note ("preset", "hf cache") before the provider badge. */
function labelNote(theme: Theme, label?: string): string {
	return label ? theme.fg("muted", ` · ${label}`) : "";
}

function buildHintText(state: SelectorPatchTarget): string {
	const theme = themeProvider();
	if (!theme) return "";
	const keys = `${rawKeyHint(FAVORITE_TOGGLE_KEY, "favorite")} · ${rawKeyHint(FAVORITES_ONLY_KEY, "only-favorites")}`;
	const mode = state.__favoritesOnly
		? theme.fg("success", " [ON]")
		: theme.fg("muted", " [OFF]");
	const count = getFavoritesStore().count();
	const countText = theme.fg(
		"dim",
		count > 0 ? ` · ${count} favorited` : " · none favorited",
	);
	return theme.fg("muted", "Favorites: ") + keys + mode + countText;
}

let patched = false;

/** Apply the three selector patches. Idempotent; returns false if skipped. */
export function applyModelSelectorPatches(): boolean {
	if (patched) return true;
	// SAFETY: ModelSelectorComponent's members are TS-private (compile-time
	// only); the structural view matches pi 1.0–1.5.1's prototype shape (same
	// methods across that span; 1.5.1 only added filterModels' optional second
	// parameter) and every touched method is existence-checked below before any
	// patching happens.
	const proto =
		ModelSelectorComponent.prototype as unknown as SelectorPatchTarget;
	if (
		typeof proto.handleInput !== "function" ||
		typeof proto.updateList !== "function" ||
		typeof proto.filterModels !== "function"
	) {
		// pi-lens-ignore: no-console-except-error,console-statement, — deliberate degradation log
		console.warn(
			"[pi-toolkits/favorites] ModelSelectorComponent API changed; model selector patches skipped.",
		);
		return false;
	}
	patched = true;

	const originalHandleInput = proto.handleInput;
	const originalUpdateList = proto.updateList;
	const originalFilterModels = proto.filterModels;

	// ── 1. Key interception (favorites keys) ────────────────────────────
	proto.handleInput = function (
		this: SelectorPatchTarget,
		keyData: string,
	): void {
		if (matchesKey(keyData, FAVORITE_TOGGLE_KEY)) {
			this.handleFavoriteToggle();
			return;
		}
		if (matchesKey(keyData, FAVORITES_ONLY_KEY)) {
			this.toggleFavoritesOnly();
			return;
		}
		originalHandleInput.call(this, keyData);
	};

	// ── 2. List rendering: hint row + bold bright yellow favorites ────────
	// Replicates the built-in updateList layout (fixed-width cursor and ✓
	// current-marker columns, the 1.5.0 disambiguating model name, the 1.9.0
	// model label, provider badge, `· default` badge, scroll indicator,
	// empty/error states, refresh
	// status, Model Name footer) with one change: favorited model ids render
	// in the favorite style.
	proto.updateList = function (this: SelectorPatchTarget): void {
		const theme = themeProvider();
		if (!theme) {
			// Degraded path (theme not captured yet / non-TUI): stock rendering.
			originalUpdateList.call(this);
			return;
		}
		this.ensureFavoritesHint();
		const list = this.listContainer;
		list.clear();
		const maxVisible = 10;
		const startIndex = Math.max(
			0,
			Math.min(
				this.selectedIndex - Math.floor(maxVisible / 2),
				this.filteredModels.length - maxVisible,
			),
		);
		const endIndex = Math.min(
			startIndex + maxVisible,
			this.filteredModels.length,
		);
		for (let i = startIndex; i < endIndex; i++) {
			const item = this.filteredModels[i];
			if (!item) continue;
			const isSelected = i === this.selectedIndex;
			const isCurrent =
				this.currentModel !== undefined &&
				sameModel(item.model, this.currentModel);
			const isDefault = this.isDefaultModel(item.model);
			const isFavorite = getFavoritesStore().has(item.model);
			const defaultBadge = isDefault
				? theme.fg("muted", " · default")
				: "";
			const cursor = isSelected ? theme.fg("accent", "→ ") : "  ";
			const currentMarker = isCurrent ? theme.fg("accent", "✓ ") : "  ";
			const baseText = isSelected ? theme.fg("accent", item.id) : item.id;
			const modelText = isFavorite ? styleFavorite(item.id) : baseText;
			const name = distinctModelName(item.id, item.model.name);
			const nameText = name ? theme.fg("muted", ` (${name})`) : "";
			// pi 1.9.0 shows the model's own short label between the name and the
			// provider badge. Hosts before 1.9.0 leave `label` unset, so the same
			// layout serves the whole window.
			const labelText = labelNote(theme, item.model.label);
			const providerBadge = theme.fg("muted", `[${item.provider}]`);
			const line = `${cursor}${currentMarker}${modelText}${nameText}${labelText} ${providerBadge}${defaultBadge}`;
			list.addChild(new Text(line, 0, 0));
		}
		if (startIndex > 0 || endIndex < this.filteredModels.length) {
			const scrollInfo = theme.fg(
				"muted",
				`  (${this.selectedIndex + 1}/${this.filteredModels.length})`,
			);
			list.addChild(new Text(scrollInfo, 0, 0));
		}
		if (this.errorMessage) {
			for (const line of this.errorMessage.split("\n")) {
				list.addChild(new Text(theme.fg("error", line), 0, 0));
			}
		} else if (this.filteredModels.length === 0) {
			list.addChild(new Text(theme.fg("muted", "  No matching models"), 0, 0));
		} else {
			const selected = this.filteredModels[this.selectedIndex];
			list.addChild(new Spacer(1));
			list.addChild(
				new Text(
					theme.fg("muted", `  Model Name: ${selected.model.name}`),
					0,
					0,
				),
			);
		}
		if (this.refreshStatusMessage) {
			list.addChild(new Spacer(1));
			list.addChild(
				new Text(
					theme.fg(
						this.refreshStatusSuccess ? "success" : "muted",
						`  ${this.refreshStatusMessage}`,
					),
					0,
					0,
				),
			);
		}
	};

	// ── 3. "Only favorites" filter ────────────────────────────────────────
	// Swap activeModels for the favorites subset around the original call so
	// the built-in fuzzy-filter + selection-index logic runs on the subset.
	proto.filterModels = function (
		this: SelectorPatchTarget,
		query: string,
		preferredModel?: ModelRef,
	): void {
		runFilterModels(this, originalFilterModels, query, preferredModel);
	};

	// ── helpers injected onto the prototype ───────────────────────────────
	proto.ensureFavoritesHint = function (this: SelectorPatchTarget): void {
		if (this.__favoritesHint) return;
		const theme = themeProvider();
		if (!theme) return;
		const hint = new Text(buildHintText(this), 0, 0);
		// children: [0]=top border, [1]=spacer, then provider/scope hint rows…
		this.children.splice(2, 0, hint);
		this.__favoritesHint = hint;
	};

	proto.handleFavoriteToggle = function (this: SelectorPatchTarget): void {
		const selected = this.filteredModels[this.selectedIndex];
		if (!selected) return;
		const nowFavorite = getFavoritesStore().toggle(selected.model);
		if (this.__favoritesHint) {
			this.__favoritesHint.setText(buildHintText(this));
		}
		if (this.__favoritesOnly && !nowFavorite) {
			// Un-favorited while the favorites-only filter is on: drop it from
			// the list immediately.
			this.filterModels(this.searchInput.getValue());
		} else {
			this.updateList();
		}
		this.tui.requestRender();
	};

	proto.toggleFavoritesOnly = function (this: SelectorPatchTarget): void {
		this.__favoritesOnly = !this.__favoritesOnly;
		if (this.__favoritesHint) {
			this.__favoritesHint.setText(buildHintText(this));
		}
		this.filterModels(this.searchInput.getValue());
		this.tui.requestRender();
	};

	return true;
}
