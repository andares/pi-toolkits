/**
 * UAT feature — the `uat_features` tool (round summary writes).
 *
 * The acceptance page has a second tab: `Shipped this round`, a short list of
 * module headlines the operator screenshots for people who did not watch the
 * work. Each row is a short headline (about 10 Chinese characters, at most 12)
 * naming a module and what it roughly gained, fixed or changed; the concrete
 * highlights sit in `details`. That list is judgement, not derivation: it needs
 * the model to merge related items and phrase outcomes, so the model writes it
 * — but only through this tool, only while a UAT turn may write.
 *
 * One call carries the whole list. That makes a rewrite atomic: if the turn dies
 * halfway, the page keeps the previous list instead of showing half of a new
 * one. The event stream keeps every call; `deriveState` shows the latest.
 */
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	MAX_FEATURE_CHARS,
	MAX_FEATURE_DETAIL_CHARS,
	MAX_FEATURE_DETAILS,
	MAX_FEATURE_HEADLINE_HAN_CHARS,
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
				description:
					"Short module headline: the module plus what it roughly gained, fixed or changed this round (about 10 Han characters, never more than 12; a few words otherwise; no specifics).",
			}),
			area: Type.Optional(
				Type.String({ description: "Short area label used under the headline, e.g. permission." }),
			),
			details: Type.Optional(
				Type.Array(
					Type.String({
						description:
							"One highlight inside the row: a concrete change a reader would care about.",
					}),
					{
						maxItems: MAX_FEATURE_DETAILS,
						description:
							"A few concrete highlights under the headline; omit when the module's change needs no detail.",
					},
				),
			),
			items: Type.Optional(
				Type.Array(
					Type.String({
						description: "Acceptance item id this headline summarizes; drives the record count.",
					}),
				),
			),
		}),
		{
			minItems: 1,
			maxItems: MAX_FEATURES_PER_ROUND,
			description: "The whole list, in display order: left column first, one row per module or area.",
		},
	),
});

const DESCRIPTION = `Write the \`Shipped this round\` list on the acceptance page.

One row is one module or area the round touched — the way an engineering lead reports upward.
\`text\` is a short module headline, not a sentence and not a list of change records: name the
module plus the coarse thing it gained, fixed or changed this round (about 10 Han characters,
never more than 12; a few words otherwise). Put the concrete highlights inside a row in
\`details\`; skip work nobody outside the repo would notice. The list length follows the change
set: never pad it, and never merge unrelated modules to hit a number.

One call carries the complete list. A second call replaces the first.`;

const GUIDELINES = [
	"Group by module or area. A row is that module's headline for this round, not a change record, a commit or a test.",
	"`text`: a short module headline — the module and what it roughly gained, fixed or changed. About 10 Han characters (never more than 12), or a few words otherwise; never a full sentence.",
	"`details`: the few concrete highlights inside the row worth a line. Skip renames, dependency bumps and internal refactors, and do not enumerate every change record.",
	"A module with one small change can be a row with no details; a new system gets its own row.",
	"Pass the acceptance item ids a headline summarizes in `items` — the page counts their records under the row.",
	"Call it once with the complete list; a second call replaces the first instead of adding to it.",
];

/** Count Han (CJK unified ideograph) code points; ASCII/labels do not count. */
function countHanCharacters(value: string): number {
	let count = 0;
	for (const char of value) {
		if (/\p{Script=Han}/u.test(char)) count++;
	}
	return count;
}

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
					`uat_features: ${rows.length} rows is more than the ${MAX_FEATURES_PER_ROUND}-row payload limit — that is a guard against a runaway list, not a target; group by module and merge only rows that describe the same area.`,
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
				const hanChars = countHanCharacters(text);
				if (hanChars > MAX_FEATURE_HEADLINE_HAN_CHARS) {
					return errorResult(
						`uat_features: row ${index + 1} headline has ${hanChars} Han characters; keep it to about 10 and never more than ${MAX_FEATURE_HEADLINE_HAN_CHARS} — move the specifics into details.`,
					);
				}
				const area = row.area?.trim() || undefined;
				if ((row.details?.length ?? 0) > MAX_FEATURE_DETAILS) {
					return errorResult(
						`uat_features: row ${index + 1} has ${row.details?.length} details; the limit is ${MAX_FEATURE_DETAILS}. Keep the highlights and drop the inventory.`,
					);
				}
				const details: string[] = [];
				for (const [detailIndex, raw] of (row.details ?? []).entries()) {
					const detail = raw.trim();
					if (detail === "") {
						return errorResult(
							`uat_features: row ${index + 1} detail ${detailIndex + 1} is empty.`,
						);
					}
					if (detail.length > MAX_FEATURE_DETAIL_CHARS) {
						return errorResult(
							`uat_features: row ${index + 1} detail ${detailIndex + 1} is ${detail.length} characters; the limit is ${MAX_FEATURE_DETAIL_CHARS}. Tighten it.`,
						);
					}
					details.push(detail);
				}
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
					details: details.length === 0 ? undefined : details,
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
