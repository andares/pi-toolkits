/**
 * Page copy — one dictionary, two languages.
 *
 * The acceptance page is bilingual because the round summary is meant to be
 * screenshotted for people who may not read English (see AGENTS.md, feature
 * uat). Chrome, dates and generated copy all follow the same `lang` value that
 * the ledger carries.
 *
 * Every visible string lives here. The interface below is the contract: a new
 * key added to one language fails `ui:typecheck` until the other language has
 * it too, which is what keeps the two tables from drifting.
 */
export type Lang = "en" | "cn";

export interface Copy {
	pageTitle: string;
	brand: string;
	titleChecklist: string;
	titleRound: string;
	tabChecklist: string;
	tabRound: string;
	refresh: string;
	closeExit: string;
	live: string;
	offline: string;
	languageLabel: string;
	progressLabel: string;

	openCount: (n: number) => string;
	rejectedCount: (n: number) => string;
	acceptedCount: (n: number) => string;
	waitingCount: (n: number) => string;
	changeRecords: (n: number) => string;
	itemsCount: (n: number) => string;
	verifiedCount: (n: number) => string;
	forOfVerified: (total: number) => string;
	stillOpen: (n: number) => string;
	notClustered: (n: number) => string;

	malformed: (n: number) => string;
	noteNotSaved: (message: string) => string;
	connectionLost: string;

	pendingNewRest: (n: number) => string;
	pendingNewAfter: string;
	pendingLegacyRest: (n: number) => string;
	pendingLegacyAfter: string;
	needsVerification: string;
	listCount: (n: number) => string;
	nothingToVerify: string;

	acceptItem: string;
	undoAccept: string;
	reopened: string;
	rejected: string;
	records: (n: number) => string;
	showPlan: (n: number) => string;
	hidePlan: string;
	sendBack: string;
	note: string;
	noteRequired: string;
	editNote: string;
	reopenItem: string;
	rejectedWhen: (relative: string, delivered: boolean) => string;
	editingNote: string;
	testPlan: string;
	edgeCases: string;
	notUnderTest: string;
	specLabel: string;
	evidence: string;
	hide: string;
	more: (n: number) => string;
	notePlaceholder: string;
	noteHint: string;
	editorLabel: string;
	undoRejection: string;
	hideNote: string;
	acceptedAt: (stamp: string) => string;
	expandToUndo: string;

	thisBatch: string;
	itemsLabel: string;
	recordsLinked: string;
	clusteredIn: string;
	minutes: (n: number) => string;
	batchNote: string;
	howItWorks: string;
	howItWorksSteps: string[];
	queue: string;
	nothingWaiting: string;
	queueNote: (nNew: number, nLegacy: number) => string;
	recentlyAccepted: string;
	retiredLabel: (n: number) => string;
	retiredNoteBefore: string;
	retiredNoteAfter: string;
	retiredDropped: string;

	missingNotes: (n: number) => string;
	notesSavedAsYouType: string;
	continueNote: (n: number) => string;
	continuePlain: string;
	continueButton: string;
	sendFeedback: string;

	close: string;
	readOnlyEvidence: string;

	roundKicker: string;
	roundAreas: (n: number) => string;
	roundDetails: (n: number) => string;
	showDetails: (n: number) => string;
	hideDetails: (n: number) => string;
	generatedAgo: (relative: string) => string;
	regenerate: string;
	regenerating: string;
	regenerateTitle: string;
	roundEmpty: string;
	roundFooter: (project: string) => string;

	justNow: string;
	minutesAgo: (n: number) => string;
	hoursAgo: (n: number) => string;
	daysAgo: (n: number) => string;

	closeConfirmTitle: string;
	closeConfirmUndelivered: (n: number) => string;
	closeConfirmNothingSent: string;
	closeConfirmDrafts: (n: number) => string;

