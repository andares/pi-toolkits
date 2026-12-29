import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { FavoritesStore, setSharedFavoritesStore } from "../features/favorites/store.js";
import type { AvailableModel } from "./model-config.js";
import {
	applyModelSelection,
	buildModelPicker,
	catalogueModels,
	optionForKey,
} from "./web-model-picker.js";

let dir: string;
let seq = 0;
let store: FavoritesStore;

beforeEach(() => {
	if (!dir) dir = mkdtempSync(join(tmpdir(), "pi-web-model-picker-"));
	seq += 1;
	store = new FavoritesStore(join(dir, `favorites-${seq}.json`));
	setSharedFavoritesStore(store);
});

afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

const MODELS = [
	{ provider: "anthropic", id: "claude-sonnet-4" },
	{ provider: "anthropic", id: "claude-haiku-4" },
	{ provider: "openrouter", id: "openai/gpt-5" },
	{ provider: "zai", id: "glm-5" },
] as unknown as AvailableModel[];

function fakeCtx(overrides: {
	available?: AvailableModel[];
	scopedModels?: Array<{ model: AvailableModel }>;
	current?: AvailableModel;
} = {}): ExtensionContext {
	const available = overrides.available ?? MODELS;
	const ctx: Record<string, unknown> = {
		model: overrides.current ?? MODELS[0],
		modelRegistry: {
			getAvailable: () => available,
			find: (provider: string, id: string) =>
				available.find((model) => model.provider === provider && model.id === id),
		},
	};
	if (overrides.scopedModels !== undefined) ctx.scopedModels = overrides.scopedModels;
	return ctx as unknown as ExtensionContext;
}

describe("optionForKey", () => {
	it("splits on the first slash so model ids with slashes stay intact", () => {
		expect(optionForKey("openrouter/openai/gpt-5")).toEqual({
			provider: "openrouter",
			id: "openai/gpt-5",
			key: "openrouter/openai/gpt-5",
		});
		expect(optionForKey("missing")).toBeNull();
		expect(optionForKey("")).toBeNull();
		expect(optionForKey(null)).toBeNull();
	});
});

describe("catalogueModels", () => {
	it("uses all available models when no scoped list is configured", () => {
		expect(catalogueModels(fakeCtx())).toEqual(MODELS);
	});

	it("follows scoped models when configured and deduplicates by key", () => {
		const scoped = [
			{ model: MODELS[1]! },
			{ model: MODELS[1]! },
			{ model: MODELS[2]! },
		];
		expect(catalogueModels(fakeCtx({ scopedModels: scoped }))).toEqual([MODELS[1], MODELS[2]]);
	});

	it("falls back to available models on hosts without scopedModels", () => {
		const ctx = fakeCtx();
		expect(catalogueModels(ctx)).toEqual(MODELS);
	});
});

describe("buildModelPicker", () => {
	it("excludes favorites from the all-models list and filters stale favorites", () => {
		store.toggle(MODELS[2]!);
		store.toggle(MODELS[0]!);
		store.toggle({ provider: "gone", id: "old-model" });
		const payload = buildModelPicker(fakeCtx({ current: MODELS[1]! }));
		expect(payload.selected).toEqual({
			provider: "anthropic",
			id: "claude-haiku-4",
			key: "anthropic/claude-haiku-4",
		});
		// Favorites stay in store order (provider/id lexicographic), stale dropped.
		expect(payload.favorites.map((option) => option.key)).toEqual([
			"anthropic/claude-sonnet-4",
			"openrouter/openai/gpt-5",
		]);
		// Every favorite is removed from models; rest sorted by provider then id.
		expect(payload.models.map((option) => option.key)).toEqual([
			"anthropic/claude-haiku-4",
			"zai/glm-5",
		]);
	});

	it("takes selected from the active session model even when it is a favorite", () => {
		store.toggle(MODELS[0]!);
		const payload = buildModelPicker(fakeCtx({ current: MODELS[0]! }));
		expect(payload.selected?.key).toBe("anthropic/claude-sonnet-4");
		expect(payload.favorites.map((option) => option.key)).toEqual(["anthropic/claude-sonnet-4"]);
		expect(payload.models.map((option) => option.key)).not.toContain("anthropic/claude-sonnet-4");
	});

	it("uses scoped models when configured", () => {
		store.toggle(MODELS[2]!);
		const scoped = [{ model: MODELS[1]! }, { model: MODELS[2]! }];
		const payload = buildModelPicker(fakeCtx({ scopedModels: scoped }));
		expect(payload.favorites.map((option) => option.key)).toEqual(["openrouter/openai/gpt-5"]);
		expect(payload.models.map((option) => option.key)).toEqual(["anthropic/claude-haiku-4"]);
	});

	it("reports no selection when the session has no active model", () => {
		const ctx = fakeCtx();
		ctx.model = undefined;
		expect(buildModelPicker(ctx).selected).toBeNull();
	});
});

describe("applyModelSelection", () => {
	it("returns none without a key and fails on malformed or missing models", async () => {
		const setModel = vi.fn(async () => true);
		const pi = { setModel };
		const ctx = fakeCtx();
		expect(await applyModelSelection(pi, ctx, undefined)).toEqual({ status: "none" });
		expect((await applyModelSelection(pi, ctx, "bad")).status).toBe("failed");
		expect((await applyModelSelection(pi, ctx, "gone/model")).status).toBe("failed");
		expect(setModel).not.toHaveBeenCalled();
	});

	it("skips setModel when the selected model is already active", async () => {
		const setModel = vi.fn(async () => true);
		const result = await applyModelSelection({ setModel }, fakeCtx(), "anthropic/claude-sonnet-4");
		expect(result).toEqual({ status: "same" });
		expect(setModel).not.toHaveBeenCalled();
	});

	it("switches through pi.setModel with the resolved model object", async () => {
		const setModel = vi.fn(async () => true);
		const result = await applyModelSelection(
			{ setModel },
			fakeCtx({ current: MODELS[0]! }),
			"openrouter/openai/gpt-5",
		);
		expect(result).toEqual({ status: "switched" });
		expect(setModel).toHaveBeenCalledWith(MODELS[2]);
	});

	it("turns false and thrown errors into failed results without leaking", async () => {
		const ctx = fakeCtx();
		expect(
			await applyModelSelection({ setModel: async () => false }, ctx, "zai/glm-5"),
		).toMatchObject({ status: "failed", reason: expect.stringContaining("no auth") });
		expect(
			await applyModelSelection(
				{
					setModel: async () => {
						throw new Error("boom");
					},
				},
				ctx,
				"zai/glm-5",
			),
		).toEqual({ status: "failed", reason: "boom" });
	});
});
