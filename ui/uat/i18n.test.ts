import { describe, expect, it } from "vitest";
import { copyFor } from "./i18n";

describe("page copy", () => {
	it("keeps both languages on the same keys, including error codes", () => {
		const en = copyFor("en");
		const cn = copyFor("cn");
		expect(Object.keys(cn).sort()).toEqual(Object.keys(en).sort());
		expect(Object.keys(cn.errors).sort()).toEqual(Object.keys(en.errors).sort());
	});

	it("names the actual project in the round footer", () => {
		expect(copyFor("en").roundFooter("shop")).toContain("shop");
		expect(copyFor("cn").roundFooter("shop")).toContain("shop");
		expect(copyFor("en").roundFooter("shop")).not.toContain("pi-toolkits");
	});

	it("translates the remaining accessible and retired labels", () => {
		expect(copyFor("cn").progressLabel).toBe("验收进度");
		expect(copyFor("cn").languageLabel).toBe("语言");
		expect(copyFor("cn").retiredDropped).toBe("已退休");
	});
});
