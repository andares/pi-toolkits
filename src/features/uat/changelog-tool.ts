/**
 * UAT Changelog tab — the `uat_changelog` tool (draft writes).
 *
 * The Changelog tab shows a draft of notes for the next release, written from
 * the change records that are already clustered into acceptance items. Each
 * entry is two lines: a Chinese top-level line and an indented English line
 * (fixed bilingual on purpose — the changelog is read outside the repo, so it
 * does not follow the page language switch).
 *
 * One call carries the whole draft, so a rewrite is atomic: a turn dying
 * halfway leaves the previous draft in place. `deriveState` keeps only the
 * latest event and hides entries whose records were already written.
 */
import { Type } from "typebox";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	MAX_CHANGELOG_ENTRIES,
	MAX_CHANGELOG_LINE_CHARS,
	UAT_CHANGELOG_TOOL,
} from "./constants.js";
import {
	appendEvent,
	ledgerPath,
	newEventId,
	type ChangelogEntryPayload,
} from "./ledger.js";
import { listRecords } from "./records.js";
import { resolveProjectRoot } from "./state.js";

const PARAMS = Type.Object({
	entries: Type.Array(
		Type.Object({
			zh: Type.String({
				description: "Top-level note line: what changed, one sentence, Simplified Chinese.",
			}),
			en: Type.String({
				description: "The same note in English (rendered as an indented sub-line).",
			}),
			reports: Type.Array(
				Type.String({
					description: "Change-record id this entry covers, e.g. 2026-12-31_1200_slug.",
				}),
			),
		}),
		{
			maxItems: MAX_CHANGELOG_ENTRIES,
			description:
				"The whole draft, in display order. An empty list records that nothing is worth a changelog line this time.",
		},
	),
});

const DESCRIPTION = `Write the draft notes for the next release, shown on the acceptance page's \`Changelog\` tab.

Each entry is one user-visible change from the given change records: two lines, a Chinese top-level line and the same sentence in English. A line states what changed, not where or how. One entry may cover several records; merge entries about the same behaviour, skip internal work nobody outside the repo would notice. The list length follows the change set.

One call carries the complete draft. A second call replaces the first.`;

const GUIDELINES = [
	"One entry is one user-visible change; merge records about the same behaviour and skip internal refactors, renames and dependency bumps.",
	"`zh` is a single top-level line in Simplified Chinese, no module prefix, no dash separator: say what changed.",
	"`en` is the same sentence in English; it becomes an indented sub-line under the Chinese line.",
	"Neither line may contain a newline or exceed the line limit; no \"this\", no \"above\", no reference to another entry.",
	"Already written in the changelog files (shown with the work order)? Leave it out, do not repeat it.",
	"`reports` lists the change-record ids the entry covers; each entry needs at least one.",
	"An empty list is a valid answer when nothing is worth a line this time.",
	"Call it once with the complete draft; a second call replaces the first instead of adding to it.",
];

function errorResult(text: string) {
	return { content: [{ type: "text" as const, text }], details: {}, isError: true };
}

export interface UatChangelogToolOptions {
	/** Whether a UAT turn may write the draft (phase open, or a generate turn). */
	isActive: () => boolean;
	now?: () => Date;
	root?: (cwd: string) => string;
}

export function registerUatChangelogTool(
	pi: ExtensionAPI,
	options: UatChangelogToolOptions,
): void {
	const now = options.now ?? (() => new Date());
	const rootOf = options.root ?? resolveProjectRoot;

	pi.registerTool<typeof PARAMS, { entries?: number }>({
		name: UAT_CHANGELOG_TOOL,
		label: "Changelog draft",
		description: DESCRIPTION,
		promptSnippet: "Write the Changelog tab draft for the next release (ask-uat only)",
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
				return errorResult("uat_changelog: no UAT run is open — use /ask-uat first.");
			}
			const rows = params.entries ?? [];
			if (rows.length > MAX_CHANGELOG_ENTRIES) {
				return errorResult(
					`uat_changelog: ${rows.length} entries is more than the ${MAX_CHANGELOG_ENTRIES}-entry payload limit — that is a guard against a runaway draft, not a target; merge entries about the same change.`,
				);
			}

			const root = rootOf(ctx.cwd || process.cwd());
			const known = new Set(listRecords(root).map((record) => record.id));
			const dropped = new Set<string>();
			const entries: ChangelogEntryPayload[] = [];

			for (const [index, row] of rows.entries()) {
				const zh = row.zh.trim();
				const en = row.en.trim();
				if (zh === "") {
					return errorResult(`uat_changelog: entry ${index + 1} has an empty zh line.`);
				}
				if (en === "") {
					return errorResult(`uat_changelog: entry ${index + 1} has an empty en line.`);
				}
				if (/[\r\n]/.test(zh) || /[\r\n]/.test(en)) {
					return errorResult(
						`uat_changelog: entry ${index + 1} must be one line in zh and one line in en — no line breaks.`,
					);
				}
				if (zh.length > MAX_CHANGELOG_LINE_CHARS) {
					return errorResult(
						`uat_changelog: entry ${index + 1} zh line is ${zh.length} characters; the limit is ${MAX_CHANGELOG_LINE_CHARS}.`,
					);
				}
				if (en.length > MAX_CHANGELOG_LINE_CHARS) {
					return errorResult(
						`uat_changelog: entry ${index + 1} en line is ${en.length} characters; the limit is ${MAX_CHANGELOG_LINE_CHARS}.`,
					);
				}
				const reports = [
					...new Set((row.reports ?? []).map((id) => id.trim()).filter(Boolean)),
				].filter((id) => {
					if (known.has(id)) return true;
					dropped.add(id);
					return false;
				});
				if (reports.length === 0) {
					return errorResult(
						`uat_changelog: entry ${index + 1} names no known change record in reports.`,
					);
				}
				entries.push({ zh, en, reports });
			}

			const at = now();
			appendEvent(ledgerPath(root), {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "changelog",
				entries,
			});

			const lines = [
				entries.length === 0
					? "Recorded an empty changelog draft. The page shows nothing to write now."
					: `Recorded ${entries.length} changelog ${entries.length === 1 ? "entry" : "entries"}. The page shows the draft now.`,
			];
			if (dropped.size > 0) {
				lines.push(
					`Dropped unknown record id${dropped.size === 1 ? "" : "s"}: ${[...dropped].join(", ")}.`,
				);
			}
			return {
				content: [{ type: "text" as const, text: lines.join("\n") }],
				details: { entries: entries.length },
			};
		},
	});
}