	closedFeedbackTitle: string;
	closedFeedbackHint: string;
	closedTitle: string;
	closedNothingSent: string;
	closedUnreachableTitle: string;
	closedUnreachableHint: string;
	closedReasonOff: string;
	closedReasonIdle: string;
	closedReasonSession: string;
	closedReasonShutdown: string;
	closedReasonFallback: string;
	youCanClose: string;

	errors: Record<string, string>;
}

const EN: Copy = {
	pageTitle: "Acceptance — ask-uat",
	brand: "ACCEPTANCE · UAT",
	titleChecklist: "Acceptance",
	titleRound: "Shipped this round",
	tabChecklist: "Checklist",
	tabRound: "Shipped this round",
	refresh: "refresh",
	closeExit: "Close & exit",
	live: "live",
	offline: "offline",
	languageLabel: "Language",
	progressLabel: "Acceptance progress",

	openCount: (n) => `${n} open`,
	rejectedCount: (n) => `${n} rejected`,
	acceptedCount: (n) => `${n} accepted`,
	waitingCount: (n) => `${n} waiting`,
	changeRecords: (n) => `${n} change record${n === 1 ? "" : "s"}`,
	itemsCount: (n) => `${n} item${n === 1 ? "" : "s"}`,
	verifiedCount: (n) => `${n} verified`,
	forOfVerified: (total) => `of ${total} verified`,
	stillOpen: (n) => `${n} still open`,
	notClustered: (n) => `${n} not clustered`,

	malformed: (n) => `${n} malformed ledger line(s) were skipped — check .agents/uat/ledger.jsonl.`,
	noteNotSaved: (message) => `Note not saved: ${message}`,
	connectionLost: "connection lost — the page stops updating; reopen it from the extension",

	pendingNewRest: (n) =>
		`new change record${n === 1 ? "" : "s"} waiting to be clustered — run `,
	pendingNewAfter: ".",
	pendingLegacyRest: (n) =>
		`record${n === 1 ? " has" : "s have"} no behaviour line; clustering them means reading the files — `,
	pendingLegacyAfter: " includes them.",
	needsVerification: "Needs verification",
	listCount: (n) => `${n} item${n === 1 ? "" : "s"}`,
	nothingToVerify: "Nothing to verify. Run /ask-uat after the next round of changes lands.",

	acceptItem: "Accept this item",
	undoAccept: "Undo this acceptance",
	reopened: "reopened",
	rejected: "Rejected",
	records: (n) => `${n} record${n === 1 ? "" : "s"}`,
	showPlan: (n) => `show test plan · ${n} step${n === 1 ? "" : "s"}`,
	hidePlan: "hide test plan",
	sendBack: "Send back",
	note: "Note",
	noteRequired: "note required",
	editNote: "Edit note",
	reopenItem: "Reopen",
	rejectedWhen: (relative, delivered) =>
		`rejected ${relative} · ${delivered ? "delivered" : "not delivered"}`,
	editingNote: "editing the note",
	testPlan: "Test plan",
	edgeCases: "Edge cases",
	notUnderTest: "Not under test",
	specLabel: "Spec",
	evidence: "Evidence",
	hide: "hide",
	more: (n) => `+${n} more`,
	notePlaceholder: "What failed, and what must change?",
	noteHint: "Not saved while you type · Hide note or Continue writes it",
	editorLabel: "SEND BACK · WHAT MUST CHANGE",
	undoRejection: "Undo rejection",
	hideNote: "Hide note",
	acceptedAt: (stamp) => `accepted ${stamp}`,
	expandToUndo: "— expand to undo a tick",

	thisBatch: "This batch",
	itemsLabel: "Items",
	recordsLinked: "Records linked",
	clusteredIn: "Clustered in",
	minutes: (n) => `${n} min`,
	batchNote: "Items stream in while the agent clusters; this page never needs a reload.",
	howItWorks: "How this works",
	howItWorksSteps: [
		"A tick writes the ledger immediately — there is still no submit step.",
		"Send back marks the item rejected; the note is written when you hide it or continue.",
		"Continue delivers every rejected note, then leaves /ask-uat.",
		"Close & exit leaves without sending; saved notes stay for the next run.",
	],
	queue: "Queue",
	nothingWaiting: "Nothing waiting — the queue is caught up.",
	queueNote: (nNew, nLegacy) =>
		`${nNew} new · ${nLegacy} unlabeled. The next run clusters up to 12 items from 40 records.`,
	recentlyAccepted: "Recently accepted",
	retiredLabel: (n) => `Retired · ${n}`,
	retiredNoteBefore: "No user-visible behaviour (",
	retiredNoteAfter:
		") or retired by the agent. They stay on disk and never come back as pending.",
	retiredDropped: "dropped",

	missingNotes: (n) => `${n} rejected note${n === 1 ? "" : "s"} still ${n === 1 ? "needs" : "need"} text.`,
	notesSavedAsYouType: "Rejected notes are written when you hide them or submit; Continue delivers them.",
	continueNote: (n) =>
		`Continue closes this page, leaves /ask-uat, and sends ${n} note${n === 1 ? "" : "s"}.`,
	continuePlain: "Continue closes this page and leaves /ask-uat.",
	continueButton: "Continue",
	sendFeedback: "Send feedback & continue",

	close: "close",
	readOnlyEvidence: "Read-only evidence — decisions happen on the item above.",

	roundKicker: "ROUND SUMMARY",
	roundAreas: (n) => `${n} area${n === 1 ? "" : "s"}`,
	roundDetails: (n) => `${n} detail${n === 1 ? "" : "s"}`,
	showDetails: (n) => `Show ${n} detail${n === 1 ? "" : "s"}`,
	hideDetails: (n) => `Hide ${n} detail${n === 1 ? "" : "s"}`,
	generatedAgo: (relative) => `generated ${relative}`,
	regenerate: "Regenerate",
	regenerating: "asking the agent…",
	regenerateTitle: "Rewrite the list from this round's items",
	roundEmpty: "Nothing summarized yet — press Regenerate, or run /ask-uat.",
	roundFooter: (project) => `${project} · acceptance round summary · generated by /ask-uat`,

	justNow: "just now",
	minutesAgo: (n) => `${n} min ago`,
	hoursAgo: (n) => `${n} h ago`,
	daysAgo: (n) => `${n} d ago`,

	closeConfirmTitle: "Close this page and leave /ask-uat?",
	closeConfirmUndelivered: (n) =>
		`${n} rejected note${n === 1 ? " is" : "s are"} saved but not delivered; ${
			n === 1 ? "it stays" : "they stay"
		} for the next run.`,
	closeConfirmNothingSent: "Nothing will be sent to the agent.",
	closeConfirmDrafts: (n) =>
		`${n} open note${n === 1 ? "" : "s"} will be saved before closing.`,

	closedFeedbackTitle: "Feedback sent",
	closedFeedbackHint: "The agent is continuing. Acceptance mode has ended.",
	closedTitle: "Acceptance closed",
	closedNothingSent:
		"Nothing was sent to the agent. Saved rejected notes stay in the ledger for the next run.",
	closedUnreachableTitle: "Page closed",
	closedUnreachableHint:
		"The extension could not be reached. Check the terminal before assuming acceptance is still open; nothing is claimed here.",
	closedReasonOff: "The page was closed from the terminal.",
	closedReasonIdle: "The page closed after inactivity.",
	closedReasonSession: "The session changed; acceptance mode has ended.",
	closedReasonShutdown: "The session ended; acceptance mode has ended.",
	closedReasonFallback: "The page server was closed.",
	youCanClose: "You can close this tab.",

	errors: {
		closing: "The page is closing.",
		busy: "The agent is still running — finish or abort first.",
		"bad-lang": "That language is not supported.",
		"bad-request": "The request was malformed.",
		"unknown-item": "That item no longer exists.",
		"note-required": "Every rejected item needs a note before Continue.",
		"note-too-long": "The note is too long.",
		"no-items": "There is nothing to summarize yet.",
		"could-not-send": "The agent could not be reached.",
		"unknown-record": "That record no longer exists.",
	},
};

