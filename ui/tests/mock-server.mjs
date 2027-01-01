#!/usr/bin/env node
/**
 * Static + API mock for the browser regression.
 *
 * The pages fetch absolute paths (`/api/state`, `/api/events`) because the real
 * server serves them from the root, so three profiles share one port and the
 * mock picks the profile from the page's `Referer` path prefix (`/spec/`,
 * `/talk/`, `/uat/`). Everything is in memory: the test asserts on geometry and
 * on the POST bodies the page produced, never on a database.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5199);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const REVIEW_ASSETS = join(REPO, "src", "features", "review-page", "assets");
const UAT_ASSETS = join(REPO, "src", "features", "uat", "assets");

const at = "2026-12-08T10:00:00+08:00";

const opt = (provider, id) => ({ provider, id, key: `${provider}/${id}` });

const BASE_MODELS = [
	opt("deepseek", "deepseek-flash"),
	opt("deepseek", "deepseek-v4-pro"),
	opt("kimi-coding", "k3"),
	opt("kimi-coding", "k3-256k"),
	opt("kimi-coding", "k3.2-flash"),
	opt("kimi-coding", "kimi-for-coding-highspeed"),
	opt("minimax-cn", "MiniMax-M4"),
	opt("opencode-go", "glm-5.3"),
	opt("opencode-go", "gpt-6-luna"),
	opt("opencode-go", "qwen4-max"),
	opt("zai-coding-cn", "glm-5.3-flash"),
	opt("zai-coding-cn", "glm-5.4"),
];

const BASE_FAVS = [
	opt("deepseek", "deepseek-flash"),
	opt("kimi-coding", "k3.1-pro"),
	opt("opencode-go", "deepseek-v4.1-flash"),
];

function makeModelPicker(variant = "default") {
	if (variant === "mp-none") {
		return { selected: BASE_MODELS[0], favorites: [], models: [...BASE_MODELS] };
	}
	if (variant === "mp-six" || variant === "mp-many") {
		const count = variant === "mp-six" ? 6 : 9;
		const favorites = Array.from({ length: count }, (_, i) =>
			opt("fav-provider", `fav-model-${String(i + 1).padStart(2, "0")}`),
		);
		return {
			selected: favorites[0],
			favorites,
			models: [...BASE_MODELS],
		};
	}
	if (variant === "mp-allfav") {
		return { selected: BASE_FAVS[0], favorites: [...BASE_FAVS], models: [] };
	}
	if (variant === "mp-empty") {
		return { selected: null, favorites: [], models: [] };
	}
	if (variant === "mp-long") {
		const longOpt = opt("kimi-coding", "kimi-for-coding-highspeed");
		return {
			selected: longOpt,
			favorites: [...BASE_FAVS],
			models: BASE_MODELS.filter((m) => m.key !== longOpt.key),
		};
	}
	const favKeys = new Set(BASE_FAVS.map((f) => f.key));
	const extraFav = opt("kimi-coding", "k3.1-pro");
	const allFavs = [...BASE_FAVS.filter((f) => f.key !== extraFav.key), extraFav];
	return {
		selected: BASE_FAVS[2],
		favorites: allFavs,
		models: BASE_MODELS.filter((m) => !favKeys.has(m.key)),
	};
}

const pickers = new Map();

function pickerVariantOf(request) {
	const referer = request.headers.referer ?? "";
	const match = /[?&]case=([a-z0-9-]+)/.exec(referer);
	return match ? match[1] : "default";
}

function pickerFor(request) {
	const variant = pickerVariantOf(request);
	if (!pickers.has(variant)) pickers.set(variant, makeModelPicker(variant));
	return pickers.get(variant);
}

/** Two spec blocks: one changed (visible by default), one unchanged. */
const specState = {
	mode: "spec",
	slug: "demo",
	version: 1,
	totalVersions: 1,
	at,
	items: [
		{
			id: "b1",
			status: "modified",
			label: "Task",
			html: "<p>Task: ship the editor bridge</p>",
			markdown: "Task: ship the editor bridge",
		},
		{
			id: "b2",
			status: "unchanged",
			label: "Notes",
			html: "<p>Notes: pd syntax in notes</p>",
			markdown: "Notes: pd syntax in notes",
		},
	],
	annotations: { global: [], blocks: [] },
	decided: false,
	history: [{ n: 1, at, changed: 1 }],
	headings: [{ blockId: "b1", level: 2, text: "Task" }],
};

