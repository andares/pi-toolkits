/**
 * spec control — lets `/ask-talk` hand a Continue into the spec-review phase
 * when the operator switched on the page's "Spec mode" toggle.
 *
 * Same registry pattern as `ask-control.ts` / `permission-control.ts`: the spec
 * feature owns the phase's tools, permission snapshot and target file. Talk
 * only knows the message it was about to send, so the owner turns that message
 * into a spec kickoff or reports why the phase cannot start.
 */
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export type SpecFromTalkResult =
	| { status: "entered"; kickoff: string }
	| { status: "already" }
	| { status: "blocked"; reason: string };

export interface SpecControl {
	isActive(): boolean;
	/**
	 * Enter spec review from an ask-talk Continue.
	 *
	 * `entered` — the phase is on; deliver `kickoff` instead of the plain talk
	 * message. `already` — a review is already active; deliver the plain message
	 * unchanged. `blocked` — nothing was changed; deliver the plain message
	 * unchanged and tell the operator why spec mode did not start.
	 */
	enterFromTalk(target: ExtensionContext, brief: string, title?: string): SpecFromTalkResult;
}

let current: SpecControl | undefined;

export function setSpecControl(control: SpecControl | undefined): void {
	current = control;
}

export function getSpecControl(): SpecControl | undefined {
	return current;
}
