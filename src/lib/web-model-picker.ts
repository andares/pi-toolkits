/**
 * Shared model catalogue, favorites and submit-time selection for the browser
 * review pages (`/ask-talk` and `/ask-spec`).
 *
 * The page shows a model picker in its footer. Picking a row only changes the
 * page's selection; the session model is switched (through `pi.setModel`) when
 * the operator submits, so closing the page never changes the session model.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getFavoritesStore } from "../features/favorites/store.js";
import { modelKey, type AvailableModel } from "./model-config.js";

export interface ModelOption {
	provider: string;
	id: string;
	/** `provider/id` — the stable identity shared with the favorites store. */
	key: string;
}

export interface ModelPickerPayload {
	/** Current page selection; starts as the session model at page start. */
	selected: ModelOption | null;
	/** Favorites that still exist in the current catalogue, in store order. */
	favorites: ModelOption[];
	/** Non-favorite models, sorted by provider then id. */
	models: ModelOption[];
}

export interface ModelSwitchResult {
	status: "none" | "same" | "switched" | "failed";
	reason?: string;
}

export function optionOf(model: { provider: string; id: string }): ModelOption {
	return { provider: model.provider, id: model.id, key: `${model.provider}/${model.id}` };
}

/** Parse a `provider/id` key. The id itself may contain slashes. */
export function optionForKey(key: string | undefined | null): ModelOption | null {
	if (typeof key !== "string") return null;
	const slash = key.indexOf("/");
	if (slash <= 0 || slash === key.length - 1) return null;
	const provider = key.slice(0, slash);
	const id = key.slice(slash + 1);
	return { provider, id, key };
}

/**
 * Models the page may offer: the session's scoped models when scoping is
 * configured (same set `/model` starts on), otherwise every available model.
 * `scopedModels` is read defensively — older hosts may not expose it yet.
 */
export function catalogueModels(ctx: Pick<ExtensionContext, "modelRegistry"> & object): AvailableModel[] {
	// SAFETY: `scopedModels` exists on newer hosts but may be absent on the oldest
	// supported pi; the optional cast keeps the lookup runtime-safe there.
	const scoped = (ctx as unknown as { scopedModels?: ReadonlyArray<{ model?: AvailableModel }> })
		.scopedModels;
	const source =
		Array.isArray(scoped) && scoped.length > 0
			? scoped.map((entry) => entry?.model).filter((model): model is AvailableModel => model !== undefined)
			: ctx.modelRegistry.getAvailable();
	const seen = new Set<string>();
	const result: AvailableModel[] = [];
	for (const model of source) {
		const key = modelKey(model);
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(model);
	}
	return result;
}

/**
 * Build the picker payload for a freshly opened review page.
 *
 * Favorites are resolved against the catalogue; stale favorites disappear from
 * both `favorites` and `models` (the latter never contains a favorite at all).
 */
export function buildModelPicker(ctx: ExtensionContext): ModelPickerPayload {
	const catalogue = catalogueModels(ctx);
	const byKey = new Map(catalogue.map((model) => [modelKey(model), model]));
	const favorites: ModelOption[] = [];
	for (const key of getFavoritesStore().list()) {
		const model = byKey.get(key);
		if (model) favorites.push(optionOf(model));
	}
	const favoriteKeys = new Set(favorites.map((option) => option.key));
	const models = catalogue
		.filter((model) => !favoriteKeys.has(modelKey(model)))
		.map(optionOf)
		.sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
	const selected = ctx.model ? optionOf(ctx.model) : null;
	return { selected, favorites, models };
}

/**
 * Apply the page's selected model to the session at submit time.
 *
 * The caller sends its message even on `failed`; the failure is a warning, not
 * a dropped submission. `same` means the selected model is already active and
 * no `setModel` call is needed.
 */
export async function applyModelSelection(
	pi: Pick<ExtensionAPI, "setModel">,
	ctx: Pick<ExtensionContext, "model" | "modelRegistry">,
	key: string | undefined,
): Promise<ModelSwitchResult> {
	if (!key) return { status: "none" };
	const parsed = optionForKey(key);
	if (!parsed) return { status: "failed", reason: `invalid model key "${key}"` };
	const model = ctx.modelRegistry.find(parsed.provider, parsed.id);
	if (!model) return { status: "failed", reason: `model ${key} is no longer available` };
	const current = ctx.model;
	if (current && current.provider === parsed.provider && current.id === parsed.id) {
		return { status: "same" };
	}
	try {
		const switched = await pi.setModel(model);
		return switched ? { status: "switched" } : { status: "failed", reason: `no auth configured for ${key}` };
	} catch (error) {
		return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
	}
}