const talkState = {
	mode: "talk",
	title: "Browser regression",
	reply: { model: "mock", at, chars: 120 },
	items: [
		{
			id: "t1",
			kind: "heading",
			label: "Task",
			html: "<h2>Task</h2>",
			markdown: "## Task",
		},
		{
			id: "t2",
			kind: "text",
			label: "Body",
			html: "<p>Body: pd syntax in notes</p>",
			markdown: "Body: pd syntax in notes",
		},
	],
	headings: [{ blockId: "t1", level: 2, text: "Task" }],
	notes: {},
	draft: "",
	sent: false,
	specMode: false,
};

const uatItem = (id, title, rejected = false) => ({
	id,
	title,
	summary: `Summary for ${title}`,
	steps: ["Step one", "Step two"],
	edge: [],
	reports: ["2026-12-08_1000_demo"],
	createdAt: at,
	reopened: false,
	missingReports: [],
	...(rejected ? { rejectedAt: at, rejectNote: "" } : {}),
});

const uatItems = [uatItem("U-1", "Editor bridge"), uatItem("U-2", "Composer")];

const uatState = {
	root: "/repo",
	skipped: 0,
	agentBusy: false,
	items: uatItems,
	open: uatItems,
	sentBack: [],
	// 页面列表直接读 `review`（= open + sentBack），不是 `items`；留空会得到空列表。
	review: uatItems,
	checked: [],
	pending: [],
	retired: [],
	batches: [],
	lang: "en",
	round: {
		batch: "B-20261208-1042",
		at,
		features: [
			{
				text: "The payment module now handles refunds end to end.",
				area: "payment",
				details: [
					"Refunds can be issued from the order page.",
					"A refund no longer blocks the month close.",
				],
				items: ["U-1"],
				records: 2,
			},
			{
				text: "Credentials stay behind a prompt in every mode.",
				area: "permission",
				details: [],
				items: ["U-2"],
				records: 1,
			},
		],
		counts: { features: 2, details: 2, items: 2, records: 3, verified: 0 },
	},
	changelog: {
		files: {
			dev: { path: "CHANGELOG.dev.md", exists: false, entries: [] },
			main: {
				path: "CHANGELOG.md",
				exists: true,
				unreleased: { exists: true, entries: ["Existing unreleased note."] },
				versions: [
					{ version: "1.10.0", heading: "1.10.0 — 2026-12-31", entries: ["Old release note."] },
				],
			},
		},
		draft: [
			{ zh: "新增 Changelog 页签。", en: "Adds a Changelog tab.", reports: ["r-1"] },
			{ zh: "更新模型按钮。", en: "Updates the model button.", reports: ["r-2"] },
		],
		generatedAt: at,
		hasDraft: true,
		candidates: 2,
	},
	counts: {
		items: 2,
		open: 2,
		sentBack: 0,
		checked: 0,
		pending: 0,
		pendingNew: 0,
		pendingLegacy: 0,
		retired: 0,
		totalRecords: 2,
	},
	records: [],
};

/** A fresh Changelog tab: no draft yet, two candidates → opening the tab drafts once. */
const changelogFreshState = {
	...uatState,
	changelog: {
		...uatState.changelog,
		draft: [],
		hasDraft: false,
		candidates: 2,
	},
};

/** A duplicate-sentence fixture: disclosure identity must be per row, not per text. */
const duplicateRoundState = {
	...uatState,
	round: {
		...uatState.round,
		features: [
			uatState.round.features[0],
			{
				text: uatState.round.features[0].text,
				details: ["The second row with the same sentence stays independent."],
				items: [],
				records: 0,
			},
		],
		counts: { features: 2, details: 3, items: 2, records: 3, verified: 0 },
	},
};

