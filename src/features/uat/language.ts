/**
 * UAT page language — one setting, two values.
 *
 * The acceptance page is bilingual: `en` is the historical behaviour and the
 * default, `cn` renders the same page (chrome, dates, generated round summary)
 * in Simplified Chinese. The value is persisted as a ledger event, so it
 * travels with the project instead of with one machine.
 *
 * `langName` is used by the round-summary work order, which follows the page
 * language. The changelog draft work order is the other approved exception but
 * is fixed bilingual (Chinese + English), so it names both languages directly
 * instead of reading this setting. The clustering work order and acceptance
 * items follow the project's own documentation.
 */
export type UatLang = "en" | "cn";

export const DEFAULT_UAT_LANG: UatLang = "en";

const ALIASES: Record<string, UatLang> = {
	en: "en",
	"en-us": "en",
	"en-gb": "en",
	english: "en",
	cn: "cn",
	zh: "cn",
	"zh-cn": "cn",
	"zh-hans": "cn",
	chinese: "cn",
	"中文": "cn",
};

/** `cn`/`zh`/`zh-CN`/`en`/`english` → a language, anything else → undefined. */
export function parseLang(input: string): UatLang | undefined {
	return ALIASES[input.trim().toLowerCase()];
}

export function isUatLang(value: unknown): value is UatLang {
	return value === "en" || value === "cn";
}

/** How a work order names the target language of the list it is about to write. */
export function langName(lang: UatLang): string {
	return lang === "cn" ? "Simplified Chinese (简体中文)" : "English";
}
