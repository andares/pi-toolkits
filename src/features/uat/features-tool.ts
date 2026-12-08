/**
 * UAT feature — the `uat_features` tool (round summary writes).
 *
 * The acceptance page has a second tab: `Shipped this round`, a short list of
 * one-sentence features the operator screenshots for people who did not watch
 * the work. That list is judgement, not derivation: it needs the model to merge
 * related items and phrase outcomes, so the model writes it — but only through
 * this tool, only while a UAT turn may write.
 *
 * One call carries the whole list. That makes a rewrite atomic: if the turn dies
 * halfway, the page keeps the previous list instead of showing half of a new
 * one. The event stream keeps every call; `deriveState` shows the latest.
 */
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	MAX_FEATURE_CHARS,
	MAX_FEATURES_PER_ROUND,
	UAT_FEATURES_TOOL,
} from "./constants.js";
import {
	appendEvent,
	deriveState,
	ledgerPath,
	newEventId,
	type FeaturePayload,
} from "./ledger.js";
import { listRecords } from "./records.js";
import { readEvents } from "./ledger.js";
import { resolveProjectRoot } from "./state.js";

const PARAMS = Type.Object({
	features: Type.Array(
		Type.Object({
			text: Type.String({
				description: "One user-facing sentence that stands on its own (no file or function names).",
			}),
			area: Type.Optional(
				Type.String({ description: "Short area label used under the sentence, e.g. permission." }),
			),
			items: Type.Optional(
				Type.Array(
					Type.String({
						description: "Acceptance item id this sentence summarizes; drives the record count.",
					}),
				),
			),
		}),
		{
			minItems: 1,
			maxItems: MAX_FEATURES_PER_ROUND,
			description: "The whole list, in display order: left column first, one sentence per feature.",
		},
	),
});

const DESCRIPTION = `Write the \`Shipped this round\` list on the acceptance page.

One row is one user-facing feature in a sentence — what the operator can now do, see, or
stop worrying about. The operator screenshots this list, so merge aggressively: a normal
round is 6-14 rows, never one row per change record. Every call replaces the whole list;
the page updates immediately and keeps the latest call.`;

const GUIDELINES = [
	"One sentence per feature, written for someone who did not watch the work: no file names, no function names.",
	"Merge rows that describe the same screen or the same command; a longer list is not a better summary.",
	"Pass the acceptance item ids a sentence summarizes in `items` — the page counts their records under the sentence.",
	"Call it once with the complete list; a second call replaces the first instead of adding to it.",
];

function errorResult(text: string) {
	return { content: [{ type: "text" as const, text }], details: {}, isError: true };
}

export interface UatFeaturesToolOptions {
	/** Whether a UAT turn may write the summary (phase open, or `/ask-uat summary`). */
	isActive: () => boolean;
	/** Batch id of the clustering run in flight, if any. */
	currentBatch: () => string | undefined;
	now?: () => Date;
	root?: (cwd: string) => string;
}

export function registerUatFeaturesTool(pi: ExtensionAPI, options: UatFeaturesToolOptions): void {
	const now = options.now ?? (() => new Date());
	const rootOf = options.root ?? resolveProjectRoot;

	pi.registerTool<typeof PARAMS, { features?: number }>({
		name: UAT_FEATURES_TOOL,
		label: "Round summary",
		description: DESCRIPTION,
		promptSnippet: "Write the round's feature list shown on the acceptance page (ask-uat only)",
		promptGuidelines: GUIDELINES,
		parameters: PARAMS,
		defaultActive: false,
		async execute(
			_toolCallId,
			params,
			_signal,
			_onUpdate,
			ctx: ExtensionContext,
		) {
			if (!options.isActive()) {
				return errorResult("uat_features: no UAT run is open — use /ask-uat first.");
			}
			const rows = params.features ?? [];
			if (rows.length === 0) {
				return errorResult("uat_features: the list needs at least one feature.");
			}
			if (rows.length > MAX_FEATURES_PER_ROUND) {
				return errorResult(
					`uat_features: ${rows.length} rows is more than the ${MAX_FEATURES_PER_ROUND}-row limit — merge related features.`,
				);
			}

			const root = rootOf(ctx.cwd || process.cwd());
			const state = deriveState(listRecords(root), readEvents(ledgerPath(root)).events);
			const live = new Set(state.items.map((item) => item.id));
			const dropped = new Set<string>();
			const features: FeaturePayload[] = [];

			for (const [index, row] of rows.entries()) {
				const text = row.text.trim();
				if (text === "") {
					return errorResult(`uat_features: row ${index + 1} has an empty sentence.`);
				}
				if (text.length > MAX_FEATURE_CHARS) {
					return errorResult(
						`uat_features: row ${index + 1} is ${text.length} characters; the limit is ${MAX_FEATURE_CHARS}. Split or tighten it.`,
					);
				}
				const area = row.area?.trim() || undefined;
				const items = [...new Set((row.items ?? []).map((id) => id.trim()).filter(Boolean))].filter(
					(id) => {
						if (live.has(id)) return true;
						// A merged or dropped item is not a mistake worth failing the
						// whole list over; say which ids were ignored instead.
						dropped.add(id);
						return false;
					},
				);
				features.push({
					text,
					area,
					items: items.length === 0 ? undefined : items,
				});
			}

			const at = now();
			// Regenerate runs outside a clustering turn; the list still belongs to
			// the round it describes, so fall back to the latest batch event.
			const batch = options.currentBatch() ?? state.batches[0]?.id;
			appendEvent(ledgerPath(root), {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "features",
				batch,
				features,
			});

			const lines = [
				`Recorded ${features.length} feature${features.length === 1 ? "" : "s"}${
					batch === undefined ? "" : ` for ${batch}`
				}. The page shows the list now.`,
			];
			if (dropped.size > 0) {
				lines.push(
					`Dropped unknown item id${dropped.size === 1 ? "" : "s"}: ${[...dropped].join(", ")}.`,
				);
			}
			return {
				content: [{ type: "text" as const, text: lines.join("\n") }],
				details: { features: features.length },
			};
		},
	});
}