/** POSTs the page made, so a test can assert the payload without a database. */
const requests = [];
let uatSendDelayMs = 0;
let uatFailSend = false;

const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
};

function sendJson(response, value, status = 200) {
	const body = JSON.stringify(value);
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(body),
		"cache-control": "no-store",
	});
	response.end(body);
}

function readBody(request) {
	return new Promise((resolve) => {
		let data = "";
		request.on("data", (chunk) => {
			data += chunk;
		});
		request.on("end", () => {
			try {
				resolve(data ? JSON.parse(data) : undefined);
			} catch {
				resolve(undefined);
			}
		});
	});
}

function assetPath(name) {
	for (const dir of [REVIEW_ASSETS, UAT_ASSETS]) {
		const candidate = join(dir, name);
		if (!candidate.startsWith(dir + sep)) continue;
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return null;
}

function profileOf(request) {
	const referer = request.headers.referer ?? "";
	if (referer.includes("/talk/")) return "talk";
	if (referer.includes("/uat/")) return "uat";
	return "spec";
}

/** 启动时的干净快照：每个用例前恢复，避免状态跨用例泄漏。 */
const pristineAnnotations = JSON.stringify(specState.annotations);
const pristineChangelog = JSON.stringify(uatState.changelog);

function refreshUatDerived() {
	uatState.open = uatState.items.filter((item) => !item.rejectedAt);
	uatState.sentBack = uatState.items.filter((item) => item.rejectedAt);
	uatState.review = [...uatState.open, ...uatState.sentBack];
	uatState.counts = {
		...uatState.counts,
		items: uatState.items.length,
		open: uatState.open.length,
		sentBack: uatState.sentBack.length,
		checked: uatState.checked.length,
	};
}

function resetState() {
	specState.annotations = JSON.parse(pristineAnnotations);
	talkState.notes = {};
	talkState.draft = "";
	talkState.sent = false;
	talkState.specMode = false;
	pickers.clear();
	uatState.agentBusy = false;
	uatState.lang = "en";
	uatState.changelog = JSON.parse(pristineChangelog);
	uatSendDelayMs = 0;
	uatFailSend = false;
	for (const item of uatState.items) {
		delete item.rejectedAt;
		delete item.rejectNote;
		delete item.deliveredAt;
	}
	refreshUatDerived();
}

const server = createServer(async (request, response) => {
	const url = new URL(request.url ?? "/", "http://127.0.0.1");
	const path = url.pathname;

	if (path === "/__requests") {
		sendJson(response, requests);
		return;
	}
	if (path === "/__reset") {
		requests.length = 0;
		resetState();
		sendJson(response, { ok: true });
		return;
	}

	if (path === "/__uat_busy") {
		uatState.agentBusy = url.searchParams.get("on") === "1";
		sendJson(response, { ok: true });
		return;
	}

	if (path === "/__uat_send_delay") {
		uatSendDelayMs = Math.max(0, Number(url.searchParams.get("ms")) || 0);
		sendJson(response, { ok: true });
		return;
	}

	if (path === "/__uat_fail_send") {
		uatFailSend = url.searchParams.get("on") === "1";
		sendJson(response, { ok: true });
		return;
	}

	if (path === "/api/events") {
		response.writeHead(200, {
			"content-type": "text/event-stream",
			"cache-control": "no-store",
			connection: "keep-alive",
		});
		response.write(": connected\n\n");
		return;
	}

	if (path === "/api/state") {
		// 记下每次状态拉取：用例靠它证明「刷新真的发生了」，而不只是等了一会儿。
		requests.push({ path, body: undefined });
		const profiles = { spec: specState, talk: talkState, uat: uatState };
		const referer = request.headers.referer ?? "";
		const duplicateRound = referer.includes("case=duplicate-round");
		const changelogFresh = referer.includes("case=changelog-fresh");
		let base =
			duplicateRound && profileOf(request) === "uat"
				? duplicateRoundState
				: (profiles[profileOf(request)] ?? specState);
		if (changelogFresh && profileOf(request) === "uat") base = changelogFreshState;
		const payload = { ...base };
		if (profileOf(request) !== "uat") payload.modelPicker = pickerFor(request);
		sendJson(response, payload);
		return;
	}

	if (request.method === "POST") {
		const body = await readBody(request);
		requests.push({ path, body });
		if (path === "/api/annotate" && body?.annotations) {
			specState.annotations = body.annotations;
		}
		if (path === "/api/model") {
			const picker = pickerFor(request);
			const found = [...picker.models, ...picker.favorites].find((m) => m.key === body?.key);
			if (!found) {
				sendJson(response, { error: "model is not available" }, 400);
				return;
			}
			picker.selected = found;
			sendJson(response, { ok: true, selected: found });
			return;
		}
		if (path === "/api/lang" && body && (body.lang === "en" || body.lang === "cn")) {
			uatState.lang = body.lang;
		}
		if (path === "/api/notes" && body) {
			talkState.notes = body.notes ?? talkState.notes;
			talkState.draft = body.draft ?? talkState.draft;
			if (typeof body.specMode === "boolean") talkState.specMode = body.specMode;
		}
		if (path === "/api/reject" && body) {
			for (const item of uatState.items) {
				if (item.id === body.item) {
					item.rejectedAt = at;
					item.rejectNote = body.note ?? "";
					delete item.deliveredAt;
				}
			}
			refreshUatDerived();
		}
		if (path === "/api/send" && uatFailSend) {
			sendJson(response, { error: "could not send the item back", code: "could-not-send" }, 500);
			return;
		}
		if (path === "/api/send" && body) {
			if (uatSendDelayMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, uatSendDelayMs));
			}
			for (const item of uatState.items) {
				if (item.id === body.item) {
					item.rejectedAt = at;
					item.rejectNote = body.note ?? "";
					item.deliveredAt = at;
				}
			}
			refreshUatDerived();
		}
		if (path === "/api/unreject" && body) {
			for (const item of uatState.items) {
				if (item.id === body.item) {
					delete item.rejectedAt;
					delete item.rejectNote;
					delete item.deliveredAt;
				}
			}
			refreshUatDerived();
		}
		if (path === "/api/changelog/write" && body) {
			const written = new Set((body.entries ?? []).map((entry) => JSON.stringify([entry.zh, entry.en, entry.reports])));
			uatState.changelog = {
				...uatState.changelog,
				draft: uatState.changelog.draft.filter(
					(entry) => !written.has(JSON.stringify([entry.zh, entry.en, entry.reports])),
				),
			};
			sendJson(response, { ok: true, state: uatState });
			return;
		}
		sendJson(response, path.startsWith("/api/toggle") || path === "/api/reject" || path === "/api/send" || path === "/api/unreject" || path === "/api/lang"
			? { ok: true, state: uatState }
			: { ok: true });
		return;
	}

	if (path === "/spec/" || path === "/talk/" || path === "/uat/") {
		// `/spec/` 与 `/talk/` 共用同一份评审 bundle；`/uat/` 是自己的产物。
		const dir = path === "/uat/" ? UAT_ASSETS : REVIEW_ASSETS;
		response.writeHead(200, {
			"content-type": TYPES[".html"],
			"cache-control": "no-store",
		});
		createReadStream(join(dir, "index.html")).pipe(response);
		return;
	}

	const name = path.replace(/^\//, "");
	const file = assetPath(name);
	if (!file) {
		response.writeHead(404).end("not found");
		return;
	}
	const ext = file.slice(file.lastIndexOf("."));
	response.writeHead(200, {
		"content-type": TYPES[ext] ?? "application/octet-stream",
		"cache-control": "no-store",
	});
	createReadStream(file).pipe(response);
});

// 启动时确认两个构建产物都在，缺了就明确失败（不把“没构建”当“通过”）。
for (const dir of [REVIEW_ASSETS, UAT_ASSETS]) {
	if (!existsSync(join(dir, "index.html"))) {
		console.error(`missing build output: ${dir}/index.html — run pnpm ui:build first`);
		process.exit(1);
	}
}

server.listen(PORT, "127.0.0.1", () => {
	console.log(`ui mock on http://127.0.0.1:${PORT}`);
});
