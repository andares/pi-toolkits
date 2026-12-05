/**
 * Pure page-lifecycle decisions, kept separate from the Solid component so the
 * two close/save races can be tested without a browser DOM.
 */
import type { UatPayload } from "./api";

export type Finished = {
	kind: "continue" | "exit" | "closed" | "unreachable";
	reason?: string;
};

/**
 * The server emits `closed` after Continue/Exit as well as after CLI closes.
 * That event may reach the page before the HTTP response, so it must carry the
 * same terminal meaning instead of being rendered as a generic server close.
 */
export function terminalForServerClose(reason: string): Finished {
	if (reason === "continue" || reason === "exit") return { kind: reason };
	return { kind: "closed", reason };
}

/**
 * An item can be dropped, merged, accepted or reopened by another session while
 * its note editor is open here. Only editors for items that are still rejected
 * may participate in a later flush; a hidden stale draft must not turn either
 * exit route into a permanent 404.
 */
export function retainedRejectedEditors(
	editing: ReadonlySet<string>,
	sentBack: readonly Pick<UatPayload["sentBack"][number], "id">[],
): ReadonlySet<string> {
	const rejected = new Set(sentBack.map((item) => item.id));
	return new Set([...editing].filter((id) => rejected.has(id)));
}
