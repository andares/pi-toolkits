import { describe, expect, it } from "vitest";
import { retainedRejectedEditors, terminalForServerClose } from "./lifecycle";

describe("terminalForServerClose", () => {
	it("preserves a silent Exit when its SSE close arrives first", () => {
		expect(terminalForServerClose("exit")).toEqual({ kind: "exit" });
	});

	it("treats an old continue close reason as a generic closed page", () => {
		expect(terminalForServerClose("continue")).toEqual({
			kind: "closed",
			reason: "continue",
		});
	});

	it("keeps CLI, idle and session closes distinguishable", () => {
		expect(terminalForServerClose("off")).toEqual({ kind: "closed", reason: "off" });
		expect(terminalForServerClose("idle")).toEqual({ kind: "closed", reason: "idle" });
	});
});

describe("retainedRejectedEditors", () => {
	it("drops editors for deleted, merged, accepted or reopened items", () => {
		const editing = new Set(["U-rejected", "U-dropped", "U-accepted", "U-open"]);
		expect([...retainedRejectedEditors(editing, [{ id: "U-rejected" }])]).toEqual([
			"U-rejected",
		]);
	});

	it("keeps several live editors without changing their identity", () => {
		const editing = new Set(["U-1", "U-2"]);
		expect([...retainedRejectedEditors(editing, [{ id: "U-2" }, { id: "U-1" }])]).toEqual([
			"U-1",
			"U-2",
		]);
	});
});