const CN: Copy = {
	pageTitle: "验收 — ask-uat",
	brand: "验收 · UAT",
	titleChecklist: "验收",
	titleRound: "本轮交付",
	tabChecklist: "验收清单",
	tabRound: "本轮交付",
	refresh: "刷新",
	closeExit: "关闭并退出",
	live: "在线",
	offline: "离线",
	languageLabel: "语言",
	progressLabel: "验收进度",

	openCount: (n) => `${n} 待验收`,
	rejectedCount: (n) => `${n} 已打回`,
	acceptedCount: (n) => `${n} 已接受`,
	waitingCount: (n) => `${n} 待聚类`,
	changeRecords: (n) => `${n} 条变更记录`,
	itemsCount: (n) => `${n} 个验收项`,
	verifiedCount: (n) => `${n} 项已验证`,
	forOfVerified: (total) => `共 ${total} 项，已验证`,
	stillOpen: (n) => `${n} 待验收`,
	notClustered: (n) => `${n} 未聚类`,

	malformed: (n) => `${n} 行账本已损坏并被跳过——请检查 .agents/uat/ledger.jsonl。`,
	noteNotSaved: (message) => `备注未保存：${message}`,
	connectionLost: "连接已断开——页面停止更新，请从扩展重新打开",

	pendingNewRest: (_n) => `条新变更记录等待聚类——运行 `,
	pendingNewAfter: "。",
	pendingLegacyRest: (_n) => `条记录没有行为句；聚类它们需要逐个读文件——用 `,
	pendingLegacyAfter: " 把它们纳入本轮。",
	needsVerification: "待验证",
	listCount: (n) => `${n} 项`,
	nothingToVerify: "没有待验证项。下一轮改动落地后运行 /ask-uat。",

	acceptItem: "接受这一项",
	undoAccept: "撤销这次接受",
	reopened: "已重开",
	rejected: "已打回",
	records: (n) => `${n} 条记录`,
	showPlan: (n) => `显示测试步骤 · ${n} 步`,
	hidePlan: "收起测试步骤",
	sendBack: "打回",
	note: "备注",
	noteRequired: "需要填写备注",
	editNote: "编辑备注",
	reopenItem: "重新打开",
	rejectedWhen: (relative, delivered) => `${relative}打回 · ${delivered ? "已交付" : "未交付"}`,
	editingNote: "正在编辑备注",
	testPlan: "测试步骤",
	edgeCases: "边界情况",
	notUnderTest: "不在本轮验证",
	specLabel: "方案",
	evidence: "证据",
	hide: "收起",
	more: (n) => `还有 ${n} 条`,
	notePlaceholder: "哪里不对，要改成什么样？",
	noteHint: "打字时不保存 · 收起或 Continue 时写入",
	editorLabel: "打回 · 需要改成什么样",
	undoRejection: "撤销打回",
	hideNote: "收起备注",
	acceptedAt: (stamp) => `接受于 ${stamp}`,
	expandToUndo: "— 展开可撤销勾选",

	thisBatch: "本批次",
	itemsLabel: "验收项",
	recordsLinked: "关联记录",
	clusteredIn: "聚类用时",
	minutes: (n) => `${n} 分钟`,
	batchNote: "聚类时条目会陆续出现，本页不需要刷新。",
	howItWorks: "使用说明",
	howItWorksSteps: [
		"勾选会立刻写入账本——没有「提交」这一步。",
		"打回会把条目标成驳回，备注在收起或继续时写入。",
		"Continue 交付所有打回备注，然后退出 /ask-uat。",
		"关闭并退出不发送任何内容，已保存的备注留给下一次运行。",
	],
	queue: "队列",
	nothingWaiting: "没有待聚类的记录。",
	queueNote: (nNew, nLegacy) =>
		`${nNew} 条新的 · ${nLegacy} 条无标签。下次运行最多从 40 条记录聚出 12 项。`,
	recentlyAccepted: "最近接受",
	retiredLabel: (n) => `已退休 · ${n}`,
	retiredNoteBefore: "没有用户可见变化（",
	retiredNoteAfter: "）或由模型退休；它们留在磁盘上，不会再回到待处理队列。",
	retiredDropped: "已退休",

	missingNotes: (n) => `${n} 条打回备注还没写内容。`,
	notesSavedAsYouType: "打回备注在收起或提交时写入；Continue 时统一交付。",
	continueNote: (n) => `Continue 会关闭本页、退出 /ask-uat，并发送 ${n} 条备注。`,
	continuePlain: "Continue 会关闭本页并退出 /ask-uat。",
	continueButton: "继续",
	sendFeedback: "发送反馈并继续",

	close: "关闭",
	readOnlyEvidence: "只读证据——决定在上面的条目里做。",

	roundKicker: "本轮摘要",
	roundAreas: (n) => `${n} 个模块`,
	roundDetails: (n) => `${n} 条要点`,
	showDetails: (n) => `展开 ${n} 条要点`,
	hideDetails: (n) => `收起 ${n} 条要点`,
	generatedAgo: (relative) => `${relative}生成`,
	regenerate: "重新生成",
	regenerating: "正在请模型重写…",
	regenerateTitle: "按本轮条目重写这份清单",
	roundEmpty: "还没有本轮摘要——点「重新生成」，或运行 /ask-uat。",
	roundFooter: (project) => `${project} · 本轮交付摘要 · 由 /ask-uat 生成`,

	justNow: "刚刚",
	minutesAgo: (n) => `${n} 分钟前`,
	hoursAgo: (n) => `${n} 小时前`,
	daysAgo: (n) => `${n} 天前`,

	closeConfirmTitle: "关闭本页并退出 /ask-uat？",
	closeConfirmUndelivered: (n) => `${n} 条打回备注已保存但未交付，将留给下一次运行。`,
	closeConfirmNothingSent: "不会向模型发送任何内容。",
	closeConfirmDrafts: (n) => `关闭前会先保存 ${n} 条正在编辑的备注。`,

	closedFeedbackTitle: "反馈已发送",
	closedFeedbackHint: "模型正在继续处理，验收模式已结束。",
	closedTitle: "验收已关闭",
	closedNothingSent: "没有向模型发送任何内容；已保存的打回备注留在账本里，供下一次运行使用。",
	closedUnreachableTitle: "页面已关闭",
	closedUnreachableHint:
		"连不上扩展。先看终端确认验收是否还开着——这里不做任何断言。",
	closedReasonOff: "页面已被终端关闭。",
	closedReasonIdle: "页面长时间无操作，已自动关闭。",
	closedReasonSession: "会话已切换，验收模式结束。",
	closedReasonShutdown: "会话已结束，验收模式结束。",
	closedReasonFallback: "页面服务已关闭。",
	youCanClose: "可以关闭这个标签页了。",

	errors: {
		closing: "页面正在关闭。",
		busy: "模型仍在运行——先结束或中止。",
		"bad-lang": "不支持这个语言。",
		"bad-request": "请求格式不对。",
		"unknown-item": "这一项已经不存在了。",
		"note-required": "有打回项还没写备注，不能 Continue。",
		"note-too-long": "备注太长了。",
		"no-items": "还没有可以概括的验收项。",
		"could-not-send": "没能触达模型。",
		"unknown-record": "这条变更记录已经不存在了。",
	},
};

const TABLES: Record<Lang, Copy> = { en: EN, cn: CN };

export function copyFor(lang: Lang): Copy {
	return TABLES[lang];
}

export function isLang(value: unknown): value is Lang {
	return value === "en" || value === "cn";
}

/** Locale for `toLocaleString`; dates keep an ISO day format elsewhere. */
export function localeOf(lang: Lang): string {
	return lang === "cn" ? "zh-CN" : "en-GB";
}
